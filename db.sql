CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Profiles
--
-- Passwords are intentionally NOT stored here.
-- Supabase Auth (auth.users / GoTrue) owns credential storage: salted password
-- hashes, email confirmation, recovery tokens, and MFA. Application tables
-- only keep public profile metadata. Never store passwords or password hashes
-- in profiles, projects, or any other public schema table.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Keep the public profile synchronized with the authoritative auth user.
CREATE OR REPLACE FUNCTION public.sync_auth_user_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'avatar_url'), '')
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = EXCLUDED.full_name,
    avatar_url = EXCLUDED.avatar_url,
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_auth_user_profile_trigger ON auth.users;
CREATE TRIGGER sync_auth_user_profile_trigger
  AFTER INSERT OR UPDATE OF email, raw_user_meta_data ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.sync_auth_user_profile();

-- Backfill profiles when this schema is applied to an existing project.
INSERT INTO profiles (id, email, full_name, avatar_url)
SELECT
  id,
  email,
  NULLIF(TRIM(raw_user_meta_data ->> 'full_name'), ''),
  NULLIF(TRIM(raw_user_meta_data ->> 'avatar_url'), '')
FROM auth.users
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  project_token UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  name TEXT NOT NULL CHECK (LENGTH(TRIM(name)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Drop the legacy plaintext SSH JSONB column if a previous schema created it.
ALTER TABLE projects DROP COLUMN IF EXISTS ssh_config;

-- ---------------------------------------------------------------------------
-- Envelope-encrypted SSH credentials (data at rest)
--
-- Plaintext private keys must never be stored in the database.
-- Each private key is encrypted with a unique Data Encryption Key (DEK).
-- That DEK is then encrypted ("wrapped") by a Key Encryption Key (KEK)
-- managed outside the database (env-backed local KEK for development;
-- HashiCorp Vault / AWS KMS / Azure Key Vault in production).
--
-- Columns store ciphertext only. Non-secret connection metadata (host/port/
-- username) remains readable so the backend can connect after decrypting
-- the private key in memory.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS project_ssh_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
  host TEXT NOT NULL CHECK (LENGTH(TRIM(host)) > 0),
  port INTEGER NOT NULL DEFAULT 22 CHECK (port > 0 AND port <= 65535),
  username TEXT NOT NULL CHECK (LENGTH(TRIM(username)) > 0),
  kek_key_id TEXT NOT NULL DEFAULT 'local/v1',
  algorithm TEXT NOT NULL DEFAULT 'AES-256-GCM',
  encrypted_dek TEXT NOT NULL,
  dek_nonce TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  ciphertext_nonce TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Database-backed ingestion queue.
CREATE TABLE IF NOT EXISTS logs_pending (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  raw_payload JSONB NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS logs_processed (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_log_id UUID UNIQUE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  summary TEXT NOT NULL,
  remediation TEXT NOT NULL,
  action_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Dead-letter queue. source_log_id is intentionally not a foreign key because
-- the corresponding queue row is removed after a successful DLQ write.
CREATE TABLE IF NOT EXISTS logs_failed (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_log_id UUID NOT NULL UNIQUE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  original_payload JSONB NOT NULL,
  error_reason TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS projects_user_id_idx ON projects(user_id);
CREATE INDEX IF NOT EXISTS project_ssh_credentials_project_id_idx ON project_ssh_credentials(project_id);
CREATE INDEX IF NOT EXISTS logs_pending_ready_idx ON logs_pending(available_at, created_at);
CREATE INDEX IF NOT EXISTS logs_pending_project_id_idx ON logs_pending(project_id);
CREATE INDEX IF NOT EXISTS logs_processed_project_created_idx ON logs_processed(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS logs_failed_project_created_idx ON logs_failed(project_id, created_at DESC);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_ssh_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE logs_pending ENABLE ROW LEVEL SECURITY;
ALTER TABLE logs_processed ENABLE ROW LEVEL SECURITY;
ALTER TABLE logs_failed ENABLE ROW LEVEL SECURITY;

-- SSH ciphertext is readable only by the service role (RLS bypass).
-- Authenticated clients must never SELECT these rows through the anon key.
DROP POLICY IF EXISTS "Users can read their profile" ON profiles;
CREATE POLICY "Users can read their profile"
  ON profiles FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update their profile" ON profiles;
CREATE POLICY "Users can update their profile"
  ON profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can read their projects" ON projects;
CREATE POLICY "Users can read their projects"
  ON projects FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create their projects" ON projects;
CREATE POLICY "Users can create their projects"
  ON projects FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their projects" ON projects;
CREATE POLICY "Users can update their projects"
  ON projects FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their projects" ON projects;
CREATE POLICY "Users can delete their projects"
  ON projects FOR DELETE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can read processed logs for their projects" ON logs_processed;
CREATE POLICY "Users can read processed logs for their projects"
  ON logs_processed FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = logs_processed.project_id
        AND projects.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can read failed logs for their projects" ON logs_failed;
CREATE POLICY "Users can read failed logs for their projects"
  ON logs_failed FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = logs_failed.project_id
        AND projects.user_id = auth.uid()
    )
  );
