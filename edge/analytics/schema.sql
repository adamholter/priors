CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  ts INTEGER NOT NULL,
  event TEXT NOT NULL,
  visitor TEXT,
  session TEXT,
  user TEXT,
  path TEXT,
  referrer TEXT,
  device TEXT,
  browser TEXT,
  os TEXT,
  country TEXT,
  label TEXT,
  element TEXT,
  props TEXT
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS events_ts ON events (ts);
