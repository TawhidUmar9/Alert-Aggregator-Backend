-- 1. Projects Table
CREATE TABLE projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id),
  project_token UUID DEFAULT gen_random_uuid() UNIQUE,
  name TEXT NOT NULL,
  ssh_config JSONB 
);

-- 2. The Ingestion Queue
CREATE TABLE logs_pending (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
  raw_payload JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. The Processed Output
CREATE TABLE logs_processed (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  severity TEXT CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  summary TEXT NOT NULL,
  remediation TEXT NOT NULL,
  action_code TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. The Dead Letter Queue 
CREATE TABLE logs_failed (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
  original_payload JSONB NOT NULL,
  error_reason TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);