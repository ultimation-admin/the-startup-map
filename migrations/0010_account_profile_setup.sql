-- Separate a user's public account identity from optional map listings.
-- A user can now claim a person (/p/) or startup (/s/) profile before
-- providing any location, company, or other extended profile details.
ALTER TABLE profiles ADD COLUMN profile_type TEXT
  CHECK (profile_type IN ('person', 'startup'));

ALTER TABLE profiles ADD COLUMN profile_setup_completed_at TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_nocase
  ON profiles(username COLLATE NOCASE)
  WHERE username IS NOT NULL AND username <> '';

CREATE INDEX IF NOT EXISTS idx_profiles_type_username
  ON profiles(profile_type, username)
  WHERE username IS NOT NULL AND username <> '';
