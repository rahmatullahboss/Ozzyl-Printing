import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { MudronLogo } from './MudronLogo.tsx';

export type PublicRoute = 'home' | 'guide' | 'printers' | 'terms' | 'privacy';

interface PublicHeaderProps {
  currentRoute: PublicRoute;
  onNavigate: (route: PublicRoute, sectionId?: string) => void;
  onOpenLogin: () => void;
  onOpenCustomerDemo: () => void;
}

export function PublicHeader({
  currentRoute,
  onNavigate,
  onOpenLogin,
  onOpenCustomerDemo,
}: PublicHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ label: string; route: PublicRoute; sectionId?: string }> = [
    { label: 'কীভাবে কাজ করে', route: 'home', sectionId: 'how-it-works' },
    { label: 'সুবিধা', route: 'home', sectionId: 'features' },
    { label: 'ডাউনলোড', route: 'home', sectionId: 'download' },
    { label: 'মূল্য', route: 'home', sectionId: 'pricing' },
    { label: 'প্রশ্নোত্তর', route: 'home', sectionId: 'faq' },
    { label: 'ইনস্টল গাইড', route: 'guide' },
  ];

  const handleLink = (route: PublicRoute, sectionId?: string) => {
    setMobileOpen(false);
    onNavigate(route, sectionId);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#fafaf8]/95 backdrop-blur-sm border-b border-[#111318]/10">
      <div className="max-w-6xl mx-auto px-5 h-[68px] flex items-center justify-between gap-8">
        <MudronLogo onClick={() => handleLink('home')} />

        <nav className="hidden md:flex items-center gap-6" aria-label="প্রধান মেনু">
          {navItems.map((item) => {
            const isActive = item.route === 'guide' && currentRoute === 'guide';
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleLink(item.route, item.sectionId)}
                className={`text-[15px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#1a56db] ${
                  isActive ? 'text-[#1a56db] underline underline-offset-8 decoration-2' : 'text-[#111318]/80'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenCustomerDemo}
            className="px-3 py-2 text-[14px] font-medium text-[#111318]/80 hover:text-[#1a56db] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            QR অর্ডার ডেমো
          </button>
          <button
            type="button"
            onClick={onOpenLogin}
            className="px-4 py-2 text-[14px] font-semibold text-white bg-[#1a56db] hover:bg-[#1342ab] rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-all active:translate-y-0.5 offset-shadow-ink-sm"
          >
            ড্যাশবোর্ড / লগইন
          </button>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden p-2 rounded-md text-[#111318] hover:bg-[#111318]/5 cursor-pointer"
          aria-label={mobileOpen ? 'মেনু বন্ধ করুন' : 'মেনু খুলুন'}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#111318]/10 bg-[#fafaf8] px-5 py-4 space-y-2">
          {navItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => handleLink(item.route, item.sectionId)}
              className="block w-full text-left py-2.5 text-[16px] font-medium text-[#111318] border-b border-[#111318]/5 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
          <div className="pt-3 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenCustomerDemo();
              }}
              className="w-full py-2.5 px-4 text-[15px] font-semibold text-[#111318] bg-white border border-[#111318]/20 rounded-md cursor-pointer"
            >
              QR অর্ডার ডেমো দেখুন
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenLogin();
              }}
              className="w-full py-2.5 px-4 text-[15px] font-semibold text-white bg-[#1a56db] rounded-md cursor-pointer"
            >
              ড্যাশবোর্ড / লগইন
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
