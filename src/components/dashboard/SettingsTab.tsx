import { useState } from 'react';
import { CheckCircle2, Lock, Save, Trash2 } from 'lucide-react';
import { getEnabledPaperSizes, getPaperSizeMultiplier } from '../../shared/mudronCore.ts';
import { ALL_PAPER_SIZES, PAPER_SIZE_META } from '../../shared/types.ts';
import type { PaperSize, Shop, ShopSettingsPatch } from '../../shared/types.ts';

interface SettingsTabProps {
  shop: Shop;
  onSave: (patch: ShopSettingsPatch) => Promise<void>;
}

export function SettingsTab({ shop, onSave }: SettingsTabProps) {
  const [name, setName] = useState(shop.name);
  const [phone, setPhone] = useState(shop.phone);
  const [address, setAddress] = useState(shop.address);
  const [bkashEnabled, setBkashEnabled] = useState(shop.bkashEnabled);
  const [cashEnabled, setCashEnabled] = useState(shop.cashEnabled);
  const [bkashNumber, setBkashNumber] = useState(shop.bkashMerchantNumber);
  const [bkashSandbox, setBkashSandbox] = useState(shop.bkashSandbox !== false);
  const [bkashAppKey, setBkashAppKey] = useState('');
  const [bkashAppSecret, setBkashAppSecret] = useState('');
  const [bkashUsername, setBkashUsername] = useState('');
  const [bkashPassword, setBkashPassword] = useState('');
  const [pricing, setPricing] = useState(shop.pricing);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      const patch: ShopSettingsPatch = {
        name,
        phone,
        address,
        bkashEnabled,
        cashEnabled,
        bkashMerchantNumber: bkashNumber,
        bkashSandbox,
        pricing,
      };
      if (bkashAppKey.trim()) patch.bkashAppKey = bkashAppKey.trim();
      if (bkashAppSecret.trim()) patch.bkashAppSecret = bkashAppSecret.trim();
      if (bkashUsername.trim()) patch.bkashUsername = bkashUsername.trim();
      if (bkashPassword.trim()) patch.bkashPassword = bkashPassword.trim();

      await onSave(patch);
      setBkashAppKey('');
      setBkashAppSecret('');
      setBkashUsername('');
      setBkashPassword('');
      setSavedMsg('দোকানের সেটিংস, মূল্য তালিকা ও বিকাশ কনফিগারেশন সফলভাবে সংরক্ষিত হয়েছে।');
    } catch {
      setSavedMsg('সংরক্ষণ করতে সমস্যা হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  const handleClearBkash = async () => {
    setSaving(true);
    setSavedMsg('');
    try {
      await onSave({ clearBkashCredentials: true });
      setBkashAppKey('');
      setBkashAppSecret('');
      setBkashUsername('');
      setBkashPassword('');
      setSavedMsg('এই দোকানের সেভ করা বিকাশ API কী মুছে ফেলা হয়েছে।');
    } catch {
      setSavedMsg('বিকাশ কী মুছতে সমস্যা হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-3xl space-y-6">
      {savedMsg && (
        <div className="p-3.5 rounded-lg bg-[#ecf7f3] border border-[#0d7a5f]/30 text-[14px] font-medium text-[#0f1f1b]">
          {savedMsg}
        </div>
      )}

      <section className="bg-white border border-[#0f1f1b]/12 rounded-xl p-6 space-y-4">
        <h2 className="text-[18px] font-bold text-[#0f1f1b] m-0">দোকানের তথ্য</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-name" className="block text-[13px] font-semibold text-[#4b5b56] mb-1">
              দোকানের নাম
            </label>
            <input
              id="set-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-[14px] border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
            />
          </div>
          <div>
            <label htmlFor="set-phone" className="block text-[13px] font-semibold text-[#4b5b56] mb-1">
              ফোন নম্বর
            </label>
            <input
              id="set-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3.5 py-2.5 text-[14px] font-mono border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
            />
          </div>
        </div>
        <div>
          <label htmlFor="set-address" className="block text-[13px] font-semibold text-[#4b5b56] mb-1">
            ঠিকানা
          </label>
          <input
            id="set-address"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3.5 py-2.5 text-[14px] border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
          />
        </div>
      </section>

      <section className="bg-white border border-[#0f1f1b]/12 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-[18px] font-bold text-[#0f1f1b] m-0">প্রিন্ট মূল্য তালিকা (টাকা)</h2>
          <p className="text-[13px] text-[#4b5b56] m-0 mt-1">
            A4-এর মূল রেট এবং অন্যান্য সব কাগজের সাইজের চালু/বন্ধ অবস্থা ও মূল্য গুণিতক এখান থেকে ঠিক করুন।
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { id: 'bw-single', label: 'সাদা-কালো (এক পিঠ A4)', key: 'bwA4Single' as const },
            { id: 'bw-duplex', label: 'সাদা-কালো (দুই পিঠ A4)', key: 'bwA4Duplex' as const },
            { id: 'color-single', label: 'রঙিন (এক পিঠ A4)', key: 'colorA4Single' as const },
            { id: 'color-duplex', label: 'রঙিন (দুই পিঠ A4)', key: 'colorA4Duplex' as const },
          ].map((field) => (
            <div key={field.id}>
              <label htmlFor={field.id} className="block text-[13px] font-semibold text-[#4b5b56] mb-1">
                {field.label}
              </label>
              <input
                id={field.id}
                type="number"
                step="0.5"
                min="0.5"
                value={pricing[field.key]}
                onChange={(e) =>
                  setPricing((prev) => ({
                    ...prev,
                    [field.key]: Number(e.target.value) || prev[field.key],
                  }))
                }
                className="w-full px-3.5 py-2.5 text-[14px] font-mono tabular-nums border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
              />
            </div>
          ))}
        </div>

        <div className="pt-4 border-t border-[#0f1f1b]/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-bold text-[#0f1f1b] m-0">সমর্থিত কাগজের সাইজ ও মূল্য গুণিতক</h3>
              <p className="text-[12px] text-[#4b5b56] m-0 mt-0.5">
                কাস্টমার যেসব সাইজ সিলেক্ট করতে পারবেন সেগুলো টিক দিন এবং প্রতিটি সাইজের গুণিতক (A4 = 1×) নির্ধারণ করুন।
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {ALL_PAPER_SIZES.map((size: PaperSize) => {
              const meta = PAPER_SIZE_META[size];
              const enabledList = getEnabledPaperSizes(pricing);
              const isEnabled = enabledList.includes(size);
              const mult = getPaperSizeMultiplier(size, pricing);

              const toggleSize = () => {
                setPricing((prev) => {
                  const current = getEnabledPaperSizes(prev);
                  let next: PaperSize[];
                  if (current.includes(size)) {
                    if (current.length <= 1) return prev;
                    next = current.filter((s) => s !== size);
                  } else {
                    next = ALL_PAPER_SIZES.filter((s) => current.includes(s) || s === size);
                  }
                  return { ...prev, enabledPaperSizes: next };
                });
              };

              const updateMult = (rawVal: string) => {
                const parsed = Number(rawVal);
                if (!Number.isFinite(parsed) || parsed <= 0) return;
                setPricing((prev) => ({
                  ...prev,
                  ...(size === 'Legal' ? { legalMultiplier: parsed } : {}),
                  ...(size === 'A3' ? { a3Multiplier: parsed } : {}),
                  paperMultipliers: {
                    ...(prev.paperMultipliers ?? {}),
                    [size]: parsed,
                  },
                }));
              };

              return (
                <div
                  key={size}
                  className={`p-3 rounded-lg border transition-colors ${
                    isEnabled
                      ? 'border-[#0d7a5f]/35 bg-[#f7fbf9]'
                      : 'border-[#0f1f1b]/12 bg-[#f9fafb] opacity-70'
                  }`}
                >
                  <label className="flex items-center justify-between gap-2 cursor-pointer mb-2">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isEnabled}
                        onChange={toggleSize}
                        className="w-4 h-4 accent-[#0d7a5f]"
                      />
                      <span className="font-bold text-[14px] text-[#0f1f1b]">{meta.label}</span>
                    </span>
                    <span className="text-[11px] text-[#4b5b56]">{meta.dimensions}</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[#4b5b56] shrink-0">গুণিতক:</span>
                    <input
                      type="number"
                      step="0.05"
                      min="0.25"
                      max="10"
                      disabled={!isEnabled}
                      value={mult}
                      onChange={(e) => updateMult(e.target.value)}
                      className="w-full px-2 py-1 text-[13px] font-mono tabular-nums bg-white border border-[#0f1f1b]/20 rounded focus:outline-none focus:border-[#0d7a5f] disabled:bg-transparent"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="bg-white border border-[#0f1f1b]/12 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[18px] font-bold text-[#0f1f1b] m-0">পেমেন্ট ও নিজস্ব বিকাশ মার্চেন্ট</h2>
            <p className="text-[13px] text-[#4b5b56] m-0 mt-1">
              প্রতিটি দোকানদার তার নিজের বিকাশ মার্চেন্ট অ্যাকাউন্ট এখানে আলাদাভাবে যুক্ত করতে পারবেন। টাকা সরাসরি আপনার অ্যাকাউন্টে যাবে।
            </p>
          </div>
          {shop.bkashAppKeyConfigured && (
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#0d7a5f] bg-[#ecf7f3] border border-[#0d7a5f]/25 px-3 py-1 rounded-full">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                API সংযুক্ত{shop.bkashAppKeyLast4 ? ` (••••${shop.bkashAppKeyLast4})` : ''}
              </span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-6">
          <label className="inline-flex items-center gap-2.5 text-[14px] font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={cashEnabled}
              onChange={(e) => setCashEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#0d7a5f]"
            />
            <span>ক্যাশ পেমেন্ট চালু</span>
          </label>
          <label className="inline-flex items-center gap-2.5 text-[14px] font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={bkashEnabled}
              onChange={(e) => setBkashEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#e11d74]"
            />
            <span>বিকাশ মার্চেন্ট চালু</span>
          </label>
        </div>

        {bkashEnabled && (
          <div className="space-y-4 pt-3 border-t border-[#0f1f1b]/10">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="bkash-merchant" className="block text-[13px] font-semibold text-[#4b5b56] mb-1">
                  বিকাশ মার্চেন্ট নম্বর
                </label>
                <input
                  id="bkash-merchant"
                  type="tel"
                  value={bkashNumber}
                  onChange={(e) => setBkashNumber(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full px-3.5 py-2.5 text-[14px] font-mono border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                />
              </div>
              <div>
                <label htmlFor="bkash-mode" className="block text-[13px] font-semibold text-[#4b5b56] mb-1">
                  বিকাশ মোড
                </label>
                <select
                  id="bkash-mode"
                  value={bkashSandbox ? 'sandbox' : 'live'}
                  onChange={(e) => setBkashSandbox(e.target.value === 'sandbox')}
                  className="w-full px-3.5 py-2.5 text-[14px] border border-[#0f1f1b]/20 rounded-md bg-white focus:outline-none focus:border-[#0d7a5f]"
                >
                  <option value="sandbox">Sandbox (টেস্ট মোড)</option>
                  <option value="live">Live (আসল মার্চেন্ট পেমেন্ট)</option>
                </select>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#f6f8f7] border border-[#0f1f1b]/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] font-bold text-[#0f1f1b]">
                  <Lock className="w-4 h-4 text-[#0d7a5f]" />
                  <span>নিজস্ব bKash Tokenized Checkout API (ঐচ্ছিক)</span>
                </div>
                {shop.bkashAppKeyConfigured && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleClearBkash}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#b91c1c] hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>API কী মুছুন</span>
                  </button>
                )}
              </div>
              <p className="text-[12px] text-[#4b5b56] m-0">
                এই তথ্যগুলো আপনার দোকানের জন্য সার্ভারে আলাদা ও সুরক্ষিতভাবে সংরক্ষিত থাকে এবং সেভ করার পর আর স্ক্রিনে দেখানো হয় না। পরিবর্তন করতে না চাইলে ঘরগুলো খালি রাখুন।
              </p>

              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="bkash-app-key" className="block text-[12px] font-semibold text-[#4b5b56] mb-1">
                    App Key
                  </label>
                  <input
                    id="bkash-app-key"
                    type="password"
                    autoComplete="off"
                    value={bkashAppKey}
                    onChange={(e) => setBkashAppKey(e.target.value)}
                    placeholder={shop.bkashAppKeyConfigured ? 'সংরক্ষিত আছে (বদলাতে নতুন দিন)' : 'bKash App Key লিখুন'}
                    className="w-full px-3 py-2 text-[13px] font-mono bg-white border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                  />
                </div>
                <div>
                  <label htmlFor="bkash-app-secret" className="block text-[12px] font-semibold text-[#4b5b56] mb-1">
                    App Secret
                  </label>
                  <input
                    id="bkash-app-secret"
                    type="password"
                    autoComplete="off"
                    value={bkashAppSecret}
                    onChange={(e) => setBkashAppSecret(e.target.value)}
                    placeholder={shop.bkashAppKeyConfigured ? 'সংরক্ষিত আছে (বদলাতে নতুন দিন)' : 'bKash App Secret লিখুন'}
                    className="w-full px-3 py-2 text-[13px] font-mono bg-white border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                  />
                </div>
                <div>
                  <label htmlFor="bkash-username" className="block text-[12px] font-semibold text-[#4b5b56] mb-1">
                    API Username
                  </label>
                  <input
                    id="bkash-username"
                    type="text"
                    autoComplete="off"
                    value={bkashUsername}
                    onChange={(e) => setBkashUsername(e.target.value)}
                    placeholder={shop.bkashAppKeyConfigured ? 'সংরক্ষিত আছে' : 'bKash API Username'}
                    className="w-full px-3 py-2 text-[13px] font-mono bg-white border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                  />
                </div>
                <div>
                  <label htmlFor="bkash-password" className="block text-[12px] font-semibold text-[#4b5b56] mb-1">
                    API Password
                  </label>
                  <input
                    id="bkash-password"
                    type="password"
                    autoComplete="off"
                    value={bkashPassword}
                    onChange={(e) => setBkashPassword(e.target.value)}
                    placeholder={shop.bkashAppKeyConfigured ? 'সংরক্ষিত আছে' : 'bKash API Password'}
                    className="w-full px-3 py-2 text-[13px] font-mono bg-white border border-[#0f1f1b]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center gap-2 px-6 py-3 text-[15px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] disabled:opacity-60 rounded-md cursor-pointer"
      >
        <Save className="w-4 h-4" />
        <span>{saving ? 'সংরক্ষণ হচ্ছে...' : 'সেটিংস সংরক্ষণ করুন'}</span>
      </button>
    </form>
  );
}
