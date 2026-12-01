CREATE TABLE posts (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES businesses(id),
  request text NOT NULL,
  channel text,
  status text NOT NULL DEFAULT 'queued',
  research text,
  content jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX posts_business_idx ON posts(business_id, created_at);
