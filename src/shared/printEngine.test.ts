import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSumatraPrintArgs,
  formatSumatraCommandPreview,
  inferConnectionType,
  isVirtualOrUnsupportedPrinter,
  normalizeDiscoveredPrinters,
  normalizePageRangeForSumatra,
} from './printEngine';

test('filters out virtual, Fax, PDF, and POS receipt printers', () => {
  assert.equal(isVirtualOrUnsupportedPrinter('Microsoft Print to PDF'), true);
  assert.equal(isVirtualOrUnsupportedPrinter('Microsoft XPS Document Writer'), true);
  assert.equal(isVirtualOrUnsupportedPrinter('Fax'), true);
  assert.equal(isVirtualOrUnsupportedPrinter('Send To OneNote 16'), true);
  assert.equal(isVirtualOrUnsupportedPrinter('XP-58 Thermal Receipt Printer'), true);
  assert.equal(isVirtualOrUnsupportedPrinter('Canon imageRUNNER 2520'), false);
  assert.equal(isVirtualOrUnsupportedPrinter('Epson L3250 Series'), false);
});

test('infers USB, LAN, and Wi-Fi connection from Windows port name', () => {
  assert.equal(inferConnectionType('USB001'), 'USB');
  assert.equal(inferConnectionType('IP_192.168.1.50'), 'LAN');
  assert.equal(inferConnectionType('WSD-94f2a8c'), 'Wi-Fi');
});

test('normalizes Windows Get-Printer output into Mudron printer devices', () => {
  const normalized = normalizeDiscoveredPrinters([
    { Name: 'Microsoft Print to PDF', DriverName: 'Microsoft Print To PDF', PortName: 'PORTPROMPT:' },
    { Name: 'Canon iR 2520', DriverName: 'Canon Generic Plus PCL6', PortName: 'IP_192.168.0.20', PrinterStatus: 'Normal' },
    { Name: 'Epson L3250', DriverName: 'EPSON L3250 Series', PortName: 'USB002', PrinterStatus: 'Offline' },
  ]);

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].name, 'Canon iR 2520');
  assert.equal(normalized[0].connection, 'LAN');
  assert.equal(normalized[0].supportsColor, false);
  assert.equal(normalized[0].supportsDuplex, true);
  assert.deepEqual(normalized[0].paperSizes, ['A4', 'A5', 'Legal', 'Letter', 'A3']);
  assert.equal(normalized[0].status, 'ready');

  assert.equal(normalized[1].name, 'Epson L3250');
  assert.equal(normalized[1].supportsColor, true);
  assert.deepEqual(normalized[1].paperSizes, ['A4', 'A5', 'Legal', 'Letter']);
  assert.equal(normalized[1].status, 'offline');
});

test('maps real Windows driver PaperSizes for all SumatraPDF-supported paper formats', () => {
  const normalized = normalizeDiscoveredPrinters([
    {
      Name: 'Canon LBP6030/6040/6018L',
      DriverName: 'Canon LBP6030',
      PortName: 'USB001',
      PrinterStatus: 'Normal',
      PaperSizes: ['A4 A4', 'A5 A5', 'B5 (JIS) B5', 'Letter Letter', 'Legal Legal', 'A6 A6', 'Statement Statement'],
    },
  ]);

  assert.equal(normalized.length, 1);
  assert.deepEqual(normalized[0].paperSizes, ['A4', 'A5', 'Legal', 'Letter', 'B5', 'A6', 'Statement']);
});

test('builds exact SumatraPDF silent print CLI command with page range, duplex, color, paper, and copies', () => {
  assert.equal(normalizePageRangeForSumatra('সব'), null);
  assert.equal(normalizePageRangeForSumatra('১-৩, ৫'), '1-3,5');

  const args = buildSumatraPrintArgs({
    printerName: 'Canon iR 2520',
    filePath: 'C:\\Temp\\MudronJobs\\token-28.pdf',
    copies: 3,
    colorMode: 'bw',
    paperSize: 'Legal',
    printSide: 'duplex',
    pageRange: '1-4, 6',
  });

  assert.deepEqual(args, [
    '-print-to',
    'Canon iR 2520',
    '-print-settings',
    '1-4,6,duplexlong,monochrome,paper=Legal,fit,3x',
    '-silent',
    'C:\\Temp\\MudronJobs\\token-28.pdf',
  ]);

  const preview = formatSumatraCommandPreview({
    printerName: 'Epson L3250',
    filePath: 'C:\\Temp\\cv.pdf',
    copies: 1,
    colorMode: 'color',
    paperSize: 'A4',
    printSide: 'single',
    pageRange: 'সব',
  });
  assert.match(preview, /^SumatraPDF\.exe -print-to "Epson L3250"/);
  assert.match(preview, /simplex,color,paper=A4,fit,1x/);
});
