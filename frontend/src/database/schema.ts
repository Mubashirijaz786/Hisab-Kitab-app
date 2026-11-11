export const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    lender_id TEXT NOT NULL,
    borrower_id TEXT NOT NULL,
    amount REAL NOT NULL,
    type TEXT NOT NULL, -- 'GIVE', 'TAKE', 'RETURN'
    notes TEXT,
    date TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    is_edited INTEGER DEFAULT 0,
    FOREIGN KEY (lender_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (borrower_id) REFERENCES users (id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS balances (
    user_id TEXT NOT NULL,
    counterparty_id TEXT NOT NULL,
    balance REAL DEFAULT 0, -- Positive means counterparty owes user, Negative means user owes counterparty
    PRIMARY KEY (user_id, counterparty_id),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (counterparty_id) REFERENCES users (id) ON DELETE CASCADE
  );
`;
