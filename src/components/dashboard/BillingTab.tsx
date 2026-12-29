import { useEffect, useState } from 'react';
import { Clock, Lock, Minus, Plus, ShieldCheck } from 'lucide-react';
import {
  MONTHLY_RATE_PER_DEVICE,
  calculateSubscriptionBill,
  formatBdt,
  toBnDigits,
} from '../../shared/mudronCore.ts';
import type { BillingInvoice, SubscriptionStatus } from '../../shared/types.ts';
import { api } from '../../utils/api.ts';

interface BillingTabProps {
  shopId: string;
  isDemoShop: boolean;
  licensedDevices: number;
  activePrinters: number;
  referralBalance: number;
  subscriptionActive: boolean;
  subscriptionStatus: SubscriptionStatus;
  trialEndsAt: string;
  subscriptionEndsAt: string;
  invoices: BillingInvoice[];
  onRefresh: () => void;
}

export function BillingTab({
  shopId,
  isDemoShop,
  licensedDevices,
  activePrinters,
  referralBalance,
  subscriptionActive,
  subscriptionStatus,
  trialEndsAt,
  subscriptionEndsAt,
  invoices,
  onRefresh,
}: BillingTabProps) {
  const [deviceCount, setDeviceCount] = useState(Math.max(1, licensedDevices, activePrinters));
  const [months, setMonths] = useState<1 | 3 | 6 | 12>(3);
  const [applyReferral, setApplyReferral] = useState(referralBalance > 0);
  const [paymentMethod, setPaymentMethod] = useState<'bkash' | 'nagad' | 'card'>('bkash');
  const [paying, setPaying] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'warning'; text: string } | null>(null);

  useEffect(() => {
    setDeviceCount((prev) => Math.max(prev, Math.max(1, licensedDevices, activePrinters)));
  }, [licensedDevices, activePrinters]);

  useEffect(() => {
    if (referralBalance <= 0) {
      setApplyReferral(false);
    }
  }, [referralBalance]);

  const isTrialActive =
    subscriptionActive &&
    !invoices.some((inv) => inv.status === 'paid') &&
    new Date(trialEndsAt).getTime() > Date.now();
  const downgradeBlocked = deviceCount < activePrinters;

  const bill = calculateSubscriptionBill({
    deviceCount,
    months,
    referralBalance,
    applyReferralCredit: applyReferral && referralBalance > 0,
  });

  const handlePay = async () => {
    if (downgradeBlocked) {
      setFeedback({
        tone: 'warning',
        text: `বর্তমানে ${toBnDigits(activePrinters)}টি প্রিন্টার চালু আছে। কম ডিভাইস নিতে আগে ডিভাইস ট্যাব থেকে অতিরিক্ত প্রিন্টার বন্ধ করুন।`,
      });
      return;
    }
    setPaying(true);
    setFeedback(null);
    try {
      const res = await api.payBilling(shopId, {
        deviceCount,
        months,
        applyReferralCredit: applyReferral && referralBalance > 0,
        paymentMethod,
      });
      setFeedback({
        tone: 'success',
        text: `পেমেন্ট সম্পন্ন! TrxID: ${res.invoice.trxId} — মেয়াদ ${toBnDigits(months)} মাস বাড়ানো হয়েছে।`,
      });
      onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'পেমেন্ট সম্পন্ন করা যায়নি।',
      });
    } finally {
      setPaying(false);
    }
  };

  const handleSimulateExpiry = async () => {
    setPaying(true);
    setFeedback(null);
    try {
      await api.simulateExpiry(shopId);
      setFeedback({
        tone: 'warning',
        text: 'সাবস্ক্রিপশন লক পরীক্ষা চালু হয়েছে — এখন Windows এজেন্ট পেয়ারিং ও প্রিন্টিং বন্ধ (HTTP 402)। পুনরায় চালু করতে নিচে পেমেন্ট করুন।',
      });
      onRefresh();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'পরীক্ষা চালু করা যায়নি।',
      });
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          className={`border rounded-xl p-5 ${
            !subscriptionActive
              ? 'bg-[#fef2f2] border-[#dc2626]/40'
              : isTrialActive
                ? 'bg-[#eff6ff] border-[#1a56db]/35'
                : 'bg-emerald-50 border-emerald-200'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#111318]/75">
            {!subscriptionActive ? (
              <Lock className="w-4 h-4 text-[#dc2626]" />
            ) : isTrialActive ? (
              <Clock className="w-4 h-4 text-[#1a56db]" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
            )}
            <span>লাইসেন্স অবস্থা</span>
          </div>
          <div
            className={`text-[20px] font-bold mt-1 ${
              !subscriptionActive
                ? 'text-[#991b1b]'
                : isTrialActive
                  ? 'text-[#1e3a8a]'
                  : 'text-emerald-800'
            }`}
          >
            {!subscriptionActive
              ? subscriptionStatus === 'expired'
                ? 'মেয়াদোত্তীর্ণ (লকড)'
                : 'নিষ্ক্রিয় (লকড)'
              : isTrialActive
                ? 'ফ্রি ট্রায়াল সক্রিয়'
                : 'পেইড প্ল্যান সক্রিয়'}
          </div>
        </div>
        <div className="bg-white border border-[#111318]/12 rounded-xl p-5">
          <div className="text-[13px] text-[#111318]/60">{isTrialActive ? 'ট্রায়াল শেষ' : 'মেয়াদ শেষ'}</div>
          <div className="text-[20px] font-bold tabular-nums text-[#111318] mt-1">
            {new Date(isTrialActive ? trialEndsAt : subscriptionEndsAt).toLocaleDateString('bn-BD')}
          </div>
        </div>
        <div className="bg-white border border-[#111318]/12 rounded-xl p-5">
          <div className="text-[13px] text-[#111318]/60">ডিভাইস লাইসেন্স</div>
          <div className="text-[20px] font-bold tabular-nums text-[#111318] mt-1">
            {toBnDigits(licensedDevices)}টি ({toBnDigits(activePrinters)}টি চালু)
          </div>
        </div>
        <div className="bg-white border border-[#111318]/12 rounded-xl p-5">
          <div className="text-[13px] text-[#111318]/60">রেফারেল বোনাস</div>
          <div className="text-[20px] font-bold tabular-nums text-[#1a56db] mt-1">
            {formatBdt(referralBalance)}
          </div>
        </div>
      </div>

      {subscriptionActive && isDemoShop && (
        <div className="bg-white border border-[#111318]/12 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] text-[#111318]/70 m-0">
            ডেমো পরীক্ষা: সাবস্ক্রিপশন ছাড়া Windows সফটওয়্যার কীভাবে লক হয়ে যায় তা দেখতে চান?
          </p>
          <button
            type="button"
            disabled={paying}
            onClick={handleSimulateExpiry}
            className="px-3.5 py-2 text-[13px] font-semibold text-[#991b1b] bg-[#fef2f2] border border-[#dc2626]/30 hover:bg-[#fee2e2] rounded-md cursor-pointer"
          >
            লক অবস্থা পরীক্ষা করুন
          </button>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={`p-4 rounded-xl border text-[14px] font-semibold ${
            feedback.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.tone === 'warning'
                ? 'bg-[#fffbeb] border-[#d97706]/40 text-[#92400e]'
                : 'bg-[#fef2f2] border-[#dc2626]/40 text-[#991b1b]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="bg-white border border-[#111318]/12 rounded-xl p-6 space-y-6">
        <h2 className="text-[19px] font-bold text-[#111318] m-0">প্ল্যান নবায়ন ও বিল ক্যালকুলেটর</h2>

        <div className="grid md:grid-cols-2 gap-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-semibold text-[#111318]">
                ডিভাইস সংখ্যা ({formatBdt(MONTHLY_RATE_PER_DEVICE)}/মাস)
              </span>
              <div className="inline-flex items-center border border-[#111318]/20 rounded-md overflow-hidden">
                <button
                  type="button"
                  onClick={() => setDeviceCount((d) => Math.max(Math.max(1, activePrinters), d - 1))}
                  className="p-2 hover:bg-[#111318]/5 cursor-pointer"
                  aria-label="ডিভাইস কমান"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-4 font-mono font-bold tabular-nums">{toBnDigits(deviceCount)}</span>
                <button
                  type="button"
                  onClick={() => setDeviceCount((d) => Math.min(200, d + 1))}
                  className="p-2 hover:bg-[#111318]/5 cursor-pointer"
                  aria-label="ডিভাইস বাড়ান"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <span className="block text-[14px] font-semibold text-[#111318] mb-2">মেয়াদ বেছে নিন</span>
              <div className="grid grid-cols-4 gap-2">
                {([1, 3, 6, 12] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMonths(m)}
                    className={`py-2.5 px-2 rounded-md border text-[13px] font-semibold cursor-pointer ${
                      months === m
                        ? 'bg-[#1a56db] border-[#1a56db] text-white'
                        : 'bg-white border-[#111318]/15 text-[#111318] hover:border-[#111318]/35'
                    }`}
                  >
                    <div>{toBnDigits(m)} মাস</div>
                    <div className="text-[11px] opacity-85">
                      {m === 1 ? 'ছাড় নেই' : m === 3 ? '৫% ছাড়' : m === 6 ? '১০% ছাড়' : '১৫% ছাড়'}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {referralBalance > 0 && (
              <label className="flex items-center gap-2.5 text-[14px] text-[#111318] cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyReferral}
                  onChange={(e) => setApplyReferral(e.target.checked)}
                  className="w-4 h-4 accent-[#1a56db]"
                />
                <span>
                  রেফারেল বোনাস ব্যবহার করুন (সর্বোচ্চ ৫০% অর্থাৎ {formatBdt(bill.maxReferralAllowed)})
                </span>
              </label>
            )}

            <div>
              <span className="block text-[14px] font-semibold text-[#111318] mb-2">পেমেন্ট মাধ্যম</span>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'bkash', label: 'বিকাশ' },
                  { id: 'nagad', label: 'নগদ' },
                  { id: 'card', label: 'কার্ড' },
                ].map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setPaymentMethod(pm.id as 'bkash' | 'nagad' | 'card')}
                    className={`py-2 text-[14px] font-semibold rounded-md border cursor-pointer ${
                      paymentMethod === pm.id
                        ? 'bg-[#111318] border-[#111318] text-white'
                        : 'bg-white border-[#111318]/15 text-[#111318]'
                    }`}
                  >
                    {pm.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-[#fafaf8] border border-dashed border-[#111318]/25 rounded-xl p-5 space-y-3 text-[14px]">
            <div className="flex justify-between">
              <span className="text-[#111318]/70">মোট ({toBnDigits(deviceCount)} × {toBnDigits(months)} মাস)</span>
              <span className="font-mono tabular-nums font-semibold">{formatBdt(bill.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#111318]/70">মেয়াদি ছাড় ({toBnDigits(bill.termDiscountRate * 100)}%)</span>
              <span className="font-mono tabular-nums text-emerald-700">−{formatBdt(bill.termDiscountAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#111318]/70">রেফারেল বোনাস ছাড়</span>
              <span className="font-mono tabular-nums text-emerald-700">−{formatBdt(bill.referralCreditUsed)}</span>
            </div>
            <div className="pt-3 border-t border-dashed border-[#111318]/20 flex justify-between text-[20px] font-bold text-[#111318]">
              <span>প্রদেয় মোট</span>
              <span className="font-mono tabular-nums text-[#1a56db]">{formatBdt(bill.totalPayable)}</span>
            </div>
            {downgradeBlocked && (
              <p className="text-[12px] font-semibold text-[#991b1b] m-0">
                বর্তমানে {toBnDigits(activePrinters)}টি প্রিন্টার চালু আছে। কম ডিভাইস নিতে আগে ডিভাইস ট্যাব থেকে অতিরিক্ত প্রিন্টার বন্ধ করুন।
              </p>
            )}
            <button
              type="button"
              disabled={paying || downgradeBlocked}
              onClick={handlePay}
              className="w-full mt-2 py-3 text-[15px] font-semibold text-white bg-[#1a56db] hover:bg-[#1342ab] disabled:opacity-60 rounded-md cursor-pointer"
            >
              {paying ? 'পরিশোধ হচ্ছে...' : `${formatBdt(bill.totalPayable)} পরিশোধ করুন`}
            </button>
          </div>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bg-white border border-[#111318]/12 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#111318]/10 font-bold text-[#111318]">
          পেমেন্ট ইতিহাস
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[14px]">
            <thead>
              <tr className="bg-[#fafaf8] border-b border-[#111318]/10 text-[13px] text-[#111318]/65">
                <th className="py-2.5 px-4">TrxID</th>
                <th className="py-2.5 px-3">প্ল্যান</th>
                <th className="py-2.5 px-3">মাধ্যম</th>
                <th className="py-2.5 px-3">তারিখ</th>
                <th className="py-2.5 px-4 text-right">মোট</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#111318]/8">
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center text-[13px] text-[#111318]/55">
                    এখনো কোনো পেমেন্ট ইতিহাস নেই।
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-3 px-4 font-mono text-[13px]">{inv.trxId}</td>
                    <td className="py-3 px-3">
                      {toBnDigits(inv.deviceCount)} ডিভাইস · {toBnDigits(inv.months)} মাস
                    </td>
                    <td className="py-3 px-3 uppercase font-mono text-[12px]">{inv.paymentMethod}</td>
                    <td className="py-3 px-3 text-[#111318]/65">
                      {new Date(inv.createdAt).toLocaleDateString('bn-BD')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold">
                      {formatBdt(inv.totalPayable)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
