import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Bookmark,
  Check,
  ChevronDown,
  Download,
  Lock,
  Minus,
  Monitor,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { FAQ_ITEMS } from '../shared/catalog.ts';
import { MONTHLY_RATE_PER_DEVICE, formatBdt, toBnDigits } from '../shared/mudronCore.ts';
import { getSavedShops } from '../utils/customerStorage.ts';
import { OzzylLogo } from './OzzylLogo.tsx';
import type { PublicRoute } from './PublicHeader.tsx';

interface LandingPageProps {
  demoSlug: string;
  onStartTrial: () => void;
  onOpenCustomerDemo: () => void;
  onOpenSavedShop: (slug: string) => void;
  onNavigate: (route: PublicRoute, sectionId?: string) => void;
}

const ROTATING_WORDS = ['পেনড্রাইভ নয়,', 'WhatsApp নয়,', 'ইমেইল নয়,'];

const TICKER_ITEMS = [
  'টোকেন #২৭ · assignment.pdf · ১২ পৃষ্ঠা · সাদা-কালো',
  'টোকেন #২৮ · CV-final.pdf · ২ পৃষ্ঠা · রঙিন',
  'টোকেন #২৯ · NID-copy.pdf · ১ পৃষ্ঠা · ৩ কপি',
  'টোকেন #৩০ · thesis-ch3.pdf · ৪৮ পৃষ্ঠা · সাদা-কালো',
  'টোকেন #৩১ · admit-card.pdf · ১ পৃষ্ঠা · রঙিন',
  'টোকেন #৩২ · lab-report.pdf · ৯ পৃষ্ঠা · ২ কপি',
];

function RegistrationMark({ className }: { className: string }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none opacity-30 ${className}`}
    >
      <circle cx="12" cy="12" r="5" stroke="#0f1f1b" strokeWidth="1" />
      <line x1="12" y1="0" x2="12" y2="24" stroke="#0f1f1b" strokeWidth="1" />
      <line x1="0" y1="12" x2="24" y2="12" stroke="#0f1f1b" strokeWidth="1" />
    </svg>
  );
}

export function LandingPage({
  demoSlug,
  onStartTrial,
  onOpenCustomerDemo,
  onOpenSavedShop,
  onNavigate,
}: LandingPageProps) {
  const [wordIndex, setWordIndex] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [machineCount, setMachineCount] = useState(2);
  const [savedShops] = useState(() => getSavedShops());

  useEffect(() => {
    const timer = setInterval(() => {
      setWordIndex((prev) => (prev + 1) % ROTATING_WORDS.length);
    }, 2400);
    return () => clearInterval(timer);
  }, []);

  const qrDemoUrl = `${window.location.origin}/?view=customer&shop=${demoSlug}`;
  const monthlyTotal = machineCount * MONTHLY_RATE_PER_DEVICE;

  return (
    <div className="bg-[#f6f8f7] text-[#0f1f1b]">
      {savedShops.length > 0 && (
        <div className="bg-[#0f1f1b] text-white border-b border-white/10">
          <div className="max-w-6xl mx-auto px-5 py-3 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#6ee7b7] shrink-0">
              <Bookmark className="w-4 h-4 fill-current" />
              <span>সেভ করা দোকান (১ ক্লিকে প্রিন্ট):</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {savedShops.map((s) => (
                <button
                  key={s.slug}
                  type="button"
                  onClick={() => onOpenSavedShop(s.slug)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-[#0d7a5f] text-[13px] font-semibold text-white transition-colors cursor-pointer"
                >
                  <span>{s.name}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {/* Hero Section (Restored structure with Ozzyl Printing emerald-pine theme) */}
      <section className="ozzyl-paper-grid relative border-b border-[#0f1f1b]/10 overflow-hidden">
        <RegistrationMark className="hidden lg:block absolute top-8 left-8" />
        <RegistrationMark className="hidden lg:block absolute top-8 right-8" />

        <div className="max-w-6xl mx-auto px-5 py-14 md:py-20 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="inline-flex items-center gap-2 text-[14px] font-semibold text-[#0f1f1b]/80 m-0">
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0d7a5f]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#34d399]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#0f1f1b]" />
              </span>
              ওজিল প্রিন্টিং · প্রিন্ট ও ফটোকপি দোকানের জন্য
            </p>

            <h1 className="text-[clamp(2.2rem,4.4vw,3.65rem)] font-bold leading-[1.32] tracking-tight text-[#0f1f1b] m-0 pt-1 [text-wrap:balance]">
              <span className="block">{ROTATING_WORDS[wordIndex]}</span>
              <span className="block mt-1.5">
                <span className="ozzyl-highlighter">QR কোড দিয়েই</span> প্রিন্ট।
              </span>
            </h1>

            <p className="text-[17px] leading-[1.7] text-[#4b5b56] max-w-[52ch] m-0 pt-2">
              গ্রাহক QR স্ক্যান করে PDF পাঠায়, বিকাশে বা ক্যাশে টাকা দেয় — আপনি এক ক্লিকে অনুমোদন দিলেই আপনার দোকানের প্রিন্টারে ছাপা শুরু হয়। তারপর শুধু কাগজটা হাতে তুলে দেন।
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onStartTrial}
                className="inline-flex items-center gap-2 px-6 py-3.5 text-[16px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-md cursor-pointer transition-all active:translate-y-0.5 offset-shadow-pine-sm whitespace-nowrap"
              >
                <span>১৪ দিন ফ্রি চালিয়ে দেখুন</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onOpenCustomerDemo}
                className="inline-flex items-center gap-2 px-5 py-3.5 text-[16px] font-semibold text-[#0f1f1b] bg-white hover:bg-[#ecf7f3] border border-[#0f1f1b]/20 rounded-md cursor-pointer transition-colors whitespace-nowrap"
              >
                লাইভ QR অর্ডার দিন
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 max-w-lg p-3.5 bg-white border border-[#0f1f1b]/15 rounded-lg">
              <div className="flex items-start gap-3">
                <Monitor className="w-5 h-5 text-[#0d7a5f] shrink-0 mt-0.5" />
                <div className="text-[13px] leading-snug">
                  <div className="font-semibold text-[#0f1f1b]">Windows 10/11 (৬৪-বিট) সফটওয়্যার</div>
                  <div className="text-[#4b5b56]">ডাউনলোড ফ্রি · চালু করতে সাবস্ক্রিপশন আবশ্যক</div>
                </div>
              </div>
              <a
                href="/api/agent/download/exe"
                className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto px-3.5 py-2 text-[13px] font-semibold text-[#0f1f1b] bg-[#6ee7b7] hover:bg-[#34d399] border border-[#0f1f1b]/20 rounded-md whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>ডাউনলোড (.exe)</span>
              </a>
            </div>

            <dl className="grid grid-cols-3 gap-6 pt-4 border-t border-[#0f1f1b]/12 max-w-lg m-0">
              <div>
                <dd className="text-[26px] font-bold tabular-nums text-[#0f1f1b] m-0 leading-tight">৩০ সে.</dd>
                <dt className="text-[13px] text-[#4b5b56] mt-1">অর্ডার দিতে সময়</dt>
              </div>
              <div className="border-l border-[#0f1f1b]/12 pl-5">
                <dd className="text-[26px] font-bold tabular-nums text-[#0f1f1b] m-0 leading-tight">০%</dd>
                <dt className="text-[13px] text-[#4b5b56] mt-1">অর্ডারে কমিশন</dt>
              </div>
              <div className="border-l border-[#0f1f1b]/12 pl-5">
                <dd className="text-[26px] font-bold tabular-nums text-[#0f1f1b] m-0 leading-tight">২৪ ঘ.</dd>
                <dt className="text-[13px] text-[#4b5b56] mt-1">সর্বোচ্চ ফাইল রাখা</dt>
              </div>
            </dl>
          </div>

          {/* Right Hero Illustration: Ozzyl Press Artwork + Live Scannable QR Card + Floating Order Toast */}
          <div className="lg:col-span-6 relative flex items-center justify-center pt-12 lg:pt-8 pb-6 min-h-[380px]">
            <div className="relative w-full max-w-[460px]">
              <div className="relative rounded-2xl bg-[#0f1f1b] p-6 sm:p-8 pt-10 sm:pt-12 offset-shadow-pine border-2 border-[#0f1f1b]">
                <div className="flex items-center justify-end sm:justify-between mb-5 pl-24 sm:pl-28">
                  <div className="hidden sm:flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#34d399]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#0d7a5f]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]" />
                  </div>
                  <span className="font-mono text-xs text-white/60 tabular-nums whitespace-nowrap">CANON iR 2520 · READY</span>
                </div>

                {/* Roller cylinder graphic */}
                <div className="space-y-3">
                  <div className="h-9 rounded-full bg-[#0d7a5f] border-2 border-white/15 flex items-center px-3 justify-between">
                    <span className="w-5 h-5 rounded-full border-2 border-white/70 border-dashed" />
                    <span className="text-xs font-semibold text-white/95">অটো রাউটিং: সাদা-কালো / রঙিন</span>
                    <span className="w-2.5 h-2.5 rounded-full bg-[#6ee7b7]" />
                  </div>
                  <div className="h-8 rounded-full bg-[#1a2e29] border border-white/10 flex items-center px-3">
                    <span className="w-4 h-4 rounded-full border-2 border-[#34d399]/80" />
                    <span className="ml-3 h-1.5 flex-1 rounded-full bg-white/10 overflow-hidden">
                      <span className="block h-full w-2/3 bg-[#34d399] rounded-full" />
                    </span>
                  </div>
                </div>

                {/* Ejected Printed Sheet */}
                <div className="mt-6 bg-white rounded-lg p-4 border-2 border-[#0f1f1b] text-[#0f1f1b]">
                  <div className="flex items-center justify-between pb-2.5 border-b border-dashed border-[#0f1f1b]/20">
                    <div>
                      <div className="text-[12px] text-[#4b5b56]">টোকেন নম্বর</div>
                      <div className="text-[22px] font-bold tabular-nums leading-none mt-0.5">#২৮</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[12px] text-[#4b5b56]">মোট বিল</div>
                      <div className="text-[20px] font-bold tabular-nums text-[#0d7a5f] leading-none mt-0.5">৳২০</div>
                    </div>
                  </div>
                  <div className="mt-3 space-y-1.5 text-[13px] text-[#4b5b56]">
                    <div className="flex justify-between">
                      <span className="font-mono">CV-final.pdf</span>
                      <span className="tabular-nums">২ পৃষ্ঠা · রঙিন</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Epson L3250</span>
                      <span className="font-semibold text-[#0d7a5f]">প্রিন্ট হচ্ছে</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Floating Live QR Poster Sticker */}
              <button
                type="button"
                onClick={onOpenCustomerDemo}
                className="group absolute -top-11 left-2 sm:-left-5 bg-white border-2 border-[#0f1f1b] rounded-xl p-2 offset-shadow-pine-sm -rotate-2 hover:rotate-0 transition-transform cursor-pointer text-center"
                aria-label="লাইভ QR অর্ডার পোর্টাল খুলুন"
              >
                <QRCodeSVG value={qrDemoUrl} size={72} level="M" includeMargin={false} />
                <div className="text-[10px] font-bold text-[#0f1f1b] mt-1 leading-tight whitespace-nowrap">স্ক্যান করে প্রিন্ট দিন</div>
              </button>

              {/* Floating Order Toast */}
              <div className="animate-toast-pop absolute -bottom-5 right-2 sm:-right-4 bg-[#6ee7b7] border-2 border-[#0f1f1b] rounded-xl px-4 py-2.5 offset-shadow-pine-sm flex items-center gap-2.5">
                <Bell className="w-4 h-4 text-[#0f1f1b] shrink-0" />
                <div>
                  <div className="text-[11px] font-semibold text-[#0f1f1b]/80 leading-tight">নতুন ক্যাশ অর্ডার</div>
                  <div className="text-[15px] font-bold text-[#0f1f1b] tabular-nums leading-tight">
                    টোকেন #২৮ · ৳২০
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Ticket Marquee Strip */}
      <div className="bg-[#0f1f1b] text-white py-3.5 overflow-hidden border-b border-[#0f1f1b]">
        <div className="animate-marquee">
          {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
            <div key={`${item}-${idx}`} className="flex items-center gap-6 px-6 whitespace-nowrap text-[14px] font-medium">
              <span className="text-white/95 tabular-nums">{item}</span>
              <span className="text-[#6ee7b7]" aria-hidden="true">✦</span>
            </div>
          ))}
        </div>
      </div>

      {/* Before / After Comparison */}
      <section className="max-w-6xl mx-auto px-5 py-20">
        <div className="mb-10">
          <p className="text-[14px] font-semibold text-[#0d7a5f] m-0 flex items-center gap-2">
            <span className="w-6 h-0.5 bg-[#0d7a5f]" aria-hidden="true" />
            আপনার কাউন্টারে প্রতিদিন
          </p>
          <h2 className="text-[clamp(1.9rem,3.4vw,2.75rem)] font-bold tracking-tight text-[#0f1f1b] mt-2 mb-0 [text-wrap:balance]">
            ভিড়ের সময়ের সেই হট্টগোল, এবার শেষ
          </h2>
        </div>

        <div className="grid md:grid-cols-2 gap-6 items-stretch">
          <div className="rounded-2xl border-2 border-dashed border-[#0f1f1b]/25 bg-white p-7 sm:p-8 flex flex-col">
            <h3 className="text-[18px] font-bold text-[#4b5b56] mb-6 m-0">আগে</h3>
            <ul className="space-y-5 text-[17px] text-[#4b5b56] m-0 p-0 list-none flex-1">
              {[
                'পেনড্রাইভে ভাইরাস, ফাইল খুঁজতে খুঁজতে লাইন লম্বা',
                'হোয়াটসঅ্যাপে শত শত ফাইল, কারটা কোনটা বোঝা দায়',
                'খুচরা টাকার হিসাব মেলে না দিনের শেষে',
                'গ্রাহকের NID, সার্টিফিকেট পড়ে থাকে আপনার কম্পিউটারে',
              ].map((line) => (
                <li key={line} className="flex items-start gap-3">
                  <X className="w-5 h-5 text-[#dc2626] shrink-0 mt-1" />
                  <span className="line-through decoration-[#0f1f1b]/30">{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-[#0d7a5f] text-white border-2 border-[#0f1f1b] p-7 sm:p-8 offset-shadow-pine flex flex-col">
            <h3 className="text-[18px] font-bold text-[#6ee7b7] mb-6 m-0">এখন (ওজিল প্রিন্টিং)</h3>
            <ul className="space-y-5 text-[17px] font-medium text-white m-0 p-0 list-none flex-1">
              {[
                'গ্রাহক নিজেই ফাইল পাঠায়, নিজেই পেমেন্ট করে',
                'প্রতিটা অর্ডারের আলাদা টোকেন নম্বর',
                'প্রতিটা টাকার হিসাব ড্যাশবোর্ডে',
                'প্রিন্টের পরপরই ফাইল নিজে থেকে মুছে যায়',
              ].map((line) => (
                <li key={line} className="flex items-start gap-3">
                  <Check className="w-5 h-5 text-[#6ee7b7] shrink-0 mt-1" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 4-Step Perforated Ticket Strip */}
      <section id="how-it-works" className="ozzyl-paper-grid border-y border-[#0f1f1b]/10 py-20">
        <div className="max-w-6xl mx-auto px-5">
          <div className="mb-10">
            <p className="text-[14px] font-semibold text-[#0d7a5f] m-0 flex items-center gap-2">
              <span className="w-6 h-0.5 bg-[#0d7a5f]" aria-hidden="true" />
              কীভাবে কাজ করে
            </p>
            <h2 className="text-[clamp(1.9rem,3.4vw,2.75rem)] font-bold tracking-tight text-[#0f1f1b] mt-2 mb-0 max-w-xl [text-wrap:balance]">
              চার ধাপ। দোকানদারের হাত লাগে না একবারও।
            </h2>
          </div>

          <ol className="grid md:grid-cols-4 bg-white border border-[#0f1f1b]/15 rounded-2xl overflow-hidden m-0 p-0 list-none">
            {[
              {
                num: '০১',
                color: 'text-[#0d7a5f]',
                title: 'QR স্ক্যান',
                desc: 'কাউন্টারে লাগানো ওজিল প্রিন্টিংয়ের পোস্টারের QR কোড গ্রাহক নিজের ফোনে স্ক্যান করে।',
              },
              {
                num: '০২',
                color: 'text-[#0f766e]',
                title: 'PDF আপলোড',
                desc: 'ফাইল দেয়, সাদা-কালো না রঙিন আর কয় কপি লাগবে তা বেছে নেয়।',
              },
              {
                num: '০৩',
                color: 'text-[#b45309]',
                title: 'পেমেন্ট',
                desc: 'বিকাশে টাকা দেয়, নয়তো কাউন্টারে ক্যাশ দেয়।',
              },
              {
                num: '০৪',
                color: 'text-[#0f1f1b]',
                title: 'প্রিন্ট!',
                desc: 'আপনি এক ক্লিকে অনুমোদন দেন, ঠিক মেশিনে প্রিন্ট হয়। গ্রাহক টোকেন দেখিয়ে কাগজ নিয়ে যায়।',
              },
            ].map((step, index) => (
              <li
                key={step.num}
                className={`p-7 ${index > 0 ? 'border-t md:border-t-0 md:border-l border-dashed border-[#0f1f1b]/20' : ''}`}
              >
                <div className={`text-[44px] font-bold tabular-nums leading-none ${step.color}`}>
                  {step.num}
                </div>
                <h3 className="text-[20px] font-bold text-[#0f1f1b] mt-5 mb-2">{step.title}</h3>
                <p className="text-[15px] leading-[1.6] text-[#4b5b56] m-0">{step.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Bento Features Grid */}
      <section id="features" className="max-w-6xl mx-auto px-5 py-20">
        <div className="mb-10">
          <p className="text-[14px] font-semibold text-[#0d7a5f] m-0 flex items-center gap-2">
            <span className="w-6 h-0.5 bg-[#0d7a5f]" aria-hidden="true" />
            দোকান মালিকের সুবিধা
          </p>
          <h2 className="text-[clamp(1.9rem,3.4vw,2.75rem)] font-bold tracking-tight text-[#0f1f1b] mt-2 mb-0 [text-wrap:balance]">
            কম ঝামেলা, বেশি গ্রাহক, পরিষ্কার হিসাব
          </h2>
        </div>

        <div className="grid md:grid-cols-12 gap-5">
          {/* Smart printer routing */}
          <div className="md:col-span-7 bg-white border border-[#0f1f1b]/15 rounded-2xl p-7 flex flex-col justify-between gap-6">
            <div>
              <h3 className="text-[22px] font-bold text-[#0f1f1b] m-0">ঠিক মেশিন নিজেই বেছে নেয়</h3>
              <p className="text-[15px] leading-[1.65] text-[#4b5b56] mt-2 mb-0 max-w-lg">
                রঙিন অর্ডার যায় রঙিন প্রিন্টারে, সাদা-কালো যায় কম খরচের মেশিনে। কোন মেশিন ফাঁকা আছে, কোনটা বন্ধ — সব দেখে নেয়।
              </p>
            </div>
            <div className="space-y-2.5">
              {[
                { spec: 'সাদা-কালো · ১২ পৃ.', machine: 'Canon iR 2520', accent: 'text-[#0f1f1b]' },
                { spec: 'রঙিন · ২ পৃ.', machine: 'Epson L3250', accent: 'text-[#0d7a5f]' },
                { spec: 'সাদা-কালো · ৪৮ পৃ.', machine: 'HP LaserJet', accent: 'text-[#0f766e]' },
              ].map((row) => (
                <div
                  key={row.spec}
                  className="flex items-center justify-between gap-4 px-4 py-3 rounded-lg bg-[#f6f8f7] border border-[#0f1f1b]/10 text-[14px]"
                >
                  <span className="text-[#4b5b56] tabular-nums">{row.spec}</span>
                  <span className="text-[#0f1f1b]/35" aria-hidden="true">⟶</span>
                  <span className={`font-semibold font-mono text-[13px] ${row.accent}`}>{row.machine}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Direct bKash Merchant */}
          <div className="md:col-span-5 bg-[#0f1f1b] text-white border border-[#0f1f1b]/15 rounded-2xl p-7 flex flex-col justify-between gap-6">
            <div className="text-[28px] font-extrabold tracking-tight text-[#6ee7b7]">bKash Merchant</div>
            <div>
              <h3 className="text-[22px] font-bold text-white m-0">টাকা আসে সরাসরি আপনার কাছে</h3>
              <p className="text-[15px] leading-[1.65] text-white/85 mt-2 mb-0">
                আপনার নিজের বিকাশ মার্চেন্ট অ্যাকাউন্টে। মাঝখানে ওজিল প্রিন্টিং নেই — ০% কমিশন।
              </p>
            </div>
          </div>

          {/* Mint Sound Alert Card */}
          <div className="md:col-span-4 bg-[#6ee7b7] text-[#0f1f1b] border border-[#0f1f1b]/15 rounded-2xl p-7 flex flex-col justify-between gap-5">
            <Bell className="w-8 h-8 text-[#0f1f1b]" />
            <div>
              <h3 className="text-[21px] font-bold m-0">নতুন অর্ডারে টুং করে শব্দ</h3>
              <p className="text-[15px] leading-[1.6] text-[#0f1f1b]/80 mt-2 mb-0">
                ড্যাশবোর্ডে গ্রাহকের নাম, মোবাইল ও কত টাকা নিতে হবে দেখা যায়। ফাইল বেছে Print চাপুন, একটার পর একটা ছাপা হবে। চাইলে অটো প্রিন্ট চালু রাখুন।
              </p>
            </div>
          </div>

          {/* Live Customer Queue */}
          <div className="md:col-span-4 bg-white border border-[#0f1f1b]/15 rounded-2xl p-7 flex flex-col justify-between gap-5">
            <div>
              <h3 className="text-[21px] font-bold text-[#0f1f1b] m-0">গ্রাহক ফোনেই দেখে লাইন</h3>
              <p className="text-[15px] leading-[1.6] text-[#4b5b56] mt-2 mb-0">
                আগে কয়টা অর্ডার আছে, প্রিন্ট শুরু হলো কিনা — সব লাইভ। কাউন্টারে বারবার জিজ্ঞেস করা বন্ধ।
              </p>
            </div>
            <div className="space-y-2 text-[14px]">
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#ecf7f3] border border-[#0d7a5f]/20">
                <span className="font-mono font-bold tabular-nums text-[#0f1f1b]">#27</span>
                <span className="text-[#0d7a5f] font-semibold">প্রিন্ট হচ্ছে</span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#f6f8f7]">
                <span className="font-mono font-bold tabular-nums text-[#0f1f1b]">#28</span>
                <span className="text-[#4b5b56]">লাইনে · ১ম</span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#f6f8f7]">
                <span className="font-mono font-bold tabular-nums text-[#0f1f1b]">#29</span>
                <span className="text-[#4b5b56]">লাইনে · ২য়</span>
              </div>
            </div>
          </div>

          {/* Compatible Printers */}
          <div className="md:col-span-4 bg-white border border-[#0f1f1b]/15 rounded-2xl p-7 flex flex-col justify-between gap-5">
            <div>
              <h3 className="text-[21px] font-bold text-[#0f1f1b] m-0">যেকোনো প্রিন্টার, যেকোনো ফটোকপি মেশিন</h3>
              <p className="text-[15px] leading-[1.6] text-[#4b5b56] mt-2 mb-0">
                Windows থেকে প্রিন্ট নিলেই হলো।{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('printers')}
                  className="text-[#0d7a5f] font-semibold underline underline-offset-4 cursor-pointer"
                >
                  মডেলের তালিকা দেখুন
                </button>
              </p>
            </div>
            <div className="text-[14px] font-semibold text-[#4b5b56] leading-relaxed">
              HP · Canon · Epson · Brother · Ricoh · Toshiba · Konica Minolta · Kyocera
            </div>
          </div>

          {/* Auto-delete Privacy Banner */}
          <div className="md:col-span-12 bg-[#ecf7f3] border border-[#0d7a5f]/30 rounded-2xl p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-[#0d7a5f] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-[21px] font-bold text-[#0f1f1b] m-0">গ্রাহকের ফাইল থাকে না আপনার কম্পিউটারে</h3>
                <p className="text-[15px] leading-[1.6] text-[#4b5b56] mt-1 mb-0">
                  NID, সার্টিফিকেট, ব্যাংক স্টেটমেন্ট — প্রিন্ট শেষ হওয়ামাত্র ফাইল নিজে থেকে মুছে যায়। গ্রাহক নিশ্চিন্তে পাঠাতে পারে।
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-2.5 px-4 py-2.5 bg-white border border-[#0f1f1b]/12 rounded-lg text-[14px] font-medium text-[#0f1f1b] shrink-0">
              <Trash2 className="w-4 h-4 text-[#0d7a5f]" />
              <span className="font-mono text-[13px]">NID-copy.pdf</span>
              <span>মুছে ফেলা হয়েছে</span>
            </div>
          </div>
        </div>
      </section>

      {/* Requirements & Windows Software Download Section */}
      <section id="download" className="ozzyl-paper-grid border-y border-[#0f1f1b]/10 py-20">
        <div className="max-w-6xl mx-auto px-5 grid lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-5">
            <div>
              <p className="text-[14px] font-semibold text-[#0d7a5f] m-0 flex items-center gap-2">
                <span className="w-6 h-0.5 bg-[#0d7a5f]" aria-hidden="true" />
                শুরু করতে যা লাগবে
              </p>
              <h2 className="text-[clamp(1.9rem,3.4vw,2.6rem)] font-bold tracking-tight text-[#0f1f1b] mt-2 mb-4 [text-wrap:balance]">
                নতুন কোনো মেশিন কিনতে হবে না
              </h2>
              <p className="text-[16px] leading-[1.68] text-[#4b5b56] m-0">
                দোকানে এখন যা আছে, তা দিয়েই শুরু। ওজিল প্রিন্টিং এজেন্ট কম্পিউটারের কোণে চুপচাপ বসে থাকে আর অর্ডার এলেই ঠিক প্রিন্টারে পাঠিয়ে দেয়।
              </p>
            </div>

            <div className="bg-white border-2 border-[#0f1f1b] rounded-2xl p-5 space-y-3 offset-shadow-pine-sm">
              <div className="flex items-start gap-2.5 text-[14px] font-bold text-[#0f1f1b]">
                <Lock className="w-4 h-4 text-[#0d7a5f] shrink-0 mt-0.5" />
                <span>Ozzyl Printing Windows App (v2.0.1)</span>
              </div>
              <p className="text-[13px] leading-[1.6] text-[#4b5b56] m-0">
                এক ক্লিকে ডাউনলোড করে চালু করলেই সবকিছু নিজে থেকে ইনস্টল হয়ে যাবে। চালু করে প্রিন্টার যুক্ত করতে সক্রিয় সাবস্ক্রিপশন ও পেয়ারিং কোড লাগবে।
              </p>
              <a
                href="/api/agent/download/exe"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-[15px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-md transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Windows অ্যাপ ডাউনলোড (v2.0.1)</span>
              </a>
              <p className="text-[12px] text-[#4b5b56] text-center m-0">
                Windows 10/11 (৬৪-বিট) · ডাউনলোড সম্পূর্ণ ফ্রি
              </p>
            </div>
          </div>

          <ul className="lg:col-span-7 bg-white border border-[#0f1f1b]/15 rounded-2xl divide-y divide-[#0f1f1b]/10 m-0 p-0 list-none">
            {[
              { icon: Monitor, title: 'Windows 10 বা তার পরের ভার্সনের কম্পিউটার', desc: '৬৪-বিট, দোকান খোলা থাকলে চালু থাকে এমন' },
              { icon: Printer, title: 'ইনস্টল করা প্রিন্টার', desc: 'Word থেকে প্রিন্ট হলেই চলবে' },
              { icon: Wifi, title: 'ইন্টারনেট সংযোগ', desc: 'ব্রডব্যান্ড বা মোবাইল ডেটা' },
              { icon: Check, title: 'ওজিল প্রিন্টিং এজেন্ট', desc: 'বিনামূল্যে ডাউনলোড · সাবস্ক্রিপশন নিয়ে পেয়ার করুন' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className="p-5 sm:p-6 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-11 h-11 rounded-lg bg-[#ecf7f3] border border-[#0d7a5f]/15 flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5 text-[#0d7a5f]" />
                    </div>
                    <div>
                      <h3 className="text-[17px] font-bold text-[#0f1f1b] m-0">{item.title}</h3>
                      <p className="text-[14px] text-[#4b5b56] m-0 mt-0.5">{item.desc}</p>
                    </div>
                  </div>
                  <Check className="w-5 h-5 text-[#0d7a5f] shrink-0" />
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Pricing Receipt Section (Restored jagged ticket structure in Ozzyl theme) */}
      <section id="pricing" className="max-w-6xl mx-auto px-5 py-20">
        <div className="grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-4">
            <p className="text-[14px] font-semibold text-[#0d7a5f] m-0 flex items-center gap-2">
              <span className="w-6 h-0.5 bg-[#0d7a5f]" aria-hidden="true" />
              মূল্য
            </p>
            <h2 className="text-[clamp(1.9rem,3.4vw,2.75rem)] font-bold leading-[1.3] tracking-tight text-[#0f1f1b] m-0 [text-wrap:balance]">
              যত মেশিন, তত খরচ। <span className="ozzyl-highlighter">এর বেশি এক টাকাও না।</span>
            </h2>
            <p className="text-[16px] leading-[1.7] text-[#4b5b56] m-0 pt-2 max-w-lg">
              অর্ডারপ্রতি কমিশন নেই, সেটআপ ফি নেই। প্রথম ১৪ দিন একদম ফ্রি — কোনো কার্ড বা পেমেন্ট লাগবে না। ৩ মাসে ৫%, ৬ মাসে ১০% ও ১২ মাসে ১৫% ছাড়।
            </p>
          </div>

          <div className="lg:col-span-6 flex justify-center lg:justify-end">
            <div className="ticket-jagged w-full max-w-md bg-white border border-[#0f1f1b]/20 rounded-t-xl p-7 sm:p-8 shadow-sm">
              <div className="flex items-center justify-between pb-5 border-b border-dashed border-[#0f1f1b]/20">
                <OzzylLogo size="sm" />
                <span className="text-[13px] font-medium text-[#4b5b56]">মাসিক বিল · প্রতি মেশিন</span>
              </div>

              <div className="py-5 border-b border-dashed border-[#0f1f1b]/20 flex items-baseline gap-2">
                <span className="text-[46px] font-bold tabular-nums text-[#0f1f1b] leading-none">
                  ৳{toBnDigits(MONTHLY_RATE_PER_DEVICE)}
                </span>
                <span className="text-[16px] text-[#4b5b56]">/মাস</span>
              </div>

              <ul className="py-5 space-y-3 border-b border-dashed border-[#0f1f1b]/20 text-[15px] text-[#0f1f1b]/85 m-0 p-0 list-none">
                {[
                  'সীমাহীন প্রিন্ট অর্ডার',
                  'নিজের বিকাশ মার্চেন্ট',
                  'ক্যাশ মোড ও সাউন্ড অ্যালার্ট',
                  'QR কোড পোস্টার',
                  'অর্ডার ও আয়ের হিসাব',
                ].map((feature) => (
                  <li key={feature} className="flex items-center justify-between">
                    <span>{feature}</span>
                    <Check className="w-4 h-4 text-[#0d7a5f] shrink-0" />
                  </li>
                ))}
              </ul>

              {/* Interactive Machine Count Calculator */}
              <div className="py-5 space-y-3">
                <div className="flex items-center justify-between text-[14px]">
                  <span className="text-[#4b5b56]">মেশিনের সংখ্যা (প্রিন্টার/ফটোকপি)</span>
                  <div className="inline-flex items-center border border-[#0f1f1b]/20 rounded-md overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setMachineCount((c) => Math.max(1, c - 1))}
                      className="p-1.5 hover:bg-[#ecf7f3] cursor-pointer"
                      aria-label="মেশিন কমান"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="px-3 font-bold tabular-nums">{toBnDigits(machineCount)}</span>
                    <button
                      type="button"
                      onClick={() => setMachineCount((c) => Math.min(200, c + 1))}
                      className="p-1.5 hover:bg-[#ecf7f3] cursor-pointer"
                      aria-label="মেশিন বাড়ান"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[20px] font-bold text-[#0f1f1b]">
                  <span>মোট</span>
                  <span className="tabular-nums text-[#0d7a5f]">{formatBdt(monthlyTotal)}/মাস</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onStartTrial}
                className="w-full py-3.5 px-5 text-[16px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-md cursor-pointer transition-colors"
              >
                ফ্রি ট্রায়াল শুরু করুন
              </button>
              <p className="text-center text-[13px] text-[#4b5b56] mt-4 mb-0">
                ধন্যবাদ, আবার আসবেন ✦
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="border-t border-[#0f1f1b]/10 py-20 bg-white">
        <div className="max-w-6xl mx-auto px-5 grid lg:grid-cols-12 gap-10">
          <div className="lg:col-span-4">
            <p className="text-[14px] font-semibold text-[#0d7a5f] m-0 flex items-center gap-2">
              <span className="w-6 h-0.5 bg-[#0d7a5f]" aria-hidden="true" />
              প্রশ্নোত্তর
            </p>
            <h2 className="text-[clamp(1.9rem,3vw,2.4rem)] font-bold tracking-tight text-[#0f1f1b] mt-2 mb-0 [text-wrap:balance]">
              দোকানদাররা যা জানতে চান
            </h2>
          </div>

          <div className="lg:col-span-8 divide-y divide-[#0f1f1b]/12 border-y border-[#0f1f1b]/12">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer group"
                  >
                    <span className="text-[17px] font-semibold text-[#0f1f1b] group-hover:text-[#0d7a5f] transition-colors">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-5 h-5 text-[#4b5b56] shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-5 pr-8 text-[15px] leading-[1.68] text-[#4b5b56] m-0">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final Conversion Banner */}
      <section className="bg-[#0f1f1b] text-white py-16">
        <div className="max-w-6xl mx-auto px-5 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <h2 className="text-[clamp(1.7rem,3vw,2.3rem)] font-bold tracking-tight m-0 [text-wrap:balance]">
              আজ দোকান খোলার আগেই সেটআপ হয়ে যাবে
            </h2>
            <p className="text-[16px] text-white/75 mt-2 mb-0">
              দোকানের নাম, প্রিন্টার যুক্ত ও QR পোস্টার — ১০ মিনিটে প্রথম অর্ডার।
            </p>
          </div>
          <button
            type="button"
            onClick={onStartTrial}
            className="px-7 py-3.5 text-[16px] font-semibold text-[#0f1f1b] bg-[#6ee7b7] hover:bg-[#34d399] rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            ফ্রি শুরু করুন
          </button>
        </div>
      </section>
    </div>
  );
}
