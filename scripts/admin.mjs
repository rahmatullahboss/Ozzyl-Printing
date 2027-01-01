#!/usr/bin/env node
// Ozzyl Printing — Local Admin CLI Helper
// Usage:
//   node scripts/admin.mjs pending
//   node scripts/admin.mjs approve <invoiceId>
//   node scripts/admin.mjs reset-password <shopId> <newPassword>

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const API_BASE = process.env.OZZYL_API_BASE || 'https://printing.ozzyl.com';

function loadAdminSecret() {
  if (process.env.ADMIN_SECRET) return process.env.ADMIN_SECRET.trim();
  const envFile = path.resolve(process.cwd(), '.env.admin');
  if (fs.existsSync(envFile)) {
    const lines = fs.readFileSync(envFile, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*ADMIN_SECRET\s*=\s*(.+?)\s*$/);
      if (m) return m[1].replace(/^['"]|['"]$/g, '').trim();
    }
  }
  return '';
}

const [, , command, arg1, arg2] = process.argv;

if (!command || command === 'help' || command === '--help') {
  console.log(`Ozzyl Printing Admin CLI
Commands:
  node scripts/admin.mjs pending
  node scripts/admin.mjs approve <invoiceId>
  node scripts/admin.mjs reset-password <shopId> <newPassword>
`);
  process.exit(0);
}

if (command === 'pending') {
  const sql =
    "SELECT i.id, i.shop_id, s.name AS shop_name, s.phone, i.months, i.device_count, i.total_payable, i.payment_method, i.trx_id, i.created_at FROM invoices i JOIN shops s ON s.id = i.shop_id WHERE i.status = 'pending' ORDER BY i.created_at DESC;";
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'print', '--remote', '--command', sql], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  console.log(out);
  process.exit(0);
}

const secret = loadAdminSecret();
if (!secret) {
  console.error('Error: ADMIN_SECRET not found in environment or .env.admin');
  process.exit(1);
}

if (command === 'approve') {
  if (!arg1) {
    console.error('Usage: node scripts/admin.mjs approve <invoiceId>');
    process.exit(1);
  }
  const res = await fetch(`${API_BASE}/api/admin/invoices/${encodeURIComponent(arg1)}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}` },
  });
  const data = await res.json().catch(() => ({}));
  console.log(`HTTP ${res.status}`, JSON.stringify(data, null, 2));
  process.exit(res.ok ? 0 : 1);
}

if (command === 'reset-password') {
  if (!arg1 || !arg2) {
    console.error('Usage: node scripts/admin.mjs reset-password <shopId> <newPassword>');
    process.exit(1);
  }
  const res = await fetch(`${API_BASE}/api/admin/shops/${encodeURIComponent(arg1)}/reset-password`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ newPassword: arg2 }),
  });
  const data = await res.json().catch(() => ({}));
  console.log(`HTTP ${res.status}`, JSON.stringify(data, null, 2));
  process.exit(res.ok ? 0 : 1);
}

console.error(`Unknown command: ${command}`);
process.exit(1);
