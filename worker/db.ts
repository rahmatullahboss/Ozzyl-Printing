import { evaluateSubscriptionAccess, getDhakaTodayStartIso } from '../src/shared/mudronCore.ts';
import type {
  AgentActivityLog,
  AgentComputer,
  BillingInvoice,
  DashboardSummary,
  PairingCode,
  PaperSize,
  PrinterDevice,
  PrintOrder,
  Shop,
  ShopPricing,
} from '../src/shared/types.ts';
import { base64ToBytes, bytesToBase64, sha256Hex } from './crypto.ts';
import type { D1Database, WorkerEnv } from './types.ts';

interface ShopRow {
  id: string;
  slug: string;
  name: string;
  owner_name: string;
  owner_email: string;
  phone: string;
  address: string;
  password_hash: string | null;
  password_salt: string | null;
  auto_print: number;
  sound_alert: number;
  cash_enabled: number;
  bkash_enabled: number;
  bkash_merchant_number: string;
  bkash_app_key_configured: number;
  bkash_app_key?: string | null;
  bkash_app_secret?: string | null;
  bkash_username?: string | null;
  bkash_password?: string | null;
  bkash_sandbox?: number | null;
  pricing_json: string;
  subscription_status: 'active' | 'inactive' | 'expired';
  trial_ends_at: string;
  subscription_ends_at: string;
  referral_balance: number;
  licensed_devices: number;
  next_token_number: number;
  created_at: string;
}

interface ComputerRow {
  id: string;
  shop_id: string;
  hostname: string;
  os_version: string;
  agent_version: string;
  is_demo: number;
  agent_token_hash: string | null;
  online: number;
  last_heartbeat_at: string;
  paired_at: string;
  last_printed_job_json: string | null;
}

interface PrinterRow {
  id: string;
  computer_id: string;
  shop_id: string;
  name: string;
  model: string;
  connection: 'USB' | 'LAN' | 'Wi-Fi';
  supports_color: number;
  supports_duplex: number;
  paper_sizes_json: string;
  enabled: number;
  status: 'ready' | 'busy' | 'offline' | 'paper_jam';
  total_printed_jobs: number;
}

interface OrderRow {
  id: string;
  shop_id: string;
  token_number: number;
  customer_name: string;
  customer_phone: string;
  file_name: string;
  file_size_bytes: number;
  file_mime_type: string;
  file_sha256: string | null;
  file_available: number;
  storage_backend: 'r2' | 'd1' | null;
  total_pdf_pages: number;
  page_range: string;
  selected_pages_count: number;
  copies: number;
  color_mode: 'bw' | 'color';
  paper_size: PaperSize;
  print_side: 'single' | 'duplex';
  total_sheets: number;
  unit_price: number;
  total_price: number;
  payment_method: 'cash' | 'bkash';
  payment_status: 'unpaid' | 'paid' | 'refunded';
  bkash_trx_id: string | null;
  status: PrintOrder['status'];
  assigned_computer_id: string | null;
  assigned_printer_id: string | null;
  assigned_printer_name: string | null;
  print_command: string | null;
  file_deleted: number;
  file_deleted_at: string | null;
  error_message: string | null;
  created_at: string;
  printed_at: string | null;
  completed_at: string | null;
  expires_at: string;
}

interface InvoiceRow {
  id: string;
  shop_id: string;
  months: 1 | 3 | 6 | 12;
  device_count: number;
  rate_per_device: number;
  subtotal: number;
  term_discount_amount: number;
  referral_credit_used: number;
  total_payable: number;
  payment_method: 'bkash' | 'nagad' | 'card';
  trx_id: string;
  status: 'paid' | 'pending';
  created_at: string;
}

interface LogRow {
  id: string;
  shop_id: string;
  computer_id: string | null;
  hostname: string;
  level: 'info' | 'success' | 'error';
  message: string;
  created_at: string;
}

const DEFAULT_PRICING: ShopPricing = {
  bwA4Single: 3,
  bwA4Duplex: 5,
  colorA4Single: 10,
  colorA4Duplex: 18,
  legalMultiplier: 1.5,
  a3Multiplier: 2,
};

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function mapShopRow(row: ShopRow): Shop {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    ownerName: row.owner_name,
    ownerEmail: row.owner_email,
    phone: row.phone,
    address: row.address,
    autoPrint: Boolean(row.auto_print),
    soundAlert: Boolean(row.sound_alert),
    cashEnabled: Boolean(row.cash_enabled),
    bkashEnabled: Boolean(row.bkash_enabled),
    bkashMerchantNumber: row.bkash_merchant_number,
    bkashAppKeyConfigured: Boolean(row.bkash_app_key_configured) || Boolean(row.bkash_app_key && row.bkash_app_secret),
    bkashAppKeyLast4: row.bkash_app_key ? row.bkash_app_key.slice(-4) : undefined,
    bkashSandbox: row.bkash_sandbox === 0 ? false : true,
    pricing: safeJsonParse<ShopPricing>(row.pricing_json, DEFAULT_PRICING),
    subscriptionStatus: row.subscription_status,
    trialEndsAt: row.trial_ends_at,
    subscriptionEndsAt: row.subscription_ends_at,
    referralBalance: row.referral_balance,
    licensedDevices: row.licensed_devices,
    nextTokenNumber: row.next_token_number,
    createdAt: row.created_at,
  };
}

function mapPrinterRow(row: PrinterRow): PrinterDevice {
  return {
    id: row.id,
    name: row.name,
    model: row.model,
    connection: row.connection,
    supportsColor: Boolean(row.supports_color),
    supportsDuplex: Boolean(row.supports_duplex),
    paperSizes: safeJsonParse<PaperSize[]>(row.paper_sizes_json, ['A4']),
    enabled: Boolean(row.enabled),
    status: row.status,
    totalPrintedJobs: row.total_printed_jobs,
  };
}

export function mapOrderRow(row: OrderRow): PrintOrder {
  return {
    id: row.id,
    shopId: row.shop_id,
    tokenNumber: row.token_number,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    fileName: row.file_name,
    fileSizeBytes: row.file_size_bytes,
    fileMimeType: row.file_mime_type,
    fileSha256: row.file_sha256 ?? undefined,
    fileAvailable: Boolean(row.file_available),
    totalPdfPages: row.total_pdf_pages,
    pageRange: row.page_range,
    selectedPagesCount: row.selected_pages_count,
    copies: row.copies,
    colorMode: row.color_mode,
    paperSize: row.paper_size,
    printSide: row.print_side,
    totalSheets: row.total_sheets,
    unitPrice: row.unit_price,
    totalPrice: row.total_price,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    bkashTrxId: row.bkash_trx_id ?? undefined,
    status: row.status,
    assignedComputerId: row.assigned_computer_id ?? undefined,
    assignedPrinterId: row.assigned_printer_id ?? undefined,
    assignedPrinterName: row.assigned_printer_name ?? undefined,
    printCommand: row.print_command ?? undefined,
    fileDeleted: Boolean(row.file_deleted),
    fileDeletedAt: row.file_deleted_at ?? undefined,
    errorMessage: row.error_message ?? undefined,
    createdAt: row.created_at,
    printedAt: row.printed_at ?? undefined,
    completedAt: row.completed_at ?? undefined,
    expiresAt: row.expires_at,
  };
}

export function mapInvoiceRow(row: InvoiceRow): BillingInvoice {
  return {
    id: row.id,
    shopId: row.shop_id,
    months: row.months,
    deviceCount: row.device_count,
    ratePerDevice: row.rate_per_device,
    subtotal: row.subtotal,
    termDiscountAmount: row.term_discount_amount,
    referralCreditUsed: row.referral_credit_used,
    totalPayable: row.total_payable,
    paymentMethod: row.payment_method,
    trxId: row.trx_id,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function mapLogRow(row: LogRow): AgentActivityLog {
  return {
    id: row.id,
    shopId: row.shop_id,
    computerId: row.computer_id ?? undefined,
    hostname: row.hostname,
    level: row.level,
    message: row.message,
    at: row.created_at,
  };
}

export async function getShopRowById(db: D1Database, id: string): Promise<ShopRow | null> {
  return db.prepare('SELECT * FROM shops WHERE id = ? LIMIT 1').bind(id).first<ShopRow>();
}

export async function getShopRowBySlug(db: D1Database, slug: string): Promise<ShopRow | null> {
  return db.prepare('SELECT * FROM shops WHERE slug = ? LIMIT 1').bind(slug).first<ShopRow>();
}

export async function getShopRowByIdentifier(db: D1Database, identifier: string): Promise<ShopRow | null> {
  const clean = identifier.trim().toLowerCase();
  return db
    .prepare('SELECT * FROM shops WHERE lower(owner_email) = ? OR phone = ? OR slug = ? LIMIT 1')
    .bind(clean, identifier.trim(), clean)
    .first<ShopRow>();
}

export async function getComputersForShop(db: D1Database, shopId: string): Promise<AgentComputer[]> {
  const [compRes, prtRes] = await Promise.all([
    db.prepare('SELECT * FROM computers WHERE shop_id = ? ORDER BY paired_at DESC').bind(shopId).all<ComputerRow>(),
    db.prepare('SELECT * FROM printers WHERE shop_id = ?').bind(shopId).all<PrinterRow>(),
  ]);

  const printersByComp = new Map<string, PrinterDevice[]>();
  for (const row of prtRes.results) {
    const list = printersByComp.get(row.computer_id) ?? [];
    list.push(mapPrinterRow(row));
    printersByComp.set(row.computer_id, list);
  }

  return compRes.results.map((c) => {
    const stale = Date.now() - new Date(c.last_heartbeat_at).getTime() > 90_000;
    return {
      id: c.id,
      shopId: c.shop_id,
      hostname: c.hostname,
      osVersion: c.os_version,
      agentVersion: c.agent_version,
      isDemo: Boolean(c.is_demo),
      online: Boolean(c.is_demo) ? Boolean(c.online) : Boolean(c.online) && !stale,
      lastHeartbeatAt: c.last_heartbeat_at,
      pairedAt: c.paired_at,
      lastPrintedJob: safeJsonParse<AgentComputer['lastPrintedJob']>(c.last_printed_job_json, undefined),
      printers: printersByComp.get(c.id) ?? [],
    };
  });
}

export async function getComputerByIdOrToken(
  db: D1Database,
  options: { computerId?: string; rawToken?: string },
): Promise<{ computer: AgentComputer; row: ComputerRow } | null> {
  let row: ComputerRow | null = null;
  if (options.computerId) {
    row = await db
      .prepare('SELECT * FROM computers WHERE id = ? LIMIT 1')
      .bind(options.computerId)
      .first<ComputerRow>();
  } else if (options.rawToken) {
    const hash = await sha256Hex(options.rawToken);
    row = await db
      .prepare('SELECT * FROM computers WHERE agent_token_hash = ? LIMIT 1')
      .bind(hash)
      .first<ComputerRow>();
  }
  if (!row) return null;

  const prtRes = await db
    .prepare('SELECT * FROM printers WHERE computer_id = ?')
    .bind(row.id)
    .all<PrinterRow>();

  const computer: AgentComputer = {
    id: row.id,
    shopId: row.shop_id,
    hostname: row.hostname,
    osVersion: row.os_version,
    agentVersion: row.agent_version,
    isDemo: Boolean(row.is_demo),
    online: Boolean(row.online),
    lastHeartbeatAt: row.last_heartbeat_at,
    pairedAt: row.paired_at,
    lastPrintedJob: safeJsonParse<AgentComputer['lastPrintedJob']>(row.last_printed_job_json, undefined),
    printers: prtRes.results.map(mapPrinterRow),
  };
  return { computer, row };
}

export async function getOrdersForShop(
  db: D1Database,
  shopId: string,
  statusFilter?: string,
): Promise<PrintOrder[]> {
  let result;
  if (statusFilter && statusFilter !== 'all') {
    result = await db
      .prepare('SELECT * FROM orders WHERE shop_id = ? AND status = ? ORDER BY created_at DESC LIMIT 200')
      .bind(shopId, statusFilter)
      .all<OrderRow>();
  } else {
    result = await db
      .prepare('SELECT * FROM orders WHERE shop_id = ? ORDER BY created_at DESC LIMIT 200')
      .bind(shopId)
      .all<OrderRow>();
  }
  return result.results.map(mapOrderRow);
}

export async function getOrderRowById(db: D1Database, orderId: string): Promise<OrderRow | null> {
  return db.prepare('SELECT * FROM orders WHERE id = ? LIMIT 1').bind(orderId).first<OrderRow>();
}

export async function appendAgentLogD1(
  db: D1Database,
  entry: {
    shopId: string;
    computerId?: string;
    hostname: string;
    level: 'info' | 'success' | 'error';
    message: string;
  },
): Promise<void> {
  const id = `log-${crypto.randomUUID().slice(0, 8)}`;
  await db
    .prepare(
      'INSERT INTO agent_logs (id, shop_id, computer_id, hostname, level, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(
      id,
      entry.shopId,
      entry.computerId ?? null,
      entry.hostname,
      entry.level,
      entry.message,
      new Date().toISOString(),
    )
    .run();
}

export async function buildSummaryD1(db: D1Database, shopId: string): Promise<DashboardSummary> {
  const todayStartIso = getDhakaTodayStartIso();
  const [shopRow, orders, computers, todayAgg] = await Promise.all([
    getShopRowById(db, shopId),
    getOrdersForShop(db, shopId),
    getComputersForShop(db, shopId),
    db
      .prepare(
        `SELECT
          COUNT(CASE WHEN status != 'cancelled' THEN 1 END) AS today_orders,
          COALESCE(SUM(CASE WHEN payment_status = 'paid' AND status != 'cancelled' THEN total_price ELSE 0 END), 0) AS today_revenue,
          COALESCE(SUM(CASE WHEN payment_status = 'paid' AND status != 'cancelled' AND payment_method = 'bkash' THEN total_price ELSE 0 END), 0) AS bkash_revenue,
          COALESCE(SUM(CASE WHEN payment_status = 'paid' AND status != 'cancelled' AND payment_method = 'cash' THEN total_price ELSE 0 END), 0) AS cash_revenue
         FROM orders
         WHERE shop_id = ? AND created_at >= ?`,
      )
      .bind(shopId, todayStartIso)
      .first<{
        today_orders: number | null;
        today_revenue: number | null;
        bkash_revenue: number | null;
        cash_revenue: number | null;
      }>(),
  ]);

  const access = shopRow
    ? evaluateSubscriptionAccess(mapShopRow(shopRow))
    : { active: false, status: 'inactive' as const, daysRemaining: 0 };

  return {
    todayOrders: Number(todayAgg?.today_orders ?? 0),
    todayRevenue: Number(todayAgg?.today_revenue ?? 0),
    pendingCount: orders.filter((o) => o.status === 'pending').length,
    printingCount: orders.filter((o) => o.status === 'printing').length,
    completedCount: orders.filter((o) => o.status === 'completed').length,
    failedCount: orders.filter((o) => o.status === 'failed').length,
    bkashRevenue: Number(todayAgg?.bkash_revenue ?? 0),
    cashRevenue: Number(todayAgg?.cash_revenue ?? 0),
    deletedFilesCount: orders.filter((o) => o.fileDeleted).length,
    activePrintersCount: computers.reduce((sum, c) => sum + c.printers.filter((p) => p.enabled).length, 0),
    onlineComputersCount: computers.filter((c) => c.online).length,
    daysLeftInPlan: access.daysRemaining,
    subscriptionStatus: access.status,
    subscriptionActive: access.active,
  };
}

export async function storeEphemeralFileEdge(
  env: WorkerEnv,
  orderId: string,
  fileDataUrl: string,
  mimeType: string,
  fileName: string,
  expiresAt: string,
): Promise<{ sha256: string; sizeBytes: number; backend: 'r2' | 'd1' } | null> {
  if (!fileDataUrl) return null;
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(fileDataUrl);
  } catch {
    return null;
  }
  if (bytes.byteLength === 0) return null;

  const sha256 = await sha256Hex(bytes);

  // Prefer Cloudflare R2 bucket when bound (ideal for larger PDFs and zero D1 row bloat)
  if (env.PRINT_FILES) {
    await env.PRINT_FILES.put(`jobs/${orderId}`, bytes, {
      httpMetadata: {
        contentType: mimeType || 'application/octet-stream',
        cacheControl: 'no-store',
      },
      customMetadata: {
        fileName,
        sha256,
        expiresAt,
      },
    });
    return { sha256, sizeBytes: bytes.byteLength, backend: 'r2' };
  }

  // Fallback to D1 table so deployments work immediately on Cloudflare Free Tier without R2
  // Keep D1 row safely within limits (~7MB raw binary -> ~9.3MB base64)
  if (bytes.byteLength > 7 * 1024 * 1024) {
    throw new Error('R2 স্টোরেজ সংযুক্ত না থাকা অবস্থায় সর্বোচ্চ ৭ MB পর্যন্ত ফাইল আপলোড করা যাবে।');
  }

  const b64 = bytesToBase64(bytes);
  await env.DB.prepare(
    'INSERT OR REPLACE INTO ephemeral_files (order_id, mime_type, file_name, sha256, size_bytes, content_base64, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(orderId, mimeType || 'application/octet-stream', fileName, sha256, bytes.byteLength, b64, expiresAt)
    .run();

  return { sha256, sizeBytes: bytes.byteLength, backend: 'd1' };
}

export async function readEphemeralFileEdge(
  env: WorkerEnv,
  order: OrderRow,
): Promise<{ bytes: Uint8Array; mimeType: string; fileName: string; sha256: string } | null> {
  if (order.storage_backend === 'r2' && env.PRINT_FILES) {
    const obj = await env.PRINT_FILES.get(`jobs/${order.id}`);
    if (!obj) return null;
    const bytes = new Uint8Array(await obj.arrayBuffer());
    return {
      bytes,
      mimeType: order.file_mime_type || obj.httpMetadata?.contentType || 'application/octet-stream',
      fileName: order.file_name,
      sha256: order.file_sha256 || (await sha256Hex(bytes)),
    };
  }

  const row = await env.DB.prepare(
    'SELECT mime_type, file_name, sha256, content_base64 FROM ephemeral_files WHERE order_id = ? LIMIT 1',
  )
    .bind(order.id)
    .first<{ mime_type: string; file_name: string; sha256: string; content_base64: string }>();
  if (!row) return null;
  const bytes = base64ToBytes(row.content_base64);
  return {
    bytes,
    mimeType: row.mime_type,
    fileName: row.file_name,
    sha256: row.sha256,
  };
}

export async function wipeEphemeralFileEdge(env: WorkerEnv, orderId: string): Promise<void> {
  const tasks: Promise<unknown>[] = [
    env.DB.prepare('DELETE FROM ephemeral_files WHERE order_id = ?').bind(orderId).run(),
  ];
  if (env.PRINT_FILES) {
    tasks.push(env.PRINT_FILES.delete(`jobs/${orderId}`));
  }
  await Promise.all(tasks);
}

export async function getActivePairingCode(db: D1Database, shopId: string): Promise<PairingCode | null> {
  const row = await db
    .prepare(
      'SELECT code, shop_id, expires_at, used FROM pairing_codes WHERE shop_id = ? AND used = 0 AND expires_at > ? ORDER BY expires_at DESC LIMIT 1',
    )
    .bind(shopId, new Date().toISOString())
    .first<{ code: string; shop_id: string; expires_at: string; used: number }>();
  if (!row) return null;
  return { code: row.code, shopId: row.shop_id, expiresAt: row.expires_at, used: Boolean(row.used) };
}

export async function purgeExpiredDataEdge(env: WorkerEnv): Promise<{ purgedFiles: number; purgedSessions: number }> {
  const now = new Date().toISOString();
  const expiredOrders = await env.DB.prepare(
    'SELECT id, storage_backend FROM orders WHERE file_deleted = 0 AND expires_at <= ?',
  )
    .bind(now)
    .all<{ id: string; storage_backend: string | null }>();

  for (const row of expiredOrders.results) {
    await wipeEphemeralFileEdge(env, row.id);
    await env.DB.prepare(
      'UPDATE orders SET file_available = 0, file_deleted = 1, file_deleted_at = ?, storage_backend = NULL WHERE id = ?',
    )
      .bind(now, row.id)
      .run();
  }

  await env.DB.prepare('DELETE FROM ephemeral_files WHERE expires_at <= ?').bind(now).run();
  const sessRes = await env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now).run();
  await env.DB.prepare('DELETE FROM pairing_codes WHERE expires_at <= ? AND used = 0').bind(now).run();

  // Automatically flip expired trials & paid plans to 'expired' in D1 so license state stays accurate
  await env.DB.prepare(
    "UPDATE shops SET subscription_status = 'expired' WHERE subscription_status = 'active' AND subscription_ends_at <= ?",
  )
    .bind(now)
    .run();

  return {
    purgedFiles: expiredOrders.results.length,
    purgedSessions: Number(sessRes.meta?.changes ?? 0),
  };
}
