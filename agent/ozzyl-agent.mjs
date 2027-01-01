#!/usr/bin/env node
/**
 * Ozzyl Printing Agent v1.2.2 (Cross-platform Node.js 22+)
 * Usage:
 *   node ozzyl-agent.mjs --server https://printing.ozzyl.com --code ABC123
 *   node ozzyl-agent.mjs   (after first pairing)
 */
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const AGENT_VERSION = '1.2.2';
const CONFIG_DIR = path.join(os.homedir(), '.ozzyl-print-agent');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
const TEMP_JOB_DIR = path.join(os.tmpdir(), 'ozzyl-print-jobs');

fs.mkdirSync(CONFIG_DIR, { recursive: true });
fs.mkdirSync(TEMP_JOB_DIR, { recursive: true });

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

const defaultServer = '__SERVER_URL__'.startsWith('__') ? 'https://printing.ozzyl.com' : '__SERVER_URL__';
const serverUrl = (parseArg('--server') || process.env.OZZYL_API || defaultServer).replace(/\/$/, '');
const pairingCodeArg = parseArg('--code') || process.argv[2];

function loadConfig() {
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    } catch {
      return null;
    }
  }
  return null;
}

function saveConfig(cfg) {
  const tmpFile = `${CONFIG_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(cfg, null, 2), 'utf8');
  fs.renameSync(tmpFile, CONFIG_FILE);
}

function secureDelete(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      const size = Math.min(fs.statSync(filePath).size, 1024 * 1024);
      if (size > 0) fs.writeFileSync(filePath, Buffer.alloc(size, 0));
      fs.unlinkSync(filePath);
    }
  } catch {
    // Best-effort cleanup
  }
}

// Crash recovery: wipe any orphan temp print files from prior runs
try {
  for (const name of fs.readdirSync(TEMP_JOB_DIR)) {
    secureDelete(path.join(TEMP_JOB_DIR, name));
  }
} catch {}

async function discoverLocalPrinters() {
  if (process.platform === 'win32') {
    try {
      const psCmd = [
        'Add-Type -AssemblyName System.Drawing;',
        '$res = @();',
        'foreach ($p in (Get-Printer)) {',
        '  $ps = New-Object System.Drawing.Printing.PrinterSettings;',
        '  $ps.PrinterName = $p.Name;',
        '  $sizes = @();',
        '  if ($ps.IsValid) { $sizes = @($ps.PaperSizes | ForEach-Object { "$($_.PaperName) $($_.Kind)".Trim() } | Select-Object -Unique) }',
        '  if ($sizes.Count -eq 0) { $sizes = @("A4","A5","Legal","Letter") }',
        '  $res += [pscustomobject]@{ Name=$p.Name; DriverName=$p.DriverName; PortName=$p.PortName; PrinterStatus="$($p.PrinterStatus)"; PaperSizes=$sizes }',
        '};',
        '$res | ConvertTo-Json -Depth 4 -Compress',
      ].join(' ');
      const { stdout } = await execFileAsync('powershell.exe', [
        '-NoProfile',
        '-Command',
        psCmd,
      ], { timeout: 15_000 });
      const parsed = JSON.parse(stdout.trim() || '[]');
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      return [];
    }
  }
  try {
    const { stdout } = await execFileAsync('lpstat', ['-p'], { timeout: 10_000 });
    return stdout
      .split('\n')
      .filter((line) => line.startsWith('printer '))
      .map((line) => ({
        Name: line.split(' ')[1],
        DriverName: 'CUPS Printer',
        PortName: 'USB',
        PrinterStatus: line.includes('disabled') ? 'Offline' : 'Normal',
      }));
  } catch {
    return [
      {
        Name: 'Ozzyl Virtual Printer (Local Test)',
        DriverName: 'Node.js Loopback Printer',
        PortName: 'USB001',
        PrinterStatus: 'Normal',
        Color: true,
        Duplex: true,
      },
    ];
  }
}

async function pair(code) {
  const printers = await discoverLocalPrinters();
  const res = await fetch(`${serverUrl}/api/agent/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      code,
      hostname: os.hostname(),
      osVersion: `${os.type()} ${os.release()} (${os.arch()})`,
      agentVersion: AGENT_VERSION,
      printers,
    }),
  });
  const data = await res.json();
  if (res.status === 402) {
    throw new Error(`SUBSCRIPTION REQUIRED: ${data.error || 'সক্রিয় সাবস্ক্রিপশন ছাড়া এজেন্ট ব্যবহার করা যাবে না।'}`);
  }
  if (!res.ok) throw new Error(data.error || 'Pairing failed');
  const cfg = {
    serverUrl,
    computerId: data.computer.id,
    shopId: data.computer.shopId,
    hostname: data.computer.hostname,
    agentToken: data.agentToken,
  };
  saveConfig(cfg);
  console.log(`Paired as ${cfg.hostname} (${cfg.computerId})`);
  return cfg;
}

async function printJobLocally(job, localPath) {
  const settings = [];
  if (job.pageRange && job.pageRange !== 'all' && job.pageRange !== 'সব') {
    const ascii = String(job.pageRange)
      .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
      .replace(/\s+/g, '');
    if (/^[0-9,\-]+$/.test(ascii)) settings.push(ascii);
  }
  settings.push(job.printSide === 'duplex' ? 'duplexlong' : 'simplex');
  settings.push(job.colorMode === 'color' ? 'color' : 'monochrome');
  settings.push(`paper=${job.paperSize || 'A4'}`);
  settings.push('fit');
  settings.push(`${Math.max(1, Number(job.copies) || 1)}x`);

  if (process.platform === 'win32') {
    const sumatra = path.join(process.env.APPDATA || '', 'OzzylPrintAgent', 'SumatraPDF.exe');
    if (fs.existsSync(sumatra)) {
      await execFileAsync(
        sumatra,
        ['-print-to', job.printerName, '-print-settings', settings.join(','), '-silent', localPath],
        { timeout: 120_000 },
      );
      return;
    }
  }
  console.log(`[DRY-RUN / PRINT] SumatraPDF.exe -print-to "${job.printerName}" -print-settings "${settings.join(',')}" -silent "${localPath}"`);
  await new Promise((r) => setTimeout(r, 900));
}

async function run() {
  let config = loadConfig();
  if (!config || !config.agentToken || (pairingCodeArg && /^[A-Za-z0-9]{6}$/.test(pairingCodeArg))) {
    if (!pairingCodeArg) {
      console.error('Usage: node ozzyl-agent.mjs --server <URL> --code <6-CHAR-CODE>');
      process.exit(1);
    }
    config = await pair(pairingCodeArg);
  }

  const headers = {
    Authorization: `Bearer ${config.agentToken}`,
    'X-Ozzyl-Agent-Token': config.agentToken,
  };

  console.log(`Ozzyl Printing Agent v${AGENT_VERSION} connected to ${config.serverUrl} as ${config.hostname}`);
  let lastHeartbeat = 0;
  let inFlight = false;
  const processedJobs = new Map();

  setInterval(async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      if (processedJobs.size > 200) {
        const cutoff = Date.now() - 3_600_000;
        for (const [k, ts] of processedJobs) {
          if (ts < cutoff) processedJobs.delete(k);
        }
      }

      if (Date.now() - lastHeartbeat > 20_000) {
        const printers = await discoverLocalPrinters();
        const hbRes = await fetch(`${config.serverUrl}/api/agent/heartbeat`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(15_000),
          body: JSON.stringify({ computerId: config.computerId, agentVersion: AGENT_VERSION, printers }),
        });
        if (hbRes.status === 402) {
          const err = await hbRes.json().catch(() => ({}));
          console.error('[LOCKED - 402] Active subscription required:', err.error || 'Please renew in Billing.');
          return;
        }
        lastHeartbeat = Date.now();
      }

      const res = await fetch(`${config.serverUrl}/api/agent/jobs?computerId=${encodeURIComponent(config.computerId)}`, {
        headers,
        signal: AbortSignal.timeout(15_000),
      });
      if (res.status === 402) {
        const err = await res.json().catch(() => ({}));
        console.error('[LOCKED - 402] Active subscription required:', err.error || 'Please renew in Billing.');
        return;
      }
      if (!res.ok) return;
      const { jobs } = await res.json();

      for (const job of jobs || []) {
        if (!job?.id || processedJobs.has(job.id)) continue;
        processedJobs.set(job.id, Date.now());

        const ext = path.extname(job.fileName || '') || '.pdf';
        const localPath = path.join(TEMP_JOB_DIR, `token-${job.tokenNumber}-${job.id}${ext}`);
        try {
          if (!job.printerName) throw new Error('No printer assigned to this job.');
          if (job.fileAvailable === false) throw new Error('Print file is no longer available on server.');

          const fileRes = await fetch(`${config.serverUrl}/api/agent/jobs/${encodeURIComponent(job.id)}/file`, {
            headers,
            signal: AbortSignal.timeout(60_000),
          });
          if (!fileRes.ok) {
            throw new Error(`Failed to download print file (HTTP ${fileRes.status}).`);
          }
          const buf = Buffer.from(await fileRes.arrayBuffer());
          if (buf.length === 0) throw new Error('Downloaded print file is empty.');
          if (job.fileSha256) {
            const actualHash = crypto.createHash('sha256').update(buf).digest('hex');
            if (actualHash !== String(job.fileSha256).trim().toLowerCase()) {
              throw new Error('File integrity check (SHA-256) failed.');
            }
          }
          fs.writeFileSync(localPath, buf);

          await printJobLocally(job, localPath);

          await fetch(`${config.serverUrl}/api/agent/jobs/${encodeURIComponent(job.id)}/status`, {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(15_000),
            body: JSON.stringify({ status: 'completed', computerId: config.computerId }),
          });
          console.log(`Token #${job.tokenNumber} completed — file securely wiped.`);
        } catch (err) {
          await fetch(`${config.serverUrl}/api/agent/jobs/${encodeURIComponent(job.id)}/status`, {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(15_000),
            body: JSON.stringify({
              status: 'failed',
              computerId: config.computerId,
              errorMessage: err instanceof Error ? err.message : String(err),
            }),
          }).catch(() => {});
        } finally {
          secureDelete(localPath);
        }
      }
    } catch (err) {
      console.error('Poll error:', err instanceof Error ? err.message : err);
    } finally {
      inFlight = false;
    }
  }, 3000);
}

run().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
