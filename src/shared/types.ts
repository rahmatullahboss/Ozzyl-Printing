export type ColorMode = 'bw' | 'color';
export type PaperSize = 'A4' | 'Legal' | 'A3';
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
