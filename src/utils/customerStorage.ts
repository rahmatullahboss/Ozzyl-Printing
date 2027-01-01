export interface SavedShopEntry {
  slug: string;
  name: string;
  address: string;
  phone?: string;
  savedAt: string;
}

export interface RecentCustomerOrderEntry {
  orderId: string;
  tokenNumber: number;
  shopSlug: string;
  shopName: string;
  fileName: string;
  paperSize: string;
  totalPrice: number;
  createdAt: string;
}

const PROFILE_NAME_KEY = 'ozzyl_customer_name';
const PROFILE_PHONE_KEY = 'ozzyl_customer_phone';
const SAVED_SHOPS_KEY = 'ozzyl_saved_shops_v1';
const RECENT_ORDERS_KEY = 'ozzyl_recent_orders_v1';

export function getSavedCustomerProfile(): { name: string; phone: string } {
  try {
    return {
      name: localStorage.getItem(PROFILE_NAME_KEY) || '',
      phone: localStorage.getItem(PROFILE_PHONE_KEY) || '',
    };
  } catch {
    return { name: '', phone: '' };
  }
}

export function saveCustomerProfile(name: string, phone: string): void {
  try {
    if (name.trim()) localStorage.setItem(PROFILE_NAME_KEY, name.trim());
    if (phone.trim()) localStorage.setItem(PROFILE_PHONE_KEY, phone.trim());
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function getSavedShops(): SavedShopEntry[] {
  try {
    const raw = localStorage.getItem(SAVED_SHOPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.slug === 'string' && typeof item.name === 'string');
  } catch {
    return [];
  }
}

export function isShopSaved(slug: string): boolean {
  return getSavedShops().some((s) => s.slug === slug);
}

export function toggleSavedShop(entry: Omit<SavedShopEntry, 'savedAt'>): SavedShopEntry[] {
  const existing = getSavedShops();
  const already = existing.some((s) => s.slug === entry.slug);
  const next = already
    ? existing.filter((s) => s.slug !== entry.slug)
    : [{ ...entry, savedAt: new Date().toISOString() }, ...existing].slice(0, 12);
  try {
    localStorage.setItem(SAVED_SHOPS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function getRecentCustomerOrders(shopSlug?: string): RecentCustomerOrderEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter((o) => o && typeof o.orderId === 'string' && typeof o.shopSlug === 'string');
    return shopSlug ? valid.filter((o) => o.shopSlug === shopSlug) : valid;
  } catch {
    return [];
  }
}

export function recordCustomerOrder(entry: RecentCustomerOrderEntry): RecentCustomerOrderEntry[] {
  const existing = getRecentCustomerOrders().filter((o) => o.orderId !== entry.orderId);
  const next = [entry, ...existing].slice(0, 10);
  try {
    localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
