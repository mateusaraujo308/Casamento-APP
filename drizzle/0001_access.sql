CREATE TABLE access_accounts (
  username TEXT PRIMARY KEY CHECK (username IN ('mateus','rayssa')),
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE access_sessions (
  token_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL REFERENCES access_accounts(username) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX access_sessions_expiry ON access_sessions(expires_at);
--> statement-breakpoint
CREATE TABLE access_attempts (
  username TEXT PRIMARY KEY,
  window INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);

