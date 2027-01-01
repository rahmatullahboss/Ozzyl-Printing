import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Store,
  XCircle,
} from 'lucide-react';
import { formatBdt, toBnDigits } from '../shared/mudronCore.ts';
import type {
  AdminInvoiceEntry,
  AdminShopSummary,
  PlatformPaymentSettings,
} from '../shared/types.ts';
import { api } from '../utils/api.ts';
import { OzzylLogo } from './OzzylLogo.tsx';

interface AdminPanelProps {
  onBackHome: () => void;
}

type AdminTab = 'payments' | 'shops' | 'settings';

export function AdminPanel({ onBackHome }: AdminPanelProps) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [tab, setTab] = useState<AdminTab>('payments');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [stats, setStats] = useState({
    totalShops: 0,
    activeShops: 0,
    expiredShops: 0,
    pendingInvoicesCount: 0,
    totalRevenue: 0,
    pendingRevenue: 0,
  });
  const [shops, setShops] = useState<AdminShopSummary[]>([]);
  const [invoices, setInvoices] = useState<AdminInvoiceEntry[]>([]);
  const [settings, setSettings] = useState<PlatformPaymentSettings>({
    bkashNumber: '',
    bkashType: 'Personal (Send Money)',
    nagadNumber: '',
    nagadType: 'Personal (Send Money)',
    supportWhatsapp: '',
    paymentNote: '',
  });

  // Shops filter & modals
  const [shopSearch, setShopSearch] = useState('');
  const [shopFilter, setShopFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [subModalShop, setSubModalShop] = useState<AdminShopSummary | null>(null);
  const [subMonths, setSubMonths] = useState(1);
  const [subDevices, setSubDevices] = useState(1);
  const [pwModalShop, setPwModalShop] = useState<AdminShopSummary | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const showToast = (tone: 'success' | 'error', text: string) => {
    setToast({ tone, text });
    setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 5000);
  };

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.adminGetOverview();
      setStats(res.stats);
      setShops(res.shops);
      setInvoices(res.invoices);
      setSettings(res.settings);
      setAuthenticated(true);
    } catch {
      setAuthenticated(false);
    } finally {
      setLoading(false);
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview().catch(() => {});
  }, [fetchOverview]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      await api.adminLogin(adminPassword.trim());
      setAdminPassword('');
      await fetchOverview();
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'অ্যাডমিন পাসওয়ার্ড সঠিক নয়।');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.adminLogout();
    } catch {
      // ignore
    }
    setAuthenticated(false);
  };

  const handleApproveInvoice = async (inv: AdminInvoiceEntry) => {
    setBusyId(inv.id);
    try {
      await api.adminApproveInvoice(inv.id);
      showToast(
        'success',
        `${inv.shopName}-এর পেমেন্ট (TrxID: ${inv.trxId}) অনুমোদিত হয়েছে এবং সাবস্ক্রিপশন চালু হয়েছে।`,
      );
      await fetchOverview();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'অনুমোদন করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectInvoice = async (inv: AdminInvoiceEntry) => {
    if (!window.confirm(`${inv.shopName}-এর TrxID ${inv.trxId} রিকোয়েস্টটি বাতিল করতে চান?`)) {
      return;
    }
    setBusyId(inv.id);
    try {
      await api.adminRejectInvoice(inv.id);
      showToast('success', `TrxID ${inv.trxId} রিকোয়েস্ট বাতিল করা হয়েছে।`);
      await fetchOverview();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'বাতিল করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSubscription = async (status: 'active' | 'inactive') => {
    if (!subModalShop) return;
    setBusyId(subModalShop.id);
    try {
      await api.adminUpdateShopSubscription(subModalShop.id, {
        status,
        addMonths: status === 'active' ? subMonths : undefined,
        licensedDevices: subDevices,
      });
      showToast(
        'success',
        status === 'active'
          ? `${subModalShop.name}-এর সাবস্ক্রিপশন ${toBnDigits(subMonths)} মাস বাড়ানো হয়েছে (${toBnDigits(subDevices)} ডিভাইস)।`
          : `${subModalShop.name}-এর সাবস্ক্রিপশন সাময়িকভাবে বন্ধ করা হয়েছে।`,
      );
      setSubModalShop(null);
      await fetchOverview();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'আপডেট করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwModalShop) return;
    setBusyId(pwModalShop.id);
    try {
      await api.adminResetShopPassword(pwModalShop.id, newPassword.trim());
      showToast('success', `${pwModalShop.name}-এর নতুন পাসওয়ার্ড সেট করা হয়েছে।`);
      setPwModalShop(null);
      setNewPassword('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'পাসওয়ার্ড রিসেট করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('settings');
    try {
      const res = await api.adminUpdateSettings(settings);
      setSettings(res.settings);
      showToast('success', 'প্ল্যাটফর্মের বিকাশ/নগদ নম্বর ও পেমেন্ট সেটিংস সংরক্ষিত হয়েছে।');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'সেটিংস সংরক্ষণ করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#f6f8f7] flex items-center justify-center text-[15px] text-[#4b5b56]">
        অ্যাডমিন প্যানেল লোড হচ্ছে...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#f6f8f7] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-[#0f1f1b]/15 rounded-2xl p-7 shadow-lg space-y-5">
          <div className="flex items-center justify-between">
            <OzzylLogo size="sm" onClick={onBackHome} />
            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#ecf7f3] text-[#0d7a5f] border border-[#0d7a5f]/25">
              Super Admin
            </span>
          </div>

          <div>
            <h1 className="text-[22px] font-bold text-[#0f1f1b] m-0">অ্যাডমিন কন্ট্রোল প্যানেল</h1>
            <p className="text-[13px] text-[#4b5b56] mt-1 mb-0">
              সব দোকান, সাবস্ক্রিপশন অ্যাপ্রুভাল এবং বিকাশ/নগদ পেমেন্ট সেটিংস নিয়ন্ত্রণ করতে অ্যাডমিন পাসওয়ার্ড দিন।
            </p>
          </div>

          {loginError && (
            <div role="alert" className="p-3 rounded-lg bg-[#fef2f2] border border-[#dc2626]/30 text-[13px] font-semibold text-[#b91c1c]">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-secret-input" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                অ্যাডমিন সিক্রেট পাসওয়ার্ড
              </label>
              <input
                id="admin-secret-input"
                type="password"
                required
                autoFocus
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="আপনার ADMIN_SECRET লিখুন"
                className="w-full px-3.5 py-2.5 text-[14px] font-mono border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
              />
            </div>
            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-2.5 px-4 text-[15px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {loggingIn ? 'যাচাই হচ্ছে...' : 'অ্যাডমিন লগইন'}
            </button>
          </form>

          <button
            type="button"
            onClick={onBackHome}
            className="w-full py-1.5 text-[13px] font-semibold text-[#4b5b56] hover:text-[#0f1f1b] cursor-pointer"
          >
            ← মূল ওয়েবসাইটে ফিরে যান
          </button>
        </div>
      </div>
    );
  }

  const pendingInvoices = invoices.filter((i) => i.status === 'pending');
  const paidInvoices = invoices.filter((i) => i.status === 'paid');

  const filteredShops = shops.filter((s) => {
    if (shopFilter === 'active' && !s.subscriptionActive) return false;
    if (shopFilter === 'inactive' && s.subscriptionActive) return false;
    if (!shopSearch.trim()) return true;
    const q = shopSearch.trim().toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.slug.toLowerCase().includes(q) ||
      s.ownerName.toLowerCase().includes(q) ||
      s.ownerEmail.toLowerCase().includes(q) ||
      s.phone.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-[#f6f8f7] flex flex-col">
      {/* Top Bar */}
      <header className="bg-[#0f1f1b] text-white sticky top-0 z-30 border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <OzzylLogo size="sm" tone="light" onClick={onBackHome} />
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[12px] font-bold px-2.5 py-1 rounded-full bg-[#6ee7b7]/15 text-[#6ee7b7] border border-[#6ee7b7]/30">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>অ্যাডমিন প্যানেল</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchOverview()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold bg-white/10 hover:bg-white/20 rounded-md cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">রিফ্রেশ</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold bg-white/10 hover:bg-red-600/80 rounded-md cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>লগআউট</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {toast && (
          <div
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className={`p-4 rounded-xl border text-[14px] font-semibold ${
              toast.tone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-[#fef2f2] border-[#dc2626]/35 text-[#991b1b]'
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#0f1f1b]/12 rounded-xl p-5">
            <div className="text-[13px] text-[#4b5b56]">মোট নিবন্ধিত দোকান</div>
            <div className="text-[28px] font-bold tabular-nums text-[#0f1f1b] mt-1">
              {toBnDigits(stats.totalShops)}
            </div>
            <div className="text-[12px] text-[#4b5b56] mt-1">
              <span className="text-emerald-700 font-semibold">{toBnDigits(stats.activeShops)} সক্রিয়</span> ·{' '}
              <span className="text-[#b91c1c] font-semibold">{toBnDigits(stats.expiredShops)} বন্ধ/মেয়াদোত্তীর্ণ</span>
            </div>
          </div>

          <div
            className={`border rounded-xl p-5 ${
              stats.pendingInvoicesCount > 0
                ? 'bg-[#fffbeb] border-[#d97706]/45'
                : 'bg-white border-[#0f1f1b]/12'
            }`}
          >
            <div className="text-[13px] font-semibold text-[#92400e]">অ্যাপ্রুভালের অপেক্ষায়</div>
            <div className="text-[28px] font-bold tabular-nums text-[#92400e] mt-1">
              {toBnDigits(stats.pendingInvoicesCount)}টি রিকোয়েস্ট
            </div>
            <div className="text-[12px] text-[#92400e]/80 mt-1">
              মোট {formatBdt(stats.pendingRevenue)} যাচাইাধীন
            </div>
          </div>

          <div className="bg-white border border-[#0f1f1b]/12 rounded-xl p-5">
            <div className="text-[13px] text-[#4b5b56]">মোট অনুমোদিত আয়</div>
            <div className="text-[28px] font-bold tabular-nums text-[#0d7a5f] mt-1">
              {formatBdt(stats.totalRevenue)}
            </div>
            <div className="text-[12px] text-[#4b5b56] mt-1">সকল পেইড ইনভয়েস মিলিয়ে</div>
          </div>

          <div className="bg-white border border-[#0f1f1b]/12 rounded-xl p-5">
            <div className="text-[13px] text-[#4b5b56]">বর্তমান বিকাশ নম্বর</div>
            <div className="text-[20px] font-mono font-bold text-[#e11d74] mt-1.5 truncate">
              {settings.bkashNumber || 'সেট করা হয়নি'}
            </div>
            <div className="text-[12px] text-[#4b5b56] mt-1 truncate">{settings.bkashType}</div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[#0f1f1b]/12 pb-3">
          {[
            {
              id: 'payments' as const,
              label: 'পেমেন্ট অ্যাপ্রুভাল',
              icon: CreditCard,
              badge: stats.pendingInvoicesCount,
            },
            {
              id: 'shops' as const,
              label: 'সব দোকান',
              icon: Store,
              badge: stats.totalShops,
            },
            {
              id: 'settings' as const,
              label: 'বিকাশ / পেমেন্ট সেটিংস',
              icon: Settings,
              badge: 0,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-[14px] font-semibold cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0d7a5f] text-white'
                    : 'bg-white border border-[#0f1f1b]/15 text-[#0f1f1b] hover:bg-[#ecf7f3]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
                {item.badge > 0 && (
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
                      active
                        ? 'bg-white text-[#0d7a5f]'
                        : item.id === 'payments'
                          ? 'bg-[#dc2626] text-white'
                          : 'bg-[#f0f4f2] text-[#0f1f1b]'
                    }`}
                  >
                    {toBnDigits(item.badge)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* TAB 1: PAYMENTS APPROVAL */}
        {tab === 'payments' && (
          <div className="space-y-6">
            <section className="bg-white border border-[#0f1f1b]/12 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#0f1f1b]/10 flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-[#0f1f1b]">
                  <Clock className="w-4 h-4 text-[#d97706]" />
                  <span>অ্যাপ্রুভালের অপেক্ষায় থাকা পেমেন্ট ({toBnDigits(pendingInvoices.length)})</span>
                </div>
              </div>

              {pendingInvoices.length === 0 ? (
                <div className="p-8 text-center text-[14px] text-[#4b5b56]">
                  কোনো পেন্ডিং পেমেন্ট রিকোয়েস্ট নেই। নতুন দোকানদার TrxID জমা দিলে এখানে দেখাবে।
                </div>
              ) : (
                <div className="divide-y divide-[#0f1f1b]/10">
                  {pendingInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-[#fffbeb]/40"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-[16px] text-[#0f1f1b]">{inv.shopName}</span>
                          <span className="text-[12px] font-mono text-[#4b5b56]">({inv.shopPhone})</span>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-[#fdf2f8] text-[#e11d74] border border-[#e11d74]/25">
                            {inv.paymentMethod}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[13px] text-[#4b5b56]">
                          <span>
                            প্ল্যান: <strong>{toBnDigits(inv.deviceCount)} ডিভাইস · {toBnDigits(inv.months)} মাস</strong>
                          </span>
                          <span>·</span>
                          <span>
                            টাকা: <strong className="text-[#0f1f1b] font-mono">{formatBdt(inv.totalPayable)}</strong>
                          </span>
                          <span>·</span>
                          <span>{new Date(inv.createdAt).toLocaleString('bn-BD')}</span>
                        </div>
                        <div className="inline-flex items-center gap-2 mt-1 px-3 py-1 rounded-md bg-white border border-[#0f1f1b]/20 text-[13px]">
                          <span className="text-[#4b5b56]">TrxID:</span>
                          <span className="font-mono font-extrabold text-[#0f1f1b] tracking-wider">{inv.trxId}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => handleApproveInvoice(inv)}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0d7a5f] hover:bg-[#095f4a] text-white text-[14px] font-bold cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{busyId === inv.id ? 'অ্যাপ্রুভ হচ্ছে...' : 'অ্যাপ্রুভ ও চালু করুন'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => handleRejectInvoice(inv)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-white border border-[#dc2626]/35 text-[#b91c1c] hover:bg-[#fef2f2] text-[13px] font-semibold cursor-pointer disabled:opacity-60"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>বাতিল</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Approved Invoices History */}
            <section className="bg-white border border-[#0f1f1b]/12 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#0f1f1b]/10 font-bold text-[#0f1f1b]">
                অনুমোদিত পেমেন্ট ইতিহাস ({toBnDigits(paidInvoices.length)})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#fafaf8] border-b border-[#0f1f1b]/10 text-[#4b5b56]">
                      <th className="py-2.5 px-4">দোকান</th>
                      <th className="py-2.5 px-3">TrxID</th>
                      <th className="py-2.5 px-3">প্ল্যান</th>
                      <th className="py-2.5 px-3">মাধ্যম</th>
                      <th className="py-2.5 px-3">তারিখ</th>
                      <th className="py-2.5 px-4 text-right">মোট</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0f1f1b]/8">
                    {paidInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 px-4 text-center text-[#4b5b56]">
                          এখনো কোনো অনুমোদিত পেমেন্ট নেই।
                        </td>
                      </tr>
                    ) : (
                      paidInvoices.map((inv) => (
                        <tr key={inv.id}>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[#0f1f1b]">{inv.shopName}</div>
                            <div className="text-[11px] font-mono text-[#4b5b56]">{inv.shopPhone}</div>
                          </td>
                          <td className="py-3 px-3 font-mono font-semibold">{inv.trxId}</td>
                          <td className="py-3 px-3">
                            {toBnDigits(inv.deviceCount)} ডিভাইস · {toBnDigits(inv.months)} মাস
                          </td>
                          <td className="py-3 px-3 uppercase font-mono text-[12px]">{inv.paymentMethod}</td>
                          <td className="py-3 px-3 text-[#4b5b56]">
                            {new Date(inv.createdAt).toLocaleDateString('bn-BD')}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-[#0d7a5f]">
                            {formatBdt(inv.totalPayable)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: ALL SHOPS */}
        {tab === 'shops' && (
          <div className="space-y-4">
            <div className="bg-white border border-[#0f1f1b]/12 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-[#4b5b56] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={shopSearch}
                  onChange={(e) => setShopSearch(e.target.value)}
                  placeholder="দোকানের নাম, ফোন, ইমেইল বা স্লাগ দিয়ে খুঁজুন..."
                  className="w-full pl-9 pr-3 py-2 text-[14px] border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'সব দোকান' },
                    { id: 'active', label: 'সক্রিয়' },
                    { id: 'inactive', label: 'বন্ধ / মেয়াদোত্তীর্ণ' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setShopFilter(f.id)}
                    className={`px-3 py-1.5 text-[13px] font-semibold rounded-md cursor-pointer ${
                      shopFilter === f.id
                        ? 'bg-[#0f1f1b] text-white'
                        : 'bg-[#f0f4f2] text-[#4b5b56] hover:text-[#0f1f1b]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#0f1f1b]/12 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#fafaf8] border-b border-[#0f1f1b]/10 text-[#4b5b56]">
                      <th className="py-3 px-4">দোকান ও মালিক</th>
                      <th className="py-3 px-3">সাবস্ক্রিপশন অবস্থা</th>
                      <th className="py-3 px-3">ডিভাইস ও অর্ডার</th>
                      <th className="py-3 px-3">মেয়াদ শেষ</th>
                      <th className="py-3 px-4 text-right">কন্ট্রোল</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0f1f1b]/10">
                    {filteredShops.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 px-4 text-center text-[#4b5b56]">
                          কোনো দোকান পাওয়া যায়নি।
                        </td>
                      </tr>
                    ) : (
                      filteredShops.map((shop) => (
                        <tr key={shop.id} className="hover:bg-[#fafaf8]">
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-[14px] text-[#0f1f1b]">{shop.name}</div>
                            <div className="text-[12px] text-[#4b5b56]">
                              {shop.ownerName} · <span className="font-mono">{shop.phone}</span>
                            </div>
                            <div className="text-[11px] font-mono text-[#4b5b56]/80">
                              {shop.ownerEmail} · /{shop.slug}
                            </div>
                          </td>
                          <td className="py-3.5 px-3">
                            {shop.subscriptionActive ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>সক্রিয় ({toBnDigits(shop.daysRemaining)} দিন বাকি)</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-bold bg-[#fef2f2] text-[#b91c1c] border border-[#dc2626]/25">
                                <Lock className="w-3.5 h-3.5" />
                                <span>{shop.subscriptionStatus === 'expired' ? 'মেয়াদোত্তীর্ণ' : 'বন্ধ (লকড)'}</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-[12px] text-[#4b5b56]">
                            <div>
                              লাইসেন্স: <strong className="text-[#0f1f1b]">{toBnDigits(shop.licensedDevices)}টি</strong> ({toBnDigits(shop.activePrinters)} চালু)
                            </div>
                            <div>
                              অনলাইন PC: <strong>{toBnDigits(shop.onlineComputers)}</strong> · মোট অর্ডার:{' '}
                              <strong>{toBnDigits(shop.totalOrders)}</strong>
                            </div>
                          </td>
                          <td className="py-3.5 px-3 font-mono text-[12px] text-[#0f1f1b]">
                            {new Date(shop.subscriptionEndsAt).toLocaleDateString('bn-BD')}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSubModalShop(shop);
                                  setSubMonths(1);
                                  setSubDevices(Math.max(1, shop.licensedDevices));
                                }}
                                className="px-3 py-1.5 rounded-md bg-[#0d7a5f] hover:bg-[#095f4a] text-white text-[12px] font-semibold cursor-pointer"
                              >
                                সাবস্ক্রিপশন কন্ট্রোল
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPwModalShop(shop);
                                  setNewPassword('');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-[#0f1f1b]/20 text-[#0f1f1b] hover:bg-[#f0f4f2] text-[12px] font-semibold cursor-pointer"
                                title="পাসওয়ার্ড রিসেট করুন"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                                <span>পাসওয়ার্ড</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: PLATFORM PAYMENT SETTINGS */}
        {tab === 'settings' && (
          <form onSubmit={handleSaveSettings} className="max-w-2xl bg-white border border-[#0f1f1b]/12 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-[19px] font-bold text-[#0f1f1b] m-0">প্ল্যাটফর্ম পেমেন্ট ও বিকাশ সেটিংস</h2>
              <p className="text-[13px] text-[#4b5b56] mt-1 mb-0">
                এখানে আপনি যে বিকাশ ও নগদ নম্বর সেট করবেন, প্রতিটি দোকানের &ldquo;বিল ও পেমেন্ট&rdquo; পেজে সরাসরি সেই নম্বর দেখাবে।
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="adm-bkash-num" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                  বিকাশ নম্বর
                </label>
                <input
                  id="adm-bkash-num"
                  type="text"
                  required
                  value={settings.bkashNumber}
                  onChange={(e) => setSettings((s) => ({ ...s, bkashNumber: e.target.value }))}
                  placeholder="017XXXXXXXX"
                  className="w-full px-3.5 py-2.5 text-[14px] font-mono border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                />
              </div>
              <div>
                <label htmlFor="adm-bkash-type" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                  বিকাশ অ্যাকাউন্ট ধরন
                </label>
                <select
                  id="adm-bkash-type"
                  value={settings.bkashType}
                  onChange={(e) => setSettings((s) => ({ ...s, bkashType: e.target.value }))}
                  className="w-full px-3.5 py-2.5 text-[14px] bg-white border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                >
                  <option value="Personal (Send Money)">Personal (Send Money)</option>
                  <option value="Merchant (Payment)">Merchant (Payment)</option>
                  <option value="Agent (Cash Out)">Agent (Cash Out)</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="adm-nagad-num" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                  নগদ নম্বর
                </label>
                <input
                  id="adm-nagad-num"
                  type="text"
                  required
                  value={settings.nagadNumber}
                  onChange={(e) => setSettings((s) => ({ ...s, nagadNumber: e.target.value }))}
                  placeholder="017XXXXXXXX"
                  className="w-full px-3.5 py-2.5 text-[14px] font-mono border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                />
              </div>
              <div>
                <label htmlFor="adm-nagad-type" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                  নগদ অ্যাকাউন্ট ধরন
                </label>
                <select
                  id="adm-nagad-type"
                  value={settings.nagadType}
                  onChange={(e) => setSettings((s) => ({ ...s, nagadType: e.target.value }))}
                  className="w-full px-3.5 py-2.5 text-[14px] bg-white border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                >
                  <option value="Personal (Send Money)">Personal (Send Money)</option>
                  <option value="Merchant (Payment)">Merchant (Payment)</option>
                  <option value="Agent (Cash Out)">Agent (Cash Out)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="adm-wa" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                সাপোর্ট WhatsApp নম্বর (880 সহ)
              </label>
              <input
                id="adm-wa"
                type="text"
                value={settings.supportWhatsapp}
                onChange={(e) => setSettings((s) => ({ ...s, supportWhatsapp: e.target.value }))}
                placeholder="8801739416661"
                className="w-full px-3.5 py-2.5 text-[14px] font-mono border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
              />
            </div>

            <div>
              <label htmlFor="adm-note" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                পেমেন্ট নির্দেশনা (দোকানের বিলিং পেজে দেখাবে)
              </label>
              <textarea
                id="adm-note"
                rows={3}
                value={settings.paymentNote}
                onChange={(e) => setSettings((s) => ({ ...s, paymentNote: e.target.value }))}
                className="w-full px-3.5 py-2.5 text-[14px] border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
              />
            </div>

            <button
              type="submit"
              disabled={busyId === 'settings'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0d7a5f] hover:bg-[#095f4a] text-white text-[14px] font-bold cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{busyId === 'settings' ? 'সংরক্ষণ হচ্ছে...' : 'পেমেন্ট সেটিংস সংরক্ষণ করুন'}</span>
            </button>
          </form>
        )}
      </main>

      {/* Subscription Control Modal */}
      {subModalShop && (
        <div className="fixed inset-0 z-50 bg-[#111318]/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-[#0f1f1b]/15 p-6 shadow-xl space-y-4">
            <div>
              <h3 className="text-[18px] font-bold text-[#0f1f1b] m-0">{subModalShop.name}</h3>
              <p className="text-[13px] text-[#4b5b56] m-0 mt-0.5">
                বর্তমান মেয়াদ শেষ: {new Date(subModalShop.subscriptionEndsAt).toLocaleDateString('bn-BD')}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sub-months" className="block text-[12px] font-semibold text-[#4b5b56] mb-1">
                  মেয়াদ বাড়ান (মাস)
                </label>
                <select
                  id="sub-months"
                  value={subMonths}
                  onChange={(e) => setSubMonths(Number(e.target.value))}
                  className="w-full px-3 py-2 text-[14px] bg-white border border-[#0f1f1b]/20 rounded-md"
                >
                  <option value={1}>+১ মাস</option>
                  <option value={3}>+৩ মাস</option>
                  <option value={6}>+৬ মাস</option>
                  <option value={12}>+১২ মাস</option>
                </select>
              </div>
              <div>
                <label htmlFor="sub-devices" className="block text-[12px] font-semibold text-[#4b5b56] mb-1">
                  ডিভাইস লাইসেন্স
                </label>
                <input
                  id="sub-devices"
                  type="number"
                  min={1}
                  max={200}
                  value={subDevices}
                  onChange={(e) => setSubDevices(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 text-[14px] font-mono border border-[#0f1f1b]/20 rounded-md"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                disabled={busyId === subModalShop.id}
                onClick={() => handleSaveSubscription('active')}
                className="w-full py-2.5 rounded-lg bg-[#0d7a5f] hover:bg-[#095f4a] text-white text-[14px] font-bold cursor-pointer disabled:opacity-60"
              >
                সাবস্ক্রিপশন চালু / মেয়াদ বাড়ান
              </button>
              <button
                type="button"
                disabled={busyId === subModalShop.id}
                onClick={() => handleSaveSubscription('inactive')}
                className="w-full py-2.5 rounded-lg bg-[#fef2f2] border border-[#dc2626]/35 text-[#b91c1c] hover:bg-[#fee2e2] text-[13px] font-bold cursor-pointer disabled:opacity-60"
              >
                সাবস্ক্রিপশন বন্ধ (লক) করুন
              </button>
              <button
                type="button"
                onClick={() => setSubModalShop(null)}
                className="w-full py-2 text-[13px] font-semibold text-[#4b5b56] hover:text-[#0f1f1b] cursor-pointer"
              >
                বাতিল
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {pwModalShop && (
        <div className="fixed inset-0 z-50 bg-[#111318]/55 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-md bg-white rounded-2xl border border-[#0f1f1b]/15 p-6 shadow-xl space-y-4"
          >
            <div>
              <h3 className="text-[18px] font-bold text-[#0f1f1b] m-0">পাসওয়ার্ড রিসেট করুন</h3>
              <p className="text-[13px] text-[#4b5b56] m-0 mt-0.5">
                {pwModalShop.name} ({pwModalShop.ownerEmail})
              </p>
            </div>
            <div>
              <label htmlFor="admin-new-pw" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)
              </label>
              <input
                id="admin-new-pw"
                type="text"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="যেমন: Print@2027"
                className="w-full px-3.5 py-2.5 text-[14px] font-mono border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPwModalShop(null)}
                className="px-4 py-2 text-[13px] font-semibold text-[#4b5b56] hover:text-[#0f1f1b] cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={busyId === pwModalShop.id}
                className="px-4 py-2 rounded-lg bg-[#0d7a5f] hover:bg-[#095f4a] text-white text-[13px] font-bold cursor-pointer disabled:opacity-60"
              >
                নতুন পাসওয়ার্ড সেভ করুন
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
