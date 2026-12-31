-- Fase 5 · ativação dos agentes somente no QA (decisão do titular em 31/12/2026).
-- Aditiva: cria tabelas novas. Não altera tabelas existentes.
CREATE TABLE IF NOT EXISTS agent_runs (
  day TEXT PRIMARY KEY,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  trigger TEXT NOT NULL,
  status TEXT NOT NULL,
  ai_status TEXT NOT NULL,
  summary TEXT
);
CREATE TABLE IF NOT EXISTS agent_approvals (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  decided_by TEXT,
  decided_at INTEGER,
  executed INTEGER NOT NULL DEFAULT 0,
  execution TEXT
);
CREATE INDEX IF NOT EXISTS agent_approvals_status ON agent_approvals(status, day);
CREATE TABLE IF NOT EXISTS agent_audit (
  seq INTEGER PRIMARY KEY,
  day TEXT NOT NULL,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  outcome TEXT NOT NULL,
  reason TEXT NOT NULL,
  prev TEXT NOT NULL,
  hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_ai_ledger (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  month TEXT NOT NULL,
  actor TEXT NOT NULL,
  model TEXT NOT NULL,
  reserved_micro INTEGER NOT NULL,
  charge_micro INTEGER,
  input_tokens INTEGER,
  output_tokens INTEGER,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS agent_ai_ledger_month ON agent_ai_ledger(month, day);
CREATE TABLE IF NOT EXISTS agent_outbox (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT,
  created_at INTEGER NOT NULL,
  sent_at INTEGER
);
CREATE TABLE IF NOT EXISTS agent_shop_sim (
  sku TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  approval_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_reply_sim (
  id TEXT PRIMARY KEY,
  approval_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
