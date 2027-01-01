import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  MONTHLY_RATE_PER_DEVICE,
  addSubscriptionMonths,
  calculateOrderPrice,
  calculateSubscriptionBill,
  canTransitionOrderStatus,
  countPdfPagesFromBuffer,
  evaluateSubscriptionAccess,
  generatePairingCode,
  getQueueAheadCount,
  isPairingCodeExpired,
  parsePageRange,
  selectOptimalPrinter,
  slugifyShopName,
  validateBdPhone,
} from './src/shared/mudronCore.ts';
import {
  formatSumatraCommandPreview,
  normalizeDiscoveredPrinters,
} from './src/shared/printEngine.ts';
import type { WindowsPrinterRaw } from './src/shared/printEngine.ts';
import {
  ALL_PAPER_SIZES,
  normalizePaperSize,
  normalizePaperSizes,
} from './src/shared/types.ts';
import type {
  AgentComputer,
  BillingInvoice,
  ColorMode,
  DashboardSummary,
  PaperSize,
  PaymentMethod,
  PrintOrder,
  PrintSide,
  Shop,
} from './src/shared/types.ts';
import {
  appendAgentLog,
  ephemeralFiles,
  loadDb,
  saveDb,
  storeEphemeralFile,
  wipeEphemeralFile,
} from './server/store.ts';
import { buildZipArchive } from './server/zipBuilder.ts';

const PORT = Number(process.env.PORT) || 3000;
const AGENT_DIR = path.resolve(process.cwd(), 'agent');
const app = express();

app.use(express.json({ limit: '16mb' }));

function stripSensitiveComputer(computer: AgentComputer): AgentComputer {
  const { agentToken: _token, ...safe } = computer;
  return safe;
}

function getRequestOrigin(req: express.Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && !envUrl.includes('MY_APP_URL')) {
    return envUrl.replace(/\/$/, '');
  }
  const forwardedProto = req.get('x-forwarded-proto');
  const proto = forwardedProto ? forwardedProto.split(',')[0].trim() : req.protocol || 'http';
  const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function extractAgentToken(req: express.Request): string {
  const auth = req.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return (req.get('x-ozzyl-agent-token') || req.get('x-mudron-agent-token') || '').trim();
}

function authenticateAgentComputer(
  req: express.Request,
  db: ReturnType<typeof loadDb>,
  explicitComputerId?: string,
): { computer: AgentComputer | null; error?: string; status?: number } {
  const token = extractAgentToken(req);
  const computer = explicitComputerId
    ? db.computers.find((c) => c.id === explicitComputerId)
    : token
      ? db.computers.find((c) => c.agentToken && c.agentToken === token)
      : undefined;

  if (!computer) {
    return { computer: null, error: 'ডিভাইসটি পাওয়া যায়নি।', status: 404 };
  }
  if (!computer.isDemo) {
    if (!token || !computer.agentToken) {
      return { computer: null, error: 'অননুমোদিত এজেন্ট রিকোয়েস্ট (টোকেন প্রয়োজন)।', status: 401 };
    }
    const provided = Buffer.from(token);
    const expected = Buffer.from(computer.agentToken);
    if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
      return { computer: null, error: 'এজেন্ট টোকেনটি সঠিক নয়।', status: 401 };
    }
  }
  return { computer };
}

function buildOrderPrintCommand(order: PrintOrder): string | undefined {
  if (!order.assignedPrinterName) return undefined;
  const ext = path.extname(order.fileName) || '.pdf';
  const tempPath = `%TEMP%\\OzzylPrintJobs\\token-${order.tokenNumber}-${order.id}${ext}`;
  return formatSumatraCommandPreview({
    printerName: order.assignedPrinterName,
    filePath: tempPath,
    copies: order.copies,
    colorMode: order.colorMode,
    paperSize: order.paperSize,
    printSide: order.printSide,
    pageRange: order.pageRange,
  });
}

function sendAgentTemplate(
  req: express.Request,
  res: express.Response,
  fileName: string,
  downloadName: string,
  contentType: string,
): void {
  const filePath = path.join(AGENT_DIR, fileName);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'এজেন্ট ফাইলটি সার্ভারে পাওয়া যায়নি।' });
    return;
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const injected = raw.replaceAll('__SERVER_URL__', getRequestOrigin(req));
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.send(injected);
}

// Active SSE subscribers per shopId
const sseClients = new Map<string, Set<express.Response>>();

function broadcastShopEvent(shopId: string, event: string, payload: unknown): void {
  const clients = sseClients.get(shopId);
  if (!clients || clients.size === 0) return;
  const serialized = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    res.write(serialized);
  }
}

function buildSummary(shopId: string): DashboardSummary {
  const db = loadDb();
  const shop = db.shops.find((s) => s.id === shopId);
  const shopOrders = db.orders.filter((o) => o.shopId === shopId);
  const shopComputers = db.computers.filter((c) => c.shopId === shopId);

  const todayOrders = shopOrders.length;
  const pendingCount = shopOrders.filter((o) => o.status === 'pending').length;
  const printingCount = shopOrders.filter((o) => o.status === 'printing').length;
  const completedCount = shopOrders.filter((o) => o.status === 'completed').length;
  const failedCount = shopOrders.filter((o) => o.status === 'failed').length;

  const validRevenueOrders = shopOrders.filter((o) => o.status !== 'cancelled');
  const todayRevenue = validRevenueOrders.reduce((sum, o) => sum + o.totalPrice, 0);
  const bkashRevenue = validRevenueOrders
    .filter((o) => o.paymentMethod === 'bkash')
    .reduce((sum, o) => sum + o.totalPrice, 0);
  const cashRevenue = validRevenueOrders
    .filter((o) => o.paymentMethod === 'cash')
    .reduce((sum, o) => sum + o.totalPrice, 0);

  const deletedFilesCount = shopOrders.filter((o) => o.fileDeleted).length;
  const activePrintersCount = shopComputers.reduce(
    (sum, c) => sum + c.printers.filter((p) => p.enabled).length,
    0,
  );
  const onlineComputersCount = shopComputers.filter((c) => c.online).length;

  const shopAccess = shop
    ? evaluateSubscriptionAccess(shop)
    : { active: false, status: 'inactive' as const, daysRemaining: 0 };

  return {
    todayOrders,
    todayRevenue,
    pendingCount,
    printingCount,
    completedCount,
    failedCount,
    bkashRevenue,
    cashRevenue,
    deletedFilesCount,
    activePrintersCount,
    onlineComputersCount,
    daysLeftInPlan: shopAccess.daysRemaining,
    subscriptionStatus: shopAccess.status,
    subscriptionActive: shopAccess.active,
  };
}

function executePrintDispatch(orderId: string): void {
  const db = loadDb();
  const order = db.orders.find((o) => o.id === orderId);
  if (!order) return;
  if (!canTransitionOrderStatus(order.status, 'printing')) return;

  // Ensure a printer is assigned if available
  if (!order.assignedPrinterId) {
    const route = selectOptimalPrinter(
      { colorMode: order.colorMode, paperSize: order.paperSize, printSide: order.printSide },
      db.computers.filter((c) => c.shopId === order.shopId),
      db.orders.filter((o) => o.shopId === order.shopId),
    );
    if (route) {
      order.assignedComputerId = route.computerId;
      order.assignedPrinterId = route.printerId;
      order.assignedPrinterName = route.printerName;
    }
  }

  order.status = 'printing';
  order.errorMessage = undefined;
  order.printedAt = new Date().toISOString();
  order.printCommand = buildOrderPrintCommand(order);

  const assignedComputer = db.computers.find(
    (c) => c.id === order.assignedComputerId && c.shopId === order.shopId,
  );
  const printer = assignedComputer?.printers.find((p) => p.id === order.assignedPrinterId);
  if (printer) printer.status = 'busy';

  const isRealAgent = Boolean(assignedComputer && !assignedComputer.isDemo);

  appendAgentLog(db, {
    shopId: order.shopId,
    computerId: assignedComputer?.id,
    hostname: assignedComputer?.hostname || 'UNASSIGNED',
    level: 'info',
    message: isRealAgent
      ? `টোকেন #${order.tokenNumber} (${order.fileName}) আসল এজেন্টের পোলিংয়ের অপেক্ষায় পাঠানো হয়েছে।`
      : `টোকেন #${order.tokenNumber} (${order.fileName}) ডেমো ভার্চুয়াল এজেন্টে পাঠানো হয়েছে।`,
  });

  saveDb(db);
  broadcastShopEvent(order.shopId, 'order-updated', { order, summary: buildSummary(order.shopId) });
  broadcastShopEvent(order.shopId, 'devices-updated', { summary: buildSummary(order.shopId) });

  // Real paired agents pull the binary file via GET /api/agent/jobs/:orderId/file and confirm via POST /status
  if (isRealAgent) return;

  setTimeout(() => {
    const latestDb = loadDb();
    const latestOrder = latestDb.orders.find((o) => o.id === orderId);
    if (!latestOrder || latestOrder.status !== 'printing') return;

    latestOrder.status = 'completed';
    latestOrder.completedAt = new Date().toISOString();
    wipeEphemeralFile(latestOrder.id);
    latestOrder.fileAvailable = false;
    latestOrder.fileDeleted = true;
    latestOrder.fileDeletedAt = new Date().toISOString();

    const latestComputer = latestDb.computers.find(
      (c) => c.id === latestOrder.assignedComputerId && c.shopId === latestOrder.shopId,
    );
    const latestPrinter = latestComputer?.printers.find((p) => p.id === latestOrder.assignedPrinterId);
    if (latestPrinter) {
      latestPrinter.status = 'ready';
      latestPrinter.totalPrintedJobs += 1;
    }
    if (latestComputer) {
      latestComputer.lastPrintedJob = {
        tokenNumber: latestOrder.tokenNumber,
        fileName: latestOrder.fileName,
        printerName: latestOrder.assignedPrinterName || 'Demo Printer',
        at: latestOrder.completedAt,
      };
    }

    appendAgentLog(latestDb, {
      shopId: latestOrder.shopId,
      computerId: latestComputer?.id,
      hostname: latestComputer?.hostname || 'COUNTER-PC-01',
      level: 'success',
      message: `টোকেন #${latestOrder.tokenNumber} (${latestOrder.fileName}) SumatraPDF সিমুলেশন সম্পন্ন — ফাইল মুছে ফেলা হয়েছে।`,
    });

    saveDb(latestDb);
    broadcastShopEvent(latestOrder.shopId, 'order-updated', {
      order: latestOrder,
      summary: buildSummary(latestOrder.shopId),
    });
    broadcastShopEvent(latestOrder.shopId, 'devices-updated', {
      summary: buildSummary(latestOrder.shopId),
    });
  }, 1900);
}

// 24-hour automatic expiry & secure file wipe sweep
setInterval(() => {
  const db = loadDb();
  let changed = false;
  const now = Date.now();
  for (const order of db.orders) {
    if (
      (order.status === 'pending' || order.status === 'failed') &&
      new Date(order.expiresAt).getTime() <= now
    ) {
      order.status = 'cancelled';
      order.fileDeleted = true;
      order.fileAvailable = false;
      order.fileDeletedAt = new Date().toISOString();
      order.errorMessage = '২৪ ঘণ্টার মধ্যে প্রিন্ট না হওয়ায় অর্ডারটি বাতিল ও ফাইল মুছে ফেলা হয়েছে।';
      wipeEphemeralFile(order.id);
      changed = true;
    }
  }
  if (changed) saveDb(db);
}, 60_000);

// === SSE Stream ===
app.get('/api/shop/:shopId/stream', (req, res) => {
  const { shopId } = req.params;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let set = sseClients.get(shopId);
  if (!set) {
    set = new Set();
    sseClients.set(shopId, set);
  }
  set.add(res);

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 20_000);

  req.on('close', () => {
    clearInterval(keepAlive);
    set?.delete(res);
  });
});

// === Health Check (Parity with Cloudflare Workers) ===
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    runtime: 'node-express-preview',
    database: 'local-json',
    fileStorage: 'ephemeral-memory',
  });
});

app.post('/api/auth/logout', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/auth/me', (_req, res) => {
  const db = loadDb();
  const demoShop = db.shops[0];
  res.json({ authenticated: true, shop: demoShop, summary: buildSummary(demoShop.id) });
});

// === Auth / Shop Bootstrap ===
app.post('/api/auth/login', (req, res) => {
  const db = loadDb();
  const body = req.body as {
    email?: string;
    password?: string;
    name?: string;
    createNewShop?: boolean;
    shopName?: string;
    phone?: string;
    address?: string;
    slug?: string;
  };

  if (body.createNewShop) {
    const shopName = body.shopName?.trim() ?? '';
    const phone = body.phone?.trim() ?? '';
    const address = body.address?.trim() ?? '';
    if (!shopName || !phone || !address) {
      res.status(400).json({ error: 'দোকানের নাম, মোবাইল নম্বর ও ঠিকানা আবশ্যক।' });
      return;
    }
    if (!validateBdPhone(phone)) {
      res.status(400).json({ error: 'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।' });
      return;
    }
    let slug = body.slug?.trim() ? slugifyShopName(body.slug.trim()) : slugifyShopName(shopName);
    if (db.shops.some((s) => s.slug === slug)) {
      slug = `${slug}-${Math.floor(10 + Math.random() * 89)}`;
    }
    const newShop: Shop = {
      id: `shop-${crypto.randomUUID().slice(0, 8)}`,
      slug,
      name: shopName,
      ownerName: body.name?.trim() || 'দোকান মালিক',
      ownerEmail: body.email?.trim() || `${slug}@ozzylprinting.local`,
      phone,
      address,
      autoPrint: false,
      soundAlert: true,
      cashEnabled: true,
      bkashEnabled: false,
      bkashMerchantNumber: '',
      bkashAppKeyConfigured: false,
      pricing: {
        bwA4Single: 3,
        bwA4Duplex: 5,
        colorA4Single: 10,
        colorA4Duplex: 18,
        legalMultiplier: 1.5,
        a3Multiplier: 2,
      },
      subscriptionStatus: 'active',
      trialEndsAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
      subscriptionEndsAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
      referralBalance: 0,
      licensedDevices: 1,
      nextTokenNumber: 1,
      createdAt: new Date().toISOString(),
    };
    db.shops.push(newShop);
    saveDb(db);
    res.status(201).json({ shop: newShop, summary: buildSummary(newShop.id) });
    return;
  }

  const demoShop = db.shops[0];
  res.json({ shop: demoShop, summary: buildSummary(demoShop.id) });
});

app.get('/api/shops/:slug', (req, res) => {
  const db = loadDb();
  const shop = db.shops.find((s) => s.slug === req.params.slug) ?? null;
  if (!shop) {
    res.status(404).json({ error: 'দোকান পাওয়া যায়নি।' });
    return;
  }
  const computers = db.computers.filter((c) => c.shopId === shop.id);
  const activeOrders = db.orders.filter(
    (o) => o.shopId === shop.id && (o.status === 'pending' || o.status === 'printing'),
  );
  const supportsColor = computers.some(
    (c) => c.online && c.printers.some((p) => p.enabled && p.supportsColor),
  );
  const supportsA3 = computers.some(
    (c) => c.online && c.printers.some((p) => p.enabled && p.paperSizes.includes('A3')),
  );
  const supportsDuplex = computers.some(
    (c) => c.online && c.printers.some((p) => p.enabled && p.supportsDuplex),
  );
  const availablePaperSizes = Array.from(
    new Set(
      computers
        .filter((c) => c.online)
        .flatMap((c) => c.printers.filter((p) => p.enabled).flatMap((p) => p.paperSizes)),
    ),
  );

  res.json({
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
    capabilities: { supportsColor, supportsA3, supportsDuplex, availablePaperSizes },
    acceptingOrders: evaluateSubscriptionAccess(shop).active,
    activeQueueCount: activeOrders.length,
  });
});

app.get('/api/shop', (req, res) => {
  const db = loadDb();
  const slug = typeof req.query.slug === 'string' ? req.query.slug : undefined;
  const shopId = typeof req.query.shopId === 'string' ? req.query.shopId : undefined;
  const shop =
    (shopId && db.shops.find((s) => s.id === shopId)) ||
    (slug && db.shops.find((s) => s.slug === slug)) ||
    db.shops[0];
  res.json({ shop, summary: buildSummary(shop.id) });
});

const previewBkashSecrets = new Map<
  string,
  { appKey?: string; appSecret?: string; username?: string; password?: string }
>();

app.patch('/api/shop/:shopId/settings', (req, res) => {
  const db = loadDb();
  const shop = db.shops.find((s) => s.id === req.params.shopId);
  if (!shop) {
    res.status(404).json({ error: 'দোকান পাওয়া যায়নি।' });
    return;
  }

  const body = req.body as Partial<Shop> & {
    bkashAppKey?: string;
    bkashAppSecret?: string;
    bkashUsername?: string;
    bkashPassword?: string;
    clearBkashCredentials?: boolean;
  };
  if (typeof body.name === 'string' && body.name.trim()) shop.name = body.name.trim();
  if (typeof body.address === 'string' && body.address.trim()) shop.address = body.address.trim();
  if (typeof body.phone === 'string' && body.phone.trim()) shop.phone = body.phone.trim();
  if (typeof body.autoPrint === 'boolean') shop.autoPrint = body.autoPrint;
  if (typeof body.soundAlert === 'boolean') shop.soundAlert = body.soundAlert;
  if (typeof body.cashEnabled === 'boolean') shop.cashEnabled = body.cashEnabled;
  if (typeof body.bkashEnabled === 'boolean') shop.bkashEnabled = body.bkashEnabled;
  if (typeof body.bkashSandbox === 'boolean') shop.bkashSandbox = body.bkashSandbox;
  if (typeof body.bkashMerchantNumber === 'string') {
    shop.bkashMerchantNumber = body.bkashMerchantNumber.trim();
  }
  if (body.clearBkashCredentials) {
    previewBkashSecrets.delete(shop.id);
    shop.bkashAppKeyConfigured = false;
    shop.bkashAppKeyLast4 = undefined;
  } else {
    const existing = previewBkashSecrets.get(shop.id) ?? {};
    if (typeof body.bkashAppKey === 'string' && body.bkashAppKey.trim()) existing.appKey = body.bkashAppKey.trim();
    if (typeof body.bkashAppSecret === 'string' && body.bkashAppSecret.trim()) existing.appSecret = body.bkashAppSecret.trim();
    if (typeof body.bkashUsername === 'string' && body.bkashUsername.trim()) existing.username = body.bkashUsername.trim();
    if (typeof body.bkashPassword === 'string' && body.bkashPassword.trim()) existing.password = body.bkashPassword.trim();
    if (existing.appKey || existing.appSecret || existing.username || existing.password) {
      previewBkashSecrets.set(shop.id, existing);
    }
    if (existing.appKey && existing.appSecret) {
      shop.bkashAppKeyConfigured = true;
      shop.bkashAppKeyLast4 = existing.appKey.slice(-4);
    }
  }
  if (body.pricing) {
    const p = body.pricing;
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
    shop.pricing = {
      bwA4Single: Math.max(0.5, Number(p.bwA4Single) || shop.pricing.bwA4Single),
      bwA4Duplex: Math.max(1, Number(p.bwA4Duplex) || shop.pricing.bwA4Duplex),
      colorA4Single: Math.max(1, Number(p.colorA4Single) || shop.pricing.colorA4Single),
      colorA4Duplex: Math.max(2, Number(p.colorA4Duplex) || shop.pricing.colorA4Duplex),
      legalMultiplier: Math.max(0.5, Number(p.legalMultiplier) || shop.pricing.legalMultiplier),
      a3Multiplier: Math.max(0.5, Number(p.a3Multiplier) || shop.pricing.a3Multiplier),
      paperMultipliers: sanitizeMultipliers(p.paperMultipliers, shop.pricing.paperMultipliers),
      enabledPaperSizes: Array.isArray(p.enabledPaperSizes)
        ? normalizePaperSizes(p.enabledPaperSizes, ['A4'])
        : shop.pricing.enabledPaperSizes,
    };
  }

  saveDb(db);
  broadcastShopEvent(shop.id, 'shop-updated', { shop, summary: buildSummary(shop.id) });
  res.json({ shop, summary: buildSummary(shop.id) });
});

// === Orders ===
app.get('/api/shop/:shopId/orders', (req, res) => {
  const db = loadDb();
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
  let list = db.orders.filter((o) => o.shopId === req.params.shopId);
  if (statusFilter && statusFilter !== 'all') {
    list = list.filter((o) => o.status === statusFilter);
  }
  list = [...list].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ orders: list, summary: buildSummary(req.params.shopId) });
});

app.get('/api/orders/:orderId', (req, res) => {
  const db = loadDb();
  const order = db.orders.find((o) => o.id === req.params.orderId);
  if (!order) {
    res.status(404).json({ error: 'অর্ডার পাওয়া যায়নি।' });
    return;
  }
  const shop = db.shops.find((s) => s.id === order.shopId);
  const queueAhead = getQueueAheadCount(order, db.orders);
  res.json({
    order,
    shopName: shop?.name ?? 'ওজিল প্রিন্টিং দোকান',
    shopPhone: shop?.phone ?? '',
    shopAddress: shop?.address ?? '',
    queueAhead,
  });
});

app.post('/api/shops/:slug/orders', (req, res) => {
  const db = loadDb();
  const shop = db.shops.find((s) => s.slug === req.params.slug);
  if (!shop) {
    res.status(404).json({ error: 'দোকান পাওয়া যায়নি।' });
    return;
  }

  const subAccess = evaluateSubscriptionAccess(shop);
  if (!subAccess.active) {
    res.status(402).json({
      error: 'এই দোকানটির সাবস্ক্রিপশন বর্তমানে বন্ধ বা মেয়াদোত্তীর্ণ। অনুগ্রহ করে দোকানদারের সাথে যোগাযোগ করুন।',
      code: 'SUBSCRIPTION_REQUIRED',
    });
    return;
  }

  const body = req.body as {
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
  };

  const customerName = body.customerName?.trim() ?? '';
  const customerPhone = body.customerPhone?.trim() ?? '';
  const fileName = body.fileName?.trim() ?? '';

  if (!fileName) {
    res.status(400).json({ error: 'অনুগ্রহ করে একটি PDF বা ছবি ফাইল নির্বাচন করুন।' });
    return;
  }
  if (!customerName || customerName.length < 2) {
    res.status(400).json({ error: 'আপনার নাম লিখুন।' });
    return;
  }
  if (!validateBdPhone(customerPhone)) {
    res.status(400).json({ error: 'সঠিক মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।' });
    return;
  }

  const paymentMethod: PaymentMethod = body.paymentMethod === 'bkash' ? 'bkash' : 'cash';
  if (paymentMethod === 'bkash' && !shop.bkashEnabled) {
    res.status(400).json({ error: 'এই দোকানে বর্তমানে বিকাশ পেমেন্ট বন্ধ আছে।' });
    return;
  }
  if (paymentMethod === 'cash' && !shop.cashEnabled) {
    res.status(400).json({ error: 'এই দোকানে বর্তমানে ক্যাশ পেমেন্ট বন্ধ আছে।' });
    return;
  }

  // Estimate real PDF pages when file buffer is provided
  let detectedPages = Math.max(1, Math.min(500, Math.floor(Number(body.totalPdfPages) || 1)));
  if (body.fileDataUrl && (body.fileMimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf'))) {
    const base64Part = body.fileDataUrl.split(',')[1];
    if (base64Part) {
      try {
        const rawLatin = Buffer.from(base64Part, 'base64').toString('latin1');
        const scanned = countPdfPagesFromBuffer(rawLatin);
        if (scanned > 1) detectedPages = scanned;
      } catch {
        // Keep provided page count
      }
    }
  }

  const rangeCheck = parsePageRange(body.pageRange ?? 'all', detectedPages);
  if (!rangeCheck.valid) {
    res.status(400).json({ error: rangeCheck.error ?? 'অবৈধ পৃষ্ঠা রেঞ্জ।' });
    return;
  }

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

  const shopComputers = db.computers.filter((c) => c.shopId === shop.id);
  const shopOrders = db.orders.filter((o) => o.shopId === shop.id);
  const route = selectOptimalPrinter({ colorMode, paperSize, printSide }, shopComputers, shopOrders);

  const tokenNumber = shop.nextTokenNumber;
  shop.nextTokenNumber += 1;

  const orderId = `ord-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const newOrder: PrintOrder = {
    id: orderId,
    shopId: shop.id,
    tokenNumber,
    customerName,
    customerPhone,
    fileName,
    fileSizeBytes: Math.max(1, Math.floor(Number(body.fileSizeBytes) || 128_000)),
    fileMimeType: body.fileMimeType || 'application/pdf',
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
    paymentStatus: paymentMethod === 'bkash' ? 'paid' : 'unpaid',
    bkashTrxId:
      paymentMethod === 'bkash'
        ? body.bkashTrxId?.trim() || `BK${Math.random().toString(36).slice(2, 10).toUpperCase()}`
        : undefined,
    status: 'pending',
    assignedComputerId: route?.computerId,
    assignedPrinterId: route?.printerId,
    assignedPrinterName: route?.printerName,
    fileDeleted: false,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };

  if (body.fileDataUrl) {
    const stored = storeEphemeralFile(orderId, body.fileDataUrl, newOrder.fileMimeType, newOrder.fileName);
    if (stored) {
      newOrder.fileSha256 = stored.sha256;
      newOrder.fileAvailable = true;
      newOrder.fileSizeBytes = stored.sizeBytes;
    }
  }
  newOrder.printCommand = buildOrderPrintCommand(newOrder);

  db.orders.unshift(newOrder);
  appendAgentLog(db, {
    shopId: shop.id,
    computerId: route?.computerId,
    hostname: db.computers.find((c) => c.id === route?.computerId)?.hostname || 'SYSTEM',
    level: 'info',
    message: `নতুন অর্ডার #${tokenNumber} (${newOrder.fileName})${newOrder.fileSha256 ? ` · SHA-256 সংরক্ষিত` : ''} কিউতে যুক্ত হয়েছে।`,
  });
  saveDb(db);

  broadcastShopEvent(shop.id, 'order-created', {
    order: newOrder,
    summary: buildSummary(shop.id),
  });

  if (shop.autoPrint) {
    setTimeout(() => executePrintDispatch(newOrder.id), 600);
  }

  res.status(201).json({
    order: newOrder,
    queueAhead: getQueueAheadCount(newOrder, db.orders),
    routeReason: route?.reason ?? null,
  });
});

app.post('/api/orders/print-batch', (req, res) => {
  const { orderIds } = req.body as { orderIds?: string[] };
  if (!Array.isArray(orderIds) || orderIds.length === 0) {
    res.status(400).json({ error: 'কমপক্ষে একটি অর্ডার নির্বাচন করুন।' });
    return;
  }
  const db = loadDb();
  const firstOrder = db.orders.find((o) => orderIds.includes(o.id));
  if (firstOrder) {
    const shop = db.shops.find((s) => s.id === firstOrder.shopId);
    if (shop) {
      const access = evaluateSubscriptionAccess(shop);
      if (!access.active) {
        res.status(402).json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' });
        return;
      }
    }
  }
  const started: string[] = [];
  for (const id of orderIds) {
    const order = db.orders.find((o) => o.id === id);
    if (order && (order.status === 'pending' || order.status === 'failed')) {
      started.push(id);
    }
  }
  for (const id of started) {
    executePrintDispatch(id);
  }
  res.json({ startedCount: started.length, startedIds: started });
});

app.post('/api/orders/:orderId/mark-paid', (req, res) => {
  const db = loadDb();
  const order = db.orders.find((o) => o.id === req.params.orderId);
  if (!order) {
    res.status(404).json({ error: 'অর্ডার পাওয়া যায়নি।' });
    return;
  }
  order.paymentStatus = 'paid';
  saveDb(db);
  broadcastShopEvent(order.shopId, 'order-updated', { order, summary: buildSummary(order.shopId) });
  res.json({ order, summary: buildSummary(order.shopId) });
});

app.post('/api/orders/:orderId/retry', (req, res) => {
  const db = loadDb();
  const order = db.orders.find((o) => o.id === req.params.orderId);
  if (!order) {
    res.status(404).json({ error: 'অর্ডার পাওয়া যায়নি।' });
    return;
  }
  const shop = db.shops.find((s) => s.id === order.shopId);
  if (shop) {
    const access = evaluateSubscriptionAccess(shop);
    if (!access.active) {
      res.status(402).json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' });
      return;
    }
  }
  executePrintDispatch(order.id);
  res.json({ ok: true });
});

app.post('/api/orders/:orderId/fail', (req, res) => {
  const db = loadDb();
  const order = db.orders.find((o) => o.id === req.params.orderId);
  if (!order) {
    res.status(404).json({ error: 'অর্ডার পাওয়া যায়নি।' });
    return;
  }
  order.status = 'failed';
  order.errorMessage = 'কাগজ আটকে গেছে বা প্রিন্টার সাড়া দেয়নি।';
  saveDb(db);
  broadcastShopEvent(order.shopId, 'order-updated', { order, summary: buildSummary(order.shopId) });
  res.json({ order, summary: buildSummary(order.shopId) });
});

app.post('/api/orders/:orderId/cancel', (req, res) => {
  const db = loadDb();
  const order = db.orders.find((o) => o.id === req.params.orderId);
  if (!order) {
    res.status(404).json({ error: 'অর্ডার পাওয়া যায়নি।' });
    return;
  }
  order.status = 'cancelled';
  wipeEphemeralFile(order.id);
  order.fileAvailable = false;
  order.fileDeleted = true;
  order.fileDeletedAt = new Date().toISOString();
  saveDb(db);
  broadcastShopEvent(order.shopId, 'order-updated', { order, summary: buildSummary(order.shopId) });
  res.json({ order, summary: buildSummary(order.shopId) });
});

// === Devices & Real Authenticated Print Agent ===
app.get('/api/shop/:shopId/devices', (req, res) => {
  const db = loadDb();
  const shop = db.shops.find((s) => s.id === req.params.shopId);
  const computers = db.computers
    .filter((c) => c.shopId === req.params.shopId)
    .map(stripSensitiveComputer);
  const activeCode = db.pairingCodes.find(
    (p) => p.shopId === req.params.shopId && !p.used && !isPairingCodeExpired(p.expiresAt),
  );
  const agentLogs = db.agentLogs.filter((l) => l.shopId === req.params.shopId).slice(0, 25);
  res.json({
    computers,
    licensedDevices: shop?.licensedDevices ?? 1,
    activePairingCode: activeCode ?? null,
    agentLogs,
    summary: buildSummary(req.params.shopId),
  });
});

app.post('/api/shop/:shopId/pairing-code', (req, res) => {
  const db = loadDb();
  const shop = db.shops.find((s) => s.id === req.params.shopId);
  if (!shop) {
    res.status(404).json({ error: 'দোকান পাওয়া যায়নি।' });
    return;
  }
  const access = evaluateSubscriptionAccess(shop);
  if (!access.active) {
    appendAgentLog(db, {
      shopId: shop.id,
      hostname: 'LICENSE-GATE',
      level: 'error',
      message: 'সক্রিয় সাবস্ক্রিপশন না থাকায় পেয়ারিং কোড তৈরি ব্লক করা হয়েছে (HTTP 402)।',
    });
    saveDb(db);
    res.status(402).json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' });
    return;
  }

  const code = generatePairingCode(6);
  const entry = {
    code,
    shopId: req.params.shopId,
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    used: false,
  };
  db.pairingCodes = db.pairingCodes.filter((p) => p.shopId !== req.params.shopId || p.used);
  db.pairingCodes.push(entry);
  appendAgentLog(db, {
    shopId: req.params.shopId,
    hostname: 'DASHBOARD',
    level: 'info',
    message: `নতুন ১৫ মিনিটের পেয়ারিং কোড তৈরি হয়েছে (${code})।`,
  });
  saveDb(db);
  res.status(201).json({ pairingCode: entry });
});

app.post('/api/agent/pair', (req, res) => {
  const db = loadDb();
  const body = req.body as {
    code?: string;
    hostname?: string;
    osVersion?: string;
    agentVersion?: string;
    isDemo?: boolean;
    printers?: WindowsPrinterRaw[];
  };
  const normalizedCode = body.code?.trim().toUpperCase() ?? '';
  const pairing = db.pairingCodes.find(
    (p) => p.code === normalizedCode && !p.used && !isPairingCodeExpired(p.expiresAt),
  );
  if (!pairing) {
    res.status(400).json({ error: 'পেয়ারিং কোডটি ভুল অথবা ১৫ মিনিটের মেয়াদ শেষ হয়ে গেছে।' });
    return;
  }

  const shop = db.shops.find((s) => s.id === pairing.shopId);
  if (!shop) {
    res.status(404).json({ error: 'দোকান পাওয়া যায়নি।' });
    return;
  }
  const access = evaluateSubscriptionAccess(shop);
  if (!access.active) {
    appendAgentLog(db, {
      shopId: shop.id,
      hostname: body.hostname?.trim() || 'UNLICENSED-PC',
      level: 'error',
      message: 'সক্রিয় সাবস্ক্রিপশন না থাকায় Windows এজেন্ট পেয়ারিং বাতিল করা হয়েছে (HTTP 402)।',
    });
    saveDb(db);
    res.status(402).json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' });
    return;
  }

  pairing.used = true;
  const hostname = body.hostname?.trim() || `SHOP-PC-${Math.floor(10 + Math.random() * 89)}`;
  const discovered = Array.isArray(body.printers) ? normalizeDiscoveredPrinters(body.printers) : [];
  const currentEnabledPrinters = db.computers
    .filter((c) => c.shopId === shop.id)
    .reduce((sum, c) => sum + c.printers.filter((p) => p.enabled).length, 0);
  const canAutoEnableFirst = currentEnabledPrinters < shop.licensedDevices;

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

  const agentToken = crypto.randomBytes(24).toString('hex');
  const isDemo = Boolean(body.isDemo);
  const newComputer: AgentComputer = {
    id: `pc-${crypto.randomUUID().slice(0, 8)}`,
    shopId: pairing.shopId,
    hostname,
    osVersion: body.osVersion?.trim() || 'Windows 10 Pro (64-bit)',
    agentVersion: body.agentVersion?.trim() || '1.0.0',
    isDemo,
    agentToken,
    online: true,
    lastHeartbeatAt: new Date().toISOString(),
    pairedAt: new Date().toISOString(),
    printers,
  };

  db.computers.push(newComputer);
  appendAgentLog(db, {
    shopId: pairing.shopId,
    computerId: newComputer.id,
    hostname: newComputer.hostname,
    level: 'success',
    message: isDemo
      ? `ডেমো টেস্ট কম্পিউটার যুক্ত হয়েছে (${printers.length}টি প্রিন্টার)।`
      : `আসল Print Agent পেয়ার হয়েছে — ${printers.length}টি প্রিন্টার শনাক্ত।`,
  });
  saveDb(db);
  broadcastShopEvent(pairing.shopId, 'devices-updated', {
    computer: stripSensitiveComputer(newComputer),
  });
  res.status(201).json({ computer: stripSensitiveComputer(newComputer), agentToken });
});

app.post('/api/agent/heartbeat', (req, res) => {
  const db = loadDb();
  const body = req.body as {
    computerId?: string;
    agentVersion?: string;
    printers?: WindowsPrinterRaw[];
  };
  const auth = authenticateAgentComputer(req, db, body.computerId);
  if (!auth.computer) {
    res.status(auth.status ?? 401).json({ error: auth.error });
    return;
  }
  const computer = auth.computer;
  const shop = db.shops.find((s) => s.id === computer.shopId);
  if (shop) {
    const access = evaluateSubscriptionAccess(shop);
    if (!access.active) {
      res.status(402).json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' });
      return;
    }
  }
  computer.online = true;
  computer.lastHeartbeatAt = new Date().toISOString();
  if (body.agentVersion?.trim()) computer.agentVersion = body.agentVersion.trim();

  if (Array.isArray(body.printers) && body.printers.length > 0) {
    const discovered = normalizeDiscoveredPrinters(body.printers);
    if (discovered.length > 0) {
      const existingByName = new Map(computer.printers.map((p) => [p.name.toLowerCase(), p]));
      computer.printers = discovered.map((d) => {
        const existing = existingByName.get(d.name.toLowerCase());
        if (existing) {
          const shouldUpgradePaperSizes =
            existing.paperSizes.length === 0 ||
            (existing.paperSizes.length === 1 && existing.paperSizes[0] === 'A4' && d.paperSizes.length > 1);
          const nextPaperSizes = shouldUpgradePaperSizes ? d.paperSizes : existing.paperSizes;
          return {
            ...existing,
            model: d.model,
            connection: d.connection,
            supportsColor: d.supportsColor,
            supportsDuplex: d.supportsDuplex,
            paperSizes: nextPaperSizes,
            status: existing.status === 'busy' ? 'busy' : d.status,
          };
        }
        return {
          id: `prt-${crypto.randomUUID().slice(0, 6)}`,
          ...d,
          enabled: false,
          totalPrintedJobs: 0,
        };
      });
    }
  }

  saveDb(db);
  broadcastShopEvent(computer.shopId, 'devices-updated', {
    summary: buildSummary(computer.shopId),
  });
  res.json({ ok: true, computer: stripSensitiveComputer(computer) });
});

app.patch('/api/shop/:shopId/computers/:computerId/printers/:printerId', (req, res) => {
  const db = loadDb();
  const shop = db.shops.find((s) => s.id === req.params.shopId);
  const computer = db.computers.find(
    (c) => c.id === req.params.computerId && c.shopId === req.params.shopId,
  );
  const printer = computer?.printers.find((p) => p.id === req.params.printerId);
  if (!printer || !shop) {
    res.status(404).json({ error: 'প্রিন্টার পাওয়া যায়নি।' });
    return;
  }
  const body = req.body as {
    enabled?: boolean;
    status?: 'ready' | 'busy' | 'offline' | 'paper_jam';
    paperSizes?: PaperSize[];
  };
  if (typeof body.enabled === 'boolean') {
    if (body.enabled && !printer.enabled) {
      const access = evaluateSubscriptionAccess(shop);
      if (!access.active) {
        res.status(402).json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' });
        return;
      }
      const activeCount = db.computers
        .filter((c) => c.shopId === shop.id)
        .reduce((sum, c) => sum + c.printers.filter((p) => p.enabled).length, 0);
      if (activeCount >= shop.licensedDevices) {
        res.status(402).json({
          error: `আপনার প্ল্যানে সর্বোচ্চ ${shop.licensedDevices}টি প্রিন্টার চালু করা যাবে। আরও প্রিন্টার চালু করতে বিল ও পেমেন্ট পেজ থেকে ডিভাইস লাইসেন্স বাড়ান।`,
          code: 'DEVICE_LIMIT_REACHED',
        });
        return;
      }
    }
    printer.enabled = body.enabled;
    printer.status = body.enabled ? 'ready' : 'offline';
  }
  if (body.status) printer.status = body.status;
  if (Array.isArray(body.paperSizes)) {
    printer.paperSizes = normalizePaperSizes(body.paperSizes, ['A4']);
  }
  saveDb(db);
  broadcastShopEvent(req.params.shopId, 'devices-updated', { summary: buildSummary(req.params.shopId) });
  res.json({ printer, summary: buildSummary(req.params.shopId) });
});

app.delete('/api/shop/:shopId/computers/:computerId', (req, res) => {
  const db = loadDb();
  db.computers = db.computers.filter(
    (c) => !(c.id === req.params.computerId && c.shopId === req.params.shopId),
  );
  saveDb(db);
  broadcastShopEvent(req.params.shopId, 'devices-updated', { summary: buildSummary(req.params.shopId) });
  res.json({ ok: true });
});

app.get('/api/agent/jobs', (req, res) => {
  const db = loadDb();
  const computerId = typeof req.query.computerId === 'string' ? req.query.computerId : '';
  const auth = authenticateAgentComputer(req, db, computerId || undefined);
  if (!auth.computer) {
    res.status(auth.status ?? 401).json({ error: auth.error });
    return;
  }
  const shop = db.shops.find((s) => s.id === auth.computer?.shopId);
  if (shop) {
    const access = evaluateSubscriptionAccess(shop);
    if (!access.active) {
      res.status(402).json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' });
      return;
    }
  }

  const jobs = db.orders
    .filter((o) => o.assignedComputerId === auth.computer?.id && o.status === 'printing')
    .map((o) => ({
      id: o.id,
      tokenNumber: o.tokenNumber,
      printerName: o.assignedPrinterName,
      fileName: o.fileName,
      fileMimeType: o.fileMimeType,
      fileSizeBytes: o.fileSizeBytes,
      fileSha256: o.fileSha256 ?? null,
      fileAvailable: ephemeralFiles.has(o.id),
      copies: o.copies,
      paperSize: o.paperSize,
      printSide: o.printSide,
      colorMode: o.colorMode,
      pageRange: o.pageRange,
      printCommand: o.printCommand ?? buildOrderPrintCommand(o),
    }));
  res.json({ jobs, polledAt: new Date().toISOString() });
});

app.get('/api/agent/jobs/:orderId/file', (req, res) => {
  const db = loadDb();
  const auth = authenticateAgentComputer(req, db);
  if (!auth.computer) {
    res.status(auth.status ?? 401).json({ error: auth.error });
    return;
  }
  const shop = db.shops.find((s) => s.id === auth.computer?.shopId);
  if (shop) {
    const access = evaluateSubscriptionAccess(shop);
    if (!access.active) {
      res.status(402).json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' });
      return;
    }
  }

  const order = db.orders.find((o) => o.id === req.params.orderId);
  if (!order) {
    res.status(404).json({ error: 'অর্ডার পাওয়া যায়নি।' });
    return;
  }
  if (order.shopId !== auth.computer.shopId) {
    res.status(403).json({ error: 'এই অর্ডারে প্রবেশের অনুমতি নেই।' });
    return;
  }

  const fileRecord = ephemeralFiles.get(order.id);
  if (!fileRecord) {
    res.status(404).json({ error: 'ফাইলটি ইতিমধ্যেই মুছে ফেলা হয়েছে বা সার্ভারে সংরক্ষিত নেই।' });
    return;
  }

  appendAgentLog(db, {
    shopId: order.shopId,
    computerId: auth.computer.id,
    hostname: auth.computer.hostname,
    level: 'info',
    message: `টোকেন #${order.tokenNumber} (${fileRecord.fileName}) বাইনারি ফাইল এজেন্ট ডাউনলোড করেছে।`,
  });
  saveDb(db);
  broadcastShopEvent(order.shopId, 'devices-updated', { summary: buildSummary(order.shopId) });

  res.setHeader('Content-Type', fileRecord.mimeType || 'application/octet-stream');
  res.setHeader('Content-Length', String(fileRecord.buffer.length));
  res.setHeader('X-Ozzyl-Sha256', fileRecord.sha256);
  res.setHeader('Cache-Control', 'no-store');
  res.send(fileRecord.buffer);
});

app.post('/api/agent/jobs/:orderId/status', (req, res) => {
  const db = loadDb();
  const body = req.body as {
    computerId?: string;
    status?: 'printing' | 'completed' | 'failed';
    errorMessage?: string;
  };
  const auth = authenticateAgentComputer(req, db, body.computerId);
  if (!auth.computer) {
    res.status(auth.status ?? 401).json({ error: auth.error });
    return;
  }
  const shop = db.shops.find((s) => s.id === auth.computer?.shopId);
  if (shop) {
    const access = evaluateSubscriptionAccess(shop);
    if (!access.active) {
      res.status(402).json({ error: access.reason, code: 'SUBSCRIPTION_REQUIRED' });
      return;
    }
  }

  const order = db.orders.find((o) => o.id === req.params.orderId);
  if (!order) {
    res.status(404).json({ error: 'অর্ডার পাওয়া যায়নি।' });
    return;
  }
  if (order.shopId !== auth.computer.shopId) {
    res.status(403).json({ error: 'এই অর্ডারের অবস্থা পরিবর্তনের অনুমতি নেই।' });
    return;
  }

  const printer = auth.computer.printers.find((p) => p.id === order.assignedPrinterId);

  if (body.status === 'completed') {
    order.status = 'completed';
    order.completedAt = new Date().toISOString();
    order.errorMessage = undefined;
    wipeEphemeralFile(order.id);
    order.fileAvailable = false;
    order.fileDeleted = true;
    order.fileDeletedAt = order.completedAt;
    if (printer) {
      printer.status = 'ready';
      printer.totalPrintedJobs += 1;
    }
    auth.computer.lastPrintedJob = {
      tokenNumber: order.tokenNumber,
      fileName: order.fileName,
      printerName: order.assignedPrinterName || printer?.name || 'Local Printer',
      at: order.completedAt,
    };
    appendAgentLog(db, {
      shopId: order.shopId,
      computerId: auth.computer.id,
      hostname: auth.computer.hostname,
      level: 'success',
      message: `টোকেন #${order.tokenNumber} (${order.fileName}) প্রিন্ট সম্পন্ন — সার্ভার থেকে ফাইল জিরো-ফিল করে মুছে ফেলা হয়েছে।`,
    });
  } else if (body.status === 'failed') {
    order.status = 'failed';
    order.errorMessage = body.errorMessage?.trim() || 'স্থানীয় প্রিন্টারে ত্রুটি দেখা দিয়েছে।';
    if (printer) printer.status = 'paper_jam';
    appendAgentLog(db, {
      shopId: order.shopId,
      computerId: auth.computer.id,
      hostname: auth.computer.hostname,
      level: 'error',
      message: `টোকেন #${order.tokenNumber} ব্যর্থ — ${order.errorMessage}`,
    });
  } else {
    order.status = 'printing';
    if (printer) printer.status = 'busy';
  }

  saveDb(db);
  broadcastShopEvent(order.shopId, 'order-updated', { order, summary: buildSummary(order.shopId) });
  broadcastShopEvent(order.shopId, 'devices-updated', { summary: buildSummary(order.shopId) });
  res.json({ ok: true, order, fileDeleted: order.fileDeleted });
});

app.get('/api/agent/download/exe', (_req, res) => {
  const repo = (process.env.GITHUB_REPO || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
  const tag = (process.env.GITHUB_RELEASE_TAG || 'agent-latest').trim();
  if (repo && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    const releaseUrl = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/Ozzyl-Print-Agent-v1.0.0.exe`;
    res.redirect(302, releaseUrl);
    return;
  }
  // Fallback seamlessly to the ready-to-run Windows package until GITHUB_REPO is configured
  res.redirect(302, '/api/agent/download/zip');
});

app.get('/api/agent/download/zip', (req, res) => {
  const origin = getRequestOrigin(req);
  const files = ['Install-OzzylAgent.bat', 'ozzyl-agent.ps1', 'ozzyl-agent.mjs', 'README.md'];
  const entries: Array<{ name: string; content: Buffer }> = [];
  for (const fileName of files) {
    const fullPath = path.join(AGENT_DIR, fileName);
    if (!fs.existsSync(fullPath)) continue;
    const content = fs.readFileSync(fullPath, 'utf8').replaceAll('__SERVER_URL__', origin);
    entries.push({ name: `Ozzyl-Windows-Agent/${fileName}`, content: Buffer.from(content, 'utf8') });
  }

  if (entries.length === 0) {
    res.status(404).json({ error: 'উইন্ডোজ এজেন্ট প্যাকেজ পাওয়া যায়নি।' });
    return;
  }

  const zipBuffer = buildZipArchive(entries);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="Ozzyl-Windows-Agent-v1.0.0.zip"');
  res.setHeader('Content-Length', String(zipBuffer.length));
  res.send(zipBuffer);
});

app.get('/api/agent/download/ps1', (req, res) => {
  sendAgentTemplate(
    req,
    res,
    'ozzyl-agent.ps1',
    'ozzyl-agent.ps1',
    'text/plain; charset=utf-8',
  );
});

app.get('/api/agent/download/bat', (req, res) => {
  sendAgentTemplate(
    req,
    res,
    'Install-OzzylAgent.bat',
    'Install-OzzylAgent.bat',
    'application/x-bat; charset=utf-8',
  );
});

app.get('/api/agent/download-script', (req, res) => {
  sendAgentTemplate(
    req,
    res,
    'ozzyl-agent.mjs',
    'ozzyl-agent.mjs',
    'application/javascript; charset=utf-8',
  );
});

app.get('/api/agent/download/readme', (req, res) => {
  sendAgentTemplate(
    req,
    res,
    'README.md',
    'Ozzyl-Agent-README.md',
    'text/markdown; charset=utf-8',
  );
});

// === Billing ===
app.get('/api/shop/:shopId/billing', (req, res) => {
  const db = loadDb();
  const shop = db.shops.find((s) => s.id === req.params.shopId);
  if (!shop) {
    res.status(404).json({ error: 'দোকান পাওয়া যায়নি।' });
    return;
  }
  const invoices = db.invoices
    .filter((i) => i.shopId === shop.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const activePrinters = db.computers
    .filter((c) => c.shopId === shop.id)
    .reduce((sum, c) => sum + c.printers.filter((p) => p.enabled).length, 0);
  const access = evaluateSubscriptionAccess(shop);

  res.json({
    ratePerDevice: MONTHLY_RATE_PER_DEVICE,
    licensedDevices: shop.licensedDevices,
    activePrinters,
    referralBalance: shop.referralBalance,
    subscriptionStatus: access.status,
    subscriptionActive: access.active,
    trialEndsAt: shop.trialEndsAt,
    subscriptionEndsAt: shop.subscriptionEndsAt,
    invoices,
  });
});

app.post('/api/shop/:shopId/billing/pay', (req, res) => {
  const db = loadDb();
  const shop = db.shops.find((s) => s.id === req.params.shopId);
  if (!shop) {
    res.status(404).json({ error: 'দোকান পাওয়া যায়নি।' });
    return;
  }
  const body = req.body as {
    deviceCount?: number;
    months?: 1 | 3 | 6 | 12;
    applyReferralCredit?: boolean;
    paymentMethod?: 'bkash' | 'nagad' | 'card';
  };
  const months: 1 | 3 | 6 | 12 =
    body.months === 3 || body.months === 6 || body.months === 12 ? body.months : 1;
  const deviceCount = Math.max(1, Math.min(200, Math.floor(Number(body.deviceCount) || shop.licensedDevices)));
  const activePrinters = db.computers
    .filter((c) => c.shopId === shop.id)
    .reduce((sum, c) => sum + c.printers.filter((p) => p.enabled).length, 0);
  if (deviceCount < activePrinters) {
    res.status(400).json({
      error: `বর্তমানে ${activePrinters}টি প্রিন্টার চালু আছে। কম ডিভাইস নিয়ে নবায়ন করতে আগে ডিভাইস ট্যাব থেকে অতিরিক্ত প্রিন্টার বন্ধ করুন।`,
    });
    return;
  }

  const bill = calculateSubscriptionBill({
    deviceCount,
    months,
    referralBalance: shop.referralBalance,
    applyReferralCredit: Boolean(body.applyReferralCredit),
  });

  const invoice: BillingInvoice = {
    id: `inv-${Date.now().toString().slice(-6)}`,
    shopId: shop.id,
    months,
    deviceCount,
    ratePerDevice: MONTHLY_RATE_PER_DEVICE,
    subtotal: bill.subtotal,
    termDiscountAmount: bill.termDiscountAmount,
    referralCreditUsed: bill.referralCreditUsed,
    totalPayable: bill.totalPayable,
    paymentMethod: body.paymentMethod === 'nagad' || body.paymentMethod === 'card' ? body.paymentMethod : 'bkash',
    trxId: `MDR${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
    status: 'paid',
    createdAt: new Date().toISOString(),
  };

  shop.subscriptionStatus = 'active';
  shop.licensedDevices = deviceCount;
  shop.referralBalance = Math.max(0, shop.referralBalance - bill.referralCreditUsed);
  const currentEnd = Math.max(Date.now(), new Date(shop.subscriptionEndsAt).getTime());
  shop.subscriptionEndsAt = addSubscriptionMonths(currentEnd, months);

  db.invoices.unshift(invoice);
  appendAgentLog(db, {
    shopId: shop.id,
    hostname: 'BILLING',
    level: 'success',
    message: `সাবস্ক্রিপশন সক্রিয় (${deviceCount}টি ডিভাইস · ${months} মাস · TrxID ${invoice.trxId}) — Windows এজেন্ট আনলকড।`,
  });
  saveDb(db);
  broadcastShopEvent(shop.id, 'shop-updated', { shop, summary: buildSummary(shop.id) });
  broadcastShopEvent(shop.id, 'devices-updated', { summary: buildSummary(shop.id) });
  res.status(201).json({ invoice, shop, summary: buildSummary(shop.id) });
});

app.post('/api/shop/:shopId/billing/simulate-expiry', (req, res) => {
  const db = loadDb();
  const shop = db.shops.find((s) => s.id === req.params.shopId);
  if (!shop) {
    res.status(404).json({ error: 'দোকান পাওয়া যায়নি।' });
    return;
  }
  if (shop.slug !== 'demo-print') {
    res.status(403).json({ error: 'এই লক পরীক্ষার সুবিধাটি শুধুমাত্র ডেমো দোকানের জন্য চালু আছে।' });
    return;
  }
  shop.subscriptionStatus = 'expired';
  shop.subscriptionEndsAt = new Date(Date.now() - 86_400_000).toISOString();
  appendAgentLog(db, {
    shopId: shop.id,
    hostname: 'LICENSE-GATE',
    level: 'error',
    message: 'সাবস্ক্রিপশন মেয়াদোত্তীর্ণ — Windows এজেন্ট পেয়ারিং ও প্রিন্টিং লক করা হয়েছে (HTTP 402)।',
  });
  saveDb(db);
  broadcastShopEvent(shop.id, 'shop-updated', { shop, summary: buildSummary(shop.id) });
  broadcastShopEvent(shop.id, 'devices-updated', { summary: buildSummary(shop.id) });
  res.json({ shop, summary: buildSummary(shop.id) });
});

async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.use((req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ozzyl Printing server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Ozzyl Printing server:', err);
  process.exit(1);
});
