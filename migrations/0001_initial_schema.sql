-- Ozzyl Printing — Cloudflare D1 (SQLite) Initial Schema
-- Run with: npx wrangler d1 execute ozzyl-printing-db --file=./migrations/0001_initial_schema.sql

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  owner_email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  password_hash TEXT,
  password_salt TEXT,
  auto_print INTEGER NOT NULL DEFAULT 0,
  sound_alert INTEGER NOT NULL DEFAULT 1,
  cash_enabled INTEGER NOT NULL DEFAULT 1,
  bkash_enabled INTEGER NOT NULL DEFAULT 0,
  bkash_merchant_number TEXT NOT NULL DEFAULT '',
  bkash_app_key_configured INTEGER NOT NULL DEFAULT 0,
  bkash_app_key TEXT,
  bkash_app_secret TEXT,
  bkash_username TEXT,
  bkash_password TEXT,
  bkash_sandbox INTEGER NOT NULL DEFAULT 1,
  pricing_json TEXT NOT NULL,
  subscription_status TEXT NOT NULL DEFAULT 'inactive' CHECK (subscription_status IN ('active', 'inactive', 'expired')),
  trial_ends_at TEXT NOT NULL,
  subscription_ends_at TEXT NOT NULL,
  referral_balance REAL NOT NULL DEFAULT 0,
  licensed_devices INTEGER NOT NULL DEFAULT 1,
  next_token_number INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_shop_id ON sessions(shop_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS computers (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  hostname TEXT NOT NULL,
  os_version TEXT NOT NULL,
  agent_version TEXT NOT NULL DEFAULT '1.0.0',
  is_demo INTEGER NOT NULL DEFAULT 0,
  agent_token_hash TEXT,
  online INTEGER NOT NULL DEFAULT 0,
  last_heartbeat_at TEXT NOT NULL,
  paired_at TEXT NOT NULL,
  last_printed_job_json TEXT,
  FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_computers_shop_id ON computers(shop_id);
CREATE INDEX IF NOT EXISTS idx_computers_token_hash ON computers(agent_token_hash);

CREATE TABLE IF NOT EXISTS printers (
  id TEXT PRIMARY KEY,
  computer_id TEXT NOT NULL,
  shop_id TEXT NOT NULL,
  name TEXT NOT NULL,
  model TEXT NOT NULL,
  connection TEXT NOT NULL DEFAULT 'USB' CHECK (connection IN ('USB', 'LAN', 'Wi-Fi')),
  supports_color INTEGER NOT NULL DEFAULT 0,
  supports_duplex INTEGER NOT NULL DEFAULT 0,
  paper_sizes_json TEXT NOT NULL DEFAULT '["A4"]',
  enabled INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'busy', 'offline', 'paper_jam')),
  total_printed_jobs INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (computer_id) REFERENCES computers(id) ON DELETE CASCADE,
  FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_printers_computer_id ON printers(computer_id);
CREATE INDEX IF NOT EXISTS idx_printers_shop_id ON printers(shop_id);

CREATE TABLE IF NOT EXISTS pairing_codes (
  code TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pairing_codes_shop_id ON pairing_codes(shop_id);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  token_number INTEGER NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  file_mime_type TEXT NOT NULL,
  file_sha256 TEXT,
  file_available INTEGER NOT NULL DEFAULT 0,
  storage_backend TEXT CHECK (storage_backend IN ('r2', 'd1') OR storage_backend IS NULL),
  total_pdf_pages INTEGER NOT NULL DEFAULT 1,
  page_range TEXT NOT NULL DEFAULT 'সব',
  selected_pages_count INTEGER NOT NULL DEFAULT 1,
  copies INTEGER NOT NULL DEFAULT 1,
  color_mode TEXT NOT NULL DEFAULT 'bw' CHECK (color_mode IN ('bw', 'color')),
  paper_size TEXT NOT NULL DEFAULT 'A4' CHECK (paper_size IN ('A4', 'A5', 'Legal', 'Letter', 'A3', 'B5', 'B4', 'A6', 'Statement', 'Tabloid')),
  print_side TEXT NOT NULL DEFAULT 'single' CHECK (print_side IN ('single', 'duplex')),
  total_sheets INTEGER NOT NULL DEFAULT 1,
  unit_price REAL NOT NULL DEFAULT 0,
  total_price REAL NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'bkash')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid', 'refunded')),
  bkash_trx_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'printing', 'completed', 'failed', 'cancelled')),
  assigned_computer_id TEXT,
  assigned_printer_id TEXT,
  assigned_printer_name TEXT,
  print_command TEXT,
  file_deleted INTEGER NOT NULL DEFAULT 0,
  file_deleted_at TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  printed_at TEXT,
  completed_at TEXT,
  expires_at TEXT NOT NULL,
  FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_orders_shop_status ON orders(shop_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_computer_status ON orders(assigned_computer_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_expires_at ON orders(expires_at);

-- Ephemeral PDF binary fallback when Cloudflare R2 bucket is not bound yet.
-- Always purged immediately on completion, cancellation, or hourly cron expiry.
CREATE TABLE IF NOT EXISTS ephemeral_files (
  order_id TEXT PRIMARY KEY,
  mime_type TEXT NOT NULL,
  file_name TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  content_base64 TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_ephemeral_files_expires_at ON ephemeral_files(expires_at);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  months INTEGER NOT NULL,
  device_count INTEGER NOT NULL,
  rate_per_device REAL NOT NULL,
  subtotal REAL NOT NULL,
  term_discount_amount REAL NOT NULL,
  referral_credit_used REAL NOT NULL,
  total_payable REAL NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('bkash', 'nagad', 'card')),
  trx_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'pending')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_invoices_shop_id ON invoices(shop_id);

CREATE TABLE IF NOT EXISTS agent_logs (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  computer_id TEXT,
  hostname TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('info', 'success', 'error')),
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_agent_logs_shop_created ON agent_logs(shop_id, created_at DESC);
