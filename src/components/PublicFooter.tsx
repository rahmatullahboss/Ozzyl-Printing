import { useEffect, useState } from 'react';
import { api } from '../utils/api.ts';
import { OzzylLogo } from './OzzylLogo.tsx';
import type { PublicRoute } from './PublicHeader.tsx';

interface PublicFooterProps {
  onNavigate: (route: PublicRoute, sectionId?: string) => void;
}

export function PublicFooter({ onNavigate }: PublicFooterProps) {
  const [supportWhatsapp, setSupportWhatsapp] = useState('8801739416661');

  useEffect(() => {
    api
      .getPublicConfig()
      .then((res) => {
        if (res.supportWhatsapp) setSupportWhatsapp(res.supportWhatsapp);
      })
      .catch(() => {});
  }, []);

  const cleanWa = supportWhatsapp.replace(/[^0-9]/g, '') || '8801739416661';
  const displayWa = cleanWa.replace(/^88/, '');
  return (
    <footer className="bg-[#0f1f1b] text-white border-t border-white/10">
      <div className="max-w-6xl mx-auto px-5 py-12 space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <OzzylLogo size="sm" tone="light" onClick={() => onNavigate('home')} />
          <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px] font-medium text-white/75">
            <button type="button" onClick={() => onNavigate('home', 'how-it-works')} className="hover:text-white cursor-pointer whitespace-nowrap">
              কীভাবে চলে
            </button>
            <button type="button" onClick={() => onNavigate('home', 'features')} className="hover:text-white cursor-pointer whitespace-nowrap">
              সুবিধা
            </button>
            <button type="button" onClick={() => onNavigate('home', 'download')} className="hover:text-white cursor-pointer whitespace-nowrap">
              ডাউনলোড
            </button>
            <button type="button" onClick={() => onNavigate('home', 'pricing')} className="hover:text-white cursor-pointer whitespace-nowrap">
              মূল্য
            </button>
            <button type="button" onClick={() => onNavigate('home', 'faq')} className="hover:text-white cursor-pointer whitespace-nowrap">
              প্রশ্নোত্তর
            </button>
            <button type="button" onClick={() => onNavigate('guide')} className="hover:text-white cursor-pointer whitespace-nowrap">
              ইনস্টল গাইড
            </button>
          </nav>
        </div>

        <div className="pt-6 border-t border-white/12 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-[13px] text-white/60">
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button type="button" onClick={() => onNavigate('printers')} className="hover:text-white cursor-pointer whitespace-nowrap">
              সমর্থিত প্রিন্টার
            </button>
            <button type="button" onClick={() => onNavigate('terms')} className="hover:text-white cursor-pointer whitespace-nowrap">
              শর্তাবলি
            </button>
            <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-white cursor-pointer whitespace-nowrap">
              গোপনীয়তা নীতি
            </button>
            <a
              href={`https://wa.me/${cleanWa}?text=%E0%A6%86%E0%A6%B8%E0%A6%B8%E0%A6%BE%E0%A6%B2%E0%A6%BE%E0%A6%AE%E0%A7%81%20%E0%A6%86%E0%A6%B2%E0%A6%BE%E0%A6%87%E0%A6%95%E0%A7%81%E0%A6%AE%2C%20Ozzyl%20Printing%20%E0%A6%B8%E0%A6%AE%E0%A7%8D%E0%A6%AA%E0%A6%B0%E0%A7%8D%E0%A6%95%E0%A7%87%20%E0%A6%B8%E0%A6%BE%E0%A6%B9%E0%A6%BE%E0%A6%AF%E0%A7%8D%E0%A6%AF%20%E0%A6%B2%E0%A6%BE%E0%A6%97%E0%A6%AC%E0%A7%87%E0%A5%A4`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#6ee7b7] hover:text-white font-semibold whitespace-nowrap"
            >
              WhatsApp সাপোর্ট ({displayWa})
            </a>
          </nav>
          <p className="m-0">© ওজিল প্রিন্টিং (Ozzyl Printing) · ওজিলের একটি সেবা</p>
        </div>
      </div>
    </footer>
  );
}
