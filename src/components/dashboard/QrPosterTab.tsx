import { useState } from 'react';
import { Check, Copy, ExternalLink, Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { Shop } from '../../shared/types.ts';
import { MudronLogo } from '../MudronLogo.tsx';

interface QrPosterTabProps {
  shop: Shop;
  onOpenCustomerPortal: () => void;
}

export function QrPosterTab({ shop, onOpenCustomerPortal }: QrPosterTabProps) {
  const [copied, setCopied] = useState(false);
  const shopUrl = `${window.location.origin}/?view=customer&shop=${shop.slug}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shopUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      {/* Left: Printable Counter Poster */}
      <div className="lg:col-span-6 flex justify-center">
        <div className="print-only-poster w-full max-w-sm bg-white border-2 border-[#111318] rounded-2xl p-8 text-center offset-shadow-ink space-y-5">
          <div className="flex justify-center">
            <MudronLogo size="sm" />
          </div>
          <div>
            <h3 className="text-[24px] font-bold text-[#111318] m-0">{shop.name}</h3>
            <p className="text-[13px] text-[#111318]/65 m-0 mt-1">{shop.address}</p>
          </div>
          <div className="p-4 bg-white border-2 border-[#111318] rounded-xl inline-block">
            <QRCodeSVG value={shopUrl} size={200} level="H" includeMargin={false} />
          </div>
          <div className="bg-[#ffe01b] border border-[#111318] rounded-lg px-4 py-2.5 font-bold text-[#111318] text-[16px]">
            স্ক্যান করে PDF পাঠান ও প্রিন্ট নিন
          </div>
          <p className="text-[13px] text-[#111318]/70 m-0 leading-relaxed">
            ১. QR স্ক্যান করুন · ২. ফাইল আপলোড করুন · ৩. বিকাশ বা ক্যাশে পেমেন্ট করুন · ৪. টোকেন দেখিয়ে কাগজ নিন
          </p>
          <p className="text-[12px] text-[#111318]/50 font-mono m-0 pt-2 border-t border-dashed border-[#111318]/20">
            প্রিন্ট শেষে ফাইল স্বয়ংক্রিয়ভাবে মুছে যায়
          </p>
        </div>
      </div>

      {/* Right: Controls */}
      <div className="lg:col-span-6 space-y-5 no-print">
        <div className="bg-white border border-[#111318]/12 rounded-xl p-6 space-y-4">
          <h2 className="text-[20px] font-bold text-[#111318] m-0">আপনার দোকানের অর্ডার লিংক</h2>
          <p className="text-[14px] text-[#111318]/70 m-0">
            এই লিংকটি WhatsApp, Facebook বা দোকানের QR পোস্টারে ব্যবহার করুন। গ্রাহক সরাসরি ফাইল পাঠাতে পারবে।
          </p>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={shopUrl}
              aria-label="দোকানের QR অর্ডার লিংক"
              className="flex-1 px-3.5 py-2.5 text-[13px] font-mono bg-[#fafaf8] border border-[#111318]/15 rounded-md text-[#111318]"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-[14px] font-semibold bg-[#111318] text-white rounded-md cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-4 h-4 text-[#ffe01b]" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'কপি হয়েছে' : 'কপি'}</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-[14px] font-semibold text-white bg-[#1a56db] hover:bg-[#1342ab] rounded-md cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>পোস্টার প্রিন্ট করুন</span>
            </button>
            <button
              type="button"
              onClick={onOpenCustomerPortal}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-[14px] font-semibold text-[#111318] bg-white border border-[#111318]/20 hover:bg-[#f3f4f6] rounded-md cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              <span>গ্রাহক ভিউ খুলুন</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
