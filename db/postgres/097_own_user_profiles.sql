BEGIN;
CREATE TABLE user_personal_profiles (
 user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 profile_cipher text NOT NULL CHECK(profile_cipher LIKE 'KAPI-SECRET-V1:%'),
 avatar_cipher text CHECK(avatar_cipher IS NULL OR avatar_cipher LIKE 'KAPI-SECRET-V1:%'),
 share_avatar boolean NOT NULL DEFAULT false,
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 updated_at timestamptz NOT NULL DEFAULT NOW(),
 CHECK(NOT share_avatar OR avatar_cipher IS NOT NULL)
);
ALTER TABLE user_personal_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON user_personal_profiles FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE 'REVOKE ALL ON user_personal_profiles FROM anon'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE 'REVOKE ALL ON user_personal_profiles FROM authenticated'; END IF;
END $$;
ALTER TABLE ams_live_changes DROP CONSTRAINT ams_live_changes_topic_check;
ALTER TABLE ams_live_changes ADD CONSTRAINT ams_live_changes_topic_check CHECK(topic IN ('dashboard','projects','tasks','sales','inbox','clients','finance','people','documents','cms','settings','notifications','profile'));
COMMIT;
