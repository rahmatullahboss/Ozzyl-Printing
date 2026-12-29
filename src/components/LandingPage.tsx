import { useState } from 'react';
import {
  ArrowRight,
  Bell,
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
import type { PublicRoute } from './PublicHeader.tsx';

interface LandingPageProps {
  demoSlug: string;
  onStartTrial: () => void;
  onOpenCustomerDemo: () => void;
  onNavigate: (route: PublicRoute, sectionId?: string) => void;
}

const HERO_STUDIO_IMAGE = '/src/assets/images/ozil_print_studio_hero_1798518748956.jpg';

export function LandingPage({
  demoSlug,
  onStartTrial,
  onOpenCustomerDemo,
  onNavigate,
}: LandingPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [machineCount, setMachineCount] = useState(2);

  const qrDemoUrl = `${window.location.origin}/?view=customer&shop=${demoSlug}`;
  const monthlyTotal = machineCount * MONTHLY_RATE_PER_DEVICE;

  return (
    <div className="bg-[#f6f8f7] text-[#0f1f1b]">
      {/* Architectural Hero Section */}
      <section className="ozil-hero-backdrop border-b border-[#0f1f1b]/10">
        <div className="max-w-6xl mx-auto px-5 pt-12 pb-10 md:pt-16 md:pb-14">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Left Copy Column */}
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-[14px] font-semibold text-[#0d7a5f] m-0 tracking-normal">
                ওজিলের স্মার্ট প্রিন্ট শপ অটোমেশন
              </p>

              <h1 className="text-[clamp(2.15rem,4.1vw,3.5rem)] font-bold leading-[1.28] tracking-tight text-[#0f1f1b] m-0 [text-wrap:balance]">
                ফাইল পাঠান এক স্ক্যানে,
                <span className="block text-[#0d7a5f]">ছাপা হবে নিজে থেকেই।</span>
              </h1>

              <p className="text-[17px] leading-[1.68] text-[#4b5b56] max-w-[50ch] m-0">
                পেনড্রাইভ বা WhatsApp-এর ঝামেলা বাদ দিন। ওজিল প্রিন্টিংয়ের মাধ্যমে গ্রাহক QR স্ক্যান করে PDF পাঠায় ও পেমেন্ট করে — আপনি অনুমোদন দিলেই আপনার দোকানের প্রিন্টারে ছাপা শুরু হয়।
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onStartTrial}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-[15px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                >
                  <span>১৪ দিন ফ্রি শুরু করুন</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenCustomerDemo}
                  className="inline-flex items-center gap-2 px-5 py-3.5 text-[15px] font-semibold text-[#0f1f1b] bg-white hover:bg-[#ecf7f3] border border-[#0f1f1b]/18 rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                >
                  লাইভ QR পোর্টাল দেখুন
                </button>
              </div>

              {/* Clean inline Windows Agent quick bar */}
              <div className="pt-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 max-w-lg px-4 py-3 bg-white border border-[#0f1f1b]/12 rounded-xl">
                  <div className="flex items-center gap-3 min-w-0">
                    <Monitor className="w-5 h-5 text-[#0d7a5f] shrink-0" />
                    <div className="text-[13px] leading-snug min-w-0">
                      <div className="font-semibold text-[#0f1f1b]">Windows 10/11 (৬৪-বিট) এজেন্ট</div>
                      <div className="text-[#4b5b56]">ফ্রি ডাউনলোড · চালু করতে সাবস্ক্রিপশন আবশ্যক</div>
                    </div>
                  </div>
                  <a
                    href="/api/agent/download/exe"
                    className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto px-3.5 py-2 text-[13px] font-semibold text-white bg-[#0f1f1b] hover:bg-[#0f1f1b]/88 rounded-lg whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>ডাউনলোড</span>
                  </a>
                </div>
              </div>
            </div>

            {/* Right Visual Studio Frame */}
            <div className="lg:col-span-6 flex items-stretch">
              <div className="relative w-full min-h-[340px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-[#0f1f1b]/12 bg-[#dce5e1]">
                <img
                  src={HERO_STUDIO_IMAGE}
                  alt="ওজিল প্রিন্টিং আধুনিক প্রিন্ট শপ কাউন্টার"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#0f1f1b]/80 via-[#0f1f1b]/15 to-transparent"
                />

                {/* Clean grounded bottom bar inside studio frame */}
                <div className="absolute inset-x-4 bottom-4 sm:inset-x-5 sm:bottom-5 bg-white/96 backdrop-blur-sm border border-[#0f1f1b]/10 rounded-xl p-3.5 sm:p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <button
                      type="button"
                      onClick={onOpenCustomerDemo}
                      aria-label="লাইভ QR অর্ডার পোর্টাল খুলুন"
                      className="p-1.5 bg-white border border-[#0f1f1b]/15 rounded-lg shrink-0 cursor-pointer hover:border-[#0d7a5f] transition-colors"
                    >
                      <QRCodeSVG value={qrDemoUrl} size={60} level="M" includeMargin={false} />
                    </button>
                    <div className="min-w-0">
                      <div className="text-[12px] font-medium text-[#4b5b56]">
                        কাউন্টার QR ডেমো
                      </div>
                      <div className="text-[15px] font-bold text-[#0f1f1b] truncate">
                        স্ক্যান করেই PDF পাঠান
                      </div>
                      <div className="text-[12px] text-[#0d7a5f] font-semibold tabular-nums mt-0.5">
                        টোকেন #২৮ · Epson L3250
                      </div>
                    </div>
                  </div>
                  <div className="hidden sm:block text-right shrink-0">
                    <div className="text-[12px] text-[#4b5b56]">মোট বিল</div>
                    <div className="text-[22px] font-bold tabular-nums text-[#0f1f1b] leading-tight">৳২০</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width 4-Column Proof Strip */}
          <dl className="mt-10 pt-8 border-t border-[#0f1f1b]/12 grid grid-cols-2 md:grid-cols-4 gap-6 md:gap-8 m-0">
            <div>
              <dd className="text-[28px] font-bold tabular-nums text-[#0f1f1b] m-0 leading-tight">৩০ সে.</dd>
              <dt className="text-[14px] text-[#4b5b56] mt-1">গ্রাহকের অর্ডার দিতে সময়</dt>
            </div>
            <div className="md:border-l md:border-[#0f1f1b]/12 md:pl-7">
              <dd className="text-[28px] font-bold tabular-nums text-[#0f1f1b] m-0 leading-tight">০%</dd>
              <dt className="text-[14px] text-[#4b5b56] mt-1">অর্ডারপ্রতি কোনো কমিশন নেই</dt>
            </div>
            <div className="md:border-l md:border-[#0f1f1b]/12 md:pl-7">
              <dd className="text-[28px] font-bold tabular-nums text-[#0f1f1b] m-0 leading-tight">২৪ ঘ.</dd>
              <dt className="text-[14px] text-[#4b5b56] mt-1">সর্বোচ্চ অস্থায়ী ফাইল মেয়াদ</dt>
            </div>
            <div className="md:border-l md:border-[#0f1f1b]/12 md:pl-7">
              <dd className="text-[28px] font-bold tabular-nums text-[#0d7a5f] m-0 leading-tight">১০০%</dd>
              <dt className="text-[14px] text-[#4b5b56] mt-1">প্রিন্ট শেষে অটো ফাইল ডিলিট</dt>
            </div>
          </dl>
        </div>
      </section>

      {/* Editorial 4-Step Workflow */}
      <section id="how-it-works" className="bg-white border-b border-[#0f1f1b]/10 py-20">
        <div className="max-w-6xl mx-auto px-5">
          <div className="max-w-2xl mb-12">
            <p className="text-[14px] font-semibold text-[#0d7a5f] m-0">কীভাবে চলে</p>
            <h2 className="text-[clamp(1.85rem,3.2vw,2.6rem)] font-bold tracking-tight text-[#0f1f1b] mt-2 mb-0 [text-wrap:balance]">
              চার ধাপে পুরো প্রিন্ট শপ স্বয়ংক্রিয়
            </h2>
          </div>

          <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8 m-0 p-0 list-none">
            {[
              {
                num: '01.',
                title: 'QR স্ক্যান',
                desc: 'কাউন্টারে রাখা ওজিল প্রিন্টিংয়ের পোস্টার গ্রাহক নিজের ফোনের ক্যামেরায় স্ক্যান করে।',
              },
              {
                num: '02.',
                title: 'ফাইল ও অপশন',
                desc: 'PDF বা ছবি আপলোড করে সাদা-কালো, রঙিন, দুই পিঠ ও কপি সংখ্যা বেছে নেয়।',
              },
              {
                num: '03.',
                title: 'সরাসরি পেমেন্ট',
                desc: 'আপনার নিজের বিকাশ মার্চেন্ট নম্বরে অথবা কাউন্টারে নগদ ক্যাশে বিল পরিশোধ করে।',
              },
              {
                num: '04.',
                title: 'অটোমেটিক প্রিন্ট',
                desc: 'আপনি অনুমোদন দিলেই Windows এজেন্ট সঠিক প্রিন্টারে ছাপে এবং ফাইল সাথে সাথে মুছে ফেলে।',
              },
            ].map((step) => (
              <li key={step.num} className="pt-5 border-t border-[#0f1f1b]/15">
                <div className="font-mono text-[14px] font-semibold text-[#0d7a5f] tabular-nums">
                  {step.num}
                </div>
                <h3 className="text-[20px] font-bold text-[#0f1f1b] mt-3 mb-2">{step.title}</h3>
                <p className="text-[15px] leading-[1.65] text-[#4b5b56] m-0">{step.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Capabilities Asymmetric Bento Grid */}
      <section id="features" className="max-w-6xl mx-auto px-5 py-20">
        <div className="max-w-2xl mb-12">
          <p className="text-[14px] font-semibold text-[#0d7a5f] m-0">ওজিল প্রিন্টিংয়ের সুবিধা</p>
          <h2 className="text-[clamp(1.85rem,3.2vw,2.6rem)] font-bold tracking-tight text-[#0f1f1b] mt-2 mb-0 [text-wrap:balance]">
            ভিড় সামলান কম সময়ে, হিসাব রাখুন নির্ভুলভাবে
          </h2>
        </div>

        <div className="grid md:grid-cols-12 gap-5">
          {/* Deep Forest Dark Feature Card: Smart Routing */}
          <div className="md:col-span-7 bg-[#0f1f1b] text-white rounded-2xl p-7 sm:p-8 flex flex-col justify-between gap-7">
            <div>
              <h3 className="text-[22px] font-bold m-0 text-white">স্মার্ট প্রিন্টার রাউটিং</h3>
              <p className="text-[15px] leading-[1.65] text-white/75 mt-2 mb-0 max-w-lg">
                রঙিন অর্ডার স্বয়ংক্রিয়ভাবে রঙিন প্রিন্টারে, আর সাদা-কালো অর্ডার কম খরচের লেজার মেশিনে পাঠায়। কোনো মেশিন ব্যস্ত বা বন্ধ থাকলে ফাঁকা মেশিন বেছে নেয়।
              </p>
            </div>
            <div className="space-y-2.5">
              {[
                { spec: 'সাদা-কালো · ১২ পৃ.', machine: 'Canon iR 2520' },
                { spec: 'রঙিন · ২ পৃ.', machine: 'Epson L3250' },
                { spec: 'সাদা-কালো · ৪৮ পৃ.', machine: 'HP LaserJet' },
              ].map((row) => (
                <div
                  key={row.spec}
                  className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-white/7 border border-white/10 text-[14px]"
                >
                  <span className="text-white/80 tabular-nums">{row.spec}</span>
                  <span className="text-white/40" aria-hidden="true">→</span>
                  <span className="font-mono text-[13px] font-medium text-[#6ee7b7]">{row.machine}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Ozil Emerald Card: Direct bKash */}
          <div className="md:col-span-5 bg-[#0d7a5f] text-white rounded-2xl p-7 sm:p-8 flex flex-col justify-between gap-6">
            <div className="text-[26px] font-bold tracking-tight text-white">বিকাশ মার্চেন্ট সরাসরি</div>
            <div>
              <h3 className="text-[22px] font-bold text-white m-0">অর্ডারে ০% কমিশন</h3>
              <p className="text-[15px] leading-[1.65] text-white/88 mt-2 mb-0">
                গ্রাহকের পেমেন্ট সরাসরি আপনার নিজস্ব বিকাশ মার্চেন্ট অ্যাকাউন্টে জমা হয়। ওজিল প্রিন্টিং মাঝখানে কোনো কমিশন কাটে না।
              </p>
            </div>
          </div>

          {/* Sound Alert Card */}
          <div className="md:col-span-4 bg-white border border-[#0f1f1b]/12 rounded-2xl p-7 flex flex-col justify-between gap-5">
            <Bell className="w-7 h-7 text-[#0d7a5f]" />
            <div>
              <h3 className="text-[20px] font-bold text-[#0f1f1b] m-0">নতুন অর্ডারে শব্দ সতর্কতা</h3>
              <p className="text-[15px] leading-[1.62] text-[#4b5b56] mt-2 mb-0">
                ড্যাশবোর্ডে গ্রাহকের নাম, মোবাইল ও বিল সাথে সাথে দেখায়। চাইলে অটো-প্রিন্ট মোড চালু রাখতে পারবেন।
              </p>
            </div>
          </div>

          {/* Live Queue Card */}
          <div className="md:col-span-4 bg-white border border-[#0f1f1b]/12 rounded-2xl p-7 flex flex-col justify-between gap-5">
            <div>
              <h3 className="text-[20px] font-bold text-[#0f1f1b] m-0">ফোনেই লাইভ লাইন ট্র্যাকিং</h3>
              <p className="text-[15px] leading-[1.62] text-[#4b5b56] mt-2 mb-0">
                আগে কয়টি অর্ডার বাকি এবং ছাপা শুরু হয়েছে কিনা গ্রাহক নিজেই নিজের ফোনে দেখতে পায়।
              </p>
            </div>
            <div className="space-y-2 text-[14px]">
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#ecf7f3] text-[#0f1f1b]">
                <span className="font-mono font-semibold tabular-nums">#27</span>
                <span className="text-[#0d7a5f] font-semibold">প্রিন্ট হচ্ছে</span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#f6f8f7]">
                <span className="font-mono font-semibold tabular-nums">#28</span>
                <span className="text-[#4b5b56]">লাইনে · ১ম</span>
              </div>
            </div>
          </div>

          {/* Compatible Printers */}
          <div className="md:col-span-4 bg-white border border-[#0f1f1b]/12 rounded-2xl p-7 flex flex-col justify-between gap-5">
            <div>
              <h3 className="text-[20px] font-bold text-[#0f1f1b] m-0">সব পরিচিত প্রিন্টার সমর্থিত</h3>
              <p className="text-[15px] leading-[1.62] text-[#4b5b56] mt-2 mb-0">
                Windows থেকে প্রিন্ট হলেই চলবে।{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('printers')}
                  className="text-[#0d7a5f] font-semibold underline underline-offset-4 cursor-pointer"
                >
                  মডেল তালিকা দেখুন
                </button>
              </p>
            </div>
            <div className="text-[14px] font-medium text-[#4b5b56] leading-relaxed">
              HP · Canon · Epson · Brother · Ricoh · Toshiba · Konica Minolta · Kyocera
            </div>
          </div>

          {/* Zero-fill Auto Delete Banner */}
          <div className="md:col-span-12 bg-[#ecf7f3] border border-[#0d7a5f]/22 rounded-2xl p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-[#0d7a5f] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-[20px] font-bold text-[#0f1f1b] m-0">প্রিন্টের পরপরই ফাইল স্থায়ীভাবে মুছে যায়</h3>
                <p className="text-[15px] leading-[1.62] text-[#4b5b56] mt-1 mb-0">
                  NID, সার্টিফিকেট বা ব্যাংক স্টেটমেন্ট — প্রিন্ট শেষ হওয়া মাত্রই সার্ভার ও কম্পিউটারের টেম্প ফোল্ডার থেকে ফাইল জিরো-ফিল ওভাররাইট করে মুছে ফেলা হয়।
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-2.5 px-4 py-2.5 bg-white border border-[#0d7a5f]/20 rounded-lg text-[14px] font-medium text-[#0f1f1b] shrink-0">
              <Trash2 className="w-4 h-4 text-[#0d7a5f]" />
              <span className="font-mono text-[13px]">NID-copy.pdf</span>
              <span className="text-[#4b5b56]">মুছে ফেলা হয়েছে</span>
            </div>
          </div>
        </div>
      </section>

      {/* Windows Agent Download + Before/After Section */}
      <section id="download" className="bg-white border-y border-[#0f1f1b]/10 py-20">
        <div className="max-w-6xl mx-auto px-5 grid lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left: Before / After Editorial Comparison */}
          <div className="lg:col-span-6 space-y-6">
            <div>
              <p className="text-[14px] font-semibold text-[#0d7a5f] m-0">কেন বদলাবেন</p>
              <h2 className="text-[clamp(1.85rem,3vw,2.5rem)] font-bold tracking-tight text-[#0f1f1b] mt-2 mb-0 [text-wrap:balance]">
                পুরনো ঝামেলা বনাম ওজিল প্রিন্টিং
              </h2>
            </div>

            <div className="divide-y divide-[#0f1f1b]/10 border-y border-[#0f1f1b]/10">
              {[
                {
                  oldText: 'পেনড্রাইভে ভাইরাস ও ফাইল খুঁজতে লম্বা লাইন',
                  newText: 'গ্রাহক নিজেই QR দিয়ে ফাইল পাঠায়',
                },
                {
                  oldText: 'WhatsApp-এ শত শত ফাইল এলোমেলো হয়ে থাকে',
                  newText: 'প্রতিটি অর্ডারের আলাদা টোকেন নম্বর',
                },
                {
                  oldText: 'দিনশেষে ক্যাশ ও অনলাইন হিসাব মেলানো কঠিন',
                  newText: 'প্রতিদিনের আয় ও বিল ড্যাশবোর্ডে সংরক্ষিত',
                },
                {
                  oldText: 'গ্রাহকের ব্যক্তিগত NID ও ফাইল পিসিতে পড়ে থাকে',
                  newText: 'প্রিন্ট শেষেই ফাইল স্বয়ংক্রিয়ভাবে মুছে যায়',
                },
              ].map((pair) => (
                <div key={pair.newText} className="py-4 grid sm:grid-cols-2 gap-3 text-[14px]">
                  <div className="flex items-start gap-2.5 text-[#4b5b56]">
                    <X className="w-4 h-4 text-[#b91c1c] shrink-0 mt-0.5" />
                    <span>{pair.oldText}</span>
                  </div>
                  <div className="flex items-start gap-2.5 text-[#0f1f1b] font-semibold">
                    <Check className="w-4 h-4 text-[#0d7a5f] shrink-0 mt-0.5" />
                    <span>{pair.newText}</span>
                  </div>
                </div>
              ))}
            </div>

            <ul className="grid sm:grid-cols-2 gap-3 text-[14px] text-[#4b5b56] m-0 p-0 list-none pt-1">
              <li className="flex items-center gap-2"><Monitor className="w-4 h-4 text-[#0d7a5f]" /> Windows 10/11 (৬৪-বিট)</li>
              <li className="flex items-center gap-2"><Printer className="w-4 h-4 text-[#0d7a5f]" /> যেকোনো ইনস্টল করা প্রিন্টার</li>
              <li className="flex items-center gap-2"><Wifi className="w-4 h-4 text-[#0d7a5f]" /> সাধারণ ইন্টারনেট সংযোগ</li>
              <li className="flex items-center gap-2"><Lock className="w-4 h-4 text-[#0d7a5f]" /> সাবস্ক্রিপশন-লকড লাইসেন্সিং</li>
            </ul>
          </div>

          {/* Right: Ozil Windows Print Agent Download Panel */}
          <div className="lg:col-span-6">
            <div className="bg-[#f6f8f7] border border-[#0f1f1b]/15 rounded-2xl p-6 sm:p-8 space-y-5">
              <div className="space-y-1.5">
                <p className="text-[13px] font-semibold text-[#0d7a5f] m-0">
                  Windows সফটওয়্যার · v1.4.0
                </p>
                <h3 className="text-[24px] font-bold text-[#0f1f1b] m-0">
                  Ozil Printing Agent ডাউনলোড
                </h3>
                <p className="text-[14px] leading-[1.65] text-[#4b5b56] m-0">
                  যে কেউ বিনামূল্যে ডাউনলোড ও ইনস্টল করতে পারবেন। তবে চালু করে প্রিন্টার পেয়ার করতে ড্যাশবোর্ডে সক্রিয় সাবস্ক্রিপশন ও ৬ অক্ষরের পেয়ারিং কোড আবশ্যক।
                </p>
              </div>

              <div className="space-y-2.5">
                <a
                  href="/api/agent/download/exe"
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 text-[15px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-lg transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Windows অ্যাপ ডাউনলোড (.exe)</span>
                </a>
                <a
                  href="/api/agent/download/zip"
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-[14px] font-semibold text-[#0f1f1b] bg-white hover:bg-[#ecf7f3] border border-[#0f1f1b]/15 rounded-lg transition-colors"
                >
                  <Download className="w-4 h-4 text-[#0d7a5f]" />
                  <span>সম্পূর্ণ প্যাকেজ ডাউনলোড (.zip)</span>
                </a>
              </div>

              <div className="pt-4 border-t border-[#0f1f1b]/10 space-y-2">
                <div className="text-[12px] font-medium text-[#4b5b56]">
                  পৃথক ফাইল (GitHub Actions বিল্ড সাপোর্টেড)
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] font-mono text-[#0d7a5f]">
                  <a href="/api/agent/download/bat" className="hover:underline">Install-OzilAgent.bat</a>
                  <span className="text-[#0f1f1b]/25">·</span>
                  <a href="/api/agent/download/ps1" className="hover:underline">ozil-agent.ps1</a>
                  <span className="text-[#0f1f1b]/25">·</span>
                  <a href="/api/agent/download-script" className="hover:underline">ozil-agent.mjs</a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Transparent 3-Column Pricing Section */}
      <section id="pricing" className="max-w-6xl mx-auto px-5 py-20">
        <div className="max-w-2xl mb-12">
          <p className="text-[14px] font-semibold text-[#0d7a5f] m-0">মূল্য তালিকা</p>
          <h2 className="text-[clamp(1.85rem,3.2vw,2.6rem)] font-bold tracking-tight text-[#0f1f1b] mt-2 mb-0 [text-wrap:balance]">
            যত মেশিন, শুধু ততটুকুই বিল
          </h2>
          <p className="text-[16px] leading-[1.65] text-[#4b5b56] mt-3 mb-0">
            কোনো সেটআপ ফি বা অর্ডারে কমিশন নেই। ৩ মাসে ৫%, ৬ মাসে ১০% ও ১২ মাসে ১৫% ছাড়।
          </p>
        </div>

        <div className="grid lg:grid-cols-3 gap-5 items-stretch">
          {/* Plan 1: Single Machine */}
          <div className="bg-white border border-[#0f1f1b]/12 rounded-2xl p-7 flex flex-col justify-between gap-6">
            <div>
              <h3 className="text-[18px] font-bold text-[#0f1f1b] m-0">সিঙ্গেল মেশিন</h3>
              <p className="text-[14px] text-[#4b5b56] mt-1 m-0">ছোট দোকান বা একটি প্রিন্টারের জন্য</p>
              <div className="mt-5 flex items-baseline gap-1.5">
                <span className="text-[38px] font-bold tabular-nums text-[#0f1f1b] leading-none">
                  {formatBdt(MONTHLY_RATE_PER_DEVICE)}
                </span>
                <span className="text-[15px] text-[#4b5b56]">/মাস</span>
              </div>
              <ul className="mt-6 space-y-2.5 text-[14px] text-[#4b5b56] m-0 p-0 list-none">
                <li className="flex items-center gap-2.5"><Check className="w-4 h-4 text-[#0d7a5f] shrink-0" /> ১টি প্রিন্টার লাইসেন্স</li>
                <li className="flex items-center gap-2.5"><Check className="w-4 h-4 text-[#0d7a5f] shrink-0" /> সীমাহীন QR অর্ডার</li>
                <li className="flex items-center gap-2.5"><Check className="w-4 h-4 text-[#0d7a5f] shrink-0" /> নিজস্ব বিকাশ মার্চেন্ট ও ক্যাশ</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={onStartTrial}
              className="w-full py-3 px-4 text-[14px] font-semibold text-[#0f1f1b] bg-[#f6f8f7] hover:bg-[#ecf7f3] border border-[#0f1f1b]/15 rounded-lg cursor-pointer transition-colors"
            >
              ফ্রি ট্রায়াল শুরু করুন
            </button>
          </div>

          {/* Plan 2: Popular Multi-Printer Shop */}
          <div className="bg-[#0f1f1b] text-white rounded-2xl p-7 flex flex-col justify-between gap-6">
            <div>
              <div className="text-[12px] font-semibold text-[#6ee7b7] mb-1">সবচেয়ে জনপ্রিয়</div>
              <h3 className="text-[18px] font-bold text-white m-0">স্ট্যান্ডার্ড শপ (২ মেশিন)</h3>
              <p className="text-[14px] text-white/70 mt-1 m-0">সাদা-কালো ও রঙিন আলাদা মেশিনের জন্য</p>
              <div className="mt-5 flex items-baseline gap-1.5">
                <span className="text-[38px] font-bold tabular-nums text-white leading-none">
                  {formatBdt(MONTHLY_RATE_PER_DEVICE * 2)}
                </span>
                <span className="text-[15px] text-white/65">/মাস</span>
              </div>
              <ul className="mt-6 space-y-2.5 text-[14px] text-white/85 m-0 p-0 list-none">
                <li className="flex items-center gap-2.5"><Check className="w-4 h-4 text-[#6ee7b7] shrink-0" /> ২টি প্রিন্টার লাইসেন্স ও অটো রাউটিং</li>
                <li className="flex items-center gap-2.5"><Check className="w-4 h-4 text-[#6ee7b7] shrink-0" /> সাউন্ড অ্যালার্ট ও অটো-প্রিন্ট</li>
                <li className="flex items-center gap-2.5"><Check className="w-4 h-4 text-[#6ee7b7] shrink-0" /> প্রিন্ট শেষে অটো ফাইল ডিলিট</li>
              </ul>
            </div>
            <button
              type="button"
              onClick={onStartTrial}
              className="w-full py-3 px-4 text-[14px] font-semibold text-[#0f1f1b] bg-[#6ee7b7] hover:bg-[#34d399] rounded-lg cursor-pointer transition-colors"
            >
              ১৪ দিন ফ্রি চালিয়ে দেখুন
            </button>
          </div>

          {/* Plan 3: Interactive Calculator */}
          <div className="bg-white border border-[#0f1f1b]/12 rounded-2xl p-7 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div>
                <h3 className="text-[18px] font-bold text-[#0f1f1b] m-0">কাস্টম হিসাব</h3>
                <p className="text-[14px] text-[#4b5b56] mt-1 m-0">আপনার দোকানের মেশিন অনুযায়ী বিল দেখুন</p>
              </div>

              <div className="flex items-center justify-between py-3 px-4 rounded-xl bg-[#f6f8f7] border border-[#0f1f1b]/10 text-[14px]">
                <span className="font-medium text-[#0f1f1b]">মেশিন সংখ্যা</span>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setMachineCount((c) => Math.max(1, c - 1))}
                    className="p-1.5 rounded-md bg-white border border-[#0f1f1b]/15 hover:bg-[#ecf7f3] cursor-pointer"
                    aria-label="মেশিন কমান"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-9 text-center font-bold tabular-nums">{toBnDigits(machineCount)}</span>
                  <button
                    type="button"
                    onClick={() => setMachineCount((c) => Math.min(12, c + 1))}
                    className="p-1.5 rounded-md bg-white border border-[#0f1f1b]/15 hover:bg-[#ecf7f3] cursor-pointer"
                    aria-label="মেশিন বাড়ান"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-baseline justify-between pt-2">
                <span className="text-[14px] text-[#4b5b56]">মাসিক মোট</span>
                <span className="text-[32px] font-bold tabular-nums text-[#0d7a5f] leading-none">
                  {formatBdt(monthlyTotal)}
                </span>
              </div>
              <p className="text-[13px] text-[#4b5b56] m-0">
                প্রতি মেশিন {formatBdt(MONTHLY_RATE_PER_DEVICE)}/মাস · অগ্রিম কোনো কার্ড লাগবে না
              </p>
            </div>
            <button
              type="button"
              onClick={onStartTrial}
              className="w-full py-3 px-4 text-[14px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-lg cursor-pointer transition-colors"
            >
              দোকান যুক্ত করুন
            </button>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="bg-white border-t border-[#0f1f1b]/10 py-20">
        <div className="max-w-6xl mx-auto px-5 grid lg:grid-cols-12 gap-10">
          <div className="lg:col-span-4">
            <p className="text-[14px] font-semibold text-[#0d7a5f] m-0">প্রশ্নোত্তর</p>
            <h2 className="text-[clamp(1.8rem,3vw,2.3rem)] font-bold tracking-tight text-[#0f1f1b] mt-2 mb-0 [text-wrap:balance]">
              সাধারণ প্রশ্ন ও উত্তর
            </h2>
          </div>

          <div className="lg:col-span-8 divide-y divide-[#0f1f1b]/10 border-y border-[#0f1f1b]/10">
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

      {/* Quiet Final Conversion Band */}
      <section className="bg-[#0d7a5f] text-white py-16">
        <div className="max-w-6xl mx-auto px-5 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <h2 className="text-[clamp(1.65rem,3vw,2.2rem)] font-bold tracking-tight m-0 [text-wrap:balance]">
              ১০ মিনিটেই আপনার দোকান চালু করুন ওজিল প্রিন্টিংয়ে
            </h2>
            <p className="text-[16px] text-white/85 mt-2 mb-0">
              Windows এজেন্ট ইনস্টল করুন, পেয়ারিং কোড বসান, আর QR পোস্টার প্রিন্ট করে কাউন্টারে রাখুন।
            </p>
          </div>
          <button
            type="button"
            onClick={onStartTrial}
            className="px-7 py-3.5 text-[15px] font-semibold text-[#0f1f1b] bg-white hover:bg-[#ecf7f3] rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            ফ্রি শুরু করুন
          </button>
        </div>
      </section>
    </div>
  );
}
