CREATE TABLE IF NOT EXISTS feedback (
  digest TEXT PRIMARY KEY NOT NULL,
  code TEXT, version TEXT, choice TEXT, notice TEXT, received INTEGER,
  expires INTEGER NOT NULL,
  CHECK ((code IS NULL AND version IS NULL AND choice IS NULL AND notice IS NULL AND received IS NULL)
      OR (code IS NOT NULL AND version IS NOT NULL AND choice IS NOT NULL AND notice IS NOT NULL AND received IS NOT NULL AND received < expires))
);
CREATE INDEX IF NOT EXISTS by_expiry ON feedback(expires);
CREATE TABLE IF NOT EXISTS heartbeat (id INTEGER PRIMARY KEY CHECK(id=1), last_ok INTEGER NOT NULL);
INSERT OR IGNORE INTO heartbeat VALUES (1,unixepoch()*1000);
CREATE TABLE IF NOT EXISTS quota (lane TEXT PRIMARY KEY, minute INTEGER, m INTEGER, day INTEGER, d INTEGER);
