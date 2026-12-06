CREATE TABLE IF NOT EXISTS communities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  members_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT OR IGNORE INTO communities (id, name, slug, description) VALUES
  ('startups', 'startups', 'startups', 'General startup ecosystem discussions'),
  ('genai', 'genai', 'genai', 'Building and scaling AI products'),
  ('saas', 'saas', 'saas', 'SaaS metrics, pricing, and go-to-market'),
  ('founders', 'founders', 'founders', 'Peer support for founders'),
  ('vc-deals', 'vc-deals', 'vc-deals', 'Pitch decks, term sheets, and angel investing'),
  ('engineering', 'engineering', 'engineering', 'Product engineering and system design'),
  ('d2c', 'd2c', 'd2c', 'Supply chain, branding, and D2C growth'),
  ('hiring', 'hiring', 'hiring', 'Early-stage startup hiring and roles');
