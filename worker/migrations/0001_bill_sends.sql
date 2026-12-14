CREATE TABLE bill_sends (
  sale_id TEXT PRIMARY KEY NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sending', 'accepted')),
  message_id TEXT,
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
