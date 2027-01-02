-- Dedicated D1 database for the exercise. Never migrate participant records into it.
CREATE TABLE IF NOT EXISTS survey (
  digest TEXT NOT NULL PRIMARY KEY CHECK (length(digest) = 64),
  code TEXT,
  version TEXT,
  notice TEXT,
  scope TEXT,
  choice TEXT,
  revision INTEGER,
  received INTEGER,
  expires INTEGER NOT NULL,
  CHECK (
    (choice IS NULL AND code IS NULL AND version IS NULL AND notice IS NULL
      AND scope IS NULL AND revision IS NULL AND received IS NULL)
    OR
    (choice IS NOT NULL AND code IS NOT NULL AND version IS NOT NULL AND notice IS NOT NULL
      AND scope IS 'difficulty' AND revision IS NOT NULL AND revision >= 1
      AND received IS NOT NULL AND expires = received + 2592000000)
  )
);
CREATE INDEX IF NOT EXISTS survey_expiry ON survey(expires);
CREATE TABLE IF NOT EXISTS maintenance (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  last_sweep INTEGER NOT NULL
);
INSERT OR IGNORE INTO maintenance VALUES (1, unixepoch() * 1000);
-- Two global counters. No visitor identifiers or addresses.
CREATE TABLE IF NOT EXISTS budget (
  lane TEXT NOT NULL PRIMARY KEY CHECK(lane IN ('save','withdraw')),
  minute INTEGER NOT NULL,
  short_count INTEGER NOT NULL,
  day INTEGER NOT NULL,
  day_count INTEGER NOT NULL
);
