import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Clock,
  CreditCard,
  ExternalLink,
  LayoutDashboard,
  ListOrdered,
  Lock,
  LogOut,
  Menu,
  Monitor,
  QrCode,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { evaluateSubscriptionAccess, formatBdt, toBnDigits } from '../shared/mudronCore.ts';
import type {
  AgentActivityLog,
  AgentComputer,
  BillingInvoice,
  DashboardSummary,
  PairingCode,
  PlatformPaymentSettings,
  PrintOrder,
  Shop,
  ShopSettingsPatch,
  SubscriptionStatus,
} from '../shared/types.ts';
import { api } from '../utils/api.ts';
import { playNewOrderChime } from '../utils/sound.ts';
import { OzzylLogo } from './OzzylLogo.tsx';
import { BillingTab } from './dashboard/BillingTab.tsx';
import { DevicesTab } from './dashboard/DevicesTab.tsx';
import { OrdersTab } from './dashboard/OrdersTab.tsx';
import { QrPosterTab } from './dashboard/QrPosterTab.tsx';
import { SettingsTab } from './dashboard/SettingsTab.tsx';

type DashboardTab = 'overview' | 'orders' | 'devices' | 'qr' | 'billing' | 'settings';

interface ShopDashboardProps {
  initialShop: Shop;
  onExitToHome: () => void;
  onOpenCustomerPortal: (slug: string, orderId?: string) => void;
}

const NAV_ITEMS: Array<{ id: DashboardTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'সারসংক্ষেপ', icon: LayoutDashboard },
  { id: 'orders', label: 'প্রিন্ট অর্ডার', icon: ListOrdered },
  { id: 'devices', label: 'ডিভাইস', icon: Monitor },
  { id: 'qr', label: 'QR ও লিংক', icon: QrCode },
  { id: 'billing', label: 'বিল ও পেমেন্ট', icon: CreditCard },
  { id: 'settings', label: 'সেটিংস', icon: Settings },
];

export function ShopDashboard({
  initialShop,
  onExitToHome,
  onOpenCustomerPortal,
}: ShopDashboardProps) {
  const [tab, setTab] = useState<DashboardTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [shop, setShop] = useState<Shop>(initialShop);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [orders, setOrders] = useState<PrintOrder[]>([]);
  const [computers, setComputers] = useState<AgentComputer[]>([]);
  const [agentLogs, setAgentLogs] = useState<AgentActivityLog[]>([]);
  const [activePairingCode, setActivePairingCode] = useState<PairingCode | null>(null);
  const [billing, setBilling] = useState<{
    licensedDevices: number;
    activePrinters: number;
    referralBalance: number;
    subscriptionStatus: SubscriptionStatus;
    subscriptionActive: boolean;
    isTrialActive?: boolean;
    trialEndsAt: string;
    subscriptionEndsAt: string;
    invoices: BillingInvoice[];
    platformPayment?: PlatformPaymentSettings;
  } | null>(null);
  const [billingError, setBillingError] = useState('');
  const [liveToast, setLiveToast] = useState<string | null>(null);

  const soundEnabledRef = useRef(shop.soundAlert);
  soundEnabledRef.current = shop.soundAlert;

  const refreshAll = useCallback(async (): Promise<PrintOrder[] | null> => {
    try {
      const [shopRes, ordersRes, devicesRes, billingRes] = await Promise.all([
        api.getShop({ shopId: shop.id }),
        api.getOrders(shop.id, 'all'),
        api.getDevices(shop.id),
        api.getBilling(shop.id),
      ]);
      setShop(shopRes.shop);
      setSummary(shopRes.summary);
      setOrders(ordersRes.orders);
      setComputers(devicesRes.computers);
      setAgentLogs(devicesRes.agentLogs ?? []);
      setActivePairingCode(devicesRes.activePairingCode);
      setBilling({
        licensedDevices: billingRes.licensedDevices,
        activePrinters: billingRes.activePrinters,
        referralBalance: billingRes.referralBalance,
        subscriptionStatus: billingRes.subscriptionStatus,
        subscriptionActive: billingRes.subscriptionActive,
        isTrialActive: billingRes.isTrialActive,
        trialEndsAt: billingRes.trialEndsAt,
        subscriptionEndsAt: billingRes.subscriptionEndsAt,
        invoices: billingRes.invoices,
        platformPayment: billingRes.platformPayment,
      });
      setBillingError('');
      return ordersRes.orders;
    } catch (err) {
      setBillingError(err instanceof Error ? err.message : 'তথ্য লোড করা যায়নি।');
      return null;
    }
  }, [shop.id]);

  useEffect(() => {
    refreshAll().catch(() => {
      // Initial fetch handled silently
    });
  }, [refreshAll]);

  // Real-time SSE stream for instant incoming QR orders + visibility-aware polling fallback for Cloudflare Workers
  useEffect(() => {
    const source = new EventSource(`/api/shop/${shop.id}/stream`);
    let pollTimer: number | null = null;
    let lastKnownOrderIds = new Set<string>();
    let initializedIds = false;
    let pollingInFlight = false;

    const runPollTick = () => {
      if (pollingInFlight || document.visibilityState === 'hidden') return;
      pollingInFlight = true;
      refreshAll()
        .then((latestOrders) => {
          if (!latestOrders) return;
          if (!initializedIds) {
            lastKnownOrderIds = new Set(latestOrders.map((o) => o.id));
            initializedIds = true;
          } else {
            const incoming = latestOrders.find(
              (o) => (o.status === 'pending' || o.status === 'printing') && !lastKnownOrderIds.has(o.id),
            );
            if (incoming) {
              if (soundEnabledRef.current) playNewOrderChime();
              setLiveToast(`নতুন অর্ডার! টোকেন #${toBnDigits(incoming.tokenNumber)} · ${formatBdt(incoming.totalPrice)}`);
              setTimeout(() => setLiveToast(null), 5000);
            }
            lastKnownOrderIds = new Set(latestOrders.map((o) => o.id));
          }
        })
        .catch(() => {})
        .finally(() => {
          pollingInFlight = false;
        });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && pollTimer !== null) {
        runPollTick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const startPolling = () => {
      if (pollTimer !== null) return;
      runPollTick();
      pollTimer = window.setInterval(runPollTick, 5000);
    };

    source.addEventListener('connected', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { mode?: string };
        if (data.mode === 'polling-fallback') {
          source.close();
          startPolling();
        }
      } catch {
        // Ignore malformed event
      }
    });

    source.addEventListener('order-created', (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as { order: PrintOrder };
        if (soundEnabledRef.current) {
          playNewOrderChime();
        }
        setLiveToast(`নতুন অর্ডার! টোকেন #${toBnDigits(data.order.tokenNumber)} · ${formatBdt(data.order.totalPrice)}`);
        setTimeout(() => setLiveToast(null), 5000);
        refreshAll().catch(() => {});
      } catch {
        // Ignore malformed event
      }
    });

    source.addEventListener('order-updated', () => {
      refreshAll().catch(() => {});
    });

    source.addEventListener('devices-updated', () => {
      refreshAll().catch(() => {});
    });

    source.addEventListener('shop-updated', () => {
      refreshAll().catch(() => {});
    });

    source.addEventListener('error', () => {
      startPolling();
    });

    return () => {
      source.close();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };
  }, [shop.id, refreshAll]);

  const handleUpdateShop = async (patch: ShopSettingsPatch) => {
    const res = await api.updateSettings(shop.id, patch);
    setShop(res.shop);
    setSummary(res.summary);
  };

  const pendingCount = summary?.pendingCount ?? orders.filter((o) => o.status === 'pending').length;
  const activeTabLabel = NAV_ITEMS.find((n) => n.id === tab)?.label ?? 'ড্যাশবোর্ড';
  const fallbackAccess = evaluateSubscriptionAccess(shop);
  const effectiveSubActive = billing?.subscriptionActive ?? summary?.subscriptionActive ?? fallbackAccess.active;
  const effectiveSubStatus = billing?.subscriptionStatus ?? summary?.subscriptionStatus ?? fallbackAccess.status;
  const effectiveDaysLeft = summary?.daysLeftInPlan ?? fallbackAccess.daysRemaining;
  const hasPaidInvoices = Boolean(billing && billing.invoices.some((i) => i.status === 'paid'));
  const isTrialPeriod = Boolean(
    effectiveSubActive &&
      billing &&
      !hasPaidInvoices &&
      new Date(billing.trialEndsAt).getTime() > Date.now(),
  );

  return (
    <div className="min-h-screen bg-[#f4f5f2] flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-[#111318]/45 lg:hidden cursor-pointer"
          onClick={() => setSidebarOpen(false)}
          aria-label="সাইডবার বন্ধ করুন"
        />
      )}

      {/* Left Sidebar for Ozzyl Printing dashboard */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-white border-r border-[#0f1f1b]/10 flex flex-col transition-transform lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-[#0f1f1b]/10 flex items-center justify-between">
          <OzzylLogo size="sm" onClick={onExitToHome} />
          <button
            type="button"
            className="lg:hidden p-1.5 rounded-md hover:bg-[#111318]/5 cursor-pointer"
            onClick={() => setSidebarOpen(false)}
            aria-label="মেনু বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="ড্যাশবোর্ড মেনু">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-[14px] font-semibold cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0d7a5f] text-white'
                    : 'text-[#4b5b56] hover:bg-[#0f1f1b]/5 hover:text-[#0f1f1b]'
                }`}
              >
                <span className="flex items-center gap-3 whitespace-nowrap">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'orders' && pendingCount > 0 && (
                  <span
                    className={`tabular-nums text-[12px] font-bold px-2 py-0.5 rounded-full ${
                      active ? 'bg-white text-[#0d7a5f]' : 'bg-[#ecf7f3] text-[#0d7a5f]'
                    }`}
                  >
                    {toBnDigits(pendingCount)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#111318]/10 space-y-2.5">
          <div className="text-[13px]">
            <div className="font-bold text-[#111318] truncate">{shop.ownerName}</div>
            <div className="text-[#111318]/55 truncate font-mono text-[11px]">{shop.ownerEmail}</div>
          </div>
          <a
            href={`https://wa.me/${(billing?.platformPayment?.supportWhatsapp || '8801739416661').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`আসসালামু আলাইকুম, Ozzyl Printing ড্যাশবোর্ড (${shop.name}) নিয়ে সাহায্য লাগবে।`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-[#ecf7f3] border border-[#0d7a5f]/25 text-[12px] font-semibold text-[#0d7a5f] hover:bg-[#d1fae5] transition-colors"
          >
            <span>WhatsApp সাপোর্ট</span>
          </a>
          <button
            type="button"
            onClick={() => {
              api.logout().finally(() => onExitToHome());
            }}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-md border border-[#0f1f1b]/15 text-[13px] font-semibold text-[#0f1f1b]/80 hover:bg-[#ecf7f3] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>লগআউট / হোম পেজ</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print h-16 bg-white border-b border-[#111318]/10 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-md hover:bg-[#111318]/5 cursor-pointer"
              aria-label="মেনু খুলুন"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-[12px] text-[#111318]/55 truncate">{shop.name} · ড্যাশবোর্ড</div>
              <h1 className="text-[17px] font-bold text-[#111318] m-0 leading-tight truncate">
                {activeTabLabel}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenCustomerPortal(shop.slug)}
            className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-semibold text-white bg-[#0f1f1b] hover:bg-[#0f1f1b]/88 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-4 h-4" />
            <span>গ্রাহক অর্ডার লিংক</span>
          </button>
        </header>

        {liveToast && (
          <div
            role="status"
            className="no-print fixed bottom-5 right-5 z-50 bg-[#ffe01b] border-2 border-[#111318] rounded-xl px-5 py-3.5 offset-shadow-ink-sm flex items-center gap-3 text-[#111318] font-bold"
          >
            <Bell className="w-5 h-5" />
            <span>{liveToast}</span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {tab === 'overview' && (
            <div className="space-y-6">
              {/* Trial / Renewal / Expired Banner */}
              {!effectiveSubActive ? (
                <div className="bg-[#fef2f2] border-2 border-[#dc2626] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Lock className="w-5 h-5 text-[#dc2626] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[15px] font-bold text-[#991b1b]">
                        {effectiveSubStatus === 'expired'
                          ? 'আপনার ট্রায়াল বা সাবস্ক্রিপশনের মেয়াদ শেষ হয়ে গেছে'
                          : 'সক্রিয় সাবস্ক্রিপশন নেই — অর্ডার ও এজেন্ট লক করা হয়েছে'}
                      </div>
                      <p className="text-[13px] text-[#7f1d1d] m-0 mt-0.5">
                        পুনরায় কাস্টমার অর্ডার ও Windows অটো-প্রিন্টিং চালু করতে এখনই প্ল্যান সক্রিয় করুন।
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('billing')}
                    className="px-4 py-2.5 text-[14px] font-semibold text-white bg-[#dc2626] hover:bg-[#b91c1c] rounded-md cursor-pointer whitespace-nowrap"
                  >
                    প্ল্যান সক্রিয় করুন
                  </button>
                </div>
              ) : isTrialPeriod ? (
                <div className="bg-[#eff6ff] border border-[#1a56db]/35 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Clock className="w-5 h-5 text-[#1a56db] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[14px] font-bold text-[#1e3a8a]">
                        ফ্রি ট্রায়াল চলছে — আর {toBnDigits(effectiveDaysLeft)} দিন বাকি
                      </div>
                      <p className="text-[13px] text-[#1e40af]/80 m-0 mt-0.5">
                        ট্রায়াল চলাকালীন পেমেন্ট করলে বাকি ট্রায়াল দিন নষ্ট হবে না — নতুন মেয়াদ তার পরেই যোগ হবে।
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('billing')}
                    className="px-4 py-2 text-[13px] font-semibold text-white bg-[#1a56db] hover:bg-[#1342ab] rounded-md cursor-pointer whitespace-nowrap"
                  >
                    প্ল্যান দেখুন ও সক্রিয় করুন
                  </button>
                </div>
              ) : effectiveDaysLeft <= 5 ? (
                <div className="bg-[#fffbeb] border border-[#d97706]/45 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Clock className="w-5 h-5 text-[#d97706] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[14px] font-bold text-[#92400e]">
                        সাবস্ক্রিপশন শীঘ্রই শেষ হচ্ছে — আর {toBnDigits(effectiveDaysLeft)} দিন বাকি
                      </div>
                      <p className="text-[13px] text-[#92400e]/85 m-0 mt-0.5">
                        প্রিন্টিং সেবা চালু রাখতে মেয়াদ শেষ হওয়ার আগেই নবায়ন করুন।
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('billing')}
                    className="px-4 py-2 text-[13px] font-semibold text-white bg-[#d97706] hover:bg-[#b45309] rounded-md cursor-pointer whitespace-nowrap"
                  >
                    এখনই নবায়ন করুন
                  </button>
                </div>
              ) : null}

              {/* Primary KPI Strip */}
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#111318]/12 rounded-xl p-5">
                  <div className="text-[13px] text-[#111318]/60">আজকের আয়</div>
                  <div className="text-[28px] font-bold tabular-nums text-[#111318] mt-1">
                    {formatBdt(summary?.todayRevenue ?? 0)}
                  </div>
                  <div className="text-[12px] text-[#111318]/55 mt-1 tabular-nums">
                    বিকাশ {formatBdt(summary?.bkashRevenue ?? 0)} · ক্যাশ {formatBdt(summary?.cashRevenue ?? 0)}
                  </div>
                </div>

                <div className="bg-white border border-[#111318]/12 rounded-xl p-5">
                  <div className="text-[13px] text-[#111318]/60">অপেক্ষমান অর্ডার</div>
                  <div className="text-[28px] font-bold tabular-nums text-[#b45309] mt-1">
                    {toBnDigits(summary?.pendingCount ?? 0)}
                  </div>
                  <div className="text-[12px] text-[#111318]/55 mt-1">
                    সম্পন্ন হয়েছে {toBnDigits(summary?.completedCount ?? 0)}টি
                  </div>
                </div>

                <div className="bg-white border border-[#111318]/12 rounded-xl p-5">
                  <div className="text-[13px] text-[#111318]/60">সক্রিয় প্রিন্টার</div>
                  <div className="text-[28px] font-bold tabular-nums text-[#1a56db] mt-1">
                    {toBnDigits(summary?.activePrintersCount ?? 0)}
                  </div>
                  <div className="text-[12px] text-[#111318]/55 mt-1">
                    {toBnDigits(summary?.onlineComputersCount ?? 0)}টি কম্পিউটার অনলাইন
                  </div>
                </div>

                <div className="bg-[#ecfeff] border border-[#06b6d4]/35 rounded-xl p-5">
                  <div className="flex items-center gap-1.5 text-[13px] text-[#0891b2] font-semibold">
                    <ShieldCheck className="w-4 h-4" />
                    <span>মুছে ফেলা ফাইল</span>
                  </div>
                  <div className="text-[28px] font-bold tabular-nums text-[#111318] mt-1">
                    {toBnDigits(summary?.deletedFilesCount ?? 0)}
                  </div>
                  <div className="text-[12px] text-[#111318]/65 mt-1">প্রিন্টের পরপরই স্বয়ংক্রিয়</div>
                </div>
              </div>

              {/* Recent Pending Orders Snapshot */}
              <div className="bg-white border border-[#111318]/12 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#111318]/10 flex items-center justify-between">
                  <h2 className="text-[17px] font-bold text-[#111318] m-0">সাম্প্রতিক প্রিন্ট অর্ডার</h2>
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className="text-[13px] font-semibold text-[#1a56db] hover:underline cursor-pointer"
                  >
                    সব অর্ডার দেখুন
                  </button>
                </div>
                <div className="divide-y divide-[#111318]/8">
                  {orders.slice(0, 5).map((order) => (
                    <div
                      key={order.id}
                      className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-[14px]"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <span className="font-mono font-bold tabular-nums text-[#1a56db]">
                          #{toBnDigits(order.tokenNumber)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-[#111318] truncate">
                            {order.customerName} · <span className="font-mono font-normal">{order.fileName}</span>
                          </div>
                          <div className="text-[12px] text-[#111318]/60">
                            {order.assignedPrinterName || 'প্রিন্টার নির্ধারিত হয়নি'} ·{' '}
                            {order.colorMode === 'color' ? 'রঙিন' : 'সাদা-কালো'} · {toBnDigits(order.copies)} কপি
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums font-bold text-[#111318]">
                        {formatBdt(order.totalPrice)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'orders' && (
            <OrdersTab
              shop={shop}
              orders={orders}
              computers={computers}
              onRefresh={refreshAll}
              onUpdateShop={handleUpdateShop}
              onOpenCustomerOrder={(orderId) => onOpenCustomerPortal(shop.slug, orderId)}
            />
          )}

          {tab === 'devices' && (
            <DevicesTab
              shopId={shop.id}
              shopName={shop.name}
              isDemoShop={shop.slug === 'demo-print'}
              computers={computers}
              agentLogs={agentLogs}
              licensedDevices={billing?.licensedDevices ?? shop.licensedDevices}
              isTrialActive={Boolean(billing?.isTrialActive)}
              subscriptionActive={effectiveSubActive}
              subscriptionStatus={effectiveSubStatus}
              activePairingCode={activePairingCode}
              onRefresh={refreshAll}
              onOpenBilling={() => setTab('billing')}
            />
          )}

          {tab === 'qr' && (
            <QrPosterTab
              shop={shop}
              onOpenCustomerPortal={() => onOpenCustomerPortal(shop.slug)}
            />
          )}

          {tab === 'billing' &&
            (billing ? (
              <BillingTab
                shopId={shop.id}
                isDemoShop={shop.slug === 'demo-print'}
                licensedDevices={billing.licensedDevices}
                activePrinters={billing.activePrinters}
                referralBalance={billing.referralBalance}
                subscriptionActive={billing.subscriptionActive}
                subscriptionStatus={billing.subscriptionStatus}
                trialEndsAt={billing.trialEndsAt}
                subscriptionEndsAt={billing.subscriptionEndsAt}
                invoices={billing.invoices}
                platformPayment={billing.platformPayment}
                onRefresh={refreshAll}
              />
            ) : billingError ? (
              <div className="bg-[#fef2f2] border border-[#dc2626]/35 rounded-xl p-6 space-y-3">
                <div className="text-[15px] font-bold text-[#991b1b]">বিল ও সাবস্ক্রিপশন তথ্য লোড করা যায়নি</div>
                <p className="text-[13px] text-[#7f1d1d] m-0">{billingError}</p>
                <button
                  type="button"
                  onClick={() => refreshAll()}
                  className="px-4 py-2 text-[13px] font-semibold text-white bg-[#dc2626] hover:bg-[#b91c1c] rounded-md cursor-pointer"
                >
                  আবার চেষ্টা করুন
                </button>
              </div>
            ) : (
              <div className="bg-white border border-[#111318]/12 rounded-xl p-8 text-center text-[14px] text-[#111318]/60">
                বিল ও সাবস্ক্রিপশন তথ্য লোড হচ্ছে...
              </div>
            ))}

          {tab === 'settings' && (
            <SettingsTab shop={shop} onSave={handleUpdateShop} />
          )}
        </main>
      </div>
    </div>
  );
}
