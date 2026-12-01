CREATE TABLE users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE businesses (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  industry text NOT NULL,
  website text,
  country text,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX businesses_owner_idx ON businesses(owner_id);
CREATE TABLE interview_sessions (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES businesses(id),
  status text NOT NULL DEFAULT 'active',
  transcript jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE brand_profiles (
  business_id uuid PRIMARY KEY REFERENCES businesses(id),
  profile jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
