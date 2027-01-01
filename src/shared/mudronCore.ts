import { ALL_PAPER_SIZES, PAPER_SIZE_META } from './types.ts';
import type {
  AgentComputer,
  ColorMode,
  OrderStatus,
  PaperSize,
  PrintOrder,
  PrintSide,
  Shop,
  ShopPricing,
  SubscriptionStatus,
} from './types.ts';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBnDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function formatBdt(amount: number): string {
  const rounded = Math.round(amount);
  const formatted = rounded.toLocaleString('en-US');
  return `৳${toBnDigits(formatted)}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${toBnDigits(bytes)} B`;
  if (bytes < 1024 * 1024) return `${toBnDigits((bytes / 1024).toFixed(1))} KB`;
  return `${toBnDigits((bytes / (1024 * 1024)).toFixed(2))} MB`;
}

export function parsePageRange(rangeInput: string, totalPages: number): {
  valid: boolean;
  pages: number[];
  error?: string;
} {
  const maxPage = Math.max(1, Math.floor(totalPages));
  const trimmed = rangeInput.trim();
  if (!trimmed || trimmed.toLowerCase() === 'all' || trimmed === 'সব') {
    const all: number[] = [];
    for (let i = 1; i <= maxPage; i += 1) all.push(i);
    return { valid: true, pages: all };
  }

  const normalized = trimmed.replace(/[০-৯]/g, (ch) => {
    const idx = BN_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });

  const parts = normalized.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) {
    return { valid: false, pages: [], error: 'সঠিক পৃষ্ঠা রেঞ্জ লিখুন (যেমন: 1-3, 5)' };
  }

  const pageSet = new Set<number>();
  for (const part of parts) {
    if (part.includes('-')) {
      const bounds = part.split('-').map((s) => s.trim());
      if (bounds.length !== 2 || !/^\d+$/.test(bounds[0]) || !/^\d+$/.test(bounds[1])) {
        return { valid: false, pages: [], error: `অবৈধ রেঞ্জ: "${part}"` };
      }
      const start = Number(bounds[0]);
      const end = Number(bounds[1]);
      if (start < 1 || end > maxPage || start > end) {
        return {
          valid: false,
          pages: [],
          error: `পৃষ্ঠা সংখ্যা ১ থেকে ${toBnDigits(maxPage)} এর মধ্যে হতে হবে`,
        };
      }
      for (let i = start; i <= end; i += 1) pageSet.add(i);
    } else {
      if (!/^\d+$/.test(part)) {
        return { valid: false, pages: [], error: `অবৈধ পৃষ্ঠা নম্বর: "${part}"` };
      }
      const p = Number(part);
      if (p < 1 || p > maxPage) {
        return {
          valid: false,
          pages: [],
          error: `পৃষ্ঠা ${toBnDigits(p)} ফাইলে নেই (মোট ${toBnDigits(maxPage)} পৃষ্ঠা)`,
        };
      }
      pageSet.add(p);
    }
  }

  return { valid: true, pages: Array.from(pageSet).sort((a, b) => a - b) };
}

export function getPaperSizeMultiplier(paperSize: PaperSize, pricing: ShopPricing): number {
  const custom = pricing.paperMultipliers?.[paperSize];
  if (typeof custom === 'number' && Number.isFinite(custom) && custom > 0) {
    return custom;
  }
  if (paperSize === 'A3') return pricing.a3Multiplier || PAPER_SIZE_META.A3.defaultMultiplier;
  if (paperSize === 'Legal') return pricing.legalMultiplier || PAPER_SIZE_META.Legal.defaultMultiplier;
  return PAPER_SIZE_META[paperSize]?.defaultMultiplier ?? 1;
}

export function getEnabledPaperSizes(pricing: ShopPricing): PaperSize[] {
  if (Array.isArray(pricing.enabledPaperSizes) && pricing.enabledPaperSizes.length > 0) {
    const valid = pricing.enabledPaperSizes.filter((s): s is PaperSize =>
      (ALL_PAPER_SIZES as readonly string[]).includes(s),
    );
    if (valid.length > 0) return valid;
  }
  return [...ALL_PAPER_SIZES];
}

export function calculateOrderPrice(params: {
  selectedPagesCount: number;
  copies: number;
  colorMode: ColorMode;
  paperSize: PaperSize;
  printSide: PrintSide;
  pricing: ShopPricing;
}): {
  unitPrice: number;
  totalSheets: number;
  totalPrice: number;
} {
  const pages = Math.max(1, Math.floor(params.selectedPagesCount));
  const copies = Math.max(1, Math.floor(params.copies));

  const baseRate =
    params.colorMode === 'color'
      ? params.printSide === 'duplex'
        ? params.pricing.colorA4Duplex
        : params.pricing.colorA4Single
      : params.printSide === 'duplex'
        ? params.pricing.bwA4Duplex
        : params.pricing.bwA4Single;

  const sizeMultiplier = getPaperSizeMultiplier(params.paperSize, params.pricing);

  const unitPrice = Number((baseRate * sizeMultiplier).toFixed(2));
  const sheetsPerCopy = params.printSide === 'duplex' ? Math.ceil(pages / 2) : pages;
  const totalSheets = sheetsPerCopy * copies;
  const rawTotal =
    params.printSide === 'duplex'
      ? totalSheets * unitPrice
      : pages * copies * unitPrice;

  return {
    unitPrice,
    totalSheets,
    totalPrice: Math.ceil(rawTotal),
  };
}

export interface PrinterRouteResult {
  computerId: string;
  computerName: string;
  printerId: string;
  printerName: string;
  reason: string;
}

export function selectOptimalPrinter(
  order: {
    colorMode: ColorMode;
    paperSize: PaperSize;
    printSide: PrintSide;
  },
  computers: AgentComputer[],
  activeOrders: PrintOrder[],
): PrinterRouteResult | null {
  const candidates: Array<{
    computer: AgentComputer;
    printer: AgentComputer['printers'][number];
    load: number;
    score: number;
  }> = [];

  for (const computer of computers) {
    if (!computer.online) continue;
    for (const printer of computer.printers) {
      if (!printer.enabled) continue;
      if (printer.status === 'offline' || printer.status === 'paper_jam') continue;
      if (order.colorMode === 'color' && !printer.supportsColor) continue;
      if (!printer.paperSizes.includes(order.paperSize)) continue;

      const load = activeOrders.filter(
        (o) =>
          o.assignedPrinterId === printer.id &&
          (o.status === 'pending' || o.status === 'printing'),
      ).length;

      // Prefer dedicated B&W printers for B&W jobs to keep color ink costs low
      let score = 0;
      if (order.colorMode === 'bw' && !printer.supportsColor) score += 20;
      if (order.printSide === 'duplex' && printer.supportsDuplex) score += 15;
      if (printer.status === 'ready') score += 10;
      score -= load * 4;

      candidates.push({ computer, printer, load, score });
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.score - a.score || a.load - b.load);
  const chosen = candidates[0];

  const reason =
    order.colorMode === 'color'
      ? 'রঙিন সাপোর্ট ও সবচেয়ে কম লাইন'
      : chosen.printer.supportsColor
        ? 'সাদা-কালো প্রিন্টে প্রস্তুত মেশিন'
        : 'কম খরচের সাদা-কালো লেজার মেশিন';

  return {
    computerId: chosen.computer.id,
    computerName: chosen.computer.hostname,
    printerId: chosen.printer.id,
    printerName: chosen.printer.name,
    reason,
  };
}

export const MONTHLY_RATE_PER_DEVICE = 300;

export function getTermDiscountRate(months: 1 | 3 | 6 | 12): number {
  if (months === 3) return 0.05;
  if (months === 6) return 0.1;
  if (months === 12) return 0.15;
  return 0;
}

export function calculateSubscriptionBill(params: {
  deviceCount: number;
  months: 1 | 3 | 6 | 12;
  referralBalance: number;
  applyReferralCredit: boolean;
}): {
  subtotal: number;
  termDiscountRate: number;
  termDiscountAmount: number;
  afterTermDiscount: number;
  maxReferralAllowed: number;
  referralCreditUsed: number;
  totalPayable: number;
} {
  const devices = Math.max(1, Math.floor(params.deviceCount));
  const subtotal = devices * MONTHLY_RATE_PER_DEVICE * params.months;
  const termDiscountRate = getTermDiscountRate(params.months);
  const termDiscountAmount = Math.round(subtotal * termDiscountRate);
  const afterTermDiscount = subtotal - termDiscountAmount;
  const maxReferralAllowed = Math.floor(afterTermDiscount * 0.5);
  const referralCreditUsed = params.applyReferralCredit
    ? Math.min(Math.max(0, Math.floor(params.referralBalance)), maxReferralAllowed)
    : 0;
  const totalPayable = afterTermDiscount - referralCreditUsed;

  return {
    subtotal,
    termDiscountRate,
    termDiscountAmount,
    afterTermDiscount,
    maxReferralAllowed,
    referralCreditUsed,
    totalPayable,
  };
}

export function generatePairingCode(length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export function isPairingCodeExpired(expiresAt: string, nowMs = Date.now()): boolean {
  return new Date(expiresAt).getTime() <= nowMs;
}

export interface SubscriptionAccessResult {
  active: boolean;
  status: SubscriptionStatus;
  daysRemaining: number;
  reason?: string;
}

export function evaluateSubscriptionAccess(
  shop: Pick<Shop, 'subscriptionStatus' | 'subscriptionEndsAt'>,
  nowMs = Date.now(),
): SubscriptionAccessResult {
  if (shop.subscriptionStatus === 'inactive') {
    return {
      active: false,
      status: 'inactive',
      daysRemaining: 0,
      reason:
        'সক্রিয় সাবস্ক্রিপশন নেই। Windows সফটওয়্যারটি পেয়ার ও ব্যবহার করতে বিল ও পেমেন্ট পেজ থেকে সাবস্ক্রিপশন নিন।',
    };
  }

  const endsAtMs = new Date(shop.subscriptionEndsAt).getTime();
  if (shop.subscriptionStatus === 'expired' || !Number.isFinite(endsAtMs) || endsAtMs <= nowMs) {
    return {
      active: false,
      status: 'expired',
      daysRemaining: 0,
      reason:
        'আপনার সাবস্ক্রিপশনের মেয়াদ শেষ হয়ে গেছে। Windows প্রিন্ট এজেন্ট পুনরায় চালু করতে প্ল্যান নবায়ন করুন।',
    };
  }

  const daysRemaining = Math.max(1, Math.ceil((endsAtMs - nowMs) / 86_400_000));
  return {
    active: true,
    status: 'active',
    daysRemaining,
  };
}

export function addSubscriptionMonths(baseMs: number, months: number): string {
  const safeBase = Number.isFinite(baseMs) ? baseMs : Date.now();
  const baseDate = new Date(safeBase);
  const year = baseDate.getUTCFullYear();
  const monthIndex = baseDate.getUTCMonth();
  const day = baseDate.getUTCDate();
  const hours = baseDate.getUTCHours();
  const minutes = baseDate.getUTCMinutes();
  const seconds = baseDate.getUTCSeconds();
  const ms = baseDate.getUTCMilliseconds();

  const targetMonthTotal = monthIndex + Math.max(1, Math.floor(months));
  const targetYear = year + Math.floor(targetMonthTotal / 12);
  const targetMonth = targetMonthTotal % 12;
  const maxDayInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDayInTargetMonth);

  return new Date(Date.UTC(targetYear, targetMonth, clampedDay, hours, minutes, seconds, ms)).toISOString();
}

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['printing', 'completed', 'cancelled', 'failed'],
  printing: ['completed', 'failed', 'cancelled'],
  failed: ['pending', 'printing', 'cancelled'],
  completed: [],
  cancelled: [],
};

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true;
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function getQueueAheadCount(order: PrintOrder, allOrders: PrintOrder[]): number {
  if (order.status === 'completed' || order.status === 'cancelled' || order.status === 'failed') {
    return 0;
  }
  const orderTime = new Date(order.createdAt).getTime();
  return allOrders.filter(
    (other) =>
      other.id !== order.id &&
      other.shopId === order.shopId &&
      (other.status === 'printing' || other.status === 'pending') &&
      new Date(other.createdAt).getTime() < orderTime,
  ).length;
}

export function getDhakaTodayStartIso(nowMs: number = Date.now()): string {
  const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
  const dhakaDate = new Date(nowMs + DHAKA_OFFSET_MS);
  const startOfDhakaDayUtcMs =
    Date.UTC(dhakaDate.getUTCFullYear(), dhakaDate.getUTCMonth(), dhakaDate.getUTCDate()) - DHAKA_OFFSET_MS;
  return new Date(startOfDhakaDayUtcMs).toISOString();
}

export function countPdfPagesFromBuffer(content: string): number {
  const directMatches = content.match(/\/Type\s*\/Page\b(?!s)/g);
  const directCount = directMatches ? directMatches.length : 0;

  let maxTreeCount = 0;
  const pagesTreeRegex = /\/Type\s*\/Pages\b[\s\S]{0,400}?\/Count\s+(\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = pagesTreeRegex.exec(content)) !== null) {
    const parsed = Number(m[1]);
    if (Number.isFinite(parsed) && parsed > maxTreeCount && parsed <= 5000) {
      maxTreeCount = parsed;
    }
  }

  // Fallback for PDFs where /Count appears before /Type /Pages in the dictionary
  if (maxTreeCount === 0) {
    const reversePagesRegex = /\/Count\s+(\d+)[\s\S]{0,200}?\/Type\s*\/Pages\b/g;
    while ((m = reversePagesRegex.exec(content)) !== null) {
      const parsed = Number(m[1]);
      if (Number.isFinite(parsed) && parsed > maxTreeCount && parsed <= 5000) {
        maxTreeCount = parsed;
      }
    }
  }

  let fallbackCount = 0;
  if (maxTreeCount === 0 && directCount === 0) {
    const anyCountRegex = /\/Count\s+(\d+)/g;
    while ((m = anyCountRegex.exec(content)) !== null) {
      const parsed = Number(m[1]);
      if (Number.isFinite(parsed) && parsed > fallbackCount && parsed <= 5000) {
        fallbackCount = parsed;
      }
    }
  }

  const best = Math.max(maxTreeCount, directCount, fallbackCount);
  if (best > 0) {
    return Math.min(500, best);
  }
  return 1;
}

export function validateBdPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s\-+]/g, '');
  return /^(?:88)?01[3-9]\d{8}$/.test(cleaned);
}

export function slugifyShopName(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  return ascii.length >= 3 ? ascii.slice(0, 32) : `shop-${Math.floor(1000 + Math.random() * 9000)}`;
}
