// Ozzyl Printing — Native Cloudflare Workers Backend (Zero Node.js dependencies)
// Supports: Cloudflare D1 (SQLite), optional R2 (PDF storage), Static Assets (dist/), Cron Cleanup

import {
  MONTHLY_RATE_PER_DEVICE,
  addSubscriptionMonths,
  calculateOrderPrice,
  calculateSubscriptionBill,
  countPdfPagesFromBuffer,
  evaluateSubscriptionAccess,
  generatePairingCode,
  getQueueAheadCount,
  isPairingCodeExpired,
  parsePageRange,
  selectOptimalPrinter,
  slugifyShopName,
  validateBdPhone,
} from '../src/shared/mudronCore.ts';
import {
  formatSumatraCommandPreview,
  normalizeDiscoveredPrinters,
} from '../src/shared/printEngine.ts';
import type { WindowsPrinterRaw } from '../src/shared/printEngine.ts';
import {
  ALL_PAPER_SIZES,
  normalizePaperSize,
  normalizePaperSizes,
} from '../src/shared/types.ts';
import type {
  AgentComputer,
  ColorMode,
  PaperSize,
  PaymentMethod,
  PrintOrder,
  PrintSide,
  Shop,
} from '../src/shared/types.ts';
import {
  base64ToBytes,
  bytesToLatin1,
  hashPassword,
  randomHexToken,
  sha256Hex,
  timingSafeEqualStr,
  verifyPassword,
} from './crypto.ts';
import {
  appendAgentLogD1,
  buildSummaryD1,
  getActivePairingCode,
  getComputerByIdOrToken,
  getComputersForShop,
  getOrderRowById,
  getOrdersForShop,
  getShopRowById,
  getShopRowByIdentifier,
  getShopRowBySlug,
  mapInvoiceRow,
  mapLogRow,
  mapOrderRow,
  mapShopRow,
  purgeExpiredDataEdge,
  readEphemeralFileEdge,
  storeEphemeralFileEdge,
  wipeEphemeralFileEdge,
} from './db.ts';
import type { ExecutionContext, ScheduledEvent, WorkerEnv } from './types.ts';
import { buildZipArchiveWeb } from './zip.ts';

const SESSION_TTL_MS = 7 * 86_400_000;
const SESSION_COOKIE_NAME = 'ozzyl_session';
const ADMIN_COOKIE_NAME = 'ozzyl_admin_session';

const DEFAULT_PLATFORM_SETTINGS = {
  bkashNumber: '01739-416661',
  bkashType: 'Personal (Send Money)',
  nagadNumber: '01739-416661',
  nagadType: 'Personal (Send Money)',
  supportWhatsapp: '8801739416661',
  paymentNote:
    'উপরের নম্বরে Send Money করার পর সঠিক TrxID নিচে লিখে রিকোয়েস্ট পাঠান। অ্যাডমিন যাচাই করে অনুমোদন করলে আপনার প্ল্যান চালু হয়ে যাবে।',
};

const RATE_LIMIT_BUCKETS = new Map<string, number[]>();

function checkRateLimit(req: Request, bucket: string, maxRequests: number, windowMs: number): Response | null {
  const ip =
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown';
  if (ip === 'unknown') return null; // skip in unit test mocks without IP header
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (RATE_LIMIT_BUCKETS.get(key) ?? []).filter((t) => t > cutoff);
  if (timestamps.length >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((timestamps[0] + windowMs - now) / 1000));
    return json(
      { error: 'অতিরিক্ত অনুরোধ পাঠানো হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।' },
      429,
      { 'Retry-After': String(retryAfterSec) },
    );
  }
  timestamps.push(now);
  RATE_LIMIT_BUCKETS.set(key, timestamps);
  if (RATE_LIMIT_BUCKETS.size > 4000) {
    for (const [k, list] of RATE_LIMIT_BUCKETS) {
      if (list.length === 0 || list[list.length - 1] <= cutoff) {
        RATE_LIMIT_BUCKETS.delete(k);
      }
    }
  }
  return null;
}

async function isShopInActiveTrial(db: WorkerEnv['DB'], shop: Shop): Promise<boolean> {
  const access = evaluateSubscriptionAccess(shop);
  if (!access.active) return false;
  const trialEndMs = new Date(shop.trialEndsAt).getTime();
  if (!Number.isFinite(trialEndMs) || trialEndMs <= Date.now()) return false;
  const paidRow = await db
    .prepare("SELECT COUNT(*) AS cnt FROM invoices WHERE shop_id = ? AND status = 'paid'")
    .bind(shop.id)
    .first<{ cnt: number }>();
  return Number(paidRow?.cnt ?? 0) === 0;
}

function buildAdminCookie(req: Request, value: string, maxAgeSeconds: number): string {
  const isHttps = new URL(req.url).protocol === 'https:';
  const secure = isHttps ? '; Secure' : '';
  return `${ADMIN_COOKIE_NAME}=${encodeURIComponent(value)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}${secure}`;
}

async function computeAdminCookieToken(secret: string): Promise<string> {
  return sha256Hex(`ozzyl-admin:${secret}`);
}

async function requireAdminAuth(req: Request, env: WorkerEnv): Promise<{ ok: true } | { response: Response }> {
  if (!env.ADMIN_SECRET) {
    return { response: json({ error: 'ADMIN_SECRET কনফিগার করা হয়নি।' }, 503) };
  }
  const bearer = extractBearerToken(req);
  if (bearer && timingSafeEqualStr(bearer, env.ADMIN_SECRET)) {
    return { ok: true };
  }
  const cookieVal = parseCookie(req, ADMIN_COOKIE_NAME);
  if (cookieVal) {
    const expected = await computeAdminCookieToken(env.ADMIN_SECRET);
    if (timingSafeEqualStr(cookieVal, expected)) {
      return { ok: true };
    }
  }
  return { response: json({ error: 'অ্যাডমিন লগইন প্রয়োজন।' }, 401) };
}

async function getPlatformPaymentSettings(env: WorkerEnv) {
  const merged = {
    ...DEFAULT_PLATFORM_SETTINGS,
    supportWhatsapp: env.SUPPORT_WHATSAPP || DEFAULT_PLATFORM_SETTINGS.supportWhatsapp,
  };
  try {
    const res = await env.DB.prepare('SELECT key, value FROM platform_settings').all<{ key: string; value: string }>();
    for (const row of res.results) {
      if (row.key === 'bkash_number' && row.value.trim()) merged.bkashNumber = row.value.trim();
      if (row.key === 'bkash_type' && row.value.trim()) merged.bkashType = row.value.trim();
      if (row.key === 'nagad_number' && row.value.trim()) merged.nagadNumber = row.value.trim();
      if (row.key === 'nagad_type' && row.value.trim()) merged.nagadType = row.value.trim();
      if (row.key === 'support_whatsapp' && row.value.trim()) merged.supportWhatsapp = row.value.trim();
      if (row.key === 'payment_note' && row.value.trim()) merged.paymentNote = row.value.trim();
    }
  } catch {
    // Table may not exist yet in fresh local dev DB — return defaults safely
  }
  return merged;
}

function parseCookie(req: Request, name: string): string {
  const raw = req.headers.get('cookie') || '';
  if (!raw) return '';
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return '';
}

function buildSessionCookie(req: Request, token: string, maxAgeSeconds: number): string {
  const isHttps = new URL(req.url).protocol === 'https:';
  const secure = isHttps ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}${secure}`;
}

function extractSessionToken(req: Request): string {
  const bearer = extractBearerToken(req);
  if (bearer) return bearer;
  return parseCookie(req, SESSION_COOKIE_NAME);
}

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders ?? {}),
    },
  });
}

async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

function getRequestOrigin(req: Request, env: WorkerEnv): string {
  const configured = env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured) && !configured.includes('MY_APP_URL')) {
    return configured.replace(/\/$/, '');
  }
  const url = new URL(req.url);
  return url.origin;
}

function extractBearerToken(req: Request): string {
  const auth = req.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function extractAgentToken(req: Request): string {
  const bearer = extractBearerToken(req);
  if (bearer) return bearer;
  return (req.headers.get('x-ozzyl-agent-token') || req.headers.get('x-mudron-agent-token') || '').trim();
}

async function createSession(env: WorkerEnv, shopId: string): Promise<string> {
  const rawToken = `ozs_${randomHexToken(24)}`;
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, shop_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
  )
    .bind(tokenHash, shopId, expiresAt, now)
    .run();
  return rawToken;
}

async function getSessionShopId(req: Request, env: WorkerEnv): Promise<string | null> {
  const token = extractSessionToken(req);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    'SELECT shop_id, expires_at FROM sessions WHERE token_hash = ? LIMIT 1',
  )
    .bind(tokenHash)
    .first<{ shop_id: string; expires_at: string }>();
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  return row.shop_id;
}

async function requireShopAuth(
  req: Request,
  env: WorkerEnv,
  targetShopId: string,
): Promise<{ shopId: string } | { response: Response }> {
  const sessionShopId = await getSessionShopId(req, env);
  if (!sessionShopId) {
    return { response: json({ error: 'অনুগ্রহ করে আগে ড্যাশবোর্ডে লগইন করুন।' }, 401) };
  }
  if (sessionShopId !== targetShopId) {
    return { response: json({ error: 'এই দোকানের তথ্যে প্রবেশের অনুমতি নেই।' }, 403) };
  }
  return { shopId: sessionShopId };
}

async function authenticateAgent(
  req: Request,
  env: WorkerEnv,
  explicitComputerId?: string,
): Promise<{ computer: AgentComputer } | { response: Response }> {
  const token = extractAgentToken(req);
  const found = await getComputerByIdOrToken(env.DB, {
    computerId: explicitComputerId || undefined,
    rawToken: explicitComputerId ? undefined : token || undefined,
  });

  if (!found) {
    return { response: json({ error: 'ডিভাইসটি পাওয়া যায়নি।' }, 404) };
  }

  if (!found.computer.isDemo) {
    if (!token || !found.row.agent_token_hash) {
      return { response: json({ error: 'অননুমোদিত এজেন্ট রিকোয়েস্ট (টোকেন প্রয়োজন)।' }, 401) };
    }
    const providedHash = await sha256Hex(token);
    if (!timingSafeEqualStr(providedHash, found.row.agent_token_hash)) {
      return { response: json({ error: 'এজেন্ট টোকেনটি সঠিক নয়।' }, 401) };
    }
  }

  return { computer: found.computer };
}

function buildOrderPrintCommand(order: PrintOrder): string {
  return formatSumatraCommandPreview({
    printerName: order.assignedPrinterName || 'Default Printer',
    filePath: `%TEMP%\\OzzylPrintJobs\\${order.id}.pdf`,
    copies: order.copies,
    paperSize: order.paperSize,
    printSide: order.printSide,
    colorMode: order.colorMode,
    pageRange: order.pageRange,
  });
}

interface DispatchOverride {
  computerId?: string;
  printerId?: string;
  allowReassignPrinting?: boolean;
}

interface DispatchResult {
  ok: boolean;
  error?: string;
  printerName?: string;
}

async function dispatchOrderPrint(
  env: WorkerEnv,
  orderId: string,
  override?: DispatchOverride,
): Promise<DispatchResult> {
  const orderRow = await getOrderRowById(env.DB, orderId);
  if (!orderRow) return { ok: false, error: 'অর্ডার পাওয়া যায়নি।' };
  const order = mapOrderRow(orderRow);
  const canDispatch =
    order.status === 'pending' ||
    order.status === 'failed' ||
    (override?.allowReassignPrinting && order.status === 'printing');
  if (!canDispatch) {
    return { ok: false, error: 'এই অর্ডারটি পুনরায় প্রিন্ট করার অবস্থায় নেই।' };
  }
  if (order.fileDeleted || !order.fileAvailable) {
    return { ok: false, error: 'এই অর্ডারের ফাইলটি ইতিমধ্যেই মুছে ফেলা হয়েছে।' };
  }

  const shopRow = await getShopRowById(env.DB, order.shopId);
  if (!shopRow) return { ok: false, error: 'দোকান পাওয়া যায়নি।' };
  const access = evaluateSubscriptionAccess(mapShopRow(shopRow));
  if (!access.active) return { ok: false, error: access.reason };

  const computers = await getComputersForShop(env.DB, order.shopId);
  const orders = await getOrdersForShop(env.DB, order.shopId);

  let targetComputerId: string | null = null;
  let targetPrinterId: string | null = null;
  let targetPrinterName: string | null = null;

  if (override?.printerId) {
    let matchedComp: (typeof computers)[number] | undefined;
    let matchedPrinter: (typeof computers)[number]['printers'][number] | undefined;
    for (const c of computers) {
      if (override.computerId && c.id !== override.computerId) continue;
      const p = c.printers.find((pr) => pr.id === override.printerId);
      if (p) {
        matchedComp = c;
        matchedPrinter = p;
        break;
      }
    }
    if (!matchedComp || !matchedPrinter) {
      return { ok: false, error: 'নির্বাচিত প্রিন্টারটি খুঁজে পাওয়া যায়নি।' };
    }
    if (!matchedPrinter.enabled) {
      return { ok: false, error: 'নির্বাচিত প্রিন্টারটি বর্তমানে বন্ধ (Disabled) আছে।' };
    }
    if (!matchedComp.online) {
      return {
        ok: false,
        error: `${matchedPrinter.name} (${matchedComp.hostname}) বর্তমানে অফলাইন আছে। অন্য অনলাইন প্রিন্টার বেছে নিন।`,
      };
    }
    targetComputerId = matchedComp.id;
    targetPrinterId = matchedPrinter.id;
    targetPrinterName = matchedPrinter.name;
  } else {
    let route = null;
    if (order.status === 'failed' && order.assignedPrinterId) {
      const altComputers = computers.map((c) => ({
        ...c,
        printers: c.printers.filter((p) => p.id !== order.assignedPrinterId),
      }));
      route = selectOptimalPrinter(
        { colorMode: order.colorMode, paperSize: order.paperSize, printSide: order.printSide },
        altComputers,
        orders,
      );
    }
    if (!route) {
      route = selectOptimalPrinter(
        { colorMode: order.colorMode, paperSize: order.paperSize, printSide: order.printSide },
        computers,
        orders,
      );
    }
    if (!route) {
      return {
        ok: false,
        error: 'কোনো অনলাইন সক্রিয় প্রিন্টার পাওয়া যায়নি। অনুগ্রহ করে প্রিন্টার ও এজেন্ট চালু আছে কিনা দেখুন।',
      };
    }
    targetComputerId = route.computerId;
    targetPrinterId = route.printerId;
    targetPrinterName = route.printerName;
  }

  const comp = computers.find((c) => c.id === targetComputerId);
  const previousPrinterId = order.assignedPrinterId;
  const isReassigned = Boolean(previousPrinterId && previousPrinterId !== targetPrinterId);
  const now = new Date().toISOString();
  order.assignedComputerId = targetComputerId;
  order.assignedPrinterId = targetPrinterId;
  order.assignedPrinterName = targetPrinterName;
  const printCmd = buildOrderPrintCommand(order);

  const stmts = [
    env.DB.prepare(
      'UPDATE orders SET status = ?, assigned_computer_id = ?, assigned_printer_id = ?, assigned_printer_name = ?, print_command = ?, printed_at = ?, error_message = NULL WHERE id = ?',
    ).bind('printing', targetComputerId, targetPrinterId, targetPrinterName, printCmd, now, order.id),
    env.DB.prepare('UPDATE printers SET status = ? WHERE id = ?').bind('busy', targetPrinterId),
  ];
  if (isReassigned && previousPrinterId) {
    stmts.push(
      env.DB.prepare('UPDATE printers SET status = ? WHERE id = ? AND status = ?').bind(
        'ready',
        previousPrinterId,
        'busy',
      ),
    );
  }
  await env.DB.batch(stmts);

  await appendAgentLogD1(env.DB, {
    shopId: order.shopId,
    computerId: targetComputerId,
    hostname: comp?.hostname ?? 'AGENT-PC',
    level: 'info',
    message: isReassigned
      ? `টোকেন #${order.tokenNumber} (${order.fileName}) প্রিন্টার পরিবর্তন করে পাঠানো হয়েছে → ${targetPrinterName}।`
      : `টোকেন #${order.tokenNumber} (${order.fileName}) প্রিন্ট কিউতে পাঠানো হয়েছে → ${targetPrinterName}।`,
  });

  return { ok: true, printerName: targetPrinterName };
}

async function fetchAgentAssetText(req: Request, env: WorkerEnv, fileName: string): Promise<string | null> {
  if (!env.ASSETS) return null;
  const origin = new URL(req.url).origin;
  const res = await env.ASSETS.fetch(new Request(`${origin}/agent/${fileName}`));
  if (!res.ok) return null;
  const raw = await res.text();
  return raw.replaceAll('__SERVER_URL__', getRequestOrigin(req, env));
}

async function handleApi(req: Request, env: WorkerEnv, url: URL): Promise<Response> {
  const path = url.pathname;
  const method = req.method.toUpperCase();

  // === Health / Runtime Status ===
  if (method === 'GET' && path === '/api/health') {
    let dbOk = false;
    try {
      await env.DB.prepare('SELECT 1 AS ok').first();
      dbOk = true;
    } catch {
      dbOk = false;
    }
    return json({
      ok: dbOk,
      runtime: 'cloudflare-workers',
      database: 'd1',
      fileStorage: env.PRINT_FILES ? 'r2' : 'd1-fallback',
      bkashConfigured: Boolean(env.BKASH_APP_KEY && env.BKASH_APP_SECRET),
    }, dbOk ? 200 : 503);
  }

  // === Lightweight SSE stream endpoint (stateless Workers compatibility) ===
  const streamMatch = path.match(/^\/api\/shop\/([^/]+)\/stream$/);
  if (method === 'GET' && streamMatch) {
    const encoder = new TextEncoder();
    const payload = `event: connected\ndata: ${JSON.stringify({ mode: 'polling-fallback', shopId: streamMatch[1] })}\n\n`;
    return new Response(encoder.encode(payload), {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
    });
  }

  // === Auth: Login / Register / Logout / Me ===
  if (method === 'GET' && path === '/api/public/config') {
    const settings = await getPlatformPaymentSettings(env);
    return json(
      {
        supportWhatsapp: settings.supportWhatsapp,
      },
      200,
      { 'Cache-Control': 'public, max-age=60' },
    );
  }

  if (method === 'POST' && path === '/api/auth/login') {
    const rl = checkRateLimit(req, 'auth_login', 20, 15 * 60_000);
    if (rl) return rl;
    const body = await readJson<{
      email?: string;
      password?: string;
      name?: string;
      createNewShop?: boolean;
      shopName?: string;
      phone?: string;
      address?: string;
      slug?: string;
    }>(req);

    // 1. Create a new shop account (real D1 multi-tenant registration with PBKDF2 password hash)
    if (body.createNewShop) {
      const shopName = body.shopName?.trim() ?? '';
      const phone = body.phone?.trim() ?? '';
      const address = body.address?.trim() ?? '';
      const password = body.password?.trim() ?? '';
      if (!shopName || !phone || !address) {
        return json({ error: 'দোকানের নাম, মোবাইল নম্বর ও ঠিকানা আবশ্যক।' }, 400);
      }
      if (!validateBdPhone(phone)) {
        return json({ error: 'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।' }, 400);
      }
      if (!password || password.length < 6) {
        return json({ error: 'কমপক্ষে ৬ অক্ষরের নিরাপদ পাসওয়ার্ড দিন।' }, 400);
      }

      let slug = body.slug?.trim() ? slugifyShopName(body.slug.trim()) : slugifyShopName(shopName);
      const existingSlug = await getShopRowBySlug(env.DB, slug);
      if (existingSlug) {
        slug = `${slug}-${Math.floor(10 + Math.random() * 89)}`;
      }
      const ownerEmail = (body.email?.trim().toLowerCase() || `${slug}@ozzylprinting.local`);
      const existingEmail = await env.DB.prepare('SELECT id FROM shops WHERE lower(owner_email) = ? LIMIT 1')
        .bind(ownerEmail)
        .first();
      if (existingEmail) {
        return json({ error: 'এই ইমেইল দিয়ে ইতিমধ্যে একটি দোকান নিবন্ধিত আছে।' }, 409);
      }

      let passwordHash: string | null = null;
      let passwordSalt: string | null = null;
      if (password) {
        const hashed = await hashPassword(password);
        passwordHash = hashed.hash;
        passwordSalt = hashed.salt;
      }

      const id = `shop-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const trialEnd = new Date(Date.now() + 14 * 86_400_000).toISOString();
      const pricingJson = JSON.stringify({
        bwA4Single: 3,
        bwA4Duplex: 5,
        colorA4Single: 10,
        colorA4Duplex: 18,
        legalMultiplier: 1.5,
        a3Multiplier: 2,
      });

      await env.DB.prepare(
        `INSERT INTO shops (
          id, slug, name, owner_name, owner_email, phone, address,
          password_hash, password_salt, auto_print, sound_alert,
          cash_enabled, bkash_enabled, bkash_merchant_number, bkash_app_key_configured,
          pricing_json, subscription_status, trial_ends_at, subscription_ends_at,
          referral_balance, licensed_devices, next_token_number, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 1, 0, '', 0, ?, 'active', ?, ?, 0, 1, 1, ?)`,
      )
        .bind(
          id,
          slug,
          shopName,
          body.name?.trim() || 'দোকান মালিক',
          ownerEmail,
          phone,
          address,
          passwordHash,
          passwordSalt,
          pricingJson,
          trialEnd,
          trialEnd,
          now,
        )
        .run();

      const sessionToken = await createSession(env, id);
      const createdRow = await getShopRowById(env.DB, id);
      return json(
        {
          shop: mapShopRow(createdRow!),
          summary: await buildSummaryD1(env.DB, id),
          sessionToken,
        },
        201,
        { 'Set-Cookie': buildSessionCookie(req, sessionToken, Math.floor(SESSION_TTL_MS / 1000)) },
      );
    }

    // 2. Credential login (email/phone + password) for registered shops
    const identifier = body.email?.trim() || body.phone?.trim() || '';
    if (identifier && body.password) {
      const shopRow = await getShopRowByIdentifier(env.DB, identifier);
      if (!shopRow) {
        return json({ error: 'এই ইমেইল বা মোবাইল নম্বরে কোনো দোকান পাওয়া যায়নি।' }, 401);
      }
      if (!shopRow.password_hash || !shopRow.password_salt) {
        return json({ error: 'এই অ্যাকাউন্টে পাসওয়ার্ড সেট করা নেই। ডেমো লগইন ব্যবহার করুন।' }, 401);
      }
      const ok = await verifyPassword(body.password, shopRow.password_hash, shopRow.password_salt);
      if (!ok) {
        return json({ error: 'ইমেইল/মোবাইল অথবা পাসওয়ার্ড সঠিক নয়।' }, 401);
      }
      const sessionToken = await createSession(env, shopRow.id);
      return json(
        {
          shop: mapShopRow(shopRow),
          summary: await buildSummaryD1(env.DB, shopRow.id),
          sessionToken,
        },
        200,
        { 'Set-Cookie': buildSessionCookie(req, sessionToken, Math.floor(SESSION_TTL_MS / 1000)) },
      );
    }

    // 3. One-click demo shop sign-in
    const demoRow = await getShopRowBySlug(env.DB, 'demo-print');
    if (!demoRow) {
      return json({ error: 'ডেমো দোকানটি এখনো সিড করা হয়নি। D1 সিড মাইগ্রেশন চালান।' }, 404);
    }
    const sessionToken = await createSession(env, demoRow.id);
    return json(
      {
        shop: mapShopRow(demoRow),
        summary: await buildSummaryD1(env.DB, demoRow.id),
        sessionToken,
      },
      200,
      { 'Set-Cookie': buildSessionCookie(req, sessionToken, Math.floor(SESSION_TTL_MS / 1000)) },
    );
  }

  if (method === 'POST' && path === '/api/auth/forgot-password') {
    const rl = checkRateLimit(req, 'forgot_pw', 6, 15 * 60_000);
    if (rl) return rl;
    const body = await readJson<{ identifier?: string }>(req);
    const identifier = body.identifier?.trim() ?? '';
    if (!identifier) {
      return json({ error: 'আপনার ইমেইল বা মোবাইল নম্বর দিন।' }, 400);
    }
    const [shopRow, platformSettings] = await Promise.all([
      getShopRowByIdentifier(env.DB, identifier),
      getPlatformPaymentSettings(env),
    ]);
    if (shopRow) {
      await appendAgentLogD1(env.DB, {
        shopId: shopRow.id,
        hostname: 'AUTH',
        level: 'info',
        message: `পাসওয়ার্ড রিসেট অনুরোধ পাওয়া গেছে (${identifier})।`,
      });
    }
    return json({
      ok: true,
      supportWhatsapp: platformSettings.supportWhatsapp,
      message:
        'আপনার রিসেট অনুরোধ নথিভুক্ত হয়েছে। দ্রুত অ্যাকাউন্ট যাচাই ও নতুন পাসওয়ার্ড পেতে নিচের WhatsApp বাটনে আমাদের সাপোর্টে মেসেজ দিন।',
    });
  }

  // === Super Admin Panel Endpoints ===
  if (method === 'POST' && path === '/api/admin/login') {
    const rl = checkRateLimit(req, 'admin_login', 10, 15 * 60_000);
    if (rl) return rl;
    if (!env.ADMIN_SECRET) {
      return json({ error: 'ADMIN_SECRET কনফিগার করা হয়নি।' }, 503);
    }
    const body = await readJson<{ password?: string }>(req);
    const password = body.password?.trim() ?? '';
    if (!password || !timingSafeEqualStr(password, env.ADMIN_SECRET)) {
      return json({ error: 'অ্যাডমিন পাসওয়ার্ড সঠিক নয়।' }, 401);
    }
    const cookieVal = await computeAdminCookieToken(env.ADMIN_SECRET);
    return json({ ok: true }, 200, {
      'Set-Cookie': buildAdminCookie(req, cookieVal, Math.floor(SESSION_TTL_MS / 1000)),
    });
  }

  if (method === 'POST' && path === '/api/admin/logout') {
    return json({ ok: true }, 200, {
      'Set-Cookie': buildAdminCookie(req, '', 0),
    });
  }

  if (method === 'GET' && path === '/api/admin/overview') {
    const adminAuth = await requireAdminAuth(req, env);
    if ('response' in adminAuth) return adminAuth.response;

    const [shopsRes, invRes, prtRes, compRes, ordRes, settings] = await Promise.all([
      env.DB.prepare('SELECT * FROM shops ORDER BY created_at DESC').all<Parameters<typeof mapShopRow>[0]>(),
      env.DB.prepare(
        `SELECT i.*, s.name AS shop_name, s.slug AS shop_slug, s.phone AS shop_phone
         FROM invoices i
         JOIN shops s ON s.id = i.shop_id
         ORDER BY CASE WHEN i.status = 'pending' THEN 0 ELSE 1 END, i.created_at DESC
         LIMIT 150`,
      ).all<
        Parameters<typeof mapInvoiceRow>[0] & {
          shop_name: string;
          shop_slug: string;
          shop_phone: string;
        }
      >(),
      env.DB.prepare('SELECT shop_id, COUNT(*) AS cnt FROM printers WHERE enabled = 1 GROUP BY shop_id').all<{
        shop_id: string;
        cnt: number;
      }>(),
      env.DB.prepare('SELECT shop_id, COUNT(*) AS cnt FROM computers WHERE online = 1 GROUP BY shop_id').all<{
        shop_id: string;
        cnt: number;
      }>(),
      env.DB.prepare('SELECT shop_id, COUNT(*) AS cnt FROM orders GROUP BY shop_id').all<{
        shop_id: string;
        cnt: number;
      }>(),
      getPlatformPaymentSettings(env),
    ]);

    const prtMap = new Map(prtRes.results.map((r) => [r.shop_id, Number(r.cnt)]));
    const compMap = new Map(compRes.results.map((r) => [r.shop_id, Number(r.cnt)]));
    const ordMap = new Map(ordRes.results.map((r) => [r.shop_id, Number(r.cnt)]));

    const shops = shopsRes.results.map((row) => {
      const shop = mapShopRow(row);
      const access = evaluateSubscriptionAccess(shop);
      return {
        id: shop.id,
        slug: shop.slug,
        name: shop.name,
        ownerName: shop.ownerName,
        ownerEmail: shop.ownerEmail,
        phone: shop.phone,
        address: shop.address,
        subscriptionStatus: access.status,
        subscriptionActive: access.active,
        daysRemaining: access.daysRemaining,
        trialEndsAt: shop.trialEndsAt,
        subscriptionEndsAt: shop.subscriptionEndsAt,
        licensedDevices: shop.licensedDevices,
        activePrinters: prtMap.get(shop.id) ?? 0,
        onlineComputers: compMap.get(shop.id) ?? 0,
        totalOrders: ordMap.get(shop.id) ?? 0,
        createdAt: shop.createdAt,
      };
    });

    const invoices = invRes.results.map((row) => ({
      ...mapInvoiceRow(row),
      shopName: row.shop_name,
      shopSlug: row.shop_slug,
      shopPhone: row.shop_phone,
    }));

    const pendingInvoices = invoices.filter((i) => i.status === 'pending');
    const paidInvoices = invoices.filter((i) => i.status === 'paid');

    return json({
      stats: {
        totalShops: shops.length,
        activeShops: shops.filter((s) => s.subscriptionActive).length,
        expiredShops: shops.filter((s) => !s.subscriptionActive).length,
        pendingInvoicesCount: pendingInvoices.length,
        totalRevenue: paidInvoices.reduce((sum, i) => sum + i.totalPayable, 0),
        pendingRevenue: pendingInvoices.reduce((sum, i) => sum + i.totalPayable, 0),
      },
      shops,
      invoices,
      settings,
    });
  }

  if (method === 'PATCH' && path === '/api/admin/settings') {
    const adminAuth = await requireAdminAuth(req, env);
    if ('response' in adminAuth) return adminAuth.response;

    const body = await readJson<{
      bkashNumber?: string;
      bkashType?: string;
      nagadNumber?: string;
      nagadType?: string;
      supportWhatsapp?: string;
      paymentNote?: string;
    }>(req);

    const now = new Date().toISOString();
    const pairs: Array<[string, string]> = [];
    if (typeof body.bkashNumber === 'string') pairs.push(['bkash_number', body.bkashNumber.trim()]);
    if (typeof body.bkashType === 'string') pairs.push(['bkash_type', body.bkashType.trim()]);
    if (typeof body.nagadNumber === 'string') pairs.push(['nagad_number', body.nagadNumber.trim()]);
    if (typeof body.nagadType === 'string') pairs.push(['nagad_type', body.nagadType.trim()]);
    if (typeof body.supportWhatsapp === 'string') pairs.push(['support_whatsapp', body.supportWhatsapp.trim()]);
    if (typeof body.paymentNote === 'string') pairs.push(['payment_note', body.paymentNote.trim()]);

    if (pairs.length > 0) {
      await env.DB.batch(
        pairs.map(([k, v]) =>
          env.DB.prepare(
            'INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
          ).bind(k, v, now),
        ),
      );
    }
    return json({ ok: true, settings: await getPlatformPaymentSettings(env) });
  }

  const adminSubMatch = path.match(/^\/api\/admin\/shops\/([^/]+)\/subscription$/);
  if (method === 'PATCH' && adminSubMatch) {
    const adminAuth = await requireAdminAuth(req, env);
    if ('response' in adminAuth) return adminAuth.response;

    const shopId = adminSubMatch[1];
    const shopRow = await getShopRowById(env.DB, shopId);
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    const shop = mapShopRow(shopRow);

    const body = await readJson<{
      status?: 'active' | 'inactive';
      addMonths?: number;
      licensedDevices?: number;
      subscriptionEndsAt?: string;
    }>(req);

    const nextStatus = body.status === 'inactive' ? 'inactive' : 'active';
    const nextDevices =
      typeof body.licensedDevices === 'number' && Number.isFinite(body.licensedDevices)
        ? Math.max(1, Math.min(200, Math.floor(body.licensedDevices)))
        : shop.licensedDevices;

    let nextEndsAt = shop.subscriptionEndsAt;
    if (typeof body.subscriptionEndsAt === 'string' && !Number.isNaN(Date.parse(body.subscriptionEndsAt))) {
      nextEndsAt = new Date(body.subscriptionEndsAt).toISOString();
    } else if (typeof body.addMonths === 'number' && body.addMonths > 0) {
      const base = Math.max(Date.now(), new Date(shop.subscriptionEndsAt).getTime());
      nextEndsAt = addSubscriptionMonths(base, Math.min(36, Math.floor(body.addMonths)));
    } else if (nextStatus === 'active' && new Date(shop.subscriptionEndsAt).getTime() <= Date.now()) {
      nextEndsAt = addSubscriptionMonths(Date.now(), 1);
    }

    await env.DB.prepare(
      'UPDATE shops SET subscription_status = ?, licensed_devices = ?, subscription_ends_at = ? WHERE id = ?',
    )
      .bind(nextStatus, nextDevices, nextEndsAt, shopId)
      .run();

    await appendAgentLogD1(env.DB, {
      shopId,
      hostname: 'ADMIN',
      level: nextStatus === 'active' ? 'success' : 'info',
      message:
        nextStatus === 'active'
          ? `অ্যাডমিন প্যানেল থেকে সাবস্ক্রিপশন সক্রিয় করা হয়েছে (${nextDevices} ডিভাইস · মেয়াদ ${nextEndsAt.slice(0, 10)})।`
          : 'অ্যাডমিন প্যানেল থেকে সাবস্ক্রিপশন সাময়িকভাবে বন্ধ করা হয়েছে।',
    });

    const updated = await getShopRowById(env.DB, shopId);
    return json({ ok: true, shop: mapShopRow(updated!) });
  }

  const adminResetPwMatch = path.match(/^\/api\/admin\/shops\/([^/]+)\/reset-password$/);
  if (method === 'POST' && adminResetPwMatch) {
    const adminAuth = await requireAdminAuth(req, env);
    if ('response' in adminAuth) return adminAuth.response;

    const shopId = adminResetPwMatch[1];
    const shopRow = await getShopRowById(env.DB, shopId);
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    const body = await readJson<{ newPassword?: string }>(req);
    const newPassword = body.newPassword?.trim() ?? '';
    if (newPassword.length < 6) {
      return json({ error: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' }, 400);
    }
    const hashed = await hashPassword(newPassword);
    await env.DB.batch([
      env.DB.prepare('UPDATE shops SET password_hash = ?, password_salt = ? WHERE id = ?').bind(
        hashed.hash,
        hashed.salt,
        shopId,
      ),
      env.DB.prepare('DELETE FROM sessions WHERE shop_id = ?').bind(shopId),
    ]);
    await appendAgentLogD1(env.DB, {
      shopId,
      hostname: 'ADMIN',
      level: 'info',
      message: 'অ্যাডমিনের মাধ্যমে পাসওয়ার্ড রিসেট সম্পন্ন হয়েছে এবং পুরোনো সেশন বাতিল করা হয়েছে।',
    });
    return json({ ok: true, shopId });
  }

  const adminApproveInvMatch = path.match(/^\/api\/admin\/invoices\/([^/]+)\/approve$/);
  if (method === 'POST' && adminApproveInvMatch) {
    const adminAuth = await requireAdminAuth(req, env);
    if ('response' in adminAuth) return adminAuth.response;

    const invoiceId = adminApproveInvMatch[1];
    const invRow = await env.DB.prepare('SELECT * FROM invoices WHERE id = ? LIMIT 1')
      .bind(invoiceId)
      .first<Parameters<typeof mapInvoiceRow>[0]>();
    if (!invRow) return json({ error: 'ইনভয়েস পাওয়া যায়নি।' }, 404);
    if (invRow.status === 'paid') return json({ error: 'এই ইনভয়েসটি ইতিমধ্যে অনুমোদিত হয়েছে।' }, 409);

    const shopRow = await getShopRowById(env.DB, invRow.shop_id);
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    const shop = mapShopRow(shopRow);

    const newReferral = Math.max(0, shop.referralBalance - Number(invRow.referral_credit_used || 0));
    const currentEnd = Math.max(Date.now(), new Date(shop.subscriptionEndsAt).getTime());
    const newEnd = addSubscriptionMonths(currentEnd, invRow.months as 1 | 3 | 6 | 12);

    await env.DB.batch([
      env.DB.prepare("UPDATE invoices SET status = 'paid' WHERE id = ?").bind(invoiceId),
      env.DB.prepare(
        'UPDATE shops SET subscription_status = ?, licensed_devices = ?, referral_balance = ?, subscription_ends_at = ? WHERE id = ?',
      ).bind('active', invRow.device_count, newReferral, newEnd, shop.id),
    ]);

    await appendAgentLogD1(env.DB, {
      shopId: shop.id,
      hostname: 'BILLING',
      level: 'success',
      message: `পেমেন্ট অনুমোদিত (${invRow.device_count}টি ডিভাইস · ${invRow.months} মাস · TrxID ${invRow.trx_id}) — সাবস্ক্রিপশন সক্রিয়।`,
    });

    const updatedShop = await getShopRowById(env.DB, shop.id);
    return json({
      ok: true,
      invoice: { ...mapInvoiceRow(invRow), status: 'paid' as const },
      shop: mapShopRow(updatedShop!),
    });
  }

  const adminRejectInvMatch = path.match(/^\/api\/admin\/invoices\/([^/]+)\/reject$/);
  if (method === 'POST' && adminRejectInvMatch) {
    const adminAuth = await requireAdminAuth(req, env);
    if ('response' in adminAuth) return adminAuth.response;

    const invoiceId = adminRejectInvMatch[1];
    const invRow = await env.DB.prepare('SELECT * FROM invoices WHERE id = ? LIMIT 1')
      .bind(invoiceId)
      .first<Parameters<typeof mapInvoiceRow>[0]>();
    if (!invRow) return json({ error: 'ইনভয়েস পাওয়া যায়নি।' }, 404);
    if (invRow.status !== 'pending') {
      return json({ error: 'কেবল যাচাইাধীন (pending) ইনভয়েস বাতিল করা যাবে।' }, 409);
    }

    await env.DB.prepare("DELETE FROM invoices WHERE id = ? AND status = 'pending'").bind(invoiceId).run();
    await appendAgentLogD1(env.DB, {
      shopId: invRow.shop_id,
      hostname: 'BILLING',
      level: 'error',
      message: `পেমেন্ট রিকোয়েস্ট বাতিল করা হয়েছে (TrxID ${invRow.trx_id} যাচাই হয়নি)।`,
    });
    return json({ ok: true, deletedId: invoiceId });
  }

  if (method === 'POST' && path === '/api/auth/logout') {
    const token = extractSessionToken(req);
    if (token) {
      const hash = await sha256Hex(token);
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
    }
    return json({ ok: true }, 200, { 'Set-Cookie': buildSessionCookie(req, '', 0) });
  }

  if (method === 'GET' && path === '/api/auth/me') {
    const shopId = await getSessionShopId(req, env);
    if (!shopId) return json({ authenticated: false }, 401);
    const shopRow = await getShopRowById(env.DB, shopId);
    if (!shopRow) return json({ authenticated: false }, 401);
    return json({
      authenticated: true,
      shop: mapShopRow(shopRow),
      summary: await buildSummaryD1(env.DB, shopId),
    });
  }

  // === Public Customer Portal Endpoints ===
  const publicShopMatch = path.match(/^\/api\/shops\/([^/]+)$/);
  if (method === 'GET' && publicShopMatch) {
    const slug = decodeURIComponent(publicShopMatch[1]);
    const shopRow = await getShopRowBySlug(env.DB, slug);
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    const shop = mapShopRow(shopRow);
    const [computers, orders] = await Promise.all([
      getComputersForShop(env.DB, shop.id),
      getOrdersForShop(env.DB, shop.id),
    ]);
    const activeOrders = orders.filter((o) => o.status === 'pending' || o.status === 'printing');
    return json({
      shop: {
        id: shop.id,
        slug: shop.slug,
        name: shop.name,
        address: shop.address,
        phone: shop.phone,
        pricing: shop.pricing,
        cashEnabled: shop.cashEnabled,
        bkashEnabled: shop.bkashEnabled,
        bkashMerchantNumber: shop.bkashMerchantNumber,
      },
      capabilities: {
        supportsColor: computers.some((c) => c.online && c.printers.some((p) => p.enabled && p.supportsColor)),
        supportsA3: computers.some((c) => c.online && c.printers.some((p) => p.enabled && p.paperSizes.includes('A3'))),
        supportsDuplex: computers.some((c) => c.online && c.printers.some((p) => p.enabled && p.supportsDuplex)),
        availablePaperSizes: Array.from(
          new Set(
            computers
              .filter((c) => c.online)
              .flatMap((c) => c.printers.filter((p) => p.enabled).flatMap((p) => p.paperSizes)),
          ),
        ),
      },
      acceptingOrders: evaluateSubscriptionAccess(shop).active,
      activeQueueCount: activeOrders.length,
    });
  }

  const orderGetMatch = path.match(/^\/api\/orders\/([^/]+)$/);
  if (method === 'GET' && orderGetMatch) {
    const orderRow = await getOrderRowById(env.DB, decodeURIComponent(orderGetMatch[1]));
    if (!orderRow) return json({ error: 'অর্ডার পাওয়া যায়নি।' }, 404);
    const order = mapOrderRow(orderRow);
    const [shopRow, shopOrders] = await Promise.all([
      getShopRowById(env.DB, order.shopId),
      getOrdersForShop(env.DB, order.shopId),
    ]);
    return json({
      order,
      shopName: shopRow?.name ?? 'ওজিল প্রিন্টিং দোকান',
      shopPhone: shopRow?.phone ?? '',
      shopAddress: shopRow?.address ?? '',
      queueAhead: getQueueAheadCount(order, shopOrders),
    });
  }

  const createOrderMatch = path.match(/^\/api\/shops\/([^/]+)\/orders$/);
  if (method === 'POST' && createOrderMatch) {
    const rl = checkRateLimit(req, 'create_order', 30, 10 * 60_000);
    if (rl) return rl;
    const slug = decodeURIComponent(createOrderMatch[1]);
    const shopRow = await getShopRowBySlug(env.DB, slug);
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    const shop = mapShopRow(shopRow);

    const subAccess = evaluateSubscriptionAccess(shop);
    if (!subAccess.active) {
      return json(
        {
          error: 'এই দোকানটির সাবস্ক্রিপশন বর্তমানে বন্ধ বা মেয়াদোত্তীর্ণ। অনুগ্রহ করে দোকানদারের সাথে যোগাযোগ করুন।',
          code: 'SUBSCRIPTION_REQUIRED',
        },
        402,
      );
    }

    const body = await readJson<{
      customerName?: string;
      customerPhone?: string;
      fileName?: string;
      fileSizeBytes?: number;
      fileMimeType?: string;
      fileDataUrl?: string;
      totalPdfPages?: number;
      pageRange?: string;
      copies?: number;
      colorMode?: ColorMode;
      paperSize?: PaperSize;
      printSide?: PrintSide;
      paymentMethod?: PaymentMethod;
      bkashTrxId?: string;
    }>(req);

    const customerName = body.customerName?.trim() ?? '';
    const customerPhone = body.customerPhone?.trim() ?? '';
    const fileName = body.fileName?.trim() ?? '';
    if (!fileName) return json({ error: 'অনুগ্রহ করে একটি PDF বা ছবি ফাইল নির্বাচন করুন।' }, 400);
    if (!customerName || customerName.length < 2) return json({ error: 'আপনার নাম লিখুন।' }, 400);
    if (!validateBdPhone(customerPhone)) {
      return json({ error: 'সঠিক মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।' }, 400);
    }

    const paymentMethod: PaymentMethod = body.paymentMethod === 'bkash' ? 'bkash' : 'cash';
    if (paymentMethod === 'bkash' && !shop.bkashEnabled) {
      return json({ error: 'এই দোকানে বর্তমানে বিকাশ পেমেন্ট বন্ধ আছে।' }, 400);
    }
    if (paymentMethod === 'cash' && !shop.cashEnabled) {
      return json({ error: 'এই দোকানে বর্তমানে ক্যাশ পেমেন্ট বন্ধ আছে।' }, 400);
    }

    let detectedPages = Math.max(1, Math.min(500, Math.floor(Number(body.totalPdfPages) || 1)));
    if (body.fileDataUrl && (body.fileMimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf'))) {
      try {
        const rawBytes = base64ToBytes(body.fileDataUrl);
        const scanned = countPdfPagesFromBuffer(bytesToLatin1(rawBytes));
        if (scanned > 1) detectedPages = scanned;
      } catch {
        // Keep provided page count
      }
    }

    const rangeCheck = parsePageRange(body.pageRange ?? 'all', detectedPages);
    if (!rangeCheck.valid) return json({ error: rangeCheck.error ?? 'অবৈধ পৃষ্ঠা রেঞ্জ।' }, 400);

    const colorMode: ColorMode = body.colorMode === 'color' ? 'color' : 'bw';
    const paperSize: PaperSize = normalizePaperSize(body.paperSize);
    const printSide: PrintSide = body.printSide === 'duplex' ? 'duplex' : 'single';
    const copies = Math.max(1, Math.min(100, Math.floor(Number(body.copies) || 1)));

    const priceResult = calculateOrderPrice({
      selectedPagesCount: rangeCheck.pages.length,
      copies,
      colorMode,
      paperSize,
      printSide,
      pricing: shop.pricing,
    });

    const [shopComputers, shopOrders] = await Promise.all([
      getComputersForShop(env.DB, shop.id),
      getOrdersForShop(env.DB, shop.id),
    ]);
    const route = selectOptimalPrinter({ colorMode, paperSize, printSide }, shopComputers, shopOrders);

    // Atomic token number increment in D1
    const updatedShop = await env.DB.prepare(
      'UPDATE shops SET next_token_number = next_token_number + 1 WHERE id = ? RETURNING next_token_number',
    )
      .bind(shop.id)
      .first<{ next_token_number: number }>();
    const tokenNumber = (updatedShop?.next_token_number ?? shop.nextTokenNumber + 1) - 1;

    const orderId = `ord-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 86_400_000).toISOString();
    const mimeType = body.fileMimeType || 'application/pdf';
    let fileSizeBytes = Math.max(1, Math.floor(Number(body.fileSizeBytes) || 128_000));
    let fileSha256: string | null = null;
    let fileAvailable = 0;
    let storageBackend: 'r2' | 'd1' | null = null;

    if (body.fileDataUrl) {
      try {
        const stored = await storeEphemeralFileEdge(env, orderId, body.fileDataUrl, mimeType, fileName, expiresAt);
        if (stored) {
          fileSha256 = stored.sha256;
          fileAvailable = 1;
          storageBackend = stored.backend;
          fileSizeBytes = stored.sizeBytes;
        }
      } catch (err) {
        return json({ error: err instanceof Error ? err.message : 'ফাইল সংরক্ষণ করা যায়নি।' }, 413);
      }
    }

    const isDemoShop = shop.slug === 'demo-print';
    const rawBkashTrx = body.bkashTrxId?.trim() ?? '';
    if (paymentMethod === 'bkash' && !isDemoShop && rawBkashTrx.length < 4) {
      return json(
        { error: 'বিকাশ পেমেন্টের জন্য TrxID অথবা যে নম্বর থেকে টাকা পাঠিয়েছেন তার শেষ ৪ ডিজিট দিন।' },
        400,
      );
    }

    const tempOrder: PrintOrder = {
      id: orderId,
      shopId: shop.id,
      tokenNumber,
      customerName,
      customerPhone,
      fileName,
      fileSizeBytes,
      fileMimeType: mimeType,
      fileSha256: fileSha256 ?? undefined,
      fileAvailable: Boolean(fileAvailable),
      totalPdfPages: detectedPages,
      pageRange: body.pageRange?.trim() || 'সব',
      selectedPagesCount: rangeCheck.pages.length,
      copies,
      colorMode,
      paperSize,
      printSide,
      totalSheets: priceResult.totalSheets,
      unitPrice: priceResult.unitPrice,
      totalPrice: priceResult.totalPrice,
      paymentMethod,
      paymentStatus: paymentMethod === 'bkash' && isDemoShop ? 'paid' : 'unpaid',
      bkashTrxId:
        paymentMethod === 'bkash'
          ? rawBkashTrx || (isDemoShop ? `BK${randomHexToken(4).toUpperCase()}` : undefined)
          : undefined,
      status: 'pending',
      assignedComputerId: route?.computerId,
      assignedPrinterId: route?.printerId,
      assignedPrinterName: route?.printerName,
      fileDeleted: false,
      createdAt: now,
      expiresAt,
    };
    tempOrder.printCommand = buildOrderPrintCommand(tempOrder);

    await env.DB.prepare(
      `INSERT INTO orders (
        id, shop_id, token_number, customer_name, customer_phone,
        file_name, file_size_bytes, file_mime_type, file_sha256, file_available, storage_backend,
        total_pdf_pages, page_range, selected_pages_count, copies,
        color_mode, paper_size, print_side, total_sheets, unit_price, total_price,
        payment_method, payment_status, bkash_trx_id, status,
        assigned_computer_id, assigned_printer_id, assigned_printer_name, print_command,
        file_deleted, created_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
      .bind(
        tempOrder.id,
        tempOrder.shopId,
        tempOrder.tokenNumber,
        tempOrder.customerName,
        tempOrder.customerPhone,
        tempOrder.fileName,
        tempOrder.fileSizeBytes,
        tempOrder.fileMimeType,
        fileSha256,
        fileAvailable,
        storageBackend,
        tempOrder.totalPdfPages,
        tempOrder.pageRange,
        tempOrder.selectedPagesCount,
        tempOrder.copies,
        tempOrder.colorMode,
        tempOrder.paperSize,
        tempOrder.printSide,
        tempOrder.totalSheets,
        tempOrder.unitPrice,
        tempOrder.totalPrice,
        tempOrder.paymentMethod,
        tempOrder.paymentStatus,
        tempOrder.bkashTrxId ?? null,
        tempOrder.status,
        tempOrder.assignedComputerId ?? null,
        tempOrder.assignedPrinterId ?? null,
        tempOrder.assignedPrinterName ?? null,
        tempOrder.printCommand ?? null,
        tempOrder.createdAt,
        tempOrder.expiresAt,
      )
      .run();

    await appendAgentLogD1(env.DB, {
      shopId: shop.id,
      computerId: route?.computerId,
      hostname: shopComputers.find((c) => c.id === route?.computerId)?.hostname || 'SYSTEM',
      level: 'info',
      message: `নতুন অর্ডার #${tokenNumber} (${fileName})${fileSha256 ? ' · SHA-256 সংরক্ষিত' : ''} কিউতে যুক্ত হয়েছে।`,
    });

    const isUnverifiedBkash = tempOrder.paymentMethod === 'bkash' && tempOrder.paymentStatus !== 'paid';
    if (shop.autoPrint && !isUnverifiedBkash) {
      await dispatchOrderPrint(env, tempOrder.id);
    }

    const latestOrders = await getOrdersForShop(env.DB, shop.id);
    const savedRow = await getOrderRowById(env.DB, tempOrder.id);
    const finalOrder = savedRow ? mapOrderRow(savedRow) : tempOrder;
    return json(
      {
        order: finalOrder,
        queueAhead: getQueueAheadCount(finalOrder, latestOrders),
        routeReason: route?.reason ?? null,
      },
      201,
    );
  }

  // === Protected Shop Dashboard Endpoints (requires Bearer session matching shopId) ===
  if (method === 'GET' && path === '/api/shop') {
    const requestedShopId = url.searchParams.get('shopId') || undefined;
    const requestedSlug = url.searchParams.get('slug') || undefined;
    const sessionShopId = await getSessionShopId(req, env);
    let shopRow = null;
    if (requestedShopId) {
      const auth = await requireShopAuth(req, env, requestedShopId);
      if ('response' in auth) return auth.response;
      shopRow = await getShopRowById(env.DB, requestedShopId);
    } else if (sessionShopId) {
      shopRow = await getShopRowById(env.DB, sessionShopId);
    } else if (requestedSlug === 'demo-print') {
      shopRow = await getShopRowBySlug(env.DB, 'demo-print');
    } else {
      return json({ error: 'অনুগ্রহ করে আগে লগইন করুন।' }, 401);
    }
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    return json({ shop: mapShopRow(shopRow), summary: await buildSummaryD1(env.DB, shopRow.id) });
  }

  const settingsMatch = path.match(/^\/api\/shop\/([^/]+)\/settings$/);
  if (method === 'PATCH' && settingsMatch) {
    const shopId = settingsMatch[1];
    const auth = await requireShopAuth(req, env, shopId);
    if ('response' in auth) return auth.response;

    const shopRow = await getShopRowById(env.DB, shopId);
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    const shop = mapShopRow(shopRow);
    const body = await readJson<
      Partial<Shop> & {
        bkashAppKey?: string;
        bkashAppSecret?: string;
        bkashUsername?: string;
        bkashPassword?: string;
        clearBkashCredentials?: boolean;
      }
    >(req);

    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : shop.name;
    const address = typeof body.address === 'string' && body.address.trim() ? body.address.trim() : shop.address;
    const phone = typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : shop.phone;
    const autoPrint = typeof body.autoPrint === 'boolean' ? body.autoPrint : shop.autoPrint;
    const soundAlert = typeof body.soundAlert === 'boolean' ? body.soundAlert : shop.soundAlert;
    const cashEnabled = typeof body.cashEnabled === 'boolean' ? body.cashEnabled : shop.cashEnabled;
    const bkashEnabled = typeof body.bkashEnabled === 'boolean' ? body.bkashEnabled : shop.bkashEnabled;
    const bkashMerchantNumber =
      typeof body.bkashMerchantNumber === 'string' ? body.bkashMerchantNumber.trim() : shop.bkashMerchantNumber;
    const bkashSandbox = typeof body.bkashSandbox === 'boolean' ? body.bkashSandbox : shop.bkashSandbox !== false;

    // Plaintext bKash API credentials are disabled until encrypted merchant checkout is enabled;
    // only allow clearing any legacy stored keys.
    const clearCreds = Boolean(body.clearBkashCredentials);
    const nextAppKey = clearCreds ? null : (shopRow.bkash_app_key ?? null);
    const nextAppSecret = clearCreds ? null : (shopRow.bkash_app_secret ?? null);
    const nextUsername = clearCreds ? null : (shopRow.bkash_username ?? null);
    const nextPassword = clearCreds ? null : (shopRow.bkash_password ?? null);
    const bkashConfigured = Boolean(nextAppKey && nextAppSecret);

    const sanitizeMultipliers = (
      raw?: Partial<Record<PaperSize, number>>,
      prev?: Partial<Record<PaperSize, number>>,
    ): Partial<Record<PaperSize, number>> | undefined => {
      if (!raw && !prev) return undefined;
      const merged: Partial<Record<PaperSize, number>> = { ...(prev ?? {}) };
      if (raw && typeof raw === 'object') {
        for (const size of ALL_PAPER_SIZES) {
          const val = Number(raw[size]);
          if (Number.isFinite(val) && val >= 0.25 && val <= 10) {
            merged[size] = Number(val.toFixed(2));
          }
        }
      }
      return Object.keys(merged).length > 0 ? merged : undefined;
    };

    const pricing = body.pricing
      ? {
          bwA4Single: Math.max(0.5, Number(body.pricing.bwA4Single) || shop.pricing.bwA4Single),
          bwA4Duplex: Math.max(1, Number(body.pricing.bwA4Duplex) || shop.pricing.bwA4Duplex),
          colorA4Single: Math.max(1, Number(body.pricing.colorA4Single) || shop.pricing.colorA4Single),
          colorA4Duplex: Math.max(2, Number(body.pricing.colorA4Duplex) || shop.pricing.colorA4Duplex),
          legalMultiplier: Math.max(0.5, Number(body.pricing.legalMultiplier) || shop.pricing.legalMultiplier),
          a3Multiplier: Math.max(0.5, Number(body.pricing.a3Multiplier) || shop.pricing.a3Multiplier),
          paperMultipliers: sanitizeMultipliers(body.pricing.paperMultipliers, shop.pricing.paperMultipliers),
          enabledPaperSizes: Array.isArray(body.pricing.enabledPaperSizes)
            ? normalizePaperSizes(body.pricing.enabledPaperSizes, ['A4'])
            : shop.pricing.enabledPaperSizes,
        }
      : shop.pricing;

    await env.DB.prepare(
      `UPDATE shops SET
        name = ?, address = ?, phone = ?, auto_print = ?, sound_alert = ?,
        cash_enabled = ?, bkash_enabled = ?, bkash_merchant_number = ?,
        bkash_app_key_configured = ?, bkash_app_key = ?, bkash_app_secret = ?,
        bkash_username = ?, bkash_password = ?, bkash_sandbox = ?, pricing_json = ?
       WHERE id = ?`,
    )
      .bind(
        name,
        address,
        phone,
        autoPrint ? 1 : 0,
        soundAlert ? 1 : 0,
        cashEnabled ? 1 : 0,
        bkashEnabled ? 1 : 0,
        bkashMerchantNumber,
        bkashConfigured ? 1 : 0,
        nextAppKey,
        nextAppSecret,
        nextUsername,
        nextPassword,
        bkashSandbox ? 1 : 0,
        JSON.stringify(pricing),
        shopId,
      )
      .run();

    const updated = await getShopRowById(env.DB, shopId);
    return json({ shop: mapShopRow(updated!), summary: await buildSummaryD1(env.DB, shopId) });
  }

  const ordersListMatch = path.match(/^\/api\/shop\/([^/]+)\/orders$/);
  if (method === 'GET' && ordersListMatch) {
    const shopId = ordersListMatch[1];
    const auth = await requireShopAuth(req, env, shopId);
    if ('response' in auth) return auth.response;
    const statusFilter = url.searchParams.get('status') || undefined;
    const [orders, summary] = await Promise.all([
      getOrdersForShop(env.DB, shopId, statusFilter),
      buildSummaryD1(env.DB, shopId),
    ]);
    return json({ orders, summary });
  }

  if (method === 'POST' && path === '/api/orders/print-batch') {
    const sessionShopId = await getSessionShopId(req, env);
    if (!sessionShopId) return json({ error: 'অনুগ্রহ করে আগে ড্যাশবোর্ডে লগইন করুন।' }, 401);

    const { orderIds, computerId, printerId } = await readJson<{
      orderIds?: string[];
      computerId?: string;
      printerId?: string;
    }>(req);
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return json({ error: 'কমপক্ষে একটি অর্ডার নির্বাচন করুন।' }, 400);
    }

    const shopRow = await getShopRowById(env.DB, sessionShopId);
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    const access = evaluateSubscriptionAccess(mapShopRow(shopRow));
    if (!access.active) {
      return json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' }, 402);
    }

    const startedIds: string[] = [];
    let lastError: string | undefined;
    for (const id of orderIds) {
      const row = await getOrderRowById(env.DB, id);
      if (row && row.shop_id === sessionShopId && (row.status === 'pending' || row.status === 'failed')) {
        const res = await dispatchOrderPrint(env, row.id, { computerId, printerId });
        if (res.ok) startedIds.push(row.id);
        else if (res.error) lastError = res.error;
      }
    }
    if (startedIds.length === 0 && lastError) {
      return json({ error: lastError, startedCount: 0, startedIds: [] }, 409);
    }
    return json({ startedCount: startedIds.length, startedIds });
  }

  const orderActionMatch = path.match(/^\/api\/orders\/([^/]+)\/(mark-paid|retry|fail|cancel)$/);
  if (method === 'POST' && orderActionMatch) {
    const orderId = orderActionMatch[1];
    const action = orderActionMatch[2];
    const orderRow = await getOrderRowById(env.DB, orderId);
    if (!orderRow) return json({ error: 'অর্ডার পাওয়া যায়নি।' }, 404);
    const auth = await requireShopAuth(req, env, orderRow.shop_id);
    if ('response' in auth) return auth.response;

    if (action === 'mark-paid') {
      await env.DB.prepare('UPDATE orders SET payment_status = ? WHERE id = ?').bind('paid', orderId).run();
      if (orderRow.status === 'pending' && orderRow.payment_method === 'bkash') {
        const shopRow = await getShopRowById(env.DB, orderRow.shop_id);
        if (shopRow && shopRow.auto_print === 1) {
          await dispatchOrderPrint(env, orderId);
        }
      }
    } else if (action === 'retry') {
      const body = await readJson<{ computerId?: string; printerId?: string }>(req);
      const shopRow = await getShopRowById(env.DB, orderRow.shop_id);
      const access = shopRow ? evaluateSubscriptionAccess(mapShopRow(shopRow)) : { active: false, reason: 'অ্যাক্সেস নেই।' };
      if (!access.active) return json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' }, 402);
      const result = await dispatchOrderPrint(env, orderId, {
        computerId: body.computerId,
        printerId: body.printerId,
        allowReassignPrinting: true,
      });
      if (!result.ok) {
        return json({ error: result.error || 'পুনরায় প্রিন্ট শুরু করা যায়নি।' }, 409);
      }
      return json({ ok: true, printerName: result.printerName });
    } else if (action === 'fail') {
      await env.DB.prepare('UPDATE orders SET status = ?, error_message = ? WHERE id = ?')
        .bind('failed', 'কাগজ আটকে গেছে বা প্রিন্টার সাড়া দেয়নি।', orderId)
        .run();
    } else if (action === 'cancel') {
      await wipeEphemeralFileEdge(env, orderId);
      await env.DB.prepare(
        'UPDATE orders SET status = ?, file_available = 0, file_deleted = 1, file_deleted_at = ?, storage_backend = NULL WHERE id = ?',
      )
        .bind('cancelled', new Date().toISOString(), orderId)
        .run();
    }

    const updated = await getOrderRowById(env.DB, orderId);
    return json({ order: mapOrderRow(updated!), summary: await buildSummaryD1(env.DB, orderRow.shop_id) });
  }

  // === Devices & Pairing ===
  const devicesMatch = path.match(/^\/api\/shop\/([^/]+)\/devices$/);
  if (method === 'GET' && devicesMatch) {
    const shopId = devicesMatch[1];
    const auth = await requireShopAuth(req, env, shopId);
    if ('response' in auth) return auth.response;

    const [shopRow, computers, activePairingCode, logsRes, summary] = await Promise.all([
      getShopRowById(env.DB, shopId),
      getComputersForShop(env.DB, shopId),
      getActivePairingCode(env.DB, shopId),
      env.DB.prepare('SELECT * FROM agent_logs WHERE shop_id = ? ORDER BY created_at DESC LIMIT 25')
        .bind(shopId)
        .all<Parameters<typeof mapLogRow>[0]>(),
      buildSummaryD1(env.DB, shopId),
    ]);

    return json({
      computers,
      licensedDevices: shopRow?.licensed_devices ?? 1,
      activePairingCode,
      agentLogs: logsRes.results.map(mapLogRow),
      summary,
    });
  }

  const pairingMatch = path.match(/^\/api\/shop\/([^/]+)\/pairing-code$/);
  if (method === 'POST' && pairingMatch) {
    const shopId = pairingMatch[1];
    const auth = await requireShopAuth(req, env, shopId);
    if ('response' in auth) return auth.response;

    const shopRow = await getShopRowById(env.DB, shopId);
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    const access = evaluateSubscriptionAccess(mapShopRow(shopRow));
    if (!access.active) {
      await appendAgentLogD1(env.DB, {
        shopId,
        hostname: 'LICENSE-GATE',
        level: 'error',
        message: 'সক্রিয় সাবস্ক্রিপশন না থাকায় পেয়ারিং কোড তৈরি ব্লক করা হয়েছে (HTTP 402)।',
      });
      return json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' }, 402);
    }

    const code = generatePairingCode(6);
    const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM pairing_codes WHERE shop_id = ? AND used = 0').bind(shopId),
      env.DB.prepare('INSERT INTO pairing_codes (code, shop_id, expires_at, used) VALUES (?, ?, ?, 0)').bind(
        code,
        shopId,
        expiresAt,
      ),
    ]);
    await appendAgentLogD1(env.DB, {
      shopId,
      hostname: 'DASHBOARD',
      level: 'info',
      message: `নতুন ১৫ মিনিটের পেয়ারিং কোড তৈরি হয়েছে (${code})।`,
    });
    return json({ pairingCode: { code, shopId, expiresAt, used: false } }, 201);
  }

  const togglePrinterMatch = path.match(/^\/api\/shop\/([^/]+)\/computers\/([^/]+)\/printers\/([^/]+)$/);
  if (method === 'PATCH' && togglePrinterMatch) {
    const [, shopId, computerId, printerId] = togglePrinterMatch;
    const auth = await requireShopAuth(req, env, shopId);
    if ('response' in auth) return auth.response;

    const shopRow = await getShopRowById(env.DB, shopId);
    const prtRow = await env.DB.prepare(
      'SELECT * FROM printers WHERE id = ? AND computer_id = ? AND shop_id = ? LIMIT 1',
    )
      .bind(printerId, computerId, shopId)
      .first<{
        id: string;
        enabled: number;
        status: 'ready' | 'busy' | 'offline' | 'paper_jam';
        paper_sizes_json: string;
      }>();
    if (!shopRow || !prtRow) return json({ error: 'প্রিন্টার পাওয়া যায়নি।' }, 404);

    const body = await readJson<{
      enabled?: boolean;
      status?: 'ready' | 'busy' | 'offline' | 'paper_jam';
      paperSizes?: PaperSize[];
    }>(req);
    let enabled = Boolean(prtRow.enabled);
    let status = prtRow.status;
    let paperSizesJson = prtRow.paper_sizes_json || '["A4"]';

    if (typeof body.enabled === 'boolean') {
      if (body.enabled && !enabled) {
        const shopModel = mapShopRow(shopRow);
        const access = evaluateSubscriptionAccess(shopModel);
        if (!access.active) return json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' }, 402);
        const inTrial = await isShopInActiveTrial(env.DB, shopModel);
        const countRes = await env.DB.prepare(
          'SELECT COUNT(*) AS cnt FROM printers WHERE shop_id = ? AND enabled = 1',
        )
          .bind(shopId)
          .first<{ cnt: number }>();
        const activeCount = Number(countRes?.cnt ?? 0);
        const maxAllowed = inTrial ? 200 : shopRow.licensed_devices;
        if (activeCount >= maxAllowed) {
          return json(
            {
              error: `আপনার প্ল্যানে সর্বোচ্চ ${maxAllowed}টি প্রিন্টার চালু করা যাবে। আরও প্রিন্টার চালু করতে বিল ও পেমেন্ট পেজ থেকে ডিভাইস লাইসেন্স বাড়ান।`,
              code: 'DEVICE_LIMIT_REACHED',
            },
            402,
          );
        }
      }
      enabled = body.enabled;
      status = enabled ? 'ready' : 'offline';
    }
    if (body.status) status = body.status;
    if (Array.isArray(body.paperSizes)) {
      paperSizesJson = JSON.stringify(normalizePaperSizes(body.paperSizes, ['A4']));
    }

    await env.DB.prepare('UPDATE printers SET enabled = ?, status = ?, paper_sizes_json = ? WHERE id = ?')
      .bind(enabled ? 1 : 0, status, paperSizesJson, printerId)
      .run();

    const computers = await getComputersForShop(env.DB, shopId);
    const printer = computers.find((c) => c.id === computerId)?.printers.find((p) => p.id === printerId);
    return json({ printer, summary: await buildSummaryD1(env.DB, shopId) });
  }

  const deleteCompMatch = path.match(/^\/api\/shop\/([^/]+)\/computers\/([^/]+)$/);
  if (method === 'DELETE' && deleteCompMatch) {
    const [, shopId, computerId] = deleteCompMatch;
    const auth = await requireShopAuth(req, env, shopId);
    if ('response' in auth) return auth.response;
    await env.DB.prepare('DELETE FROM computers WHERE id = ? AND shop_id = ?').bind(computerId, shopId).run();
    return json({ ok: true });
  }

  // === Windows Print Agent Authenticated Endpoints ===
  if (method === 'POST' && path === '/api/agent/pair') {
    const body = await readJson<{
      code?: string;
      hostname?: string;
      osVersion?: string;
      agentVersion?: string;
      isDemo?: boolean;
      printers?: WindowsPrinterRaw[];
    }>(req);

    const normalizedCode = body.code?.trim().toUpperCase() ?? '';
    const pairing = await env.DB.prepare(
      'SELECT code, shop_id, expires_at, used FROM pairing_codes WHERE code = ? AND used = 0 LIMIT 1',
    )
      .bind(normalizedCode)
      .first<{ code: string; shop_id: string; expires_at: string; used: number }>();
    if (!pairing || isPairingCodeExpired(pairing.expires_at)) {
      return json({ error: 'পেয়ারিং কোডটি ভুল অথবা ১৫ মিনিটের মেয়াদ শেষ হয়ে গেছে।' }, 400);
    }

    const shopRow = await getShopRowById(env.DB, pairing.shop_id);
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    const access = evaluateSubscriptionAccess(mapShopRow(shopRow));
    if (!access.active) {
      await appendAgentLogD1(env.DB, {
        shopId: shopRow.id,
        hostname: body.hostname?.trim() || 'UNLICENSED-PC',
        level: 'error',
        message: 'সক্রিয় সাবস্ক্রিপশন না থাকায় Windows এজেন্ট পেয়ারিং বাতিল করা হয়েছে (HTTP 402)।',
      });
      return json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' }, 402);
    }

    const hostname = body.hostname?.trim() || `SHOP-PC-${Math.floor(10 + Math.random() * 89)}`;
    const discovered = Array.isArray(body.printers) ? normalizeDiscoveredPrinters(body.printers) : [];
    const inTrial = await isShopInActiveTrial(env.DB, mapShopRow(shopRow));
    const activeCountRes = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM printers WHERE shop_id = ? AND enabled = 1',
    )
      .bind(shopRow.id)
      .first<{ cnt: number }>();
    const canAutoEnableFirst = inTrial || Number(activeCountRes?.cnt ?? 0) < shopRow.licensed_devices;

    const printers =
      discovered.length > 0
        ? discovered.map((p, idx) => ({
            id: `prt-${crypto.randomUUID().slice(0, 6)}`,
            ...p,
            enabled: idx === 0 && canAutoEnableFirst,
            totalPrintedJobs: 0,
          }))
        : [
            {
              id: `prt-${crypto.randomUUID().slice(0, 6)}`,
              name: 'HP LaserJet Pro M404dn',
              model: 'HP LaserJet Pro M404dn',
              connection: 'USB' as const,
              supportsColor: false,
              supportsDuplex: true,
              paperSizes: ['A4' as const, 'Legal' as const],
              enabled: false,
              status: 'ready' as const,
              totalPrintedJobs: 0,
            },
          ];

    const computerId = `pc-${crypto.randomUUID().slice(0, 8)}`;
    const rawAgentToken = randomHexToken(24);
    const agentTokenHash = await sha256Hex(rawAgentToken);
    const isDemo = Boolean(body.isDemo);
    const now = new Date().toISOString();

    const statements = [
      env.DB.prepare('UPDATE pairing_codes SET used = 1 WHERE code = ?').bind(pairing.code),
      env.DB.prepare(
        `INSERT INTO computers (
          id, shop_id, hostname, os_version, agent_version, is_demo,
          agent_token_hash, online, last_heartbeat_at, paired_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).bind(
        computerId,
        shopRow.id,
        hostname,
        body.osVersion?.trim() || 'Windows 10 Pro (64-bit)',
        body.agentVersion?.trim() || '1.0.0',
        isDemo ? 1 : 0,
        agentTokenHash,
        now,
        now,
      ),
      ...printers.map((p) =>
        env.DB.prepare(
          `INSERT INTO printers (
            id, computer_id, shop_id, name, model, connection,
            supports_color, supports_duplex, paper_sizes_json, enabled, status, total_printed_jobs
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        ).bind(
          p.id,
          computerId,
          shopRow.id,
          p.name,
          p.model,
          p.connection,
          p.supportsColor ? 1 : 0,
          p.supportsDuplex ? 1 : 0,
          JSON.stringify(p.paperSizes),
          p.enabled ? 1 : 0,
          p.status,
        ),
      ),
    ];
    await env.DB.batch(statements);

    await appendAgentLogD1(env.DB, {
      shopId: shopRow.id,
      computerId,
      hostname,
      level: 'success',
      message: isDemo
        ? `ডেমো টেস্ট কম্পিউটার যুক্ত হয়েছে (${printers.length}টি প্রিন্টার)।`
        : `আসল Print Agent পেয়ার হয়েছে — ${printers.length}টি প্রিন্টার শনাক্ত।`,
    });

    const computer: AgentComputer = {
      id: computerId,
      shopId: shopRow.id,
      hostname,
      osVersion: body.osVersion?.trim() || 'Windows 10 Pro (64-bit)',
      agentVersion: body.agentVersion?.trim() || '1.0.0',
      isDemo,
      online: true,
      lastHeartbeatAt: now,
      pairedAt: now,
      printers,
    };
    return json({ computer, agentToken: rawAgentToken }, 201);
  }

  if (method === 'POST' && path === '/api/agent/heartbeat') {
    const body = await readJson<{ computerId?: string; agentVersion?: string; printers?: WindowsPrinterRaw[] }>(req);
    const auth = await authenticateAgent(req, env, body.computerId);
    if ('response' in auth) return auth.response;

    const shopRow = await getShopRowById(env.DB, auth.computer.shopId);
    if (shopRow) {
      const access = evaluateSubscriptionAccess(mapShopRow(shopRow));
      if (!access.active) return json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' }, 402);
    }

    const now = new Date().toISOString();
    await env.DB.prepare('UPDATE computers SET online = 1, last_heartbeat_at = ?, agent_version = ? WHERE id = ?')
      .bind(now, body.agentVersion?.trim() || auth.computer.agentVersion, auth.computer.id)
      .run();

    if (Array.isArray(body.printers) && body.printers.length > 0) {
      const discovered = normalizeDiscoveredPrinters(body.printers);
      const existingByName = new Map(auth.computer.printers.map((p) => [p.name.toLowerCase(), p]));
      for (const d of discovered) {
        const existing = existingByName.get(d.name.toLowerCase());
        if (existing) {
          const shouldUpgradePaperSizes =
            existing.paperSizes.length === 0 ||
            (existing.paperSizes.length === 1 && existing.paperSizes[0] === 'A4' && d.paperSizes.length > 1);
          const nextPaperSizes = shouldUpgradePaperSizes ? d.paperSizes : existing.paperSizes;
          await env.DB.prepare(
            'UPDATE printers SET model = ?, connection = ?, supports_color = ?, supports_duplex = ?, paper_sizes_json = ?, status = ? WHERE id = ?',
          )
            .bind(
              d.model,
              d.connection,
              d.supportsColor ? 1 : 0,
              d.supportsDuplex ? 1 : 0,
              JSON.stringify(nextPaperSizes),
              existing.status === 'busy' ? 'busy' : d.status,
              existing.id,
            )
            .run();
        } else {
          await env.DB.prepare(
            `INSERT INTO printers (
              id, computer_id, shop_id, name, model, connection,
              supports_color, supports_duplex, paper_sizes_json, enabled, status, total_printed_jobs
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0)`,
          )
            .bind(
              `prt-${crypto.randomUUID().slice(0, 6)}`,
              auth.computer.id,
              auth.computer.shopId,
              d.name,
              d.model,
              d.connection,
              d.supportsColor ? 1 : 0,
              d.supportsDuplex ? 1 : 0,
              JSON.stringify(d.paperSizes),
              d.status,
            )
            .run();
        }
      }
    }

    const refreshed = await getComputerByIdOrToken(env.DB, { computerId: auth.computer.id });
    return json({ ok: true, computer: refreshed?.computer ?? auth.computer });
  }

  if (method === 'GET' && path === '/api/agent/jobs') {
    const auth = await authenticateAgent(req, env, url.searchParams.get('computerId') || undefined);
    if ('response' in auth) return auth.response;

    const shopRow = await getShopRowById(env.DB, auth.computer.shopId);
    if (shopRow) {
      const access = evaluateSubscriptionAccess(mapShopRow(shopRow));
      if (!access.active) return json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' }, 402);
    }

    const rows = await env.DB.prepare(
      'SELECT * FROM orders WHERE assigned_computer_id = ? AND status = ? ORDER BY created_at ASC',
    )
      .bind(auth.computer.id, 'printing')
      .all<Parameters<typeof mapOrderRow>[0]>();

    const jobs = rows.results.map((r) => {
      const o = mapOrderRow(r);
      return {
        id: o.id,
        tokenNumber: o.tokenNumber,
        printerName: o.assignedPrinterName,
        fileName: o.fileName,
        fileMimeType: o.fileMimeType,
        fileSizeBytes: o.fileSizeBytes,
        fileSha256: o.fileSha256 ?? null,
        fileAvailable: Boolean(o.fileAvailable),
        copies: o.copies,
        paperSize: o.paperSize,
        printSide: o.printSide,
        colorMode: o.colorMode,
        pageRange: o.pageRange,
        printCommand: o.printCommand ?? buildOrderPrintCommand(o),
      };
    });

    return json({ jobs, polledAt: new Date().toISOString() });
  }

  const agentFileMatch = path.match(/^\/api\/agent\/jobs\/([^/]+)\/file$/);
  if (method === 'GET' && agentFileMatch) {
    const auth = await authenticateAgent(req, env);
    if ('response' in auth) return auth.response;

    const shopRow = await getShopRowById(env.DB, auth.computer.shopId);
    if (shopRow) {
      const access = evaluateSubscriptionAccess(mapShopRow(shopRow));
      if (!access.active) return json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' }, 402);
    }

    const orderRow = await getOrderRowById(env.DB, agentFileMatch[1]);
    if (!orderRow) return json({ error: 'অর্ডার পাওয়া যায়নি।' }, 404);
    if (orderRow.shop_id !== auth.computer.shopId) {
      return json({ error: 'এই অর্ডারে প্রবেশের অনুমতি নেই।' }, 403);
    }

    const file = await readEphemeralFileEdge(env, orderRow);
    if (!file) return json({ error: 'ফাইলটি ইতিমধ্যেই মুছে ফেলা হয়েছে বা সার্ভারে সংরক্ষিত নেই।' }, 404);

    await appendAgentLogD1(env.DB, {
      shopId: orderRow.shop_id,
      computerId: auth.computer.id,
      hostname: auth.computer.hostname,
      level: 'info',
      message: `টোকেন #${orderRow.token_number} (${file.fileName}) বাইনারি ফাইল এজেন্ট ডাউনলোড করেছে।`,
    });

    const outBuf = new ArrayBuffer(file.bytes.byteLength);
    new Uint8Array(outBuf).set(file.bytes);
    return new Response(outBuf, {
      status: 200,
      headers: {
        'Content-Type': file.mimeType,
        'Content-Length': String(file.bytes.byteLength),
        'X-Ozzyl-Sha256': file.sha256,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const agentStatusMatch = path.match(/^\/api\/agent\/jobs\/([^/]+)\/status$/);
  if (method === 'POST' && agentStatusMatch) {
    const body = await readJson<{ computerId?: string; status?: 'printing' | 'completed' | 'failed'; errorMessage?: string }>(req);
    const auth = await authenticateAgent(req, env, body.computerId);
    if ('response' in auth) return auth.response;

    const shopRow = await getShopRowById(env.DB, auth.computer.shopId);
    if (shopRow) {
      const access = evaluateSubscriptionAccess(mapShopRow(shopRow));
      if (!access.active) return json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' }, 402);
    }

    const orderRow = await getOrderRowById(env.DB, agentStatusMatch[1]);
    if (!orderRow) return json({ error: 'অর্ডার পাওয়া যায়নি।' }, 404);
    if (orderRow.shop_id !== auth.computer.shopId) {
      return json({ error: 'এই অর্ডারের অবস্থা পরিবর্তনের অনুমতি নেই।' }, 403);
    }

    const now = new Date().toISOString();
    if (body.status === 'completed') {
      await wipeEphemeralFileEdge(env, orderRow.id);
      const lastJob = JSON.stringify({
        tokenNumber: orderRow.token_number,
        fileName: orderRow.file_name,
        printerName: orderRow.assigned_printer_name || 'Local Printer',
        at: now,
      });
      await env.DB.batch([
        env.DB.prepare(
          'UPDATE orders SET status = ?, completed_at = ?, error_message = NULL, file_available = 0, file_deleted = 1, file_deleted_at = ?, storage_backend = NULL WHERE id = ?',
        ).bind('completed', now, now, orderRow.id),
        env.DB.prepare('UPDATE computers SET last_printed_job_json = ? WHERE id = ?').bind(lastJob, auth.computer.id),
        ...(orderRow.assigned_printer_id
          ? [
              env.DB.prepare(
                'UPDATE printers SET status = ?, total_printed_jobs = total_printed_jobs + 1 WHERE id = ?',
              ).bind('ready', orderRow.assigned_printer_id),
            ]
          : []),
      ]);
      await appendAgentLogD1(env.DB, {
        shopId: orderRow.shop_id,
        computerId: auth.computer.id,
        hostname: auth.computer.hostname,
        level: 'success',
        message: `টোকেন #${orderRow.token_number} (${orderRow.file_name}) প্রিন্ট সম্পন্ন — সার্ভার থেকে ফাইল স্থায়ীভাবে মুছে ফেলা হয়েছে।`,
      });
    } else if (body.status === 'failed') {
      const errMsg = body.errorMessage?.trim() || 'স্থানীয় প্রিন্টারে ত্রুটি দেখা দিয়েছে।';
      await env.DB.prepare('UPDATE orders SET status = ?, error_message = ? WHERE id = ?')
        .bind('failed', errMsg, orderRow.id)
        .run();
      if (orderRow.assigned_printer_id) {
        await env.DB.prepare('UPDATE printers SET status = ? WHERE id = ?')
          .bind('paper_jam', orderRow.assigned_printer_id)
          .run();
      }
      await appendAgentLogD1(env.DB, {
        shopId: orderRow.shop_id,
        computerId: auth.computer.id,
        hostname: auth.computer.hostname,
        level: 'error',
        message: `টোকেন #${orderRow.token_number} ব্যর্থ — ${errMsg}`,
      });
    } else {
      await env.DB.prepare('UPDATE orders SET status = ? WHERE id = ?').bind('printing', orderRow.id).run();
      if (orderRow.assigned_printer_id) {
        await env.DB.prepare('UPDATE printers SET status = ? WHERE id = ?')
          .bind('busy', orderRow.assigned_printer_id)
          .run();
      }
    }

    const updated = await getOrderRowById(env.DB, orderRow.id);
    const mapped = mapOrderRow(updated!);
    return json({ ok: true, order: mapped, fileDeleted: mapped.fileDeleted });
  }

  // === Public Agent Downloads ===
  if (method === 'GET' && path === '/api/agent/download/exe') {
    const repo = (env.GITHUB_REPO || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
    const tag = (env.GITHUB_RELEASE_TAG || 'agent-latest').trim();
    if (repo && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
      const releaseUrl = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/Ozzyl-Print-Agent-v1.0.0.exe`;
      return Response.redirect(releaseUrl, 302);
    }
    return Response.redirect(`${new URL(req.url).origin}/api/agent/download/zip`, 302);
  }

  if (method === 'GET' && path === '/api/agent/download/zip') {
    const files = ['Install-OzzylAgent.bat', 'ozzyl-agent.ps1', 'ozzyl-agent.mjs', 'README.md'];
    const enc = new TextEncoder();
    const entries: Array<{ name: string; content: Uint8Array }> = [];
    for (const fileName of files) {
      const content = await fetchAgentAssetText(req, env, fileName);
      if (content !== null) {
        entries.push({ name: `Ozzyl-Windows-Agent/${fileName}`, content: enc.encode(content) });
      }
    }
    if (entries.length === 0) return json({ error: 'উইন্ডোজ এজেন্ট প্যাকেজ পাওয়া যায়নি।' }, 404);
    const zipBytes = buildZipArchiveWeb(entries);
    const buf = new ArrayBuffer(zipBytes.byteLength);
    new Uint8Array(buf).set(zipBytes);
    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="Ozzyl-Windows-Agent-v1.0.0.zip"',
        'Content-Length': String(zipBytes.byteLength),
      },
    });
  }

  const downloadMap: Record<string, { file: string; downloadName: string; type: string }> = {
    '/api/agent/download/ps1': { file: 'ozzyl-agent.ps1', downloadName: 'ozzyl-agent.ps1', type: 'text/plain; charset=utf-8' },
    '/api/agent/download/bat': { file: 'Install-OzzylAgent.bat', downloadName: 'Install-OzzylAgent.bat', type: 'application/x-bat; charset=utf-8' },
    '/api/agent/download-script': { file: 'ozzyl-agent.mjs', downloadName: 'ozzyl-agent.mjs', type: 'application/javascript; charset=utf-8' },
    '/api/agent/download/readme': { file: 'README.md', downloadName: 'Ozzyl-Agent-README.md', type: 'text/markdown; charset=utf-8' },
  };
  if (method === 'GET' && downloadMap[path]) {
    const meta = downloadMap[path];
    const content = await fetchAgentAssetText(req, env, meta.file);
    if (content === null) return json({ error: 'ফাইলটি পাওয়া যায়নি।' }, 404);
    return new Response(content, {
      status: 200,
      headers: {
        'Content-Type': meta.type,
        'Content-Disposition': `attachment; filename="${meta.downloadName}"`,
      },
    });
  }

  // === Billing & Subscription ===
  const billingMatch = path.match(/^\/api\/shop\/([^/]+)\/billing$/);
  if (method === 'GET' && billingMatch) {
    const shopId = billingMatch[1];
    const auth = await requireShopAuth(req, env, shopId);
    if ('response' in auth) return auth.response;
    const shopRow = await getShopRowById(env.DB, shopId);
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    const shop = mapShopRow(shopRow);
    const [invRes, prtCntRes, platformPayment] = await Promise.all([
      env.DB.prepare('SELECT * FROM invoices WHERE shop_id = ? ORDER BY created_at DESC')
        .bind(shopId)
        .all<Parameters<typeof mapInvoiceRow>[0]>(),
      env.DB.prepare('SELECT COUNT(*) AS cnt FROM printers WHERE shop_id = ? AND enabled = 1')
        .bind(shopId)
        .first<{ cnt: number }>(),
      getPlatformPaymentSettings(env),
    ]);
    const access = evaluateSubscriptionAccess(shop);
    const mappedInvoices = invRes.results.map(mapInvoiceRow);
    const isTrialActive =
      access.active &&
      !mappedInvoices.some((inv) => inv.status === 'paid') &&
      new Date(shop.trialEndsAt).getTime() > Date.now();
    return json({
      ratePerDevice: MONTHLY_RATE_PER_DEVICE,
      licensedDevices: shop.licensedDevices,
      activePrinters: Number(prtCntRes?.cnt ?? 0),
      referralBalance: shop.referralBalance,
      subscriptionStatus: access.status,
      subscriptionActive: access.active,
      isTrialActive,
      trialEndsAt: shop.trialEndsAt,
      subscriptionEndsAt: shop.subscriptionEndsAt,
      invoices: mappedInvoices,
      platformPayment,
    });
  }

  const billingPayMatch = path.match(/^\/api\/shop\/([^/]+)\/billing\/pay$/);
  if (method === 'POST' && billingPayMatch) {
    const shopId = billingPayMatch[1];
    const auth = await requireShopAuth(req, env, shopId);
    if ('response' in auth) return auth.response;
    const shopRow = await getShopRowById(env.DB, shopId);
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    const shop = mapShopRow(shopRow);

    const body = await readJson<{
      deviceCount?: number;
      months?: 1 | 3 | 6 | 12;
      applyReferralCredit?: boolean;
      paymentMethod?: 'bkash' | 'nagad' | 'card';
      trxId?: string;
    }>(req);

    const months: 1 | 3 | 6 | 12 =
      body.months === 3 || body.months === 6 || body.months === 12 ? body.months : 1;
    const deviceCount = Math.max(1, Math.min(200, Math.floor(Number(body.deviceCount) || shop.licensedDevices)));
    const activePrtRow = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM printers WHERE shop_id = ? AND enabled = 1',
    )
      .bind(shopId)
      .first<{ cnt: number }>();
    const activePrinters = Number(activePrtRow?.cnt ?? 0);
    if (deviceCount < activePrinters) {
      return json(
        {
          error: `বর্তমানে ${activePrinters}টি প্রিন্টার চালু আছে। কম ডিভাইস নিয়ে নবায়ন করতে আগে ডিভাইস ট্যাব থেকে অতিরিক্ত প্রিন্টার বন্ধ করুন।`,
        },
        400,
      );
    }

    const bill = calculateSubscriptionBill({
      deviceCount,
      months,
      referralBalance: shop.referralBalance,
      applyReferralCredit: Boolean(body.applyReferralCredit),
    });

    const isDemoShop = shop.slug === 'demo-print';
    const paymentMethod = body.paymentMethod === 'nagad' || body.paymentMethod === 'card' ? body.paymentMethod : 'bkash';
    const invoiceId = `inv-${Date.now().toString().slice(-6)}-${randomHexToken(2)}`;
    const createdAt = new Date().toISOString();

    if (!isDemoShop) {
      const submittedTrxId = (body.trxId?.trim().toUpperCase() ?? '').replace(/[^A-Z0-9_-]/g, '');
      if (submittedTrxId.length < 6) {
        return json(
          { error: 'অনুগ্রহ করে bKash/Nagad Send Money করার পর কমপক্ষে ৬ অক্ষরের সঠিক TrxID দিন।' },
          400,
        );
      }
      const duplicate = await env.DB.prepare('SELECT id FROM invoices WHERE upper(trx_id) = ? LIMIT 1')
        .bind(submittedTrxId)
        .first();
      if (duplicate) {
        return json({ error: 'এই TrxID ইতিমধ্যে জমা দেওয়া হয়েছে। অনুগ্রহ করে সঠিক TrxID যাচাই করুন।' }, 409);
      }

      await env.DB.prepare(
        `INSERT INTO invoices (
          id, shop_id, months, device_count, rate_per_device,
          subtotal, term_discount_amount, referral_credit_used, total_payable,
          payment_method, trx_id, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
        .bind(
          invoiceId,
          shopId,
          months,
          deviceCount,
          MONTHLY_RATE_PER_DEVICE,
          bill.subtotal,
          bill.termDiscountAmount,
          bill.referralCreditUsed,
          bill.totalPayable,
          paymentMethod,
          submittedTrxId,
          createdAt,
        )
        .run();

      await appendAgentLogD1(env.DB, {
        shopId,
        hostname: 'BILLING',
        level: 'info',
        message: `পেমেন্ট TrxID জমা হয়েছে (${deviceCount}টি ডিভাইস · ${months} মাস · TrxID ${submittedTrxId}) — অ্যাডমিন যাচাইাধীন।`,
      });

      const invoice = {
        id: invoiceId,
        shopId,
        months,
        deviceCount,
        ratePerDevice: MONTHLY_RATE_PER_DEVICE,
        subtotal: bill.subtotal,
        termDiscountAmount: bill.termDiscountAmount,
        referralCreditUsed: bill.referralCreditUsed,
        totalPayable: bill.totalPayable,
        paymentMethod,
        trxId: submittedTrxId,
        status: 'pending' as const,
        createdAt,
      };
      return json(
        {
          invoice,
          shop,
          summary: await buildSummaryD1(env.DB, shopId),
          pendingApproval: true,
          message: 'আপনার পেমেন্ট TrxID জমা হয়েছে! অ্যাডমিন যাচাই করার সাথে সাথে আপনার প্ল্যান সক্রিয় হয়ে যাবে।',
        },
        202,
      );
    }

    const trxId = `OZL${randomHexToken(4).toUpperCase()}`;
    const newReferral = Math.max(0, shop.referralBalance - bill.referralCreditUsed);
    const currentEnd = Math.max(Date.now(), new Date(shop.subscriptionEndsAt).getTime());
    const newEnd = addSubscriptionMonths(currentEnd, months);

    await env.DB.batch([
      env.DB.prepare(
        'UPDATE shops SET subscription_status = ?, licensed_devices = ?, referral_balance = ?, subscription_ends_at = ? WHERE id = ?',
      ).bind('active', deviceCount, newReferral, newEnd, shopId),
      env.DB.prepare(
        `INSERT INTO invoices (
          id, shop_id, months, device_count, rate_per_device,
          subtotal, term_discount_amount, referral_credit_used, total_payable,
          payment_method, trx_id, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?)`,
      ).bind(
        invoiceId,
        shopId,
        months,
        deviceCount,
        MONTHLY_RATE_PER_DEVICE,
        bill.subtotal,
        bill.termDiscountAmount,
        bill.referralCreditUsed,
        bill.totalPayable,
        paymentMethod,
        trxId,
        createdAt,
      ),
    ]);

    await appendAgentLogD1(env.DB, {
      shopId,
      hostname: 'BILLING',
      level: 'success',
      message: `সাবস্ক্রিপশন সক্রিয় (${deviceCount}টি ডিভাইস · ${months} মাস · TrxID ${trxId}) — Windows এজেন্ট আনলকড।`,
    });

    const updatedShop = await getShopRowById(env.DB, shopId);
    const invoice = {
      id: invoiceId,
      shopId,
      months,
      deviceCount,
      ratePerDevice: MONTHLY_RATE_PER_DEVICE,
      subtotal: bill.subtotal,
      termDiscountAmount: bill.termDiscountAmount,
      referralCreditUsed: bill.referralCreditUsed,
      totalPayable: bill.totalPayable,
      paymentMethod,
      trxId,
      status: 'paid' as const,
      createdAt,
    };
    return json({ invoice, shop: mapShopRow(updatedShop!), summary: await buildSummaryD1(env.DB, shopId) }, 201);
  }

  const expiryMatch = path.match(/^\/api\/shop\/([^/]+)\/billing\/simulate-expiry$/);
  if (method === 'POST' && expiryMatch) {
    const shopId = expiryMatch[1];
    const auth = await requireShopAuth(req, env, shopId);
    if ('response' in auth) return auth.response;
    const shopRow = await getShopRowById(env.DB, shopId);
    if (!shopRow) return json({ error: 'দোকান পাওয়া যায়নি।' }, 404);
    if (shopRow.slug !== 'demo-print') {
      return json({ error: 'এই লক পরীক্ষার সুবিধাটি শুধুমাত্র ডেমো দোকানের জন্য চালু আছে।' }, 403);
    }
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    await env.DB.prepare('UPDATE shops SET subscription_status = ?, subscription_ends_at = ? WHERE id = ?')
      .bind('expired', yesterday, shopId)
      .run();
    await appendAgentLogD1(env.DB, {
      shopId,
      hostname: 'LICENSE-GATE',
      level: 'error',
      message: 'সাবস্ক্রিপশন মেয়াদোত্তীর্ণ — Windows এজেন্ট পেয়ারিং ও প্রিন্টিং লক করা হয়েছে (HTTP 402)।',
    });
    const updatedShop = await getShopRowById(env.DB, shopId);
    return json({ shop: mapShopRow(updatedShop!), summary: await buildSummaryD1(env.DB, shopId) });
  }

  return json({ error: 'API রুটটি পাওয়া যায়নি।' }, 404);
}

export default {
  async fetch(req: Request, env: WorkerEnv, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(req, env, url);
      } catch (err) {
        console.error('Worker API error:', err);
        return json({ error: 'সার্ভারে অপ্রত্যাশিত সমস্যা হয়েছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।' }, 500);
      }
    }

    if (env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(req);
      if (assetRes.status !== 404) return assetRes;
      // SPA fallback for client routes
      return env.ASSETS.fetch(new Request(`${url.origin}/index.html`, req));
    }

    return new Response('Ozzyl Printing Worker API is running.', { status: 200 });
  },

  async scheduled(_event: ScheduledEvent, env: WorkerEnv, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      purgeExpiredDataEdge(env).then((res) => {
        console.log('Ozzyl cron purge complete:', res);
      }),
    );
  },
};
