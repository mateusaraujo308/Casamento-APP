CREATE TABLE records (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('budget','expense','installment','payment','vendor','quote','agenda','checklist')),
  data TEXT NOT NULL CHECK (json_valid(data)),
  related TEXT REFERENCES records(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
--> statement-breakpoint
CREATE INDEX records_related ON records(related);
--> statement-breakpoint
CREATE UNIQUE INDEX budget_category ON records(json_extract(data,'$.category')) WHERE kind='budget';
