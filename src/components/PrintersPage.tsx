import { SUPPORTED_PRINTER_CATEGORIES } from '../shared/catalog.ts';
import { Printer } from 'lucide-react';

interface PrintersPageProps {
  onOpenGuide: () => void;
}

export function PrintersPage({ onOpenGuide }: PrintersPageProps) {
  return (
    <div className="bg-[#f6f8f7] py-14">
      <div className="max-w-5xl mx-auto px-5 space-y-10">
        <div className="space-y-3">
          <p className="text-[14px] font-semibold text-[#0d7a5f] m-0">প্রিন্টার তালিকা</p>
          <h1 className="text-[clamp(2rem,3.6vw,3rem)] font-bold tracking-tight text-[#0f1f1b] m-0">
            যেকোনো Windows-সমর্থিত প্রিন্টারেই চলে
          </h1>
          <p className="text-[17px] text-[#4b5b56] m-0 max-w-2xl">
            Word বা PDF থেকে প্রিন্ট দেওয়া গেলে আপনার মেশিন ওজিল প্রিন্টিংয়ের সাথে কাজ করবে। নিচে বাংলাদেশের দোকানগুলোতে সবচেয়ে প্রচলিত কিছু মডেল দেওয়া হলো।
          </p>
        </div>

        <div className="space-y-6">
          {SUPPORTED_PRINTER_CATEGORIES.map((category) => (
            <section key={category.id} className="bg-white border border-[#0f1f1b]/12 rounded-2xl p-6 sm:p-8 space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#ecf7f3] text-[#0d7a5f] flex items-center justify-center shrink-0">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-[21px] font-bold text-[#111318] m-0">{category.title}</h2>
                  <p className="text-[14px] text-[#111318]/65 m-0 mt-0.5">{category.subtitle}</p>
                </div>
              </div>
              <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 m-0">
                {category.brands.map((brand) => (
                  <div key={brand.name} className="p-4 rounded-xl bg-[#fafaf8] border border-[#111318]/10">
                    <dt className="text-[15px] font-bold text-[#111318]">{brand.name}</dt>
                    <dd className="text-[14px] text-[#111318]/70 mt-1.5 m-0 leading-relaxed">
                      {brand.models.join(' · ')}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>

        <div className="grid md:grid-cols-2 gap-5">
          <div className="bg-white border border-[#111318]/15 rounded-2xl p-6 space-y-3">
            <h2 className="text-[19px] font-bold text-[#111318] m-0">যা যা লাগবে</h2>
            <ul className="space-y-2 text-[14px] text-[#111318]/75 list-disc pl-5 m-0">
              <li>৬৪-বিট Windows 10 বা Windows 11 কম্পিউটার।</li>
              <li>USB, LAN বা Wi-Fi দিয়ে প্রিন্টারের ড্রাইভার ইনস্টল করা।</li>
              <li>দুই পিঠে প্রিন্ট, রঙিন, Legal বা A3 ড্রাইভারে সমর্থিত থাকতে হবে।</li>
            </ul>
          </div>
          <div className="bg-white border border-[#111318]/15 rounded-2xl p-6 space-y-3">
            <h2 className="text-[19px] font-bold text-[#111318] m-0">যেগুলোতে চলবে না</h2>
            <ul className="space-y-2 text-[14px] text-[#111318]/75 list-disc pl-5 m-0">
              <li>শুধু এনালগ ফটোকপি মেশিন (কম্পিউটারে যুক্ত করা যায় না)।</li>
              <li>রসিদ (POS) বা লেবেল প্রিন্টার।</li>
              <li>Fax বা Microsoft Print to PDF-এর মতো ভার্চুয়াল প্রিন্টার।</li>
            </ul>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenGuide}
          className="px-6 py-3 text-[15px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-lg cursor-pointer"
        >
          ইনস্টল গাইড দেখুন
        </button>
      </div>
    </div>
  );
}
