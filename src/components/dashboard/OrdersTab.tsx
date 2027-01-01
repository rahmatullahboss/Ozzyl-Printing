import { useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Check,
  Download,
  Printer,
  RotateCcw,
  Search,
  Terminal,
  Trash2,
  Volume2,
  XCircle,
} from 'lucide-react';
import { formatBdt, toBnDigits } from '../../shared/mudronCore.ts';
import { formatSumatraCommandPreview } from '../../shared/printEngine.ts';
import type { AgentComputer, OrderStatus, PrintOrder, Shop } from '../../shared/types.ts';
import { api } from '../../utils/api.ts';
import { playNewOrderChime } from '../../utils/sound.ts';

interface OrdersTabProps {
  shop: Shop;
  orders: PrintOrder[];
  computers: AgentComputer[];
  onRefresh: () => void;
  onUpdateShop: (patch: Partial<Shop>) => Promise<void>;
  onOpenCustomerOrder: (orderId: string) => void;
}

const STATUS_TABS: Array<{ id: 'all' | OrderStatus; label: string }> = [
  { id: 'pending', label: 'অপেক্ষমান' },
  { id: 'printing', label: 'প্রিন্ট হচ্ছে' },
  { id: 'completed', label: 'সম্পন্ন' },
  { id: 'failed', label: 'ব্যর্থ' },
  { id: 'all', label: 'সব অর্ডার' },
];

export function OrdersTab({
  shop,
  orders,
  computers,
  onRefresh,
  onUpdateShop,
  onOpenCustomerOrder,
}: OrdersTabProps) {
  const [statusTab, setStatusTab] = useState<'all' | OrderStatus>(shop.autoPrint ? 'all' : 'pending');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedCmdId, setExpandedCmdId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeError, setNoticeError] = useState(false);
  const [printerOverrides, setPrinterOverrides] = useState<Record<string, string>>({});

  const printerChoices = computers
    .flatMap((pc) =>
      pc.printers
        .filter((p) => p.enabled)
        .map((p) => ({
          key: `${pc.id}::${p.id}`,
          computerId: pc.id,
          printerId: p.id,
          printerName: p.name,
          hostname: pc.hostname,
          online: pc.online && p.status !== 'offline',
          isJam: p.status === 'paper_jam',
          isDemo: pc.isDemo,
        })),
    )
    .sort((a, b) => Number(b.online && !b.isJam) - Number(a.online && !a.isJam));

  const getSelectedTarget = (order: PrintOrder): { computerId?: string; printerId?: string } | undefined => {
    const picked = printerOverrides[order.id];
    if (picked) {
      const [computerId, printerId] = picked.split('::');
      if (computerId && printerId) return { computerId, printerId };
    }
    if (order.assignedComputerId && order.assignedPrinterId) {
      const current = printerChoices.find(
        (c) => c.computerId === order.assignedComputerId && c.printerId === order.assignedPrinterId,
      );
      if (current && current.online && !current.isJam) {
        return { computerId: current.computerId, printerId: current.printerId };
      }
    }
    return undefined;
  };

  const getOrderCommand = (order: PrintOrder): string | null => {
    if (order.printCommand) return order.printCommand;
    if (!order.assignedPrinterName) return null;
    const ext = order.fileName.includes('.') ? order.fileName.slice(order.fileName.lastIndexOf('.')) : '.pdf';
    return formatSumatraCommandPreview({
      printerName: order.assignedPrinterName,
      filePath: `%TEMP%\\OzzylPrintJobs\\token-${order.tokenNumber}-${order.id}${ext}`,
      copies: order.copies,
      colorMode: order.colorMode,
      paperSize: order.paperSize,
      printSide: order.printSide,
      pageRange: order.pageRange,
    });
  };

  const filtered = orders.filter((order) => {
    const matchStatus = statusTab === 'all' || order.status === statusTab;
    const rawQ = search.trim().toLowerCase();
    const asciiQ = rawQ.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
    const matchSearch =
      !rawQ ||
      String(order.tokenNumber).includes(asciiQ) ||
      order.customerName.toLowerCase().includes(rawQ) ||
      order.customerPhone.toLowerCase().includes(asciiQ) ||
      order.fileName.toLowerCase().includes(rawQ);
    return matchStatus && matchSearch;
  });

  const printableFiltered = filtered.filter((o) => o.status === 'pending' || o.status === 'failed');

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleSelectAll = () => {
    const allIds = printableFiltered.map((o) => o.id);
    const allSelected = allIds.length > 0 && allIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : allIds);
  };

  const handlePrintSelected = async (ids?: string[], target?: { computerId?: string; printerId?: string }) => {
    const targetIds = ids ?? selectedIds;
    if (targetIds.length === 0) return;
    setBusy(true);
    setNotice('');
    setNoticeError(false);
    try {
      const res = await api.printBatch(targetIds, target);
      setSelectedIds([]);
      setNotice(`${toBnDigits(res.startedCount)}টি অর্ডার প্রিন্টারে পাঠানো হয়েছে। প্রিন্ট শেষে ফাইল নিজে থেকে মুছে যাবে।`);
      onRefresh();
    } catch (err) {
      setNoticeError(true);
      setNotice(err instanceof Error ? err.message : 'প্রিন্ট শুরু করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkPaid = async (orderId: string) => {
    setNotice('');
    setNoticeError(false);
    try {
      await api.markOrderPaid(orderId);
      onRefresh();
    } catch (err) {
      setNoticeError(true);
      setNotice(err instanceof Error ? err.message : 'পেমেন্ট আপডেট করা যায়নি।');
    }
  };

  const handleRetry = async (order: PrintOrder) => {
    setNotice('');
    setNoticeError(false);
    const target = getSelectedTarget(order);
    try {
      const res = await api.retryOrder(order.id, target);
      setNotice(
        res.printerName
          ? `অর্ডারটি ${res.printerName} প্রিন্টারে পাঠানো হয়েছে।`
          : 'অর্ডারটি পুনরায় প্রিন্টারে পাঠানো হয়েছে।',
      );
      onRefresh();
    } catch (err) {
      setNoticeError(true);
      setNotice(err instanceof Error ? err.message : 'পুনরায় প্রিন্ট শুরু করা যায়নি।');
    }
  };

  const handleSimulateJam = async (orderId: string) => {
    setNotice('');
    setNoticeError(false);
    try {
      await api.failOrder(orderId);
      onRefresh();
    } catch (err) {
      setNoticeError(true);
      setNotice(err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।');
    }
  };

  const handleCancel = async (orderId: string) => {
    setNotice('');
    setNoticeError(false);
    try {
      await api.cancelOrder(orderId);
      setNotice('অর্ডারটি বাতিল করে ফাইল মুছে ফেলা হয়েছে।');
      onRefresh();
    } catch (err) {
      setNoticeError(true);
      setNotice(err instanceof Error ? err.message : 'অর্ডার বাতিল করা যায়নি।');
    }
  };

  const handleExportCsv = () => {
    const csvEscape = (v: string | number | undefined | null) => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = [
      'Token',
      'Date',
      'Customer',
      'Phone',
      'File',
      'Pages',
      'Copies',
      'Color',
      'Paper',
      'PaymentMethod',
      'PaymentStatus',
      'TrxID',
      'Status',
      'AmountBDT',
    ];
    const rows = orders.map((o) => [
      o.tokenNumber,
      new Date(o.createdAt).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }),
      o.customerName,
      o.customerPhone,
      o.fileName,
      o.selectedPagesCount,
      o.copies,
      o.colorMode,
      o.paperSize,
      o.paymentMethod,
      o.paymentStatus,
      o.bkashTrxId || '',
      o.status,
      o.totalPrice,
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${shop.slug}-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusText: Record<OrderStatus, string> = {
    pending: 'অপেক্ষমান',
    printing: 'প্রিন্ট হচ্ছে',
    completed: 'সম্পন্ন',
    failed: 'ব্যর্থ',
    cancelled: 'বাতিল',
  };

  const statusColor: Record<OrderStatus, string> = {
    pending: 'text-[#b45309]',
    printing: 'text-[#1a56db]',
    completed: 'text-emerald-700',
    failed: 'text-[#dc2626]',
    cancelled: 'text-[#111318]/50',
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar: Auto-Print + Sound Alert + Batch Print */}
      <div className="bg-white border border-[#111318]/12 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-5">
          <label className="inline-flex items-center gap-2.5 text-[14px] font-semibold text-[#111318] cursor-pointer">
            <input
              type="checkbox"
              checked={shop.autoPrint}
              onChange={(e) => onUpdateShop({ autoPrint: e.target.checked })}
              className="w-4 h-4 accent-[#1a56db] rounded"
            />
            <span>অটো প্রিন্ট</span>
          </label>
          <label className="inline-flex items-center gap-2.5 text-[14px] font-semibold text-[#111318] cursor-pointer">
            <input
              type="checkbox"
              checked={shop.soundAlert}
              onChange={(e) => onUpdateShop({ soundAlert: e.target.checked })}
              className="w-4 h-4 accent-[#1a56db] rounded"
            />
            <span>সাউন্ড অ্যালার্ট</span>
          </label>
          <button
            type="button"
            onClick={playNewOrderChime}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#1a56db] hover:underline cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span>শব্দ পরীক্ষা করুন</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={orders.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-[13px] font-semibold text-[#0f1f1b] bg-white border border-[#0f1f1b]/18 hover:bg-[#ecf7f3] disabled:opacity-45 rounded-md cursor-pointer transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>CSV রিপোর্ট</span>
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0 || busy}
            onClick={() => handlePrintSelected()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-[14px] font-semibold text-white bg-[#1a56db] hover:bg-[#1342ab] disabled:opacity-45 rounded-md cursor-pointer transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Print ({toBnDigits(selectedIds.length)})</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-lg text-[14px] font-medium ${
            noticeError
              ? 'bg-[#fef2f2] border border-[#dc2626]/40 text-[#991b1b]'
              : 'bg-[#ecfeff] border border-[#06b6d4]/40 text-[#111318]'
          }`}
        >
          {notice}
        </div>
      )}

      {/* Filter Tabs + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#eaeae6] rounded-lg w-fit">
          {STATUS_TABS.map((tab) => {
            const count =
              tab.id === 'all'
                ? orders.length
                : orders.filter((o) => o.status === tab.id).length;
            const active = statusTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusTab(tab.id);
                  setSelectedIds([]);
                }}
                className={`px-3 py-1.5 text-[13px] font-semibold rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                  active ? 'bg-white text-[#111318] shadow-xs' : 'text-[#111318]/65 hover:text-[#111318]'
                }`}
              >
                {tab.label} ({toBnDigits(count)})
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#111318]/45 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="টোকেন, নাম, ফোন বা ফাইল খুঁজুন"
            className="w-full pl-9 pr-3 py-2 text-[14px] bg-white border border-[#111318]/15 rounded-md focus:outline-none focus:border-[#1a56db]"
          />
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white border border-[#111318]/12 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[14px]">
            <thead>
              <tr className="border-b border-[#111318]/10 bg-[#fafaf8] text-[13px] font-semibold text-[#111318]/65">
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    aria-label="সব নির্বাচন করুন"
                    checked={
                      printableFiltered.length > 0 &&
                      printableFiltered.every((o) => selectedIds.includes(o.id))
                    }
                    onChange={toggleSelectAll}
                    className="w-4 h-4 accent-[#1a56db]"
                  />
                </th>
                <th className="py-3 px-3">টোকেন</th>
                <th className="py-3 px-3">গ্রাহক</th>
                <th className="py-3 px-3">ফাইল ও প্রিন্ট</th>
                <th className="py-3 px-3">প্রিন্টার</th>
                <th className="py-3 px-3">অবস্থা</th>
                <th className="py-3 px-3 text-right">বিল</th>
                <th className="py-3 px-4 text-right">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#111318]/8">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#111318]/55">
                    এই তালিকায় কোনো অর্ডার নেই।
                  </td>
                </tr>
              ) : (
                filtered.map((order) => {
                  const canSelect = order.status === 'pending' || order.status === 'failed';
                  const cmd = getOrderCommand(order);
                  const assignedPc = computers.find((c) => c.id === order.assignedComputerId);
                  const showCmd = expandedCmdId === order.id;
                  return (
                    <tr key={order.id} className="hover:bg-[#fafaf8]/80 transition-colors">
                      <td className="py-3.5 px-4 align-top">
                        <input
                          type="checkbox"
                          disabled={!canSelect}
                          checked={selectedIds.includes(order.id)}
                          onChange={() => toggleSelect(order.id)}
                          aria-label={`টোকেন #${order.tokenNumber} নির্বাচন করুন`}
                          className="w-4 h-4 accent-[#1a56db] mt-1 disabled:opacity-30"
                        />
                      </td>
                      <td className="py-3.5 px-3 align-top">
                        <button
                          type="button"
                          onClick={() => onOpenCustomerOrder(order.id)}
                          className="font-mono font-bold tabular-nums text-[15px] text-[#1a56db] hover:underline cursor-pointer"
                        >
                          #{toBnDigits(order.tokenNumber)}
                        </button>
                      </td>
                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <div className="font-semibold text-[#111318]">{order.customerName}</div>
                        <div className="text-[12px] text-[#111318]/60 font-mono tabular-nums">
                          {order.customerPhone}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 align-top">
                        <div className="font-mono text-[13px] font-medium text-[#111318]">
                          {order.fileName}
                        </div>
                        <div className="text-[12px] text-[#111318]/60 mt-0.5">
                          {toBnDigits(order.selectedPagesCount)} পৃ. × {toBnDigits(order.copies)} কপি ·{' '}
                          {order.colorMode === 'color' ? 'রঙিন' : 'সাদা-কালো'} · {order.paperSize}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                          {order.fileDeleted && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0891b2]">
                              <Trash2 className="w-3 h-3" />
                              <span>ফাইল মুছে ফেলা হয়েছে</span>
                            </span>
                          )}
                          {!order.fileDeleted && order.fileAvailable && (
                            <span className="text-[11px] font-medium text-emerald-700">
                              বাইনারি ফাইল প্রস্তুত{order.fileSha256 ? ` · SHA256 ${order.fileSha256.slice(0, 8)}` : ''}
                            </span>
                          )}
                          {cmd && (
                            <button
                              type="button"
                              onClick={() => setExpandedCmdId(showCmd ? null : order.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1a56db] hover:underline cursor-pointer"
                            >
                              <Terminal className="w-3 h-3" />
                              <span>{showCmd ? 'কমান্ড লুকান' : 'SumatraPDF কমান্ড'}</span>
                            </button>
                          )}
                        </div>
                        {showCmd && cmd && (
                          <div className="mt-2 bg-[#111318] text-[#e5e7eb] font-mono text-[11px] leading-relaxed px-3 py-2 rounded-md max-w-lg overflow-x-auto whitespace-pre-wrap break-words">
                            {cmd}
                          </div>
                        )}
                        {order.errorMessage && (
                          <div className="inline-flex items-center gap-1 text-[12px] text-[#dc2626] mt-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{order.errorMessage}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 align-top text-[13px] font-medium text-[#111318]/80">
                        {(order.status === 'pending' || order.status === 'failed' || order.status === 'printing') &&
                        !order.fileDeleted &&
                        printerChoices.length > 0 ? (
                          <div className="space-y-1 min-w-[185px] max-w-[230px]">
                            <select
                              aria-label={`টোকেন #${order.tokenNumber} এর প্রিন্টার নির্বাচন করুন`}
                              value={
                                printerOverrides[order.id] ??
                                (order.assignedComputerId && order.assignedPrinterId
                                  ? `${order.assignedComputerId}::${order.assignedPrinterId}`
                                  : printerChoices[0]?.key ?? '')
                              }
                              onChange={(e) =>
                                setPrinterOverrides((prev) => ({ ...prev, [order.id]: e.target.value }))
                              }
                              className="w-full px-2 py-1 text-[12px] font-semibold bg-white border border-[#111318]/20 rounded-md focus:outline-none focus:border-[#0d7a5f]"
                            >
                              {printerChoices.map((choice) => (
                                <option key={choice.key} value={choice.key}>
                                  {choice.printerName} ({choice.isJam ? 'জ্যাম' : choice.online ? 'অনলাইন' : 'অফলাইন'})
                                </option>
                              ))}
                            </select>
                            {(() => {
                              const activeKey =
                                printerOverrides[order.id] ??
                                (order.assignedComputerId && order.assignedPrinterId
                                  ? `${order.assignedComputerId}::${order.assignedPrinterId}`
                                  : '');
                              const currentChoice = printerChoices.find((c) => c.key === activeKey);
                              if (currentChoice && (!currentChoice.online || currentChoice.isJam)) {
                                return (
                                  <div className="text-[11px] font-semibold text-[#dc2626]">
                                    {currentChoice.isJam
                                      ? 'প্রিন্টারে সমস্যা — অন্যটি বেছে নিন'
                                      : 'প্রিন্টার অফলাইন — অন্যটি বেছে নিন'}
                                  </div>
                                );
                              }
                              return assignedPc ? (
                                <div className="text-[11px] text-[#111318]/50 font-normal">
                                  {assignedPc.isDemo ? 'ডেমো PC' : assignedPc.hostname}
                                </div>
                              ) : null;
                            })()}
                          </div>
                        ) : (
                          <div className="whitespace-nowrap">
                            <div>{order.assignedPrinterName || 'বরাদ্দ হয়নি'}</div>
                            {assignedPc && (
                              <div className="text-[11px] text-[#111318]/50 font-normal mt-0.5">
                                {assignedPc.isDemo ? 'ডেমো PC' : 'আসল এজেন্ট'}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <span className={`font-semibold text-[13px] ${statusColor[order.status]}`}>
                          {statusText[order.status]}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 align-top text-right whitespace-nowrap">
                        <div className="font-bold tabular-nums text-[#111318]">
                          {formatBdt(order.totalPrice)}
                        </div>
                        <div className="text-[12px] text-[#111318]/60">
                          {order.paymentMethod === 'bkash' ? 'বিকাশ' : 'ক্যাশ'} ·{' '}
                          {order.paymentStatus === 'paid' ? (
                            <span className="text-emerald-700 font-semibold">পরিশোধিত</span>
                          ) : order.paymentMethod === 'bkash' ? (
                            <span className="text-[#b45309] font-semibold">যাচাই বাকি</span>
                          ) : (
                            'বাকি'
                          )}
                        </div>
                        {order.paymentMethod === 'bkash' && order.bkashTrxId && (
                          <div className="text-[11px] font-mono text-[#e11d74] font-semibold mt-0.5">
                            Trx: {order.bkashTrxId}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {order.paymentStatus === 'unpaid' && order.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => handleMarkPaid(order.id)}
                              className="p-1.5 rounded-md border border-[#111318]/15 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              title={
                                order.paymentMethod === 'bkash'
                                  ? 'বিকাশ TrxID যাচাই করে পরিশোধিত চিহ্নিত করুন'
                                  : 'ক্যাশ পরিশোধিত চিহ্নিত করুন'
                              }
                              aria-label={`টোকেন #${order.tokenNumber} পরিশোধিত চিহ্নিত করুন`}
                            >
                              <Banknote className="w-4 h-4" />
                            </button>
                          )}
                          {order.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handlePrintSelected([order.id], getSelectedTarget(order))}
                                className="px-2.5 py-1.5 rounded-md bg-[#1a56db] text-white text-[12px] font-semibold hover:bg-[#1342ab] cursor-pointer"
                              >
                                Print
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSimulateJam(order.id)}
                                className="p-1.5 rounded-md border border-[#111318]/15 text-[#b45309] hover:bg-amber-50 cursor-pointer"
                                title="কাগজ আটকে যাওয়া পরীক্ষা করুন"
                                aria-label={`টোকেন #${order.tokenNumber} ত্রুটি পরীক্ষা করুন`}
                              >
                                <AlertTriangle className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCancel(order.id)}
                                className="p-1.5 rounded-md border border-[#111318]/15 text-[#dc2626] hover:bg-red-50 cursor-pointer"
                                title="বাতিল করুন"
                                aria-label={`টোকেন #${order.tokenNumber} বাতিল করুন`}
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {order.status === 'printing' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleRetry(order)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#0d7a5f] hover:bg-[#095f4a] text-white text-[12px] font-semibold cursor-pointer"
                                title="নির্বাচিত প্রিন্টারে পুনরায় পাঠান"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>অন্য প্রিন্টারে পাঠান</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCancel(order.id)}
                                className="p-1.5 rounded-md border border-[#111318]/15 text-[#dc2626] hover:bg-red-50 cursor-pointer"
                                title="বাতিল করুন"
                                aria-label={`টোকেন #${order.tokenNumber} বাতিল করুন`}
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {order.status === 'failed' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleRetry(order)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#111318] hover:bg-[#111318]/90 text-white text-[12px] font-semibold cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>আবার প্রিন্ট</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCancel(order.id)}
                                className="p-1.5 rounded-md border border-[#111318]/15 text-[#dc2626] hover:bg-red-50 cursor-pointer"
                                title="বাতিল করুন"
                                aria-label={`টোকেন #${order.tokenNumber} বাতিল করুন`}
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {order.status === 'completed' && (
                            <span className="inline-flex items-center gap-1 text-[12px] text-emerald-700 font-semibold">
                              <Check className="w-4 h-4" />
                              <span>হয়েছে</span>
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
