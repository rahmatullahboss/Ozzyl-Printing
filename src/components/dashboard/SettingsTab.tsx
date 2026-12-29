import { useState } from 'react';
import { Save } from 'lucide-react';
import type { Shop } from '../../shared/types.ts';

interface SettingsTabProps {
  shop: Shop;
  onSave: (patch: Partial<Shop>) => Promise<void>;
}

export function SettingsTab({ shop, onSave }: SettingsTabProps) {
  const [name, setName] = useState(shop.name);
  const [phone, setPhone] = useState(shop.phone);
  const [address, setAddress] = useState(shop.address);
  const [bkashEnabled, setBkashEnabled] = useState(shop.bkashEnabled);
  const [cashEnabled, setCashEnabled] = useState(shop.cashEnabled);
  const [bkashNumber, setBkashNumber] = useState(shop.bkashMerchantNumber);
  const [pricing, setPricing] = useState(shop.pricing);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      await onSave({
        name,
        phone,
        address,
        bkashEnabled,
        cashEnabled,
        bkashMerchantNumber: bkashNumber,
        pricing,
      });
      setSavedMsg('দোকানের সেটিংস ও মূল্য তালিকা সফলভাবে সংরক্ষিত হয়েছে।');
    } catch {
      setSavedMsg('সংরক্ষণ করতে সমস্যা হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-3xl space-y-6">
      {savedMsg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[14px] font-medium text-emerald-900">
          {savedMsg}
        </div>
      )}

      <section className="bg-white border border-[#111318]/12 rounded-xl p-6 space-y-4">
        <h2 className="text-[18px] font-bold text-[#111318] m-0">দোকানের তথ্য</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-name" className="block text-[13px] font-semibold text-[#111318]/75 mb-1">
              দোকানের নাম
            </label>
            <input
              id="set-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-[14px] border border-[#111318]/20 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="set-phone" className="block text-[13px] font-semibold text-[#111318]/75 mb-1">
              ফোন নম্বর
            </label>
            <input
              id="set-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3.5 py-2.5 text-[14px] font-mono border border-[#111318]/20 rounded-md"
            />
          </div>
        </div>
        <div>
          <label htmlFor="set-address" className="block text-[13px] font-semibold text-[#111318]/75 mb-1">
            ঠিকানা
          </label>
          <input
            id="set-address"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3.5 py-2.5 text-[14px] border border-[#111318]/20 rounded-md"
          />
        </div>
      </section>

      <section className="bg-white border border-[#111318]/12 rounded-xl p-6 space-y-4">
        <h2 className="text-[18px] font-bold text-[#111318] m-0">প্রিন্ট মূল্য তালিকা (টাকা)</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { id: 'bw-single', label: 'সাদা-কালো (এক পিঠ A4)', key: 'bwA4Single' as const },
            { id: 'bw-duplex', label: 'সাদা-কালো (দুই পিঠ A4)', key: 'bwA4Duplex' as const },
            { id: 'color-single', label: 'রঙিন (এক পিঠ A4)', key: 'colorA4Single' as const },
            { id: 'color-duplex', label: 'রঙিন (দুই পিঠ A4)', key: 'colorA4Duplex' as const },
            { id: 'legal-mult', label: 'Legal গুণিতক', key: 'legalMultiplier' as const },
            { id: 'a3-mult', label: 'A3 গুণিতক', key: 'a3Multiplier' as const },
          ].map((field) => (
            <div key={field.id}>
              <label htmlFor={field.id} className="block text-[13px] font-semibold text-[#111318]/75 mb-1">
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
                className="w-full px-3.5 py-2.5 text-[14px] font-mono tabular-nums border border-[#111318]/20 rounded-md"
              />
            </div>
          ))}
        </div>
      </section>

      <section className="bg-white border border-[#111318]/12 rounded-xl p-6 space-y-4">
        <h2 className="text-[18px] font-bold text-[#111318] m-0">পেমেন্ট অপশন</h2>
        <div className="flex flex-wrap gap-6">
          <label className="inline-flex items-center gap-2.5 text-[14px] font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={cashEnabled}
              onChange={(e) => setCashEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#1a56db]"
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
          <div>
            <label htmlFor="bkash-merchant" className="block text-[13px] font-semibold text-[#111318]/75 mb-1">
              বিকাশ মার্চেন্ট নম্বর
            </label>
            <input
              id="bkash-merchant"
              type="tel"
              value={bkashNumber}
              onChange={(e) => setBkashNumber(e.target.value)}
              placeholder="017XXXXXXXX"
              className="w-full max-w-xs px-3.5 py-2.5 text-[14px] font-mono border border-[#111318]/20 rounded-md"
            />
          </div>
        )}
      </section>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center gap-2 px-6 py-3 text-[15px] font-semibold text-white bg-[#1a56db] hover:bg-[#1342ab] disabled:opacity-60 rounded-md cursor-pointer"
      >
        <Save className="w-4 h-4" />
        <span>{saving ? 'সংরক্ষণ হচ্ছে...' : 'সেটিংস সংরক্ষণ করুন'}</span>
      </button>
    </form>
  );
}
