import { useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../utils/api.ts';
import type { DashboardSummary, Shop } from '../shared/types.ts';
import { OzzylLogo } from './OzzylLogo.tsx';

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (shop: Shop, summary: DashboardSummary) => void;
}

export function LoginModal({ open, onClose, onAuthenticated }: LoginModalProps) {
  const [mode, setMode] = useState<'login' | 'setup' | 'forgot'>('login');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotResult, setForgotResult] = useState<{ message: string; whatsapp: string } | null>(null);
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleDemoLogin = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await api.login({});
      onAuthenticated(res.shop, res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লগইন করা যায়নি।');
    } finally {
      setLoading(false);
    }
  };

  const handleCredentialLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.login({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      onAuthenticated(res.shop, res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ইমেইল বা পাসওয়ার্ড সঠিক নয়।');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setForgotResult(null);
    setLoading(true);
    try {
      const res = await api.forgotPassword(forgotIdentifier.trim());
      setForgotResult({
        message: res.message,
        whatsapp: res.supportWhatsapp || '8801739416661',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'অনুরোধ পাঠানো যায়নি।');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.login({
        createNewShop: true,
        shopName,
        name: ownerName,
        email: email.trim() || undefined,
        password: password || undefined,
        phone,
        address,
      });
      onAuthenticated(res.shop, res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'দোকান তৈরি করা যায়নি।');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-dialog-title"
    >
      <div className="relative w-full max-w-md max-h-[92vh] overflow-y-auto bg-white border border-[#0f1f1b]/15 rounded-2xl p-7 shadow-xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-md text-[#4b5b56] hover:text-[#0f1f1b] hover:bg-[#0f1f1b]/5 cursor-pointer"
          aria-label="বন্ধ করুন"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mb-5">
          <OzzylLogo size="sm" />
        </div>

        <h2 id="login-dialog-title" className="text-[22px] font-bold text-[#0f1f1b] m-0">
          {mode === 'login'
            ? 'দোকান মালিক লগইন'
            : mode === 'forgot'
              ? 'পাসওয়ার্ড রিসেট করুন'
              : 'নতুন দোকান সেটআপ করুন'}
        </h2>
        <p className="text-[14px] text-[#4b5b56] mt-1 mb-5">
          {mode === 'login'
            ? 'ইমেইল/মোবাইল ও পাসওয়ার্ড দিয়ে লগইন করুন অথবা এক ক্লিকে ডেমো দেখুন।'
            : mode === 'forgot'
              ? 'আপনার দোকানের ইমেইল বা মোবাইল নম্বর দিন — দ্রুত যাচাই করে নতুন পাসওয়ার্ড সেট করে দেওয়া হবে।'
              : 'প্রথম ১৪ দিন সম্পূর্ণ ফ্রি — কোনো কার্ড বা অগ্রিম পেমেন্ট লাগবে না।'}
        </p>

        {mode !== 'forgot' && (
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#f0f4f2] rounded-lg mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`py-2 text-[14px] font-semibold rounded-md cursor-pointer transition-colors ${
              mode === 'login' ? 'bg-white text-[#0f1f1b] shadow-sm' : 'text-[#4b5b56]'
            }`}
          >
            লগইন
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('setup');
              setError('');
            }}
            className={`py-2 text-[14px] font-semibold rounded-md cursor-pointer transition-colors ${
              mode === 'setup' ? 'bg-white text-[#0f1f1b] shadow-sm' : 'text-[#4b5b56]'
            }`}
          >
            নতুন দোকান
          </button>
        </div>
        )}

        {error && (
          <div role="alert" className="mb-4 p-3 rounded-lg bg-[#fef2f2] border border-[#dc2626]/30 text-[13px] font-medium text-[#b91c1c]">
            {error}
          </div>
        )}

        {mode === 'login' ? (
          <div className="space-y-4">
            <form onSubmit={handleCredentialLogin} className="space-y-3">
              <div>
                <label htmlFor="login-email" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                  ইমেইল বা মোবাইল নম্বর
                </label>
                <input
                  id="login-email"
                  type="text"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="shop@example.com বা 017XXXXXXXX"
                  className="w-full px-3.5 py-2.5 text-[14px] border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="login-password" className="block text-[13px] font-semibold text-[#0f1f1b]">
                    পাসওয়ার্ড
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setForgotIdentifier(loginEmail);
                      setForgotResult(null);
                      setError('');
                    }}
                    className="text-[12px] font-semibold text-[#0d7a5f] hover:underline cursor-pointer"
                  >
                    পাসওয়ার্ড ভুলে গেছেন?
                  </button>
                </div>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full px-3.5 py-2.5 text-[14px] border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-[15px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] disabled:opacity-60 rounded-lg cursor-pointer transition-colors"
              >
                {loading ? 'যাচাই হচ্ছে...' : 'লগইন করুন'}
              </button>
            </form>

            <div className="relative py-1 flex items-center">
              <div className="flex-1 border-t border-[#0f1f1b]/12" />
              <span className="px-3 text-[12px] text-[#4b5b56]">অথবা</span>
              <div className="flex-1 border-t border-[#0f1f1b]/12" />
            </div>

            <div className="p-3.5 rounded-xl bg-[#f6f8f7] border border-[#0f1f1b]/12 text-[13px] flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[#0f1f1b]">নিউ প্রিন্ট কর্নার (ডেমো)</div>
                <div className="text-[#4b5b56]">এক ক্লিকে ড্যাশবোর্ড ঘুরে দেখুন</div>
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={handleDemoLogin}
                className="shrink-0 px-3.5 py-2 text-[13px] font-semibold text-[#0f1f1b] bg-[#6ee7b7] hover:bg-[#34d399] disabled:opacity-60 rounded-md cursor-pointer transition-colors"
              >
                ডেমো ঢুকুন
              </button>
            </div>
          </div>
        ) : mode === 'forgot' ? (
          <div className="space-y-4">
            {forgotResult ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-lg bg-[#ecf7f3] border border-[#0d7a5f]/30 text-[13px] text-[#0f1f1b] leading-relaxed">
                  {forgotResult.message}
                </div>
                <a
                  href={`https://wa.me/${forgotResult.whatsapp.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`আসসালামু আলাইকুম, Ozzyl Printing পাসওয়ার্ড রিসেট করতে চাই। আমার ইমেইল/মোবাইল: ${forgotIdentifier}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center py-2.5 px-4 text-[14px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-lg transition-colors"
                >
                  WhatsApp সাপোর্টে মেসেজ দিন ({forgotResult.whatsapp.replace(/^88/, '')})
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setForgotResult(null);
                  }}
                  className="w-full py-2 text-[13px] font-semibold text-[#4b5b56] hover:text-[#0f1f1b] cursor-pointer"
                >
                  ← লগইন পেজে ফিরুন
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-3">
                <div>
                  <label htmlFor="forgot-identifier" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                    নিবন্ধিত ইমেইল বা মোবাইল নম্বর
                  </label>
                  <input
                    id="forgot-identifier"
                    type="text"
                    required
                    value={forgotIdentifier}
                    onChange={(e) => setForgotIdentifier(e.target.value)}
                    placeholder="shop@example.com বা 017XXXXXXXX"
                    className="w-full px-3.5 py-2.5 text-[14px] border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 text-[15px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] disabled:opacity-60 rounded-lg cursor-pointer transition-colors"
                >
                  {loading ? 'পাঠানো হচ্ছে...' : 'রিসেট অনুরোধ পাঠান'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className="w-full py-2 text-[13px] font-semibold text-[#4b5b56] hover:text-[#0f1f1b] cursor-pointer"
                >
                  ← লগইনে ফিরে যান
                </button>
              </form>
            )}
          </div>
        ) : (
          <form onSubmit={handleCreateShop} className="space-y-3">
            <div>
              <label htmlFor="setup-shop-name" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                দোকানের নাম
              </label>
              <input
                id="setup-shop-name"
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="যেমন: মদিনা প্রিন্ট অ্যান্ড ফটোকপি"
                className="w-full px-3.5 py-2 text-[14px] border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
              />
            </div>
            <div>
              <label htmlFor="setup-owner-name" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                মালিকের নাম
              </label>
              <input
                id="setup-owner-name"
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="যেমন: কামরুল হাসান"
                className="w-full px-3.5 py-2 text-[14px] border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="setup-phone" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                  মোবাইল নম্বর
                </label>
                <input
                  id="setup-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full px-3.5 py-2 text-[14px] font-mono border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                />
              </div>
              <div>
                <label htmlFor="setup-email" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                  ইমেইল (লগইনের জন্য)
                </label>
                <input
                  id="setup-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@shop.com"
                  className="w-full px-3.5 py-2 text-[14px] border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="setup-password" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)
              </label>
              <input
                id="setup-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="নিরাপদ পাসওয়ার্ড লিখুন"
                className="w-full px-3.5 py-2 text-[14px] border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
              />
            </div>
            <div>
              <label htmlFor="setup-address" className="block text-[13px] font-semibold text-[#0f1f1b] mb-1">
                দোকানের ঠিকানা
              </label>
              <input
                id="setup-address"
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="যেমন: মিরপুর ১০ গোল চত্বর, ঢাকা"
                className="w-full px-3.5 py-2 text-[14px] border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-[15px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] disabled:opacity-60 rounded-lg cursor-pointer transition-colors mt-1"
            >
              {loading ? 'তৈরি হচ্ছে...' : '১৪ দিন ফ্রি ট্রায়াল শুরু করুন'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
