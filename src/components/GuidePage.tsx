import { GUIDE_TROUBLESHOOTING } from '../shared/catalog.ts';
import { ArrowRight, Download, Lock } from 'lucide-react';

interface GuidePageProps {
  onOpenDashboard: () => void;
  onOpenPrinters: () => void;
}

export function GuidePage({ onOpenDashboard, onOpenPrinters }: GuidePageProps) {
  const steps = [
    {
      num: '১',
      title: 'লগইন করে দোকান খুলুন',
      desc: 'দোকানের নাম, ঠিকানা আর মোবাইল নম্বর দিয়ে দোকান তৈরি করুন। নতুন দোকান ১৪ দিন সম্পূর্ণ ফ্রি ব্যবহার করতে পারবে।',
    },
    {
      num: '২',
      title: 'প্রিন্ট এজেন্ট ডাউনলোড করুন',
      desc: 'ড্যাশবোর্ডের ডিভাইস পেজের উপরের ডান কোণে থাকা "এজেন্ট ডাউনলোড" বাটনে চাপুন। Mudron Agent ফাইলটি ডাউনলোড হবে।',
    },
    {
      num: '৩',
      title: 'এজেন্ট চালু করুন',
      desc: 'ডাউনলোড হওয়া ফাইলটি ডাবল ক্লিক করে চালু করুন। ডেস্কটপে ও Start মেনুতে Mudron শর্টকাট তৈরি হবে।',
    },
    {
      num: '৪',
      title: 'পেয়ারিং কোড দিয়ে যুক্ত করুন',
      desc: 'ডিভাইস পেজে "কম্পিউটার যুক্ত করুন" চাপলে ৬ অক্ষরের একটি কোড দেখাবে। কোডটির মেয়াদ ১৫ মিনিট।',
    },
    {
      num: '৫',
      title: 'প্রিন্টার চালু করুন',
      desc: 'যুক্ত হওয়ার কয়েক সেকেন্ডের মধ্যেই আপনার কম্পিউটারের প্রিন্টার তালিকা দেখা যাবে। যেগুলোতে অর্ডার নিতে চান, সেগুলোর সুইচ চালু করুন।',
    },
    {
      num: '৬',
      title: 'একটি টেস্ট অর্ডার দিন',
      desc: 'QR ও লিংক পেজ থেকে দোকানের লিংক খুলে একটি ছোট PDF আপলোড করুন এবং প্রিন্ট অর্ডার পেজ থেকে Print চাপুন।',
    },
  ];

  return (
    <div className="paper-grid py-14">
      <div className="max-w-4xl mx-auto px-5 space-y-10">
        <div className="space-y-3">
          <p className="text-[14px] font-semibold text-[#1a56db] m-0">ইনস্টল গাইড</p>
          <h1 className="text-[clamp(2rem,3.6vw,3rem)] font-bold tracking-tight text-[#111318] m-0">
            প্রিন্ট এজেন্ট সেটআপ, ধাপে ধাপে
          </h1>
          <p className="text-[17px] leading-[1.65] text-[#111318]/75 m-0">
            যে কম্পিউটারে আপনার প্রিন্টার বা ফটোকপি মেশিন ইনস্টল করা আছে, সেখানে একবার এজেন্ট ইনস্টল করে একটি পেয়ারিং কোড দিলেই হলো। পুরো কাজে ১০ মিনিটের মতো লাগে।
          </p>
        </div>

        <section className="bg-white border-2 border-[#111318] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5 offset-shadow-ink-sm">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2 text-[15px] font-bold text-[#111318]">
              <Lock className="w-4 h-4 text-[#1a56db]" />
              <span>Mudron Windows Print Agent (v1.4.0)</span>
            </div>
            <p className="text-[14px] text-[#111318]/75 m-0 leading-[1.6]">
              যেকোনো কেউ বিনামূল্যে ডাউনলোড ও ইনস্টল করতে পারবেন। তবে পেয়ার করে প্রিন্ট অর্ডার চালু করতে ড্যাশবোর্ডে সক্রিয় সাবস্ক্রিপশন থাকা আবশ্যক।
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] font-mono text-[#1a56db]">
              <a href="/api/agent/download/bat" className="hover:underline">Install-MudronAgent.bat</a>
              <span className="text-[#111318]/30">·</span>
              <a href="/api/agent/download/ps1" className="hover:underline">mudron-agent.ps1</a>
              <span className="text-[#111318]/30">·</span>
              <a href="/api/agent/download-script" className="hover:underline">mudron-agent.mjs</a>
            </div>
          </div>
          <a
            href="/api/agent/download/zip"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 text-[15px] font-semibold text-white bg-[#111318] hover:bg-[#111318]/90 rounded-md whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 text-[#ffe01b]" />
            <span>ডাউনলোড (.zip)</span>
          </a>
        </section>

        <section className="bg-white border border-[#111318]/15 rounded-2xl p-6 sm:p-8 space-y-4">
          <h2 className="text-[22px] font-bold text-[#111318] m-0">শুরুর আগে যা লাগবে</h2>
          <ul className="space-y-2.5 text-[15px] text-[#111318]/80 list-disc pl-5 m-0">
            <li>৬৪-বিট Windows 10 বা Windows 11 চলা একটি কম্পিউটার।</li>
            <li>
              কম্পিউটারে প্রিন্টারের ড্রাইভার ইনস্টল করা।{' '}
              <button type="button" onClick={onOpenPrinters} className="text-[#1a56db] font-semibold underline cursor-pointer">
                সমর্থিত মডেলের তালিকা দেখুন
              </button>
            </li>
            <li>ইন্টারনেট সংযোগ (ব্রডব্যান্ড বা মোবাইল ডেটা)।</li>
            <li>একটি Google (Gmail) অ্যাকাউন্ট।</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-[22px] font-bold text-[#111318] m-0">ইনস্টলের ধাপ</h2>
          <ol className="space-y-4 list-none p-0 m-0">
            {steps.map((step) => (
              <li key={step.num} className="bg-white border border-[#111318]/15 rounded-2xl p-6 flex items-start gap-4">
                <div className="w-9 h-9 rounded-full bg-[#1a56db] text-white font-bold flex items-center justify-center shrink-0">
                  {step.num}
                </div>
                <div>
                  <h3 className="text-[18px] font-bold text-[#111318] m-0">{step.title}</h3>
                  <p className="text-[15px] leading-[1.65] text-[#111318]/75 mt-1.5 mb-0">{step.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="bg-white border border-[#111318]/15 rounded-2xl p-6 sm:p-8 space-y-5">
          <h2 className="text-[22px] font-bold text-[#111318] m-0">সাধারণ সমস্যা ও সমাধান</h2>
          <div className="divide-y divide-[#111318]/10">
            {GUIDE_TROUBLESHOOTING.map((item) => (
              <div key={item.title} className="py-4 first:pt-0 last:pb-0">
                <h3 className="text-[16px] font-bold text-[#111318] m-0">{item.title}</h3>
                <p className="text-[15px] text-[#111318]/75 mt-1 mb-0 leading-[1.6]">{item.body}</p>
              </div>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onOpenDashboard}
            className="inline-flex items-center gap-2 px-6 py-3 text-[15px] font-semibold text-white bg-[#1a56db] hover:bg-[#1342ab] rounded-md cursor-pointer"
          >
            <span>ড্যাশবোর্ডে যান</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <a
            href="/api/agent/download/zip"
            className="inline-flex items-center gap-2 px-5 py-3 text-[15px] font-semibold text-[#111318] bg-white border border-[#111318]/20 hover:bg-[#f3f4f6] rounded-md"
          >
            <Download className="w-4 h-4" />
            <span>Windows প্যাকেজ (.zip)</span>
          </a>
        </div>
      </div>
    </div>
  );
}
