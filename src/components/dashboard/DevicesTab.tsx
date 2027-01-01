import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Lock,
  Monitor,
  Plus,
  Printer,
  Terminal,
  Trash2,
} from 'lucide-react';
import { MONTHLY_RATE_PER_DEVICE, formatBdt, toBnDigits } from '../../shared/mudronCore.ts';
import { ALL_PAPER_SIZES } from '../../shared/types.ts';
import type {
  AgentActivityLog,
  AgentComputer,
  PairingCode,
  PaperSize,
  SubscriptionStatus,
} from '../../shared/types.ts';
import { api } from '../../utils/api.ts';

interface DevicesTabProps {
  shopId: string;
  shopName: string;
  isDemoShop?: boolean;
  computers: AgentComputer[];
  agentLogs: AgentActivityLog[];
  licensedDevices: number;
  isTrialActive?: boolean;
  subscriptionActive: boolean;
  subscriptionStatus: SubscriptionStatus;
  activePairingCode: PairingCode | null;
  onRefresh: () => void;
  onOpenBilling: () => void;
}

const LATEST_AGENT_VERSION = '2.0.1';

interface OzzylDesktopBridge {
  isDesktop?: boolean;
  version?: string;
  hostname?: string;
}

interface WebView2Chrome {
  webview?: {
    postMessage: (msg: unknown) => void;
  };
}

function getDesktopBridge(): { bridge: OzzylDesktopBridge | null; postMessage: ((msg: unknown) => void) | null } {
  if (typeof window === 'undefined') return { bridge: null, postMessage: null };
  const win = window as unknown as { __OZZYL_DESKTOP__?: OzzylDesktopBridge; chrome?: WebView2Chrome };
  const postMessage = win.chrome?.webview?.postMessage
    ? (msg: unknown) => win.chrome?.webview?.postMessage(msg)
    : null;
  return { bridge: win.__OZZYL_DESKTOP__ ?? null, postMessage };
}

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
}

export function DevicesTab({
  shopId,
  shopName,
  isDemoShop = false,
  computers,
  agentLogs,
  licensedDevices,
  isTrialActive = false,
  subscriptionActive,
  subscriptionStatus,
  activePairingCode,
  onRefresh,
  onOpenBilling,
}: DevicesTabProps) {
  const [showPairModal, setShowPairModal] = useState(false);
  const [showTrayPreview, setShowTrayPreview] = useState(true);
  const [pairingCode, setPairingCode] = useState<PairingCode | null>(activePairingCode);
  const [pairHostname, setPairHostname] = useState('COUNTER-PC-02');
  const [pairingError, setPairingError] = useState('');
  const [actionError, setActionError] = useState('');
  const [copiedCli, setCopiedCli] = useState(false);
  const [busy, setBusy] = useState(false);
  const [desktopPairing, setDesktopPairing] = useState(false);
  const [desktopNotice, setDesktopNotice] = useState('');

  const { bridge: desktopBridge, postMessage: postToDesktop } = getDesktopBridge();
  const isInsideDesktopApp = Boolean(desktopBridge?.isDesktop && postToDesktop);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPaired = (ev: Event) => {
      const detail = (ev as CustomEvent<{ ok?: boolean; message?: string }>).detail;
      setDesktopPairing(false);
      if (detail?.ok) {
        setDesktopNotice(detail.message || 'এই কম্পিউটার সফলভাবে যুক্ত হয়েছে!');
        setShowPairModal(false);
        setPairingCode(null);
        onRefresh();
      } else {
        setPairingError(detail?.message || 'ডেস্কটপ অ্যাপ পেয়ার করা যায়নি।');
      }
    };
    window.addEventListener('ozzyl-desktop-paired', onPaired);
    return () => window.removeEventListener('ozzyl-desktop-paired', onPaired);
  }, [onRefresh]);

  const handleDesktopDirectPair = () => {
    if (!pairingCode || !postToDesktop) return;
    setDesktopPairing(true);
    setPairingError('');
    setDesktopNotice('');
    postToDesktop({ type: 'pair', code: pairingCode.code });
  };

  const serverOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const activePrintersCount = computers.reduce(
    (sum, c) => sum + c.printers.filter((p) => p.enabled).length,
    0,
  );
  const primaryComputer = computers.find((c) => !c.isDemo) ?? computers[0] ?? null;
  const hasBusyPrinter = Boolean(primaryComputer?.printers.some((p) => p.status === 'busy'));
  const hasOnlinePc = Boolean(primaryComputer?.online);

  const cliPairingCommand = pairingCode
    ? `node ozzyl-agent.mjs --server ${serverOrigin} --code ${pairingCode.code}`
    : `node ozzyl-agent.mjs --server ${serverOrigin} --code <PAIRING_CODE>`;

  const handleGenerateCode = async () => {
    setBusy(true);
    setPairingError('');
    setActionError('');
    try {
      const res = await api.createPairingCode(shopId);
      setPairingCode(res.pairingCode);
      setShowPairModal(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'কোড তৈরি করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleSimulatePair = async () => {
    if (!pairingCode) return;
    setBusy(true);
    setPairingError('');
    try {
      await api.pairSimulatedAgent({
        code: pairingCode.code,
        hostname: pairHostname,
        osVersion: 'Windows 11 Pro (64-bit)',
      });
      setShowPairModal(false);
      setPairingCode(null);
      onRefresh();
    } catch (err) {
      setPairingError(err instanceof Error ? err.message : 'যুক্ত করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliPairingCommand);
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  };

  const handleTogglePrinter = async (
    computerId: string,
    printerId: string,
    enabled: boolean,
  ) => {
    setActionError('');
    try {
      await api.togglePrinter(shopId, computerId, printerId, { enabled });
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'প্রিন্টার পরিবর্তন করা যায়নি।');
    }
  };

  const handleTogglePrinterPaperSize = async (
    computerId: string,
    printerId: string,
    currentSizes: PaperSize[],
    size: PaperSize,
  ) => {
    setActionError('');
    let next: PaperSize[];
    if (currentSizes.includes(size)) {
      if (currentSizes.length <= 1) return;
      next = currentSizes.filter((s) => s !== size);
    } else {
      next = ALL_PAPER_SIZES.filter((s) => currentSizes.includes(s) || s === size);
    }
    try {
      await api.togglePrinter(shopId, computerId, printerId, { paperSizes: next });
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'প্রিন্টারের কাগজের সাইজ আপডেট করা যায়নি।');
    }
  };

  const handleDeleteComputer = async (computerId: string) => {
    await api.deleteComputer(shopId, computerId);
    onRefresh();
  };

  return (
    <div className="space-y-5">
      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[20px] font-bold text-[#111318] m-0">ডিভাইস ও Windows প্রিন্ট এজেন্ট</h2>
          <p className="text-[14px] text-[#111318]/65 m-0 mt-0.5">
            দোকানের কম্পিউটারে এজেন্ট ইনস্টল করে আসল প্রিন্টার ও ফটোকপি মেশিন যুক্ত করুন।
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowTrayPreview((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-[14px] font-semibold text-[#111318] bg-white border border-[#111318]/20 hover:bg-[#f3f4f6] rounded-md cursor-pointer"
          >
            <Monitor className="w-4 h-4" />
            <span>{showTrayPreview ? 'এজেন্ট প্রিভিউ লুকান' : 'এজেন্ট উইন্ডো প্রিভিউ'}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleGenerateCode}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-[14px] font-semibold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>কম্পিউটার যুক্ত করুন</span>
          </button>
        </div>
      </div>

      {/* Subscription Lock Banner */}
      {!subscriptionActive && (
        <div className="bg-[#fef2f2] border-2 border-[#dc2626] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-[#dc2626] shrink-0 mt-0.5" />
            <div>
              <div className="text-[15px] font-bold text-[#991b1b]">
                {subscriptionStatus === 'expired'
                  ? 'সাবস্ক্রিপশনের মেয়াদ শেষ — Windows এজেন্ট লক করা হয়েছে'
                  : 'সক্রিয় সাবস্ক্রিপশন নেই — সফটওয়্যারটি লক অবস্থায় আছে'}
              </div>
              <p className="text-[13px] text-[#7f1d1d] m-0 mt-0.5">
                আপনি সফটওয়্যারটি বিনামূল্যে ডাউনলোড ও ইনস্টল করতে পারবেন, তবে পেয়ারিং কোড তৈরি ও প্রিন্ট অর্ডার চালু করতে সাবস্ক্রিপশন আবশ্যক।
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenBilling}
            className="px-4 py-2.5 text-[14px] font-semibold text-white bg-[#dc2626] hover:bg-[#b91c1c] rounded-md cursor-pointer whitespace-nowrap"
          >
            সাবস্ক্রিপশন সক্রিয় করুন
          </button>
        </div>
      )}

      {actionError && (
        <div className="p-3.5 rounded-lg bg-[#fef2f2] border border-[#dc2626]/40 text-[13px] font-semibold text-[#991b1b]">
          {actionError}
        </div>
      )}

      {desktopNotice && (
        <div className="p-3.5 rounded-lg bg-[#ecfdf5] border border-[#0d7a5f]/35 text-[13px] font-semibold text-[#065f46]">
          {desktopNotice}
        </div>
      )}

      {/* Single Simple Windows Desktop Software Download */}
      <div className="bg-white border border-[#0f1f1b]/12 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[16px] font-bold text-[#0f1f1b] m-0">
              Ozzyl Printing Desktop Software (v{LATEST_AGENT_VERSION})
            </h3>
            {isInsideDesktopApp && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#0d7a5f] border border-[#0d7a5f]/25">
                ডেস্কটপ অ্যাপ চালু আছে
              </span>
            )}
          </div>
          <p className="text-[13px] text-[#4b5b56] m-0">
            অল-ইন-ওয়ান Windows সফটওয়্যার — একবার ইনস্টল করলেই ভেতরে সম্পূর্ণ ড্যাশবোর্ড + ব্যাকগ্রাউন্ড অটো-প্রিন্ট ইঞ্জিন একসাথে চলবে। উইন্ডো বন্ধ করলে সিস্টেম ট্রেতে চালু থাকবে।
          </p>
          <div className="text-[13px] font-semibold tabular-nums text-[#0d7a5f] pt-0.5">
            {isTrialActive
              ? `ফ্রি ট্রায়াল: আনলিমিটেড প্রিন্টার (${toBnDigits(activePrintersCount)}টি চালু) · ট্রায়াল শেষে ${formatBdt(MONTHLY_RATE_PER_DEVICE)}/মাস`
              : `${toBnDigits(licensedDevices)}টির মধ্যে ${toBnDigits(activePrintersCount)}টি প্রিন্টার চালু · ${formatBdt(MONTHLY_RATE_PER_DEVICE)}/মাস`}
          </div>
        </div>

        <a
          href="/api/agent/download/exe"
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#0d7a5f] text-white hover:bg-[#095f4a] transition-colors font-semibold text-[14px] whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Windows সফটওয়্যার ডাউনলোড (v{LATEST_AGENT_VERSION})</span>
        </a>
      </div>

      {/* Pairing Code Dialog */}
      {showPairModal && pairingCode && (
        <div className="bg-[#eff6ff] border-2 border-[#1a56db] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="text-[17px] font-bold text-[#111318] m-0">১৫ মিনিটের পেয়ারিং কোড</h3>
              <p className="text-[13px] text-[#111318]/70 m-0 mt-1">
                {isInsideDesktopApp
                  ? 'নিচের সবুজ বাটনে চাপলেই এই কম্পিউটারটি সরাসরি যুক্ত হয়ে যাবে।'
                  : 'Windows সফটওয়্যারে এই কোডটি বসান, অথবা টার্মিনালে নিচের কমান্ডটি চালিয়ে আসল পেয়ারিং করুন।'}
              </p>
            </div>
            <div className="font-mono text-[32px] font-extrabold tracking-[0.2em] text-[#1a56db] bg-white px-5 py-2 rounded-lg border border-[#1a56db]/30">
              {pairingCode.code}
            </div>
          </div>

          {isInsideDesktopApp && (
            <div className="bg-[#ecfdf5] border border-[#0d7a5f]/35 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[13px] font-semibold text-[#065f46]">
                Ozzyl Desktop ({desktopBridge?.hostname || 'এই পিসি'}) শনাক্ত হয়েছে — কোড টাইপ করা লাগবে না!
              </div>
              <button
                type="button"
                disabled={desktopPairing}
                onClick={handleDesktopDirectPair}
                className="px-4 py-2 text-[13px] font-bold text-white bg-[#0d7a5f] hover:bg-[#095f4a] rounded-md cursor-pointer disabled:opacity-60"
              >
                {desktopPairing ? 'যুক্ত হচ্ছে...' : 'এই পিসি ১-ক্লিকে যুক্ত করুন'}
              </button>
            </div>
          )}

          <div className="bg-[#111318] text-[#f3f4f6] rounded-lg px-4 py-3 flex items-center justify-between gap-3">
            <code className="font-mono text-[12px] break-all">{cliPairingCommand}</code>
            <button
              type="button"
              onClick={handleCopyCli}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold bg-white/12 hover:bg-white/20 text-white rounded cursor-pointer"
            >
              {copiedCli ? <Check className="w-3.5 h-3.5 text-[#ffe01b]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCli ? 'কপি হয়েছে' : 'কপি'}</span>
            </button>
          </div>

          {pairingError && (
            <div className="text-[13px] font-medium text-[#dc2626]">{pairingError}</div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {isDemoShop && (
              <>
                <input
                  type="text"
                  value={pairHostname}
                  onChange={(e) => setPairHostname(e.target.value)}
                  placeholder="কম্পিউটারের নাম"
                  aria-label="কম্পিউটারের নাম"
                  className="px-3.5 py-2 text-[14px] font-mono bg-white border border-[#111318]/20 rounded-md"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSimulatePair}
                  className="px-4 py-2 text-[14px] font-semibold text-white bg-[#111318] hover:bg-[#111318]/90 rounded-md cursor-pointer"
                >
                  ডেমো টেস্ট PC যুক্ত করুন
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowPairModal(false)}
              className="px-4 py-2 text-[14px] font-semibold text-[#111318]/70 hover:text-[#111318] cursor-pointer"
            >
              বন্ধ করুন
            </button>
          </div>
        </div>
      )}

      {/* Main grid: Computers + Tray preview */}
      <div className={`grid gap-5 ${showTrayPreview ? 'xl:grid-cols-[1fr_340px]' : ''}`}>
        {/* Computers List */}
        <div className="space-y-4 min-w-0">
          {computers.length === 0 ? (
            <div className="bg-white border border-[#111318]/12 rounded-xl p-10 text-center text-[#111318]/60">
              এখনো কোনো কম্পিউটার যুক্ত করা হয়নি। উপরের "কম্পিউটার যুক্ত করুন" বাটনে চাপুন।
            </div>
          ) : (
            computers.map((pc) => (
              <div key={pc.id} className="bg-white border border-[#111318]/12 rounded-xl overflow-hidden">
                <div className="px-5 py-4 bg-[#fafaf8] border-b border-[#111318]/10 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-white border border-[#111318]/12 flex items-center justify-center shrink-0">
                      <Monitor className="w-5 h-5 text-[#111318]" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[15px] text-[#111318]">{pc.hostname}</span>
                        <span
                          className={`text-[12px] font-semibold ${
                            pc.isDemo ? 'text-[#b45309]' : 'text-emerald-700'
                          }`}
                        >
                          · {pc.isDemo ? 'ডেমো ভার্চুয়াল PC' : 'আসল Windows এজেন্ট'}
                        </span>
                      </div>
                      <div className="text-[12px] text-[#111318]/60 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span>
                          {pc.online ? 'অনলাইন' : 'অফলাইন'} · {pc.osVersion} · এজেন্ট v{pc.agentVersion}
                        </span>
                        {!pc.isDemo && pc.agentVersion !== LATEST_AGENT_VERSION && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold text-[11px]">
                            আপডেট আছে (v{LATEST_AGENT_VERSION})
                          </span>
                        )}
                      </div>
                      {pc.lastPrintedJob && (
                        <div className="text-[12px] text-[#111318]/65 mt-0.5">
                          সর্বশেষ প্রিন্ট: #{toBnDigits(pc.lastPrintedJob.tokenNumber)}{' '}
                          <span className="font-mono">{pc.lastPrintedJob.fileName}</span> · {pc.lastPrintedJob.printerName}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteComputer(pc.id)}
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#dc2626] hover:underline cursor-pointer shrink-0"
                    aria-label={`${pc.hostname} মুছে ফেলুন`}
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>মুছুন</span>
                  </button>
                </div>

                <div className="divide-y divide-[#111318]/8">
                  {pc.printers.map((printer) => (
                    <div
                      key={printer.id}
                      className="px-5 py-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-3 sm:gap-4">
                        <div className="flex items-start gap-3 min-w-0">
                          <Printer className="w-5 h-5 text-[#1a56db] mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-semibold text-[15px] text-[#111318]">{printer.name}</div>
                            <div className="text-[13px] text-[#111318]/60 mt-0.5">
                              {printer.connection} · {printer.supportsColor ? 'রঙিন' : 'সাদা-কালো'} ·{' '}
                              {printer.supportsDuplex ? 'Duplex আছে' : 'এক পিঠ'} · {printer.paperSizes.join(', ')}
                            </div>
                            <div className="text-[12px] tabular-nums text-[#111318]/55 mt-0.5 sm:hidden">
                              মোট প্রিন্ট: {toBnDigits(printer.totalPrintedJobs)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 shrink-0">
                          <span className="hidden sm:inline text-[13px] tabular-nums text-[#111318]/60">
                            মোট প্রিন্ট: {toBnDigits(printer.totalPrintedJobs)}
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={printer.enabled}
                            aria-label={`${printer.name} চালু বা বন্ধ করুন`}
                            onClick={() => handleTogglePrinter(pc.id, printer.id, !printer.enabled)}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                              printer.enabled ? 'bg-[#1a56db]' : 'bg-[#d1d5db]'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                printer.enabled ? 'translate-x-6' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      <div className="pl-8 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-[#111318]/55 mr-1">কাগজের সাইজ:</span>
                        {ALL_PAPER_SIZES.map((size) => {
                          const active = printer.paperSizes.includes(size);
                          return (
                            <button
                              key={size}
                              type="button"
                              onClick={() =>
                                handleTogglePrinterPaperSize(pc.id, printer.id, printer.paperSizes, size)
                              }
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#0d7a5f] text-white border-[#0d7a5f]'
                                  : 'bg-white text-[#111318]/55 border-[#111318]/18 hover:border-[#0d7a5f]/50'
                              }`}
                              title={active ? `${size} বন্ধ করুন` : `${size} চালু করুন`}
                            >
                              {size}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Interactive Ozzyl Printing Windows Desktop / Taskbar Tray Preview */}
        {showTrayPreview && (
          <aside className="bg-[#f3f5f4] border border-[#0f1f1b]/18 rounded-xl overflow-hidden self-start shadow-xs">
            {/* Windows-style titlebar */}
            <div className="bg-white border-b border-[#0f1f1b]/10 px-3.5 py-2.5 flex items-center justify-between text-[12px]">
              <div className="flex items-center gap-2 font-semibold text-[#0f1f1b]">
                <span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#0d7a5f]" />
                <span>Ozzyl Printing Agent (প্রিভিউ)</span>
              </div>
              <span className="font-mono text-[#111318]/45">—  □  ×</span>
            </div>

            <div className="p-4 space-y-3.5 text-[13px]">
              <div className="bg-white border border-[#111318]/10 rounded-lg p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-[#111318]">
                  <span
                    className={`inline-block w-2.5 h-2.5 rounded-full ${
                      !subscriptionActive || !hasOnlinePc
                        ? 'bg-[#dc2626]'
                        : hasBusyPrinter
                          ? 'bg-[#f59e0b]'
                          : 'bg-emerald-600'
                    }`}
                  />
                  <span>
                    {!subscriptionActive
                      ? 'লকড — সাবস্ক্রিপশন প্রয়োজন'
                      : !hasOnlinePc
                        ? 'সংযোগ বিচ্ছিন্ন'
                        : hasBusyPrinter
                          ? 'প্রিন্ট কাজ চলছে'
                          : 'সংযুক্ত ও প্রস্তুত'}
                  </span>
                </div>
                <div className="text-[12px] text-[#111318]/65">
                  দোকান: <strong className="text-[#111318]">{shopName}</strong>
                </div>
                <div className="text-[12px] text-[#111318]/65 font-mono">
                  PC: {primaryComputer?.hostname ?? 'যুক্ত হয়নি'}
                </div>
              </div>

              <div className="bg-white border border-[#111318]/10 rounded-lg p-3.5 space-y-1.5">
                <div className="text-[12px] font-semibold text-[#111318]/65">সক্রিয় প্রিন্টার</div>
                {primaryComputer && primaryComputer.printers.some((p) => p.enabled) ? (
                  <ul className="m-0 p-0 list-none space-y-1">
                    {primaryComputer.printers
                      .filter((p) => p.enabled)
                      .map((p) => (
                        <li key={p.id} className="text-[12px] text-[#111318] flex items-center justify-between">
                          <span className="truncate">{p.name}</span>
                          <span className="text-[#111318]/50 shrink-0 ml-2">
                            {p.status === 'busy' ? 'ব্যস্ত' : 'প্রস্তুত'}
                          </span>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <div className="text-[12px] text-[#111318]/50">কোনো প্রিন্টার চালু নেই</div>
                )}
              </div>

              <div className="bg-white border border-[#111318]/10 rounded-lg p-3 text-[12px] text-[#111318]/70">
                <div className="font-semibold text-[#111318] mb-0.5">টাস্কবার ট্রে আইকন অর্থ</div>
                <div>সবুজ: চালু · কমলা: প্রিন্টিং · লাল: অফলাইন</div>
              </div>

              <div className="text-[11px] text-[#111318]/55">
                ইঞ্জিন: SumatraPDF (Silent CLI) · প্রিন্ট শেষে ফাইল জিরো-ফিল ডিলিট
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Live Agent Activity Log */}
      <div className="bg-white border border-[#111318]/12 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#fafaf8] border-b border-[#111318]/10 flex items-center justify-between gap-3">
          <h3 className="text-[15px] font-bold text-[#111318] m-0">লাইভ এজেন্ট প্রোটোকল লগ</h3>
          <span className="text-[12px] text-[#111318]/55 tabular-nums">
            সর্বশেষ {toBnDigits(agentLogs.length)}টি ইভেন্ট
          </span>
        </div>
        {agentLogs.length === 0 ? (
          <div className="p-6 text-[13px] text-[#111318]/55 text-center">
            এখনো কোনো এজেন্ট অ্যাক্টিভিটি লগ নেই।
          </div>
        ) : (
          <ul className="m-0 p-0 list-none divide-y divide-[#111318]/8">
            {agentLogs.slice(0, 12).map((log) => (
              <li
                key={log.id}
                className="px-5 py-2.5 flex flex-wrap items-baseline justify-between gap-2 text-[13px]"
              >
                <div className="min-w-0 flex-1">
                  <span
                    className={`font-semibold mr-2 ${
                      log.level === 'success'
                        ? 'text-emerald-700'
                        : log.level === 'error'
                          ? 'text-[#dc2626]'
                          : 'text-[#1a56db]'
                    }`}
                  >
                    {log.hostname}
                  </span>
                  <span className="text-[#111318]/80">{log.message}</span>
                </div>
                <span className="text-[12px] text-[#111318]/45 tabular-nums shrink-0">
                  {formatShortTime(log.at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
