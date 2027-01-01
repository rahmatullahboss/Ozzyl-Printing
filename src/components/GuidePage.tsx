import { GUIDE_TROUBLESHOOTING } from '../shared/catalog.ts';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Monitor,
  Printer,
  RefreshCw,
  ShieldCheck,
  Zap,
} from 'lucide-react';

interface GuidePageProps {
  onOpenDashboard: () => void;
  onOpenPrinters: () => void;
}

const LATEST_DESKTOP_VERSION = '2.0.1';

export function GuidePage({ onOpenDashboard, onOpenPrinters }: GuidePageProps) {
  const highlights = [
    {
      icon: Monitor,
      title: 'অল-ইন-ওয়ান ডেস্কটপ সফটওয়্যার',
      desc: 'আলাদা করে ব্রাউজার খোলার ঝামেলা নেই — একটি সফটওয়্যারের ভেতরেই সম্পূর্ণ ড্যাশবোর্ড ও ব্যাকগ্রাউন্ড প্রিন্ট ইঞ্জিন একসাথে চলে।',
    },
    {
      icon: Zap,
      title: '১-ক্লিকে কম্পিউটার পেয়ারিং',
      desc: 'সফটওয়্যারের ভেতরেই "এই কম্পিউটার এখনই যুক্ত করুন" বাটনে চাপলেই কোনো কোড টাইপ করা ছাড়াই সাথে সাথে যুক্ত হয়ে যায়।',
    },
    {
      icon: Printer,
      title: 'স্মার্ট রাউটিং ও ১-ক্লিক ফেইলওভার',
      desc: 'রঙিন অর্ডার রঙিন প্রিন্টারে আর সাদা-কালো অর্ডার লেজার প্রিন্টারে অটো যায়; কোনো প্রিন্টারে জ্যাম হলে ১ ক্লিকে অন্য প্রিন্টারে পাঠানো যায়।',
    },
    {
      icon: RefreshCw,
      title: 'সিস্টেম ট্রে ও অটো-আপডেট',
      desc: 'উইন্ডো বন্ধ করলেও টাস্কবারের ট্রেতে ব্যাকগ্রাউন্ড প্রিন্টিং চালু থাকে, পিসি অন হলে অটো চালু হয় এবং ১ ক্লিকে নতুন ভার্সন আপডেট হয়।',
    },
  ];

  const steps = [
    {
      num: '১',
      title: `Ozzyl Printing Desktop (v${LATEST_DESKTOP_VERSION}) ডাউনলোড ও ইনস্টল করুন`,
      desc: 'নিচের ডাউনলোড বাটনে ক্লিক করে একক .exe ফাইলটি নামিয়ে ডাবল ক্লিক করুন। Windows SmartScreen এলে "More info → Run anyway" চাপুন। সফটওয়্যারটি নিজে থেকেই ইনস্টল হয়ে ডেস্কটপে ও Start মেনুতে শর্টকাট তৈরি করবে এবং Windows অটো-স্টার্টআপ চালু করবে।',
    },
    {
      num: '২',
      title: 'সফটওয়্যারের ভেতরেই দোকান খুলুন বা লগইন করুন',
      desc: 'সফটওয়্যারটি ওপেন হলেই আপনার ড্যাশবোর্ড ও লগইন স্ক্রিন সামনে চলে আসবে। দোকানের নাম, ঠিকানা, মোবাইল/ইমেইল ও পাসওয়ার্ড দিয়ে নতুন দোকান খুলুন — প্রথম ১৪ দিন সম্পূর্ণ ফ্রি ট্রায়ালে আনলিমিটেড প্রিন্টার ব্যবহার করতে পারবেন।',
    },
    {
      num: '৩',
      title: '১-ক্লিকে কম্পিউটার পেয়ার করুন',
      desc: 'বাম পাশের মেনু থেকে "ডিভাইস ও প্রিন্টার" ট্যাবে গিয়ে "কম্পিউটার যুক্ত করুন" বাটনে চাপুন। এরপর সবুজ রঙের "এই কম্পিউটার এখনই যুক্ত করুন" বাটনে ক্লিক করলেই কোনো কোড টাইপ করা ছাড়াই আপনার পিসি যুক্ত হয়ে যাবে।',
    },
    {
      num: '৪',
      title: 'প্রিন্টার চালু করুন ও পেপার সাইজ নির্বাচন করুন',
      desc: 'যুক্ত হওয়ার কয়েক সেকেন্ডের মধ্যেই আপনার কম্পিউটারে থাকা সব USB, LAN ও Wi-Fi প্রিন্টার স্বয়ংক্রিয়ভাবে তালিকায় চলে আসবে। যে প্রিন্টারগুলোতে অর্ডার নিতে চান সেগুলোর সুইচ চালু করুন এবং A4/Legal/Photo পেপার সাইজ ঠিক করে দিন।',
    },
    {
      num: '৫',
      title: 'QR পোস্টার প্রিন্ট করে কাউন্টারে রাখুন ও টেস্ট অর্ডার দিন',
      desc: '"QR ও লিংক" ট্যাব থেকে আপনার দোকানের রেডিমেড QR পোস্টার প্রিন্ট করে কাউন্টারে লাগিয়ে দিন। ফোনের ক্যামেরা দিয়ে QR স্ক্যান করে (কোনো অ্যাপ বা লগইন ছাড়াই) একটি PDF বা ছবি পাঠিয়ে টেস্ট প্রিন্ট করে দেখুন।',
    },
    {
      num: '৬',
      title: 'ব্যাকগ্রাউন্ড সিস্টেম ট্রে ও ১-ক্লিক আপডেট',
      desc: 'সফটওয়্যারের উইন্ডো ক্রস (×) দিয়ে বন্ধ করলেও এটি সম্পূর্ণ বন্ধ হয় না — টাস্কবারের ঘড়ির পাশে সিস্টেম ট্রেতে সবুজ আইকন হয়ে অটো-প্রিন্ট চালাতে থাকে। ভবিষ্যতে নতুন আপডেট এলে উপরের বারের "আপডেট" বাটনে ১ ক্লিকেই আপডেট করতে পারবেন।',
    },
  ];

  return (
    <div className="bg-[#f6f8f7] py-14">
      <div className="max-w-4xl mx-auto px-5 space-y-10">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ecf7f3] border border-[#0d7a5f]/25 text-[13px] font-bold text-[#0d7a5f]">
            <ShieldCheck className="w-4 h-4" />
            <span>ইনস্টল ও সেটআপ গাইড · v{LATEST_DESKTOP_VERSION}</span>
          </div>
          <h1 className="text-[clamp(2rem,3.6vw,2.9rem)] font-bold tracking-tight text-[#0f1f1b] m-0">
            ওজিল প্রিন্টিং অল-ইন-ওয়ান ডেস্কটপ সফটওয়্যার সেটআপ
          </h1>
          <p className="text-[17px] leading-[1.65] text-[#4b5b56] m-0">
            এখন আর বারবার ব্রাউজারে ঢোকা বা আলাদা ব্যাকগ্রাউন্ড এজেন্ট সেটআপ করার দরকার নেই। একটি Windows সফটওয়্যার ইনস্টল করলেই দোকানের সম্পূর্ণ ড্যাশবোর্ড ও সাইলেন্ট অটো-প্রিন্টিং একসাথে চলবে — পুরো সেটআপে লাগবে মাত্র ৩–৫ মিনিট।
          </p>
        </div>

        <section className="bg-white border-2 border-[#0d7a5f]/25 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5 shadow-xs">
          <div className="space-y-2 max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[17px] font-bold text-[#0f1f1b]">
                Ozzyl Printing Desktop Software (v{LATEST_DESKTOP_VERSION})
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#ecfdf5] text-[#0d7a5f] border border-[#0d7a5f]/25">
                অল-ইন-ওয়ান .EXE
              </span>
            </div>
            <p className="text-[14px] text-[#4b5b56] m-0 leading-[1.6]">
              এক ক্লিকে ডাউনলোড ও ইনস্টল — ভেতরে SumatraPDF সাইলেন্ট প্রিন্ট ইঞ্জিন, ড্যাশবোর্ড, সিস্টেম ট্রে ও অটো-আপডেটার সব একসাথে দেওয়া আছে। ১৪ দিনের ফ্রি ট্রায়ালে আনলিমিটেড প্রিন্টার ব্যবহার করুন।
            </p>
          </div>
          <a
            href="/api/agent/download/exe"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 text-[14px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-lg whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>ডাউনলোড করুন (v{LATEST_DESKTOP_VERSION})</span>
          </a>
        </section>

        <section className="grid sm:grid-cols-2 gap-4">
          {highlights.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="bg-white border border-[#0f1f1b]/12 rounded-2xl p-5 flex items-start gap-3.5"
              >
                <div className="w-10 h-10 rounded-xl bg-[#ecf7f3] text-[#0d7a5f] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-[16px] font-bold text-[#0f1f1b] m-0">{item.title}</h3>
                  <p className="text-[13.5px] leading-[1.6] text-[#4b5b56] mt-1 mb-0">{item.desc}</p>
                </div>
              </div>
            );
          })}
        </section>

        <section className="bg-white border border-[#0f1f1b]/12 rounded-2xl p-6 sm:p-8 space-y-4">
          <h2 className="text-[22px] font-bold text-[#0f1f1b] m-0">শুরুর আগে যা লাগবে</h2>
          <ul className="space-y-2.5 text-[15px] text-[#0f1f1b]/80 list-none p-0 m-0">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0d7a5f] mt-1 shrink-0" />
              <span>৬৪-বিট Windows 10 বা Windows 11 চলা একটি কম্পিউটার।</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0d7a5f] mt-1 shrink-0" />
              <span>
                কম্পিউটারে প্রিন্টারের ড্রাইভার ইনস্টল করা (USB, LAN বা Wi-Fi)।{' '}
                <button
                  type="button"
                  onClick={onOpenPrinters}
                  className="text-[#0d7a5f] font-semibold underline cursor-pointer"
                >
                  সমর্থিত মডেলের তালিকা দেখুন
                </button>
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0d7a5f] mt-1 shrink-0" />
              <span>সাধারণ ইন্টারনেট সংযোগ (ব্রডব্যান্ড বা মোবাইল হটস্পট)।</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#0d7a5f] mt-1 shrink-0" />
              <span>দোকানের মোবাইল নম্বর বা ইমেইল (কোনো কার্ড বা অগ্রিম পেমেন্ট ছাড়াই ১৪ দিন ফ্রি ট্রায়াল)।</span>
            </li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-[22px] font-bold text-[#0f1f1b] m-0">সেটআপের ৬টি সহজ ধাপ</h2>
          <ol className="space-y-4 list-none p-0 m-0">
            {steps.map((step) => (
              <li
                key={step.num}
                className="bg-white border border-[#0f1f1b]/12 rounded-2xl p-6 flex items-start gap-4"
              >
                <div className="w-9 h-9 rounded-full bg-[#0d7a5f] text-white font-bold flex items-center justify-center shrink-0">
                  {step.num}
                </div>
                <div>
                  <h3 className="text-[18px] font-bold text-[#0f1f1b] m-0">{step.title}</h3>
                  <p className="text-[15px] leading-[1.65] text-[#4b5b56] mt-1.5 mb-0">{step.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="bg-white border border-[#0f1f1b]/12 rounded-2xl p-6 sm:p-8 space-y-5">
          <h2 className="text-[22px] font-bold text-[#0f1f1b] m-0">সাধারণ সমস্যা ও সমাধান</h2>
          <div className="divide-y divide-[#0f1f1b]/10">
            {GUIDE_TROUBLESHOOTING.map((item) => (
              <div key={item.title} className="py-4 first:pt-0 last:pb-0">
                <h3 className="text-[16px] font-bold text-[#0f1f1b] m-0">{item.title}</h3>
                <p className="text-[15px] text-[#4b5b56] mt-1 mb-0 leading-[1.6]">{item.body}</p>
              </div>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onOpenDashboard}
            className="inline-flex items-center gap-2 px-6 py-3 text-[15px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-lg cursor-pointer transition-colors"
          >
            <span>ওয়েব ড্যাশবোর্ডে যান</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <a
            href="/api/agent/download/zip"
            className="inline-flex items-center gap-2 px-5 py-3 text-[15px] font-semibold text-[#0f1f1b] bg-white border border-[#0f1f1b]/20 hover:bg-[#ecf7f3] rounded-lg transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>অফলাইন প্যাকেজ (.zip)</span>
          </a>
        </div>
      </div>
    </div>
  );
}
