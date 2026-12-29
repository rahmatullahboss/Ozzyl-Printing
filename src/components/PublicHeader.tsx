import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { OzzylLogo } from './OzzylLogo.tsx';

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
    { label: 'কীভাবে চলে', route: 'home', sectionId: 'how-it-works' },
    { label: 'সুবিধা', route: 'home', sectionId: 'features' },
    { label: 'ডাউনলোড', route: 'home', sectionId: 'download' },
    { label: 'মূল্য', route: 'home', sectionId: 'pricing' },
    { label: 'গাইড', route: 'guide' },
  ];

  const handleLink = (route: PublicRoute, sectionId?: string) => {
    setMobileOpen(false);
    onNavigate(route, sectionId);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#f6f8f7]/95 backdrop-blur-sm border-b border-[#0f1f1b]/10">
      <div className="max-w-6xl mx-auto px-5 h-[68px] flex items-center justify-between gap-8">
        {/* Zone 1: Single wordmark */}
        <OzzylLogo onClick={() => handleLink('home')} />

        {/* Zone 2: 5 concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="প্রধান মেনু">
          {navItems.map((item) => {
            const isActive = item.route === 'guide' && currentRoute === 'guide';
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleLink(item.route, item.sectionId)}
                className={`text-[15px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#0d7a5f] ${
                  isActive ? 'text-[#0d7a5f] underline underline-offset-8 decoration-2' : 'text-[#4b5b56]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="hidden md:flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenLogin}
            className="px-4 py-2 text-[14px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            ড্যাশবোর্ড / লগইন
          </button>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden p-2 rounded-lg text-[#0f1f1b] hover:bg-[#0f1f1b]/5 cursor-pointer"
          aria-label={mobileOpen ? 'মেনু বন্ধ করুন' : 'মেনু খুলুন'}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#0f1f1b]/10 bg-white px-5 py-4 space-y-2">
          {navItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => handleLink(item.route, item.sectionId)}
              className="block w-full text-left py-2.5 text-[16px] font-medium text-[#0f1f1b] border-b border-[#0f1f1b]/6 cursor-pointer"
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
              className="w-full py-2.5 px-4 text-[15px] font-semibold text-[#0f1f1b] bg-[#f6f8f7] border border-[#0f1f1b]/15 rounded-lg cursor-pointer"
            >
              লাইভ QR অর্ডার ডেমো
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenLogin();
              }}
              className="w-full py-2.5 px-4 text-[15px] font-semibold text-white bg-[#0d7a5f] rounded-lg cursor-pointer"
            >
              ড্যাশবোর্ড / লগইন
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
