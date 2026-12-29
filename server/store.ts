import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AgentActivityLog,
  AgentComputer,
  BillingInvoice,
  PairingCode,
  PrintOrder,
  Shop,
} from '../src/shared/types.ts';

export interface DatabaseState {
  shops: Shop[];
  computers: AgentComputer[];
  pairingCodes: PairingCode[];
  orders: PrintOrder[];
  invoices: BillingInvoice[];
  agentLogs: AgentActivityLog[];
}

export interface EphemeralFileRecord {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  sha256: string;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'mudron-store.json');

// Temporary in-memory binary buffer map — zero-filled and purged immediately after print completes or order expires
export const ephemeralFiles = new Map<string, EphemeralFileRecord>();

export function storeEphemeralFile(
  orderId: string,
  fileDataUrl: string,
  mimeType: string,
  fileName: string,
): { sha256: string; sizeBytes: number } | null {
  const commaIdx = fileDataUrl.indexOf(',');
  const base64Part = commaIdx >= 0 ? fileDataUrl.slice(commaIdx + 1) : fileDataUrl;
  if (!base64Part) return null;
  const buffer = Buffer.from(base64Part, 'base64');
  if (buffer.length === 0) return null;
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  ephemeralFiles.set(orderId, { buffer, mimeType, fileName, sha256 });
  return { sha256, sizeBytes: buffer.length };
}

export function wipeEphemeralFile(orderId: string): boolean {
  const entry = ephemeralFiles.get(orderId);
  if (!entry) return false;
  entry.buffer.fill(0);
  ephemeralFiles.delete(orderId);
  return true;
}

export function appendAgentLog(
  state: DatabaseState,
  entry: Omit<AgentActivityLog, 'id' | 'at'>,
): AgentActivityLog {
  const log: AgentActivityLog = {
    id: `log-${crypto.randomUUID().slice(0, 8)}`,
    at: new Date().toISOString(),
    ...entry,
  };
  state.agentLogs.unshift(log);
  if (state.agentLogs.length > 60) {
    state.agentLogs = state.agentLogs.slice(0, 60);
  }
  return log;
}

function isoOffsetMinutes(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

function isoOffsetDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

export function createSeedState(): DatabaseState {
  const demoShopId = 'shop-nilkhet-1';
  const demoShop: Shop = {
    id: demoShopId,
    slug: 'demo-print',
    name: 'নিউ প্রিন্ট কর্নার',
    ownerName: 'রাফি আহমেদ',
    ownerEmail: 'rafi@newprintcorner.com',
    phone: '01711-234567',
    address: 'দোকান ১৪, নীলক্ষেত বই মার্কেট, ঢাকা-১২০৫',
    autoPrint: false,
    soundAlert: true,
    cashEnabled: true,
    bkashEnabled: true,
    bkashMerchantNumber: '01711-234567',
    bkashAppKeyConfigured: true,
    pricing: {
      bwA4Single: 3,
      bwA4Duplex: 5,
      colorA4Single: 10,
      colorA4Duplex: 18,
      legalMultiplier: 1.5,
      a3Multiplier: 2,
    },
    subscriptionStatus: 'active',
    trialEndsAt: isoOffsetDays(14),
    subscriptionEndsAt: isoOffsetDays(30),
    referralBalance: 600,
    licensedDevices: 2,
    nextTokenNumber: 33,
    createdAt: isoOffsetDays(-3),
  };

  const computers: AgentComputer[] = [
    {
      id: 'pc-counter-1',
      shopId: demoShopId,
      hostname: 'COUNTER-PC-01',
      osVersion: 'Windows 11 Pro (64-bit)',
      agentVersion: '1.4.0',
      isDemo: true,
      online: true,
      lastHeartbeatAt: isoOffsetMinutes(-1),
      pairedAt: isoOffsetDays(-3),
      lastPrintedJob: {
        tokenNumber: 30,
        fileName: 'thesis-ch3.pdf',
        printerName: 'Canon iR 2520',
        at: isoOffsetMinutes(-20),
      },
      printers: [
        {
          id: 'prt-canon-ir',
          name: 'Canon iR 2520',
          model: 'Canon imageRUNNER 2520',
          connection: 'LAN',
          supportsColor: false,
          supportsDuplex: true,
          paperSizes: ['A4', 'Legal', 'A3'],
          enabled: true,
          status: 'ready',
          totalPrintedJobs: 148,
        },
        {
          id: 'prt-epson-l3250',
          name: 'Epson L3250',
          model: 'Epson EcoTank L3250',
          connection: 'USB',
          supportsColor: true,
          supportsDuplex: false,
          paperSizes: ['A4'],
          enabled: true,
          status: 'ready',
          totalPrintedJobs: 64,
        },
        {
          id: 'prt-hp-1020',
          name: 'HP LaserJet 1020 Plus',
          model: 'HP LaserJet 1020 Plus',
          connection: 'USB',
          supportsColor: false,
          supportsDuplex: false,
          paperSizes: ['A4', 'Legal'],
          enabled: false,
          status: 'offline',
          totalPrintedJobs: 29,
        },
      ],
    },
  ];

  const orders: PrintOrder[] = [
    {
      id: 'ord-27',
      shopId: demoShopId,
      tokenNumber: 27,
      customerName: 'সাদিয়া ইসলাম',
      customerPhone: '01819-445512',
      fileName: 'assignment-cse221.pdf',
      fileSizeBytes: 1_240_000,
      fileMimeType: 'application/pdf',
      totalPdfPages: 12,
      pageRange: 'সব',
      selectedPagesCount: 12,
      copies: 1,
      colorMode: 'bw',
      paperSize: 'A4',
      printSide: 'duplex',
      totalSheets: 6,
      unitPrice: 5,
      totalPrice: 30,
      paymentMethod: 'bkash',
      paymentStatus: 'paid',
      bkashTrxId: 'BL84K92P1X',
      status: 'completed',
      assignedComputerId: 'pc-counter-1',
      assignedPrinterId: 'prt-canon-ir',
      assignedPrinterName: 'Canon iR 2520',
      fileDeleted: true,
      fileDeletedAt: isoOffsetMinutes(-40),
      createdAt: isoOffsetMinutes(-45),
      printedAt: isoOffsetMinutes(-42),
      completedAt: isoOffsetMinutes(-40),
      expiresAt: isoOffsetDays(1),
    },
    {
      id: 'ord-28',
      shopId: demoShopId,
      tokenNumber: 28,
      customerName: 'তানভীর হাসান',
      customerPhone: '01722-887733',
      fileName: 'CV-final.pdf',
      fileSizeBytes: 420_000,
      fileMimeType: 'application/pdf',
      totalPdfPages: 2,
      pageRange: 'সব',
      selectedPagesCount: 2,
      copies: 1,
      colorMode: 'color',
      paperSize: 'A4',
      printSide: 'single',
      totalSheets: 2,
      unitPrice: 10,
      totalPrice: 20,
      paymentMethod: 'cash',
      paymentStatus: 'unpaid',
      status: 'pending',
      assignedComputerId: 'pc-counter-1',
      assignedPrinterId: 'prt-epson-l3250',
      assignedPrinterName: 'Epson L3250',
      fileDeleted: false,
      createdAt: isoOffsetMinutes(-6),
      expiresAt: isoOffsetDays(1),
    },
    {
      id: 'ord-29',
      shopId: demoShopId,
      tokenNumber: 29,
      customerName: 'মেহেদী করিম',
      customerPhone: '01911-334455',
      fileName: 'NID-copy.pdf',
      fileSizeBytes: 285_000,
      fileMimeType: 'application/pdf',
      totalPdfPages: 1,
      pageRange: 'সব',
      selectedPagesCount: 1,
      copies: 3,
      colorMode: 'bw',
      paperSize: 'A4',
      printSide: 'single',
      totalSheets: 3,
      unitPrice: 3,
      totalPrice: 9,
      paymentMethod: 'bkash',
      paymentStatus: 'paid',
      bkashTrxId: 'BL84M17Q9T',
      status: 'pending',
      assignedComputerId: 'pc-counter-1',
      assignedPrinterId: 'prt-canon-ir',
      assignedPrinterName: 'Canon iR 2520',
      fileDeleted: false,
      createdAt: isoOffsetMinutes(-4),
      expiresAt: isoOffsetDays(1),
    },
    {
      id: 'ord-30',
      shopId: demoShopId,
      tokenNumber: 30,
      customerName: 'নুসরাত জাহান',
      customerPhone: '01675-990011',
      fileName: 'thesis-ch3.pdf',
      fileSizeBytes: 3_620_000,
      fileMimeType: 'application/pdf',
      totalPdfPages: 48,
      pageRange: 'সব',
      selectedPagesCount: 48,
      copies: 1,
      colorMode: 'bw',
      paperSize: 'A4',
      printSide: 'duplex',
      totalSheets: 24,
      unitPrice: 5,
      totalPrice: 120,
      paymentMethod: 'bkash',
      paymentStatus: 'paid',
      bkashTrxId: 'BL84N03R6W',
      status: 'completed',
      assignedComputerId: 'pc-counter-1',
      assignedPrinterId: 'prt-canon-ir',
      assignedPrinterName: 'Canon iR 2520',
      fileDeleted: true,
      fileDeletedAt: isoOffsetMinutes(-20),
      createdAt: isoOffsetMinutes(-30),
      printedAt: isoOffsetMinutes(-24),
      completedAt: isoOffsetMinutes(-20),
      expiresAt: isoOffsetDays(1),
    },
    {
      id: 'ord-31',
      shopId: demoShopId,
      tokenNumber: 31,
      customerName: 'আরিফুল ইসলাম',
      customerPhone: '01521-409988',
      fileName: 'admit-card.pdf',
      fileSizeBytes: 512_000,
      fileMimeType: 'application/pdf',
      totalPdfPages: 1,
      pageRange: 'সব',
      selectedPagesCount: 1,
      copies: 2,
      colorMode: 'color',
      paperSize: 'A4',
      printSide: 'single',
      totalSheets: 2,
      unitPrice: 10,
      totalPrice: 20,
      paymentMethod: 'cash',
      paymentStatus: 'paid',
      status: 'pending',
      assignedComputerId: 'pc-counter-1',
      assignedPrinterId: 'prt-epson-l3250',
      assignedPrinterName: 'Epson L3250',
      fileDeleted: false,
      createdAt: isoOffsetMinutes(-2),
      expiresAt: isoOffsetDays(1),
    },
    {
      id: 'ord-32',
      shopId: demoShopId,
      tokenNumber: 32,
      customerName: 'ফাহিম চৌধুরী',
      customerPhone: '01755-662211',
      fileName: 'lab-report-04.pdf',
      fileSizeBytes: 980_000,
      fileMimeType: 'application/pdf',
      totalPdfPages: 9,
      pageRange: 'সব',
      selectedPagesCount: 9,
      copies: 1,
      colorMode: 'bw',
      paperSize: 'A4',
      printSide: 'single',
      totalSheets: 9,
      unitPrice: 3,
      totalPrice: 27,
      paymentMethod: 'cash',
      paymentStatus: 'unpaid',
      status: 'failed',
      assignedComputerId: 'pc-counter-1',
      assignedPrinterId: 'prt-canon-ir',
      assignedPrinterName: 'Canon iR 2520',
      fileDeleted: false,
      errorMessage: 'কাগজ আটকে গেছে (Paper jam tray 1)',
      createdAt: isoOffsetMinutes(-14),
      expiresAt: isoOffsetDays(1),
    },
  ];

  const invoices: BillingInvoice[] = [
    {
      id: 'inv-1001',
      shopId: demoShopId,
      months: 1,
      deviceCount: 2,
      ratePerDevice: 300,
      subtotal: 600,
      termDiscountAmount: 0,
      referralCreditUsed: 600,
      totalPayable: 0,
      paymentMethod: 'bkash',
      trxId: 'TRIAL-14DAYS',
      status: 'paid',
      createdAt: isoOffsetDays(-3),
    },
  ];

  const agentLogs: AgentActivityLog[] = [
    {
      id: 'log-seed-1',
      shopId: demoShopId,
      computerId: 'pc-counter-1',
      hostname: 'COUNTER-PC-01',
      level: 'success',
      message: 'টোকেন #30 (thesis-ch3.pdf) প্রিন্ট সম্পন্ন ও অস্থায়ী ফাইল মুছে ফেলা হয়েছে।',
      at: isoOffsetMinutes(-20),
    },
    {
      id: 'log-seed-2',
      shopId: demoShopId,
      computerId: 'pc-counter-1',
      hostname: 'COUNTER-PC-01',
      level: 'error',
      message: 'টোকেন #32 (lab-report-04.pdf) — কাগজ আটকে গেছে (Paper jam tray 1)।',
      at: isoOffsetMinutes(-14),
    },
    {
      id: 'log-seed-3',
      shopId: demoShopId,
      computerId: 'pc-counter-1',
      hostname: 'COUNTER-PC-01',
      level: 'info',
      message: 'ডেমো ভার্চুয়াল এজেন্ট সংযুক্ত (২টি সক্রিয় প্রিন্টার আবিষ্কৃত)।',
      at: isoOffsetMinutes(-1),
    },
  ];

  return {
    shops: [demoShop],
    computers,
    pairingCodes: [],
    orders,
    invoices,
    agentLogs,
  };
}

let cachedState: DatabaseState | null = null;

export function loadDb(): DatabaseState {
  if (cachedState) return cachedState;
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      if (Array.isArray(parsed.shops) && parsed.shops.length > 0) {
        const shops = parsed.shops.map((s) => ({
          ...s,
          subscriptionStatus: s.subscriptionStatus ?? 'active',
        }));
        const computers = (parsed.computers ?? []).map((c) =>
          c.id === 'pc-counter-1' && c.isDemo === undefined ? { ...c, isDemo: true } : c,
        );
        cachedState = {
          shops,
          computers,
          pairingCodes: parsed.pairingCodes ?? [],
          orders: parsed.orders ?? [],
          invoices: parsed.invoices ?? [],
          agentLogs: parsed.agentLogs ?? [],
        };
        return cachedState;
      }
    }
  } catch {
    // Fall back to fresh seed if file is corrupted
  }
  cachedState = createSeedState();
  saveDb(cachedState);
  return cachedState;
}

export function saveDb(state: DatabaseState): void {
  cachedState = state;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // Non-fatal in read-only sandboxes
  }
}
