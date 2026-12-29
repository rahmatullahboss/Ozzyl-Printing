-- Optional demo seed for Ozzyl Printing D1 database.
-- Run with: npx wrangler d1 execute ozzyl-printing-db --file=./migrations/0002_seed_demo.sql

INSERT OR IGNORE INTO shops (
  id, slug, name, owner_name, owner_email, phone, address,
  password_hash, password_salt,
  auto_print, sound_alert, cash_enabled, bkash_enabled,
  bkash_merchant_number, bkash_app_key_configured,
  pricing_json, subscription_status, trial_ends_at, subscription_ends_at,
  referral_balance, licensed_devices, next_token_number, created_at
) VALUES (
  'shop-nilkhet-1',
  'demo-print',
  'নিউ প্রিন্ট কর্নার',
  'রাফি আহমেদ',
  'rafi@newprintcorner.com',
  '01711-234567',
  'দোকান ১৪, নীলক্ষেত বই মার্কেট, ঢাকা-১২০৫',
  NULL,
  NULL,
  0, 1, 1, 1,
  '01711-234567', 1,
  '{"bwA4Single":3,"bwA4Duplex":5,"colorA4Single":10,"colorA4Duplex":18,"legalMultiplier":1.5,"a3Multiplier":2}',
  'active',
  datetime('now', '+14 days'),
  datetime('now', '+30 days'),
  600, 2, 33,
  datetime('now', '-3 days')
);

INSERT OR IGNORE INTO computers (
  id, shop_id, hostname, os_version, agent_version, is_demo, agent_token_hash,
  online, last_heartbeat_at, paired_at, last_printed_job_json
) VALUES (
  'pc-counter-1',
  'shop-nilkhet-1',
  'COUNTER-PC-01',
  'Windows 10 Pro (64-bit)',
  '1.0.0',
  1,
  NULL,
  1,
  datetime('now'),
  datetime('now', '-3 days'),
  '{"tokenNumber":27,"fileName":"assignment-final.pdf","printerName":"Canon iR 2520","at":"2026-01-01T10:00:00.000Z"}'
);

INSERT OR IGNORE INTO printers (
  id, computer_id, shop_id, name, model, connection,
  supports_color, supports_duplex, paper_sizes_json,
  enabled, status, total_printed_jobs
) VALUES
  ('prt-canon-2520', 'pc-counter-1', 'shop-nilkhet-1', 'Canon iR 2520', 'Canon imageRUNNER 2520', 'LAN', 0, 1, '["A4","Legal","A3"]', 1, 'ready', 142),
  ('prt-epson-l3250', 'pc-counter-1', 'shop-nilkhet-1', 'Epson L3250', 'Epson EcoTank L3250', 'Wi-Fi', 1, 0, '["A4"]', 1, 'ready', 58);

INSERT OR IGNORE INTO invoices (
  id, shop_id, months, device_count, rate_per_device,
  subtotal, term_discount_amount, referral_credit_used, total_payable,
  payment_method, trx_id, status, created_at
) VALUES (
  'inv-demo-01',
  'shop-nilkhet-1',
  1, 2, 300,
  600, 0, 0, 600,
  'bkash', 'OZL84K92MP', 'paid',
  datetime('now', '-2 days')
);

INSERT OR IGNORE INTO agent_logs (
  id, shop_id, computer_id, hostname, level, message, created_at
) VALUES (
  'log-demo-seed',
  'shop-nilkhet-1',
  'pc-counter-1',
  'COUNTER-PC-01',
  'success',
  'ডেমো প্রিন্ট এজেন্ট Cloudflare D1 ডাটাবেসে সক্রিয় আছে।',
  datetime('now')
);
