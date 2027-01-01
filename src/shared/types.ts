export type ColorMode = 'bw' | 'color';
export const ALL_PAPER_SIZES = [
  'A4',
  'A5',
  'Legal',
  'Letter',
  'A3',
  'B5',
  'B4',
  'A6',
  'Statement',
  'Tabloid',
] as const;
export type PaperSize = (typeof ALL_PAPER_SIZES)[number];

export interface PaperSizeMeta {
  size: PaperSize;
  label: string;
  dimensions: string;
  defaultMultiplier: number;
  sumatraName: string;
}

export const PAPER_SIZE_META: Record<PaperSize, PaperSizeMeta> = {
  A4: { size: 'A4', label: 'A4', dimensions: '২১০×২৯৭ মিমি', defaultMultiplier: 1, sumatraName: 'A4' },
  A5: { size: 'A5', label: 'A5', dimensions: '১৪৮×২১০ মিমি', defaultMultiplier: 0.75, sumatraName: 'A5' },
  Legal: { size: 'Legal', label: 'Legal', dimensions: '৮.৫×১৪ ইঞ্চি', defaultMultiplier: 1.5, sumatraName: 'legal' },
  Letter: { size: 'Letter', label: 'Letter', dimensions: '৮.৫×১১ ইঞ্চি', defaultMultiplier: 1, sumatraName: 'letter' },
  A3: { size: 'A3', label: 'A3', dimensions: '২৯৭×৪২০ মিমি', defaultMultiplier: 2, sumatraName: 'A3' },
  B5: { size: 'B5', label: 'B5', dimensions: '১৭৬×২৫০ মিমি', defaultMultiplier: 0.9, sumatraName: 'B5' },
  B4: { size: 'B4', label: 'B4', dimensions: '২৫০×৩৫৩ মিমি', defaultMultiplier: 1.5, sumatraName: 'B4' },
  A6: { size: 'A6', label: 'A6', dimensions: '১০৫×১৪৮ মিমি', defaultMultiplier: 0.5, sumatraName: 'A6' },
  Statement: {
    size: 'Statement',
    label: 'Statement',
    dimensions: '৫.৫×৮.৫ ইঞ্চি',
    defaultMultiplier: 0.75,
    sumatraName: 'statement',
  },
  Tabloid: {
    size: 'Tabloid',
    label: 'Tabloid',
    dimensions: '১১×১৭ ইঞ্চি',
    defaultMultiplier: 2,
    sumatraName: 'tabloid',
  },
};

export function normalizePaperSize(value: unknown): PaperSize {
  if (typeof value !== 'string') return 'A4';
  const cleaned = value.trim().toLowerCase();
  const matched = ALL_PAPER_SIZES.find((size) => size.toLowerCase() === cleaned);
  return matched ?? 'A4';
}

export function normalizePaperSizes(values: unknown, fallback: PaperSize[] = ['A4']): PaperSize[] {
  if (!Array.isArray(values)) return [...fallback];
  const unique = new Set<PaperSize>();
  for (const v of values) {
    if (typeof v !== 'string') continue;
    const cleaned = v.trim().toLowerCase();
    const matched = ALL_PAPER_SIZES.find((size) => size.toLowerCase() === cleaned);
    if (matched) unique.add(matched);
  }
  return unique.size > 0 ? Array.from(unique) : [...fallback];
}

export type PrintSide = 'single' | 'duplex';
export type PaymentMethod = 'cash' | 'bkash';
export type PaymentStatus = 'unpaid' | 'paid' | 'refunded';

export type OrderStatus =
  | 'pending'
  | 'printing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ShopPricing {
  bwA4Single: number;
  bwA4Duplex: number;
  colorA4Single: number;
  colorA4Duplex: number;
  legalMultiplier: number;
  a3Multiplier: number;
  paperMultipliers?: Partial<Record<PaperSize, number>>;
  enabledPaperSizes?: PaperSize[];
}

export type SubscriptionStatus = 'active' | 'inactive' | 'expired';

export interface Shop {
  id: string;
  slug: string;
  name: string;
  ownerName: string;
  ownerEmail: string;
  phone: string;
  address: string;
  autoPrint: boolean;
  soundAlert: boolean;
  cashEnabled: boolean;
  bkashEnabled: boolean;
  bkashMerchantNumber: string;
  bkashAppKeyConfigured: boolean;
  bkashAppKeyLast4?: string;
  bkashSandbox?: boolean;
  pricing: ShopPricing;
  subscriptionStatus: SubscriptionStatus;
  trialEndsAt: string;
  subscriptionEndsAt: string;
  referralBalance: number;
  licensedDevices: number;
  nextTokenNumber: number;
  createdAt: string;
}

export type ShopSettingsPatch = Partial<Shop> & {
  bkashAppKey?: string;
  bkashAppSecret?: string;
  bkashUsername?: string;
  bkashPassword?: string;
  clearBkashCredentials?: boolean;
};

export interface PrinterDevice {
  id: string;
  name: string;
  model: string;
  connection: 'USB' | 'LAN' | 'Wi-Fi';
  supportsColor: boolean;
  supportsDuplex: boolean;
  paperSizes: PaperSize[];
  enabled: boolean;
  status: 'ready' | 'busy' | 'offline' | 'paper_jam';
  totalPrintedJobs: number;
}

export interface AgentComputer {
  id: string;
  shopId: string;
  hostname: string;
  osVersion: string;
  agentVersion: string;
  isDemo?: boolean;
  agentToken?: string;
  online: boolean;
  lastHeartbeatAt: string;
  pairedAt: string;
  lastPrintedJob?: {
    tokenNumber: number;
    fileName: string;
    printerName: string;
    at: string;
  };
  printers: PrinterDevice[];
}

export interface PairingCode {
  code: string;
  shopId: string;
  expiresAt: string;
  used: boolean;
}

export interface AgentActivityLog {
  id: string;
  shopId: string;
  computerId?: string;
  hostname: string;
  level: 'info' | 'success' | 'error';
  message: string;
  at: string;
}

export interface PrintOrder {
  id: string;
  shopId: string;
  tokenNumber: number;
  customerName: string;
  customerPhone: string;
  fileName: string;
  fileSizeBytes: number;
  fileMimeType: string;
  fileSha256?: string;
  fileAvailable?: boolean;
  totalPdfPages: number;
  pageRange: string;
  selectedPagesCount: number;
  copies: number;
  colorMode: ColorMode;
  paperSize: PaperSize;
  printSide: PrintSide;
  totalSheets: number;
  unitPrice: number;
  totalPrice: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  bkashTrxId?: string;
  status: OrderStatus;
  assignedComputerId?: string;
  assignedPrinterId?: string;
  assignedPrinterName?: string;
  printCommand?: string;
  fileDeleted: boolean;
  fileDeletedAt?: string;
  errorMessage?: string;
  createdAt: string;
  printedAt?: string;
  completedAt?: string;
  expiresAt: string;
}

export interface BillingInvoice {
  id: string;
  shopId: string;
  months: 1 | 3 | 6 | 12;
  deviceCount: number;
  ratePerDevice: number;
  subtotal: number;
  termDiscountAmount: number;
  referralCreditUsed: number;
  totalPayable: number;
  paymentMethod: 'bkash' | 'nagad' | 'card';
  trxId: string;
  status: 'paid' | 'pending';
  createdAt: string;
}

export interface DashboardSummary {
  todayOrders: number;
  todayRevenue: number;
  pendingCount: number;
  printingCount: number;
  completedCount: number;
  failedCount: number;
  bkashRevenue: number;
  cashRevenue: number;
  deletedFilesCount: number;
  activePrintersCount: number;
  onlineComputersCount: number;
  daysLeftInPlan: number;
  subscriptionStatus: SubscriptionStatus;
  subscriptionActive: boolean;
}

export interface PlatformPaymentSettings {
  bkashNumber: string;
  bkashType: string;
  nagadNumber: string;
  nagadType: string;
  supportWhatsapp: string;
  paymentNote: string;
}

export interface AdminShopSummary {
  id: string;
  slug: string;
  name: string;
  ownerName: string;
  ownerEmail: string;
  phone: string;
  address: string;
  subscriptionStatus: SubscriptionStatus;
  subscriptionActive: boolean;
  daysRemaining: number;
  trialEndsAt: string;
  subscriptionEndsAt: string;
  licensedDevices: number;
  activePrinters: number;
  onlineComputers: number;
  totalOrders: number;
  createdAt: string;
}

export interface AdminInvoiceEntry extends BillingInvoice {
  shopName: string;
  shopSlug: string;
  shopPhone: string;
}
