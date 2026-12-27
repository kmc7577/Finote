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

-- Count accepted saves, not network retries, collisions or failed inserts.
CREATE TRIGGER IF NOT EXISTS count_saves AFTER INSERT ON feedback
WHEN NEW.received IS NOT NULL
BEGIN
  INSERT INTO quota VALUES('save',NEW.received/60000,1,NEW.received/86400000,1)
  ON CONFLICT(lane) DO UPDATE SET
    m=CASE WHEN minute>=excluded.minute THEN m+1 ELSE 1 END,
    minute=MAX(minute,excluded.minute),
    d=CASE WHEN day>=excluded.day THEN d+1 ELSE 1 END,
    day=MAX(day,excluded.day);
END;
