import type {
  AdminInvoiceEntry,
  AdminShopSummary,
  AgentActivityLog,
  AgentComputer,
  BillingInvoice,
  DashboardSummary,
  PairingCode,
  PaperSize,
  PlatformPaymentSettings,
  PrintOrder,
  Shop,
  ShopSettingsPatch,
} from '../shared/types.ts';

// Session persists via HttpOnly cookie; optional in-memory token supports non-cookie callers
let inMemorySessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  inMemorySessionToken = token;
}

export function clearSessionToken(): void {
  inMemorySessionToken = null;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string> | undefined) ?? {}),
  };
  if (inMemorySessionToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${inMemorySessionToken}`;
  }
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
  }
  return data;
}

export const api = {
  login: async (payload: {
    email?: string;
    password?: string;
    name?: string;
    createNewShop?: boolean;
    shopName?: string;
    phone?: string;
    address?: string;
    slug?: string;
  }) => {
    const res = await requestJson<{ shop: Shop; summary: DashboardSummary; sessionToken?: string }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (res.sessionToken) {
      setSessionToken(res.sessionToken);
    }
    return res;
  },

  logout: async () => {
    try {
      await requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors during sign-out
    } finally {
      clearSessionToken();
    }
  },

  forgotPassword: (identifier: string) =>
    requestJson<{ ok: boolean; message: string; supportWhatsapp: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }),

  getShop: (params?: { slug?: string; shopId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.slug) qs.set('slug', params.slug);
    if (params?.shopId) qs.set('shopId', params.shopId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{ shop: Shop; summary: DashboardSummary }>(`/api/shop${suffix}`);
  },

  getPublicShop: (slug: string) =>
    requestJson<{
      shop: Pick<
        Shop,
        'id' | 'slug' | 'name' | 'address' | 'phone' | 'pricing' | 'cashEnabled' | 'bkashEnabled' | 'bkashMerchantNumber'
      >;
      capabilities: {
        supportsColor: boolean;
        supportsA3: boolean;
        supportsDuplex: boolean;
        availablePaperSizes?: PaperSize[];
      };
      acceptingOrders?: boolean;
      activeQueueCount: number;
    }>(`/api/shops/${encodeURIComponent(slug)}`),

  updateSettings: (shopId: string, payload: ShopSettingsPatch) =>
    requestJson<{ shop: Shop; summary: DashboardSummary }>(`/api/shop/${shopId}/settings`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getOrders: (shopId: string, status = 'all') =>
    requestJson<{ orders: PrintOrder[]; summary: DashboardSummary }>(
      `/api/shop/${shopId}/orders?status=${encodeURIComponent(status)}`,
    ),

  getOrder: (orderId: string) =>
    requestJson<{
      order: PrintOrder;
      shopName: string;
      shopPhone: string;
      shopAddress: string;
      queueAhead: number;
    }>(`/api/orders/${encodeURIComponent(orderId)}`),

  createOrder: (slug: string, payload: Record<string, unknown>) =>
    requestJson<{ order: PrintOrder; queueAhead: number; routeReason: string | null }>(
      `/api/shops/${encodeURIComponent(slug)}/orders`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  printBatch: (orderIds: string[], target?: { computerId?: string; printerId?: string }) =>
    requestJson<{ startedCount: number; startedIds: string[]; error?: string }>('/api/orders/print-batch', {
      method: 'POST',
      body: JSON.stringify({ orderIds, ...target }),
    }),

  markOrderPaid: (orderId: string) =>
    requestJson<{ order: PrintOrder; summary: DashboardSummary }>(`/api/orders/${orderId}/mark-paid`, {
      method: 'POST',
    }),

  retryOrder: (orderId: string, target?: { computerId?: string; printerId?: string }) =>
    requestJson<{ ok: boolean; printerName?: string }>(`/api/orders/${orderId}/retry`, {
      method: 'POST',
      body: JSON.stringify(target ?? {}),
    }),

  failOrder: (orderId: string) =>
    requestJson<{ order: PrintOrder; summary: DashboardSummary }>(`/api/orders/${orderId}/fail`, {
      method: 'POST',
    }),

  cancelOrder: (orderId: string) =>
    requestJson<{ order: PrintOrder; summary: DashboardSummary }>(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
    }),

  getDevices: (shopId: string) =>
    requestJson<{
      computers: AgentComputer[];
      licensedDevices: number;
      activePairingCode: PairingCode | null;
      agentLogs: AgentActivityLog[];
      summary: DashboardSummary;
    }>(`/api/shop/${shopId}/devices`),

  createPairingCode: (shopId: string) =>
    requestJson<{ pairingCode: PairingCode }>(`/api/shop/${shopId}/pairing-code`, {
      method: 'POST',
    }),

  pairSimulatedAgent: (payload: { code: string; hostname?: string; osVersion?: string }) =>
    requestJson<{ computer: AgentComputer; agentToken: string }>('/api/agent/pair', {
      method: 'POST',
      body: JSON.stringify({ ...payload, isDemo: true }),
    }),

  togglePrinter: (
    shopId: string,
    computerId: string,
    printerId: string,
    payload: {
      enabled?: boolean;
      status?: 'ready' | 'busy' | 'offline' | 'paper_jam';
      paperSizes?: PaperSize[];
    },
  ) =>
    requestJson<{ printer: AgentComputer['printers'][number]; summary: DashboardSummary }>(
      `/api/shop/${shopId}/computers/${computerId}/printers/${printerId}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),

  deleteComputer: (shopId: string, computerId: string) =>
    requestJson<{ ok: boolean }>(`/api/shop/${shopId}/computers/${computerId}`, {
      method: 'DELETE',
    }),

  getPublicConfig: () =>
    requestJson<{ supportWhatsapp: string }>('/api/public/config'),

  getBilling: (shopId: string) =>
    requestJson<{
      ratePerDevice: number;
      licensedDevices: number;
      activePrinters: number;
      referralBalance: number;
      subscriptionStatus: 'active' | 'inactive' | 'expired';
      subscriptionActive: boolean;
      isTrialActive?: boolean;
      trialEndsAt: string;
      subscriptionEndsAt: string;
      invoices: BillingInvoice[];
      platformPayment?: PlatformPaymentSettings;
    }>(`/api/shop/${shopId}/billing`),

  payBilling: (
    shopId: string,
    payload: {
      deviceCount: number;
      months: 1 | 3 | 6 | 12;
      applyReferralCredit: boolean;
      paymentMethod: 'bkash' | 'nagad' | 'card';
      trxId?: string;
    },
  ) =>
    requestJson<{
      invoice: BillingInvoice;
      shop: Shop;
      summary: DashboardSummary;
      pendingApproval?: boolean;
      message?: string;
    }>(
      `/api/shop/${shopId}/billing/pay`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  simulateExpiry: (shopId: string) =>
    requestJson<{ shop: Shop; summary: DashboardSummary }>(
      `/api/shop/${shopId}/billing/simulate-expiry`,
      { method: 'POST' },
    ),

  // Super Admin Panel APIs
  adminLogin: (password: string) =>
    requestJson<{ ok: boolean }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  adminLogout: () =>
    requestJson<{ ok: boolean }>('/api/admin/logout', { method: 'POST' }),

  adminGetOverview: () =>
    requestJson<{
      stats: {
        totalShops: number;
        activeShops: number;
        expiredShops: number;
        pendingInvoicesCount: number;
        totalRevenue: number;
        pendingRevenue: number;
      };
      shops: AdminShopSummary[];
      invoices: AdminInvoiceEntry[];
      settings: PlatformPaymentSettings;
    }>('/api/admin/overview'),

  adminUpdateSettings: (payload: Partial<PlatformPaymentSettings>) =>
    requestJson<{ ok: boolean; settings: PlatformPaymentSettings }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminApproveInvoice: (invoiceId: string) =>
    requestJson<{ ok: boolean; invoice: BillingInvoice; shop: Shop }>(
      `/api/admin/invoices/${encodeURIComponent(invoiceId)}/approve`,
      { method: 'POST' },
    ),

  adminRejectInvoice: (invoiceId: string) =>
    requestJson<{ ok: boolean; deletedId: string }>(
      `/api/admin/invoices/${encodeURIComponent(invoiceId)}/reject`,
      { method: 'POST' },
    ),

  adminUpdateShopSubscription: (
    shopId: string,
    payload: {
      status?: 'active' | 'inactive';
      addMonths?: number;
      licensedDevices?: number;
      subscriptionEndsAt?: string;
    },
  ) =>
    requestJson<{ ok: boolean; shop: Shop }>(
      `/api/admin/shops/${encodeURIComponent(shopId)}/subscription`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),

  adminResetShopPassword: (shopId: string, newPassword: string) =>
    requestJson<{ ok: boolean; shopId: string }>(
      `/api/admin/shops/${encodeURIComponent(shopId)}/reset-password`,
      { method: 'POST', body: JSON.stringify({ newPassword }) },
    ),
};
