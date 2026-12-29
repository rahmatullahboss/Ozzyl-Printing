import { MudronLogo } from './MudronLogo.tsx';
import type { PublicRoute } from './PublicHeader.tsx';

interface PublicFooterProps {
  onNavigate: (route: PublicRoute, sectionId?: string) => void;
}

export function PublicFooter({ onNavigate }: PublicFooterProps) {
  return (
    <footer className="bg-white border-t border-[#111318]/10">
      <div className="max-w-6xl mx-auto px-5 py-10 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <MudronLogo size="sm" onClick={() => onNavigate('home')} />
          <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px] font-medium text-[#111318]/75">
            <button type="button" onClick={() => onNavigate('home', 'how-it-works')} className="hover:text-[#1a56db] cursor-pointer whitespace-nowrap">
              কীভাবে কাজ করে
            </button>
            <button type="button" onClick={() => onNavigate('home', 'features')} className="hover:text-[#1a56db] cursor-pointer whitespace-nowrap">
              সুবিধা
            </button>
            <button type="button" onClick={() => onNavigate('home', 'download')} className="hover:text-[#1a56db] cursor-pointer whitespace-nowrap">
              ডাউনলোড
            </button>
            <button type="button" onClick={() => onNavigate('home', 'pricing')} className="hover:text-[#1a56db] cursor-pointer whitespace-nowrap">
              মূল্য
            </button>
            <button type="button" onClick={() => onNavigate('home', 'faq')} className="hover:text-[#1a56db] cursor-pointer whitespace-nowrap">
              প্রশ্নোত্তর
            </button>
            <button type="button" onClick={() => onNavigate('guide')} className="hover:text-[#1a56db] cursor-pointer whitespace-nowrap">
              ইনস্টল গাইড
            </button>
          </nav>
        </div>

        <div className="pt-6 border-t border-[#111318]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-[13px] text-[#111318]/65">
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button type="button" onClick={() => onNavigate('printers')} className="hover:text-[#111318] cursor-pointer whitespace-nowrap">
              প্রিন্টার তালিকা
            </button>
            <button type="button" onClick={() => onNavigate('terms')} className="hover:text-[#111318] cursor-pointer whitespace-nowrap">
              শর্তাবলি
            </button>
            <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-[#111318] cursor-pointer whitespace-nowrap">
              গোপনীয়তা নীতি
            </button>
          </nav>
          <p className="m-0">© মুদ্রণ (Mudron) · প্রিন্ট ও ফটোকপি দোকানের অটোমেশন</p>
        </div>
      </div>
    </footer>
  );
}
