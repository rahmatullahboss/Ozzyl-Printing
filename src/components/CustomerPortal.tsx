import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Minus,
  Phone,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  calculateOrderPrice,
  countPdfPagesFromBuffer,
  formatBdt,
  formatFileSize,
  getEnabledPaperSizes,
  getPaperSizeMultiplier,
  parsePageRange,
  toBnDigits,
} from '../shared/mudronCore.ts';
import { PAPER_SIZE_META } from '../shared/types.ts';
import type {
  ColorMode,
  PaperSize,
  PaymentMethod,
  PrintOrder,
  PrintSide,
  ShopPricing,
} from '../shared/types.ts';
import { api } from '../utils/api.ts';
import {
  getRecentCustomerOrders,
  getSavedCustomerProfile,
  getSavedShops,
  recordCustomerOrder,
  saveCustomerProfile,
  toggleSavedShop,
  type RecentCustomerOrderEntry,
  type SavedShopEntry,
} from '../utils/customerStorage.ts';
import { OzzylLogo } from './OzzylLogo.tsx';

interface CustomerPortalProps {
  shopSlug: string;
  initialOrderId?: string | null;
  onBackHome: () => void;
  onOpenDashboard: () => void;
  onSelectShop?: (slug: string, orderId?: string) => void;
}

const SAMPLE_FILES = [
  { name: 'assignment-cse.pdf', size: 842_000, pages: 8, label: 'Assignment (৮ পৃ.)' },
  { name: 'NID-copy.pdf', size: 245_000, pages: 1, label: 'NID Copy (১ পৃ.)' },
  { name: 'CV-final.pdf', size: 410_000, pages: 2, label: 'CV Final (২ পৃ.)' },
];

export function CustomerPortal({
  shopSlug,
  initialOrderId = null,
  onBackHome,
  onOpenDashboard,
  onSelectShop,
}: CustomerPortalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [loadingShop, setLoadingShop] = useState(true);
  const [shopError, setShopError] = useState('');
  const [shop, setShop] = useState<{
    id: string;
    slug: string;
    name: string;
    address: string;
    phone: string;
    pricing: ShopPricing;
    cashEnabled: boolean;
    bkashEnabled: boolean;
    bkashMerchantNumber: string;
  } | null>(null);
  const [queueCount, setQueueCount] = useState(0);
  const [acceptingOrders, setAcceptingOrders] = useState(true);

  // Saved shops & local customer history (zero-login convenience)
  const [savedShops, setSavedShops] = useState<SavedShopEntry[]>(() => getSavedShops());
  const [recentOrders, setRecentOrders] = useState<RecentCustomerOrderEntry[]>(() =>
    getRecentCustomerOrders(shopSlug),
  );
  const [draggingFile, setDraggingFile] = useState(false);

  // Form state
  const initialProfile = getSavedCustomerProfile();
  const [fileName, setFileName] = useState('');
  const [fileSizeBytes, setFileSizeBytes] = useState(0);
  const [fileMimeType, setFileMimeType] = useState('application/pdf');
  const [fileDataUrl, setFileDataUrl] = useState<string | undefined>(undefined);
  const [totalPdfPages, setTotalPdfPages] = useState(1);
  const [pagesLocked, setPagesLocked] = useState(false);
  const [pageRange, setPageRange] = useState('সব');
  const [colorMode, setColorMode] = useState<ColorMode>('bw');
  const [paperSize, setPaperSize] = useState<PaperSize>('A4');
  const [printSide, setPrintSide] = useState<PrintSide>('single');
  const [copies, setCopies] = useState(1);
  const [customerName, setCustomerName] = useState(initialProfile.name);
  const [customerPhone, setCustomerPhone] = useState(initialProfile.phone);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [bkashTrxId, setBkashTrxId] = useState('');
  const [readingFile, setReadingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Active order tracking state
  const [trackedOrderId, setTrackedOrderId] = useState<string | null>(initialOrderId);
  const [trackedOrder, setTrackedOrder] = useState<PrintOrder | null>(null);
  const [queueAhead, setQueueAhead] = useState(0);

  useEffect(() => {
    let active = true;
    setLoadingShop(true);
    setRecentOrders(getRecentCustomerOrders(shopSlug));
    setSavedShops(getSavedShops());
    api
      .getPublicShop(shopSlug)
      .then((res) => {
        if (!active) return;
        setShop(res.shop);
        setQueueCount(res.activeQueueCount);
        setPaymentMethod(res.shop.bkashEnabled ? 'bkash' : 'cash');
        const enabledSizes = getEnabledPaperSizes(res.shop.pricing);
        if (enabledSizes.length > 0 && !enabledSizes.includes('A4')) {
          setPaperSize(enabledSizes[0]);
        }
        const isOpen = res.acceptingOrders !== false;
        setAcceptingOrders(isOpen);
        if (!isOpen) {
          setFormError('এই দোকানের প্রিন্ট সার্ভিসটি সাময়িকভাবে বন্ধ আছে (সাবস্ক্রিপশন নবায়ন প্রয়োজন)।');
        }
      })
      .catch((err) => {
        if (!active) return;
        setShopError(err instanceof Error ? err.message : 'দোকান লোড করা যায়নি।');
      })
      .finally(() => {
        if (active) setLoadingShop(false);
      });
    return () => {
      active = false;
    };
  }, [shopSlug]);

  // Poll live order tracker (stops automatically once order reaches a terminal state)
  useEffect(() => {
    if (!trackedOrderId) return;
    let active = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    const poll = () => {
      if (document.visibilityState === 'hidden') return;
      api
        .getOrder(trackedOrderId)
        .then((res) => {
          if (!active) return;
          setTrackedOrder(res.order);
          setQueueAhead(res.queueAhead);
          if (
            res.order.status === 'completed' ||
            res.order.status === 'failed' ||
            res.order.status === 'cancelled'
          ) {
            if (timer !== null) {
              clearInterval(timer);
              timer = null;
            }
          }
        })
        .catch(() => {
          // Ignore transient polling failures
        });
    };
    poll();
    timer = setInterval(poll, 2000);
    return () => {
      active = false;
      if (timer !== null) clearInterval(timer);
    };
  }, [trackedOrderId]);

  const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setFormError('');
    if (file.size > MAX_UPLOAD_BYTES) {
      setFormError('ফাইলটি ১২ MB-এর বেশি। অনুগ্রহ করে ১২ MB-এর কম সাইজের PDF বা ছবি আপলোড করুন।');
      return;
    }
    setFileName(file.name);
    setFileSizeBytes(file.size);
    setFileMimeType(file.type || 'application/pdf');
    setPageRange('সব');
    setFileDataUrl(undefined);
    setReadingFile(true);

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : undefined;
      setFileDataUrl(result);
      setReadingFile(false);
    };
    reader.onerror = () => {
      setFormError('ফাইলটি পড়া যায়নি। অনুগ্রহ করে আবার নির্বাচন করুন।');
      setReadingFile(false);
    };
    reader.readAsDataURL(file);

    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      try {
        const text = await file.text();
        const detected = countPdfPagesFromBuffer(text);
        setTotalPdfPages(Math.max(1, detected));
        setPagesLocked(true);
      } catch {
        setTotalPdfPages(1);
        setPagesLocked(false);
      }
    } else {
      setTotalPdfPages(1);
      setPagesLocked(true);
    }
  };

  const handlePickSample = (sample: (typeof SAMPLE_FILES)[number]) => {
    setFormError('');
    setFileName(sample.name);
    setFileSizeBytes(sample.size);
    setFileMimeType('application/pdf');
    setTotalPdfPages(sample.pages);
    setPagesLocked(true);
    setPageRange('সব');
    setFileDataUrl(undefined);
  };

  const rangeCheck = parsePageRange(pageRange, totalPdfPages);
  const effectivePrice = shop
    ? calculateOrderPrice({
        selectedPagesCount: rangeCheck.valid ? rangeCheck.pages.length : totalPdfPages,
        copies,
        colorMode,
        paperSize,
        printSide,
        pricing: shop.pricing,
      })
    : { unitPrice: 0, totalSheets: 0, totalPrice: 0 };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop) return;
    setFormError('');
    if (readingFile) {
      setFormError('ফাইলটি এখনো লোড হচ্ছে, অনুগ্রহ করে ১-২ সেকেন্ড অপেক্ষা করুন।');
      return;
    }
    if (!fileName) {
      setFormError('প্রথমে একটি PDF বা ছবি ফাইল আপলোড করুন।');
      return;
    }
    if (!rangeCheck.valid) {
      setFormError(rangeCheck.error ?? 'সঠিক পৃষ্ঠা রেঞ্জ লিখুন।');
      return;
    }
    if (paymentMethod === 'bkash' && shop.slug !== 'demo-print' && bkashTrxId.trim().length < 4) {
      setFormError('বিকাশ পেমেন্টের জন্য TrxID অথবা যে নম্বর থেকে টাকা পাঠিয়েছেন তার শেষ ৪ ডিজিট দিন।');
      return;
    }

    saveCustomerProfile(customerName, customerPhone);

    setSubmitting(true);
    try {
      const res = await api.createOrder(shop.slug, {
        customerName,
        customerPhone,
        fileName,
        fileSizeBytes,
        fileMimeType,
        fileDataUrl,
        totalPdfPages,
        pageRange,
        copies,
        colorMode,
        paperSize,
        printSide,
        paymentMethod,
        bkashTrxId: paymentMethod === 'bkash' ? bkashTrxId : undefined,
      });
      setTrackedOrder(res.order);
      setTrackedOrderId(res.order.id);
      setQueueAhead(res.queueAhead);
      const { id: createdId, tokenNumber, fileName: createdFile, paperSize: createdPaper, totalPrice, createdAt } = res.order;
      recordCustomerOrder({
        orderId: createdId,
        tokenNumber,
        shopSlug: shop.slug,
        shopName: shop.name,
        fileName: createdFile,
        paperSize: createdPaper,
        totalPrice,
        createdAt,
      });
      setRecentOrders(getRecentCustomerOrders(shop.slug));
      try {
        const nextUrl = `${window.location.pathname}?view=customer&shop=${encodeURIComponent(shop.slug)}&order=${encodeURIComponent(res.order.id)}`;
        window.history.replaceState({}, '', nextUrl);
      } catch {}
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'অর্ডার পাঠানো যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f6f8f7] flex flex-col">
      <header className="bg-white border-b border-[#0f1f1b]/10 sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              className="p-2 -ml-2 rounded-md text-[#4b5b56] hover:text-[#0f1f1b] hover:bg-[#0f1f1b]/5 cursor-pointer"
              aria-label="হোম পেজে ফিরুন"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <OzzylLogo size="sm" onClick={onBackHome} />
          </div>
          {shop && (
            <span className="text-[12px] font-semibold text-[#4b5b56] truncate max-w-[160px] sm:max-w-xs">
              {shop.name}
            </span>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-8">
        {loadingShop ? (
          <div className="bg-white border border-[#111318]/15 rounded-2xl p-8 text-center text-[#111318]/65">
            দোকানের তথ্য লোড হচ্ছে...
          </div>
        ) : shopError || !shop ? (
          <div className="bg-white border border-[#111318]/15 rounded-2xl p-8 text-center space-y-4">
            <p className="text-[#b91c1c] font-semibold m-0">{shopError || 'দোকান পাওয়া যায়নি।'}</p>
            <button
              type="button"
              onClick={onBackHome}
              className="px-5 py-2.5 bg-[#1a56db] text-white font-semibold rounded-md cursor-pointer"
            >
              হোম পেজে ফিরুন
            </button>
          </div>
        ) : trackedOrder ? (
          /* Live Order Tracker View */
          <div className="space-y-5">
            <div className="bg-white border-2 border-[#111318] rounded-2xl p-6 sm:p-8 offset-shadow-ink space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-dashed border-[#111318]/20">
                <div>
                  <p className="text-[13px] font-medium text-[#111318]/60 m-0">{shop.name} · লাইভ টোকেন</p>
                  <div className="text-[48px] font-bold tabular-nums text-[#111318] leading-none mt-1">
                    #{toBnDigits(trackedOrder.tokenNumber)}
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[13px] text-[#111318]/60 m-0">মোট বিল</p>
                  <div className="text-[28px] font-bold tabular-nums text-[#1a56db] mt-1">
                    {formatBdt(trackedOrder.totalPrice)}
                  </div>
                  <p className="text-[13px] text-[#111318]/70 m-0">
                    {trackedOrder.paymentMethod === 'bkash'
                      ? trackedOrder.paymentStatus === 'paid'
                        ? 'বিকাশ পরিশোধিত'
                        : `বিকাশ যাচাইাধীন${trackedOrder.bkashTrxId ? ` (${trackedOrder.bkashTrxId})` : ''}`
                      : trackedOrder.paymentStatus === 'paid'
                        ? 'ক্যাশ পরিশোধিত'
                        : 'কাউন্টারে ক্যাশ দিন'}
                  </p>
                </div>
              </div>

              {/* Status Banner */}
              <div
                className={`p-5 rounded-xl border flex items-center gap-4 ${
                  trackedOrder.status === 'completed'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : trackedOrder.status === 'printing'
                      ? 'bg-blue-50 border-blue-200 text-blue-900'
                      : trackedOrder.status === 'failed'
                        ? 'bg-red-50 border-red-200 text-red-900'
                        : 'bg-[#fef9c3] border-[#eab308]/40 text-[#111318]'
                }`}
              >
                {trackedOrder.status === 'completed' ? (
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0" />
                ) : trackedOrder.status === 'printing' ? (
                  <Printer className="w-8 h-8 text-[#1a56db] shrink-0" />
                ) : (
                  <Clock className="w-8 h-8 text-[#ca8a04] shrink-0" />
                )}
                <div>
                  <div className="text-[19px] font-bold">
                    {trackedOrder.status === 'completed'
                      ? 'প্রিন্ট সম্পন্ন! কাউন্টার থেকে কাগজ সংগ্রহ করুন।'
                      : trackedOrder.status === 'printing'
                        ? `${trackedOrder.assignedPrinterName || 'প্রিন্টারে'} প্রিন্ট হচ্ছে...`
                        : trackedOrder.status === 'failed'
                          ? 'প্রিন্টে সমস্যা হয়েছে — দোকানদার পুনরায় চেষ্টা করবেন।'
                          : trackedOrder.status === 'cancelled'
                            ? 'অর্ডারটি বাতিল হয়েছে।'
                            : queueAhead === 0
                              ? 'আপনার অর্ডারটি লাইনের প্রথমে আছে'
                              : `আপনার আগে ${toBnDigits(queueAhead)}টি অর্ডার আছে`}
                  </div>
                  <p className="text-[14px] opacity-80 m-0 mt-0.5">
                    {trackedOrder.fileName} · {toBnDigits(trackedOrder.selectedPagesCount)} পৃষ্ঠা × {toBnDigits(trackedOrder.copies)} কপি · {trackedOrder.colorMode === 'color' ? 'রঙিন' : 'সাদা-কালো'} · {trackedOrder.paperSize}
                  </p>
                </div>
              </div>

              {/* Privacy Auto-Delete Proof */}
              <div className="flex items-center gap-3 p-4 rounded-xl bg-[#ecfeff] border border-[#06b6d4]/35 text-[14px] text-[#111318]">
                {trackedOrder.fileDeleted ? (
                  <>
                    <Trash2 className="w-5 h-5 text-[#e11d74] shrink-0" />
                    <span>
                      নিরাপত্তা নিশ্চিত: <strong className="font-mono">{trackedOrder.fileName}</strong> সার্ভার থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে।
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-5 h-5 text-[#0891b2] shrink-0" />
                    <span>প্রিন্ট শেষ হওয়ামাত্র আপনার ফাইল স্বয়ংক্রিয়ভাবে মুছে ফেলা হবে।</span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setTrackedOrderId(null);
                    setTrackedOrder(null);
                    setFileName('');
                    setFileDataUrl(undefined);
                    try {
                      const nextUrl = `${window.location.pathname}?view=customer&shop=${encodeURIComponent(shop.slug)}`;
                      window.history.replaceState({}, '', nextUrl);
                    } catch {}
                  }}
                  className="px-5 py-3 bg-[#1a56db] hover:bg-[#1342ab] text-white font-semibold rounded-md cursor-pointer"
                >
                  আরেকটি ফাইল পাঠান
                </button>
                {shop.slug === 'demo-print' && (
                  <button
                    type="button"
                    onClick={onOpenDashboard}
                    className="px-5 py-3 bg-white border border-[#111318]/20 text-[#111318] font-semibold rounded-md hover:bg-[#f3f4f6] cursor-pointer"
                  >
                    দোকান ড্যাশবোর্ডে দেখুন (ডেমো)
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Upload & Order Form */
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Saved Shops Quick Switcher (if customer saved 2+ shops or another shop) */}
            {savedShops.length > 0 && onSelectShop && savedShops.some((s) => s.slug !== shop.slug) && (
              <div className="bg-white border border-[#111318]/12 rounded-xl px-4 py-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#0d7a5f]">
                  <Bookmark className="w-3.5 h-3.5 fill-current" />
                  <span>সেভ করা দোকান:</span>
                </span>
                {savedShops.map((s) => (
                  <button
                    key={s.slug}
                    type="button"
                    onClick={() => {
                      if (s.slug !== shop.slug) onSelectShop(s.slug);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
                      s.slug === shop.slug
                        ? 'bg-[#0d7a5f] text-white'
                        : 'bg-[#f3f4f6] text-[#111318]/80 hover:bg-[#e5e7eb]'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}

            <div className="bg-white border border-[#111318]/15 rounded-2xl p-5 sm:p-6 flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-[22px] font-bold text-[#111318] m-0">{shop.name}</h1>
                  <button
                    type="button"
                    onClick={() => {
                      const next = toggleSavedShop({
                        slug: shop.slug,
                        name: shop.name,
                        address: shop.address,
                        phone: shop.phone,
                      });
                      setSavedShops(next);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer ${
                      savedShops.some((s) => s.slug === shop.slug)
                        ? 'bg-[#ecfdf5] border-[#0d7a5f] text-[#0d7a5f]'
                        : 'bg-white border-[#111318]/20 text-[#111318]/75 hover:border-[#0d7a5f] hover:text-[#0d7a5f]'
                    }`}
                  >
                    <Bookmark
                      className={`w-3.5 h-3.5 ${
                        savedShops.some((s) => s.slug === shop.slug) ? 'fill-current' : ''
                      }`}
                    />
                    <span>{savedShops.some((s) => s.slug === shop.slug) ? 'সেভ করা আছে' : 'দোকান সেভ করুন'}</span>
                  </button>
                </div>
                <p className="text-[14px] text-[#111318]/65 m-0">{shop.address}</p>
                {shop.phone && (
                  <a
                    href={`tel:${shop.phone}`}
                    className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#0d7a5f] hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{shop.phone}</span>
                  </a>
                )}
              </div>
              <div className="text-right text-[13px] text-[#111318]/75">
                <div className="font-semibold text-[#111318] font-mono tabular-nums">
                  লাইনে আছে: {toBnDigits(queueCount)}টি অর্ডার
                </div>
                <div>ফাইল প্রিন্টের পর মুছে যায়</div>
              </div>
            </div>

            {/* Recent Orders for this shop (1-tap live token check) */}
            {recentOrders.length > 0 && (
              <div className="bg-white border border-[#111318]/12 rounded-xl px-4 py-3 space-y-2">
                <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#111318]/70">
                  <History className="w-3.5 h-3.5 text-[#0d7a5f]" />
                  <span>আপনার সাম্প্রতিক অর্ডার (স্ট্যাটাস দেখতে ক্লিক করুন)</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentOrders.slice(0, 4).map((ro) => (
                    <button
                      key={ro.orderId}
                      type="button"
                      onClick={() => {
                        setTrackedOrderId(ro.orderId);
                        try {
                          const nextUrl = `${window.location.pathname}?view=customer&shop=${encodeURIComponent(shop.slug)}&order=${encodeURIComponent(ro.orderId)}`;
                          window.history.replaceState({}, '', nextUrl);
                        } catch {}
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#fafaf8] hover:bg-[#eff6ff] border border-[#111318]/15 text-[12px] font-medium text-[#111318] cursor-pointer transition-colors"
                    >
                      <span className="font-bold text-[#0d7a5f]">#{toBnDigits(ro.tokenNumber)}</span>
                      <span className="truncate max-w-[140px] font-mono">{ro.fileName}</span>
                      <span className="text-[#111318]/55">· {formatBdt(ro.totalPrice)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {formError && (
              <div role="alert" className="p-4 rounded-xl bg-[#fef2f2] border border-[#dc2626]/30 text-[14px] font-medium text-[#b91c1c]">
                {formError}
              </div>
            )}

            <fieldset disabled={!acceptingOrders} className={`space-y-5 border-0 p-0 m-0 ${!acceptingOrders ? 'opacity-60 pointer-events-none' : ''}`}>
            {/* Step 1: Upload File */}
            <section className="bg-white border border-[#111318]/15 rounded-2xl p-5 sm:p-6 space-y-4">
              <h2 className="text-[17px] font-bold text-[#111318] m-0">১. ফাইল নির্বাচন করুন (PDF বা ছবি)</h2>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,image/*"
                className="sr-only"
                onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
                aria-label="PDF বা ছবি ফাইল নির্বাচন করুন"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDraggingFile(true);
                }}
                onDragLeave={() => setDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDraggingFile(false);
                  const dropped = e.dataTransfer.files?.[0] ?? null;
                  if (dropped) handleFileSelected(dropped);
                }}
                className={`w-full py-7 px-4 border-2 border-dashed rounded-xl flex flex-col items-center gap-2 cursor-pointer transition-colors ${
                  draggingFile
                    ? 'border-[#0d7a5f] bg-[#ecfdf5]'
                    : 'border-[#111318]/25 hover:border-[#1a56db] bg-[#fafaf8]'
                }`}
              >
                {fileName ? (
                  <>
                    {fileDataUrl && fileMimeType.startsWith('image/') ? (
                      <img
                        src={fileDataUrl}
                        alt={fileName}
                        className="max-h-32 max-w-[200px] rounded-lg border border-[#111318]/15 object-contain bg-white p-1"
                      />
                    ) : (
                      <FileText className="w-8 h-8 text-[#1a56db]" />
                    )}
                    <span className="font-mono font-semibold text-[#111318] break-all">{fileName}</span>
                    <span className="text-[13px] text-[#111318]/65 font-mono tabular-nums">
                      {formatFileSize(fileSizeBytes)} · {toBnDigits(totalPdfPages)} পৃষ্ঠা (পরিবর্তন করতে ক্লিক করুন)
                    </span>
                  </>
                ) : (
                  <>
                    <Upload className="w-8 h-8 text-[#1a56db]" />
                    <span className="font-semibold text-[#111318]">PDF বা ছবি আপলোড করতে চাপুন বা এখানে ছাড়ুন</span>
                    <span className="text-[13px] text-[#111318]/60">সর্বোচ্চ ১২ MB · NID, CV, অ্যাসাইনমেন্ট</span>
                  </>
                )}
              </button>

              {shop.slug === 'demo-print' && (
                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="text-[#111318]/60">দ্রুত টেস্ট ফাইল:</span>
                  {SAMPLE_FILES.map((sample) => (
                    <button
                      key={sample.name}
                      type="button"
                      onClick={() => handlePickSample(sample)}
                      className={`px-3 py-1.5 rounded-md border font-medium cursor-pointer transition-colors ${
                        fileName === sample.name
                          ? 'bg-[#eff6ff] border-[#1a56db] text-[#1a56db]'
                          : 'bg-white border-[#111318]/15 text-[#111318]/75 hover:border-[#111318]/40'
                      }`}
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Step 2: Print Options */}
            <section className="bg-white border border-[#111318]/15 rounded-2xl p-5 sm:p-6 space-y-5">
              <h2 className="text-[17px] font-bold text-[#111318] m-0">২. প্রিন্টের ধরন</h2>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <span className="block text-[13px] font-semibold text-[#111318]/75 mb-2">রঙ</span>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#f3f4f6] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setColorMode('bw')}
                      className={`py-2.5 text-[14px] font-semibold rounded-md cursor-pointer ${
                        colorMode === 'bw' ? 'bg-white text-[#111318] shadow-sm' : 'text-[#111318]/65'
                      }`}
                    >
                      সাদা-কালো
                    </button>
                    <button
                      type="button"
                      onClick={() => setColorMode('color')}
                      className={`py-2.5 text-[14px] font-semibold rounded-md cursor-pointer ${
                        colorMode === 'color' ? 'bg-white text-[#e11d74] shadow-sm' : 'text-[#111318]/65'
                      }`}
                    >
                      রঙিন
                    </button>
                  </div>
                </div>

                <div>
                  <span className="block text-[13px] font-semibold text-[#111318]/75 mb-2">পৃষ্ঠার পাশ</span>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#f3f4f6] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setPrintSide('single')}
                      className={`py-2.5 text-[14px] font-semibold rounded-md cursor-pointer ${
                        printSide === 'single' ? 'bg-white text-[#111318] shadow-sm' : 'text-[#111318]/65'
                      }`}
                    >
                      এক পিঠ
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrintSide('duplex')}
                      className={`py-2.5 text-[14px] font-semibold rounded-md cursor-pointer ${
                        printSide === 'duplex' ? 'bg-white text-[#111318] shadow-sm' : 'text-[#111318]/65'
                      }`}
                    >
                      দুই পিঠ (Duplex)
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="paper-size" className="block text-[13px] font-semibold text-[#111318]/75 mb-1.5">
                    কাগজের সাইজ
                  </label>
                  <select
                    id="paper-size"
                    value={paperSize}
                    onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                    className="w-full px-3 py-2.5 text-[14px] font-medium bg-white border border-[#111318]/20 rounded-md"
                  >
                    {getEnabledPaperSizes(shop.pricing).map((size) => {
                      const meta = PAPER_SIZE_META[size];
                      const mult = getPaperSizeMultiplier(size, shop.pricing);
                      const multLabel = mult === 1 ? '' : ` (${toBnDigits(mult)}×)`;
                      return (
                        <option key={size} value={size}>
                          {meta.label} — {meta.dimensions}
                          {multLabel}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label htmlFor="page-count" className="block text-[13px] font-semibold text-[#111318]/75 mb-1.5">
                    মোট পৃষ্ঠা {pagesLocked ? '(স্বয়ংক্রিয়)' : ''}
                  </label>
                  <input
                    id="page-count"
                    type="number"
                    min={1}
                    max={500}
                    readOnly={pagesLocked}
                    value={totalPdfPages}
                    onChange={(e) => {
                      if (!pagesLocked) {
                        setTotalPdfPages(Math.max(1, Number(e.target.value) || 1));
                      }
                    }}
                    className={`w-full px-3 py-2.5 text-[14px] font-mono tabular-nums border border-[#111318]/20 rounded-md ${
                      pagesLocked ? 'bg-[#f3f4f6] text-[#111318]/75 cursor-not-allowed' : ''
                    }`}
                  />
                </div>

                <div>
                  <label htmlFor="page-range" className="block text-[13px] font-semibold text-[#111318]/75 mb-1.5">
                    পৃষ্ঠা রেঞ্জ
                  </label>
                  <input
                    id="page-range"
                    type="text"
                    value={pageRange}
                    onChange={(e) => setPageRange(e.target.value)}
                    placeholder="সব অথবা 1-3, 5"
                    className="w-full px-3 py-2.5 text-[14px] border border-[#111318]/20 rounded-md"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#111318]/10">
                <span className="text-[14px] font-semibold text-[#111318]">কপির সংখ্যা</span>
                <div className="inline-flex items-center border border-[#111318]/20 rounded-md overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setCopies((c) => Math.max(1, c - 1))}
                    className="p-2 hover:bg-[#111318]/5 cursor-pointer"
                    aria-label="কপি কমান"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="px-4 font-mono font-bold tabular-nums">{toBnDigits(copies)}</span>
                  <button
                    type="button"
                    onClick={() => setCopies((c) => Math.min(100, c + 1))}
                    className="p-2 hover:bg-[#111318]/5 cursor-pointer"
                    aria-label="কপি বাড়ান"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </section>

            {/* Step 3: Customer Info & Payment */}
            <section className="bg-white border border-[#111318]/15 rounded-2xl p-5 sm:p-6 space-y-4">
              <h2 className="text-[17px] font-bold text-[#111318] m-0">৩. আপনার তথ্য ও পেমেন্ট</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cust-name" className="block text-[13px] font-semibold text-[#111318]/75 mb-1.5">
                    আপনার নাম
                  </label>
                  <input
                    id="cust-name"
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="যেমন: তানভীর আহমেদ"
                    className="w-full px-3.5 py-2.5 text-[14px] border border-[#111318]/20 rounded-md focus:outline-none focus:border-[#1a56db]"
                  />
                </div>
                <div>
                  <label htmlFor="cust-phone" className="block text-[13px] font-semibold text-[#111318]/75 mb-1.5">
                    মোবাইল নম্বর
                  </label>
                  <input
                    id="cust-phone"
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3.5 py-2.5 text-[14px] font-mono border border-[#111318]/20 rounded-md focus:outline-none focus:border-[#1a56db]"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                {shop.bkashEnabled && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('bkash')}
                    className={`p-4 rounded-xl border-2 text-left cursor-pointer transition-colors ${
                      paymentMethod === 'bkash'
                        ? 'border-[#e11d74] bg-[#fdf2f8]'
                        : 'border-[#111318]/15 bg-white hover:border-[#111318]/35'
                    }`}
                  >
                    <div className="font-bold text-[#e11d74]">বিকাশ মার্চেন্ট</div>
                    <div className="text-[13px] text-[#111318]/65 mt-0.5 font-mono">
                      {shop.bkashMerchantNumber}
                    </div>
                  </button>
                )}
                {shop.cashEnabled && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`p-4 rounded-xl border-2 text-left cursor-pointer transition-colors ${
                      paymentMethod === 'cash'
                        ? 'border-[#1a56db] bg-[#eff6ff]'
                        : 'border-[#111318]/15 bg-white hover:border-[#111318]/35'
                    }`}
                  >
                    <div className="font-bold text-[#111318]">ক্যাশ (কাউন্টারে)</div>
                    <div className="text-[13px] text-[#111318]/65 mt-0.5">কাগজ নেওয়ার সময় টাকা দিন</div>
                  </button>
                )}
              </div>

              {paymentMethod === 'bkash' && (
                <div>
                  <label htmlFor="bkash-trx" className="block text-[13px] font-semibold text-[#111318]/75 mb-1.5">
                    {shop.slug === 'demo-print'
                      ? 'বিকাশ TrxID (ডেমো মোডে খালি রাখলেও চলবে)'
                      : 'বিকাশ TrxID বা আপনার বিকাশ নম্বরের শেষ ৪ ডিজিট *'}
                  </label>
                  <input
                    id="bkash-trx"
                    type="text"
                    required={shop.slug !== 'demo-print'}
                    value={bkashTrxId}
                    onChange={(e) => setBkashTrxId(e.target.value)}
                    placeholder="যেমন: BL84K92P1X অথবা 6661"
                    className="w-full px-3.5 py-2.5 text-[14px] font-mono border border-[#111318]/20 rounded-md"
                  />
                  {shop.slug !== 'demo-print' && (
                    <p className="text-[12px] text-[#4b5b56] mt-1 m-0">
                      উপরের বিকাশ নম্বরে {formatBdt(effectivePrice.totalPrice)} পাঠিয়ে TrxID দিন। দোকানদার যাচাই করে প্রিন্ট চালু করবেন।
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Price Summary & Submit */}
            <div className="bg-[#0f1f1b] text-white rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[13px] text-white/70 tabular-nums">
                  {toBnDigits(effectivePrice.totalSheets)}টি কাগজ · প্রতি ইউনিট {formatBdt(effectivePrice.unitPrice)}
                </div>
                <div className="text-[30px] font-bold tabular-nums text-[#6ee7b7] leading-tight">
                  মোট {formatBdt(effectivePrice.totalPrice)}
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting || readingFile || !acceptingOrders}
                className="px-7 py-3.5 text-[16px] font-bold text-[#0f1f1b] bg-[#6ee7b7] hover:bg-[#34d399] disabled:opacity-60 rounded-lg cursor-pointer transition-colors whitespace-nowrap"
              >
                {!acceptingOrders
                  ? 'সার্ভিস সাময়িকভাবে বন্ধ'
                  : readingFile
                    ? 'ফাইল প্রস্তুত হচ্ছে...'
                    : submitting
                      ? 'পাঠানো হচ্ছে...'
                      : 'প্রিন্ট অর্ডার নিশ্চিত করুন'}
              </button>
            </div>
            </fieldset>
          </form>
        )}
      </main>
    </div>
  );
}
