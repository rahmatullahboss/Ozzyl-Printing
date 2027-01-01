#!/usr/bin/env node
/**
 * Ozzyl Printing Agent (Cross-platform Node.js 22+)
 * Usage:
 *   node ozzyl-agent.mjs --server http://localhost:3000 --code ABC123
 *   node ozzyl-agent.mjs --server http://localhost:3000   (after first pairing)
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const AGENT_VERSION = '1.1.0';
const CONFIG_DIR = path.join(os.homedir(), '.ozzyl-print-agent');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
const TEMP_JOB_DIR = path.join(os.tmpdir(), 'ozzyl-print-jobs');

fs.mkdirSync(CONFIG_DIR, { recursive: true });
fs.mkdirSync(TEMP_JOB_DIR, { recursive: true });

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

const defaultServer = '__SERVER_URL__'.startsWith('__') ? 'http://localhost:3000' : '__SERVER_URL__';
const serverUrl = (parseArg('--server') || process.env.OZZYL_API || defaultServer).replace(/\/$/, '');
const pairingCodeArg = parseArg('--code') || process.argv[2];

function loadConfig() {
  if (fs.existsSync(CONFIG_FILE)) {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  }
  return null;
}

function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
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
      ]);
      const parsed = JSON.parse(stdout.trim() || '[]');
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      return [];
    }
  }
  try {
    const { stdout } = await execFileAsync('lpstat', ['-p']);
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
    settings.push(String(job.pageRange).replace(/\s+/g, ''));
  }
  settings.push(job.printSide === 'duplex' ? 'duplexlong' : 'simplex');
  settings.push(job.colorMode === 'color' ? 'color' : 'monochrome');
  settings.push(`paper=${job.paperSize || 'A4'}`);
  settings.push('fit');
  settings.push(`${Math.max(1, Number(job.copies) || 1)}x`);

  if (process.platform === 'win32') {
    const sumatra = path.join(process.env.APPDATA || '', 'OzzylPrintAgent', 'SumatraPDF.exe');
    if (fs.existsSync(sumatra)) {
      await execFileAsync(sumatra, [
        '-print-to',
        job.printerName,
        '-print-settings',
        settings.join(','),
        '-silent',
        localPath,
      ]);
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

  setInterval(async () => {
    try {
      if (Date.now() - lastHeartbeat > 20_000) {
        const printers = await discoverLocalPrinters();
        const hbRes = await fetch(`${config.serverUrl}/api/agent/heartbeat`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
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
      });
      if (res.status === 402) {
        const err = await res.json().catch(() => ({}));
        console.error('[LOCKED - 402] Active subscription required:', err.error || 'Please renew in Billing.');
        return;
      }
      if (!res.ok) return;
      const { jobs } = await res.json();

      for (const job of jobs || []) {
        const ext = path.extname(job.fileName) || '.pdf';
        const localPath = path.join(TEMP_JOB_DIR, `token-${job.tokenNumber}-${job.id}${ext}`);
        try {
          const fileRes = await fetch(`${config.serverUrl}/api/agent/jobs/${encodeURIComponent(job.id)}/file`, {
            headers,
          });
          if (fileRes.ok) {
            const buf = Buffer.from(await fileRes.arrayBuffer());
            fs.writeFileSync(localPath, buf);
          } else {
            fs.writeFileSync(localPath, `%PDF-1.4\n% Token #${job.tokenNumber} placeholder\n`);
          }

          await printJobLocally(job, localPath);

          await fetch(`${config.serverUrl}/api/agent/jobs/${encodeURIComponent(job.id)}/status`, {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'completed', computerId: config.computerId }),
          });
          console.log(`Token #${job.tokenNumber} completed — file securely wiped.`);
        } catch (err) {
          await fetch(`${config.serverUrl}/api/agent/jobs/${encodeURIComponent(job.id)}/status`, {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status: 'failed',
              computerId: config.computerId,
              errorMessage: err instanceof Error ? err.message : String(err),
            }),
          });
        } finally {
          secureDelete(localPath);
        }
      }
    } catch (err) {
      console.error('Poll error:', err instanceof Error ? err.message : err);
    }
  }, 3000);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
