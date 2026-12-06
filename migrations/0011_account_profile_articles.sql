CREATE TABLE IF NOT EXISTS account_profile_articles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  profile_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  blocks TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id) REFERENCES profiles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_account_profile_articles_profile
  ON account_profile_articles(profile_id, updated_at DESC);
