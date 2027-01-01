import { useEffect, useState } from 'react';
import type { Shop } from './shared/types.ts';
import { api } from './utils/api.ts';
import { AdminPanel } from './components/AdminPanel.tsx';
import { CustomerPortal } from './components/CustomerPortal.tsx';
import { GuidePage } from './components/GuidePage.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { LegalPage } from './components/LegalPage.tsx';
import { LoginModal } from './components/LoginModal.tsx';
import { PrintersPage } from './components/PrintersPage.tsx';
import { PublicFooter } from './components/PublicFooter.tsx';
import { PublicHeader, type PublicRoute } from './components/PublicHeader.tsx';
import { ShopDashboard } from './components/ShopDashboard.tsx';

type AppView = 'public' | 'dashboard' | 'customer' | 'admin';

const DEMO_SLUG = 'demo-print';

export default function App() {
  const [view, setView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('view');
    const cleanPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    if (v === 'admin' || cleanPath === '/admin') return 'admin';
    return 'public';
  });
  const [publicRoute, setPublicRoute] = useState<PublicRoute>('home');
  const [loginOpen, setLoginOpen] = useState(false);
  const [activeShop, setActiveShop] = useState<Shop | null>(null);
  const [customerSlug, setCustomerSlug] = useState(DEMO_SLUG);
  const [customerOrderId, setCustomerOrderId] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('view');
    const autostart = params.get('autostart');
    const shopParam = params.get('shop') || DEMO_SLUG;
    const orderParam = params.get('order');

    const cleanPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    if (v === 'admin' || cleanPath === '/admin') {
      setView('admin');
      return;
    }

    if (v === 'customer') {
      setCustomerSlug(shopParam);
      setCustomerOrderId(orderParam);
      setView('customer');
      return;
    }
    if (v === 'dashboard' || autostart === '1') {
      const explicitSlug = params.get('shop');
      const query = explicitSlug
        ? { slug: explicitSlug }
        : autostart === '1'
          ? { slug: DEMO_SLUG }
          : undefined;
      api
        .getShop(query)
        .then((res) => {
          setActiveShop(res.shop);
          setView('dashboard');
        })
        .catch(() => {
          setView('public');
          if (v === 'dashboard') {
            setLoginOpen(true);
          }
        });
      return;
    }
    if (v === 'guide' || v === 'printers' || v === 'terms' || v === 'privacy') {
      setPublicRoute(v);
      setView('public');
    }
  }, []);

  const syncUrl = (search: string) => {
    const nextUrl = search ? `${window.location.pathname}?${search}` : window.location.pathname;
    window.history.replaceState({}, '', nextUrl);
  };

  const handlePublicNavigate = (route: PublicRoute, sectionId?: string) => {
    setView('public');
    setPublicRoute(route);
    syncUrl(route === 'home' ? '' : `view=${route}`);
    if (route === 'home' && sectionId) {
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenCustomerPortal = (slug = DEMO_SLUG, orderId?: string) => {
    setCustomerSlug(slug);
    setCustomerOrderId(orderId ?? null);
    setView('customer');
    syncUrl(orderId ? `view=customer&shop=${slug}&order=${orderId}` : `view=customer&shop=${slug}`);
    window.scrollTo({ top: 0 });
  };

  const handleOpenDashboard = () => {
    if (activeShop) {
      setView('dashboard');
      syncUrl(`view=dashboard&shop=${activeShop.slug}`);
      return;
    }
    setLoginOpen(true);
  };

  if (view === 'admin') {
    return (
      <AdminPanel
        onBackHome={() => {
          window.history.replaceState({}, '', '/');
          handlePublicNavigate('home');
        }}
      />
    );
  }

  if (view === 'customer') {
    return (
      <CustomerPortal
        shopSlug={customerSlug}
        initialOrderId={customerOrderId}
        onBackHome={() => handlePublicNavigate('home')}
        onOpenDashboard={handleOpenDashboard}
        onSelectShop={(slug, orderId) => handleOpenCustomerPortal(slug, orderId)}
      />
    );
  }

  if (view === 'dashboard' && activeShop) {
    return (
      <ShopDashboard
        initialShop={activeShop}
        onExitToHome={() => handlePublicNavigate('home')}
        onOpenCustomerPortal={handleOpenCustomerPortal}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#fafaf8]">
      <PublicHeader
        currentRoute={publicRoute}
        onNavigate={handlePublicNavigate}
        onOpenLogin={() => setLoginOpen(true)}
        onOpenCustomerDemo={() => handleOpenCustomerPortal(activeShop?.slug ?? DEMO_SLUG)}
      />

      <main className="flex-1">
        {publicRoute === 'home' && (
          <LandingPage
            demoSlug={activeShop?.slug ?? DEMO_SLUG}
            onStartTrial={() => setLoginOpen(true)}
            onOpenCustomerDemo={() => handleOpenCustomerPortal(activeShop?.slug ?? DEMO_SLUG)}
            onOpenSavedShop={(slug) => handleOpenCustomerPortal(slug)}
            onNavigate={handlePublicNavigate}
          />
        )}
        {publicRoute === 'guide' && (
          <GuidePage
            onOpenDashboard={handleOpenDashboard}
            onOpenPrinters={() => handlePublicNavigate('printers')}
          />
        )}
        {publicRoute === 'printers' && (
          <PrintersPage onOpenGuide={() => handlePublicNavigate('guide')} />
        )}
        {(publicRoute === 'terms' || publicRoute === 'privacy') && (
          <LegalPage mode={publicRoute} />
        )}
      </main>

      <PublicFooter onNavigate={handlePublicNavigate} />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onAuthenticated={(shop) => {
          setActiveShop(shop);
          setLoginOpen(false);
          setView('dashboard');
          syncUrl(`view=dashboard&shop=${shop.slug}`);
        }}
      />
    </div>
  );
}
