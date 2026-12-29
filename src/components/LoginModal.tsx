import { useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../utils/api.ts';
import type { DashboardSummary, Shop } from '../shared/types.ts';
import { MudronLogo } from './MudronLogo.tsx';

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (shop: Shop, summary: DashboardSummary) => void;
}

export function LoginModal({ open, onClose, onAuthenticated }: LoginModalProps) {
  const [mode, setMode] = useState<'login' | 'setup'>('login');
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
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

  const handleCreateShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.login({
        createNewShop: true,
        shopName,
        name: ownerName,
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
      <div className="relative w-full max-w-md bg-white border-2 border-[#111318] rounded-2xl p-7 offset-shadow-ink">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-md text-[#111318]/60 hover:text-[#111318] hover:bg-[#111318]/5 cursor-pointer"
          aria-label="বন্ধ করুন"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mb-6">
          <MudronLogo size="sm" />
        </div>

        <h2 id="login-dialog-title" className="text-[22px] font-bold text-[#111318] m-0">
          {mode === 'login' ? 'দোকান মালিক লগইন' : 'নতুন দোকান সেটআপ করুন'}
        </h2>
        <p className="text-[14px] text-[#111318]/65 mt-1 mb-5">
          {mode === 'login'
            ? 'এক ক্লিকে ডেমো দোকানে ঢুকুন অথবা আপনার নিজের নতুন দোকান তৈরি করুন।'
            : 'প্রথম ১৪ দিন সম্পূর্ণ ফ্রি — কোনো কার্ড বা অগ্রিম পেমেন্ট লাগবে না।'}
        </p>

        <div className="grid grid-cols-2 gap-1 p-1 bg-[#f3f4f6] rounded-lg mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`py-2 text-[14px] font-semibold rounded-md cursor-pointer transition-colors ${
              mode === 'login' ? 'bg-white text-[#111318] shadow-sm' : 'text-[#111318]/65'
            }`}
          >
            ডেমো লগইন
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('setup');
              setError('');
            }}
            className={`py-2 text-[14px] font-semibold rounded-md cursor-pointer transition-colors ${
              mode === 'setup' ? 'bg-white text-[#111318] shadow-sm' : 'text-[#111318]/65'
            }`}
          >
            নতুন দোকান
          </button>
        </div>

        {error && (
          <div role="alert" className="mb-4 p-3 rounded-lg bg-[#fef2f2] border border-[#dc2626]/30 text-[13px] font-medium text-[#b91c1c]">
            {error}
          </div>
        )}

        {mode === 'login' ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#fafaf8] border border-[#111318]/12 text-[14px] space-y-1">
              <div className="font-bold text-[#111318]">নিউ প্রিন্ট কর্নার (ডেমো)</div>
              <div className="text-[#111318]/65">দোকান ১৪, নীলক্ষেত বই মার্কেট, ঢাকা</div>
              <div className="text-[#111318]/65 font-mono text-[12px]">Canon iR 2520 · Epson L3250</div>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={handleDemoLogin}
              className="w-full py-3 px-4 text-[15px] font-semibold text-white bg-[#1a56db] hover:bg-[#1342ab] disabled:opacity-60 rounded-md cursor-pointer transition-colors"
            >
              {loading ? 'লগইন হচ্ছে...' : 'ড্যাশবোর্ডে প্রবেশ করুন'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleCreateShop} className="space-y-3.5">
            <div>
              <label htmlFor="setup-shop-name" className="block text-[13px] font-semibold text-[#111318] mb-1">
                দোকানের নাম
              </label>
              <input
                id="setup-shop-name"
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="যেমন: মদিনা প্রিন্ট অ্যান্ড ফটোকপি"
                className="w-full px-3.5 py-2.5 text-[14px] border border-[#111318]/20 rounded-md focus:outline-none focus:border-[#1a56db]"
              />
            </div>
            <div>
              <label htmlFor="setup-owner-name" className="block text-[13px] font-semibold text-[#111318] mb-1">
                মালিকের নাম
              </label>
              <input
                id="setup-owner-name"
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="যেমন: কামরুল হাসান"
                className="w-full px-3.5 py-2.5 text-[14px] border border-[#111318]/20 rounded-md focus:outline-none focus:border-[#1a56db]"
              />
            </div>
            <div>
              <label htmlFor="setup-phone" className="block text-[13px] font-semibold text-[#111318] mb-1">
                মোবাইল নম্বর
              </label>
              <input
                id="setup-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="w-full px-3.5 py-2.5 text-[14px] font-mono border border-[#111318]/20 rounded-md focus:outline-none focus:border-[#1a56db]"
              />
            </div>
            <div>
              <label htmlFor="setup-address" className="block text-[13px] font-semibold text-[#111318] mb-1">
                দোকানের ঠিকানা
              </label>
              <input
                id="setup-address"
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="যেমন: মিরপুর ১০ গোল চত্বর, ঢাকা"
                className="w-full px-3.5 py-2.5 text-[14px] border border-[#111318]/20 rounded-md focus:outline-none focus:border-[#1a56db]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 text-[15px] font-semibold text-white bg-[#1a56db] hover:bg-[#1342ab] disabled:opacity-60 rounded-md cursor-pointer transition-colors mt-1"
            >
              {loading ? 'তৈরি হচ্ছে...' : '১৪ দিন ফ্রি ট্রায়াল শুরু করুন'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
