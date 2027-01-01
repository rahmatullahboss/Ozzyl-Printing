import type { ColorMode, PaperSize, PrintSide } from './types.ts';

export interface WindowsPrinterRaw {
  Name: string;
  DriverName?: string;
  PortName?: string;
  PrinterStatus?: string | number;
  Shared?: boolean;
  Duplex?: boolean;
  Color?: boolean;
  PaperSizes?: string[];
}

export interface DiscoveredPrinter {
  name: string;
  model: string;
  connection: 'USB' | 'LAN' | 'Wi-Fi';
  supportsColor: boolean;
  supportsDuplex: boolean;
  paperSizes: PaperSize[];
  status: 'ready' | 'offline' | 'paper_jam';
}

const VIRTUAL_PRINTER_PATTERNS = [
  /microsoft print to pdf/i,
  /microsoft xps/i,
  /\bonenote\b/i,
  /\bfax\b/i,
  /send to onenote/i,
  /adobe pdf/i,
  /foxit.*pdf/i,
  /cutepdf/i,
  /primopdf/i,
  /pdfcreator/i,
  /\bpos[-\s]?\d*/i,
  /\bthermal\b/i,
  /\breceipt\b/i,
  /\bbarcode\b/i,
  /\bzebra\b/i,
];

export function isVirtualOrUnsupportedPrinter(name: string, driverName = ''): boolean {
  const combined = `${name} ${driverName}`.trim();
  if (!combined) return true;
  return VIRTUAL_PRINTER_PATTERNS.some((pattern) => pattern.test(combined));
}

export function inferConnectionType(portName = ''): 'USB' | 'LAN' | 'Wi-Fi' {
  const port = portName.toUpperCase();
  if (port.includes('USB') || port.includes('DOT4')) return 'USB';
  if (port.includes('WSD') || port.includes('WIFI') || port.includes('WI-FI')) return 'Wi-Fi';
  if (port.includes('IP_') || port.includes('TCP') || port.includes('RAW') || port.includes('LPR')) {
    return 'LAN';
  }
  return 'USB';
}

export function normalizeDiscoveredPrinters(rawList: WindowsPrinterRaw[]): DiscoveredPrinter[] {
  const results: DiscoveredPrinter[] = [];
  for (const raw of rawList) {
    if (!raw?.Name || isVirtualOrUnsupportedPrinter(raw.Name, raw.DriverName)) continue;

    const statusStr = String(raw.PrinterStatus ?? '').toLowerCase();
    const status: DiscoveredPrinter['status'] =
      statusStr.includes('jam') || statusStr.includes('error')
        ? 'paper_jam'
        : statusStr.includes('offline') || statusStr === '7'
          ? 'offline'
          : 'ready';

    const paperSizes: PaperSize[] = ['A4'];
    const addSize = (s: PaperSize) => {
      if (!paperSizes.includes(s)) paperSizes.push(s);
    };
    const rawSizes = (raw.PaperSizes ?? []).map((s) => String(s).toLowerCase());
    if (rawSizes.length > 0) {
      if (rawSizes.some((s) => /\ba5\b|iso\s*a5/.test(s))) addSize('A5');
      if (rawSizes.some((s) => /\blegal\b/.test(s))) addSize('Legal');
      if (rawSizes.some((s) => /\bletter\b/.test(s) && !/half/.test(s))) addSize('Letter');
      if (rawSizes.some((s) => /\ba3\b|iso\s*a3/.test(s))) addSize('A3');
      if (rawSizes.some((s) => /\bb5\b|jis\s*b5/.test(s))) addSize('B5');
      if (rawSizes.some((s) => /\bb4\b|jis\s*b4/.test(s))) addSize('B4');
      if (rawSizes.some((s) => /\ba6\b|iso\s*a6/.test(s))) addSize('A6');
      if (rawSizes.some((s) => /\bstatement\b|half\s*letter/.test(s))) addSize('Statement');
      if (rawSizes.some((s) => /\btabloid\b|ledger/.test(s))) addSize('Tabloid');
    } else {
      // Universal fallback when a printer driver does not report supported PaperSizes:
      // all standard office/shop printers support A4, A5, Legal, and Letter.
      addSize('A5');
      addSize('Legal');
      addSize('Letter');
    }
    if (rawSizes.some((s) => s.includes('legal')) || /ir\s*2\d|mp\s*2\d|bizhub|taskalfa|laserjet|e-studio/i.test(raw.Name)) {
      addSize('Legal');
    }
    if (rawSizes.some((s) => s.includes('a3')) || /ir\s*2\d|image?runner|mp\s*2\d|im\s*2\d|bizhub|taskalfa|e-studio|ar-6\d|l1800/i.test(raw.Name)) {
      addSize('A3');
    }

    const supportsColor =
      typeof raw.Color === 'boolean'
        ? raw.Color
        : /ecotank|l3250|l3210|l8050|l1800|pixma|smart tank|ink tank|color|colour/i.test(raw.Name);

    const supportsDuplex =
      typeof raw.Duplex === 'boolean'
        ? raw.Duplex
        : /dn\b|dw\b|fdw\b|duplex|ir\s*2\d|mp\s*2\d|bizhub|taskalfa/i.test(raw.Name);

    results.push({
      name: raw.Name.trim(),
      model: (raw.DriverName || raw.Name).trim(),
      connection: inferConnectionType(raw.PortName),
      supportsColor,
      supportsDuplex,
      paperSizes,
      status,
    });
  }
  return results;
}

export function normalizePageRangeForSumatra(rangeInput: string): string | null {
  const trimmed = rangeInput.trim();
  if (!trimmed || trimmed.toLowerCase() === 'all' || trimmed === 'সব') {
    return null;
  }
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const ascii = trimmed
    .replace(/[০-৯]/g, (ch) => {
      const idx = bnDigits.indexOf(ch);
      return idx >= 0 ? String(idx) : ch;
    })
    .replace(/\s+/g, '');
  return /^[0-9,\-]+$/.test(ascii) ? ascii : null;
}

export interface SumatraPrintJob {
  printerName: string;
  filePath: string;
  copies: number;
  colorMode: ColorMode;
  paperSize: PaperSize;
  printSide: PrintSide;
  pageRange: string;
}

/**
 * Builds the exact SumatraPDF silent CLI arguments used by Mudron Print Agent.
 * Reference: mudron.org/terms §6 ("প্রিন্টের জন্য এটি ওপেন সোর্স SumatraPDF সফটওয়্যার ব্যবহার করে")
 */
export function buildSumatraPrintArgs(job: SumatraPrintJob): string[] {
  const settings: string[] = [];

  const pageRange = normalizePageRangeForSumatra(job.pageRange);
  if (pageRange) settings.push(pageRange);

  settings.push(job.printSide === 'duplex' ? 'duplexlong' : 'simplex');
  settings.push(job.colorMode === 'color' ? 'color' : 'monochrome');
  settings.push(`paper=${job.paperSize}`);
  settings.push('fit');
  settings.push(`${Math.max(1, Math.floor(job.copies))}x`);

  return [
    '-print-to',
    job.printerName,
    '-print-settings',
    settings.join(','),
    '-silent',
    job.filePath,
  ];
}

export function formatSumatraCommandPreview(job: SumatraPrintJob): string {
  const args = buildSumatraPrintArgs(job).map((arg) =>
    /[\s,]/.test(arg) ? `"${arg}"` : arg,
  );
  return `SumatraPDF.exe ${args.join(' ')}`;
}
