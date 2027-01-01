-- Expand orders.paper_size CHECK constraint to support A4, A5, Legal, Letter, A3, B5, A6, Statement
PRAGMA foreign_keys = OFF;

CREATE TABLE IF NOT EXISTS orders_new (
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

INSERT INTO orders_new SELECT * FROM orders;
DROP TABLE orders;
ALTER TABLE orders_new RENAME TO orders;

CREATE INDEX IF NOT EXISTS idx_orders_shop_status ON orders(shop_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_computer_status ON orders(assigned_computer_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_expires_at ON orders(expires_at);

PRAGMA foreign_keys = ON;
