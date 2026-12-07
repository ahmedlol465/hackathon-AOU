CREATE TABLE meta_connections (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  page_id text NOT NULL,
  page_name text NOT NULL,
  ig_user_id text,
  ig_username text,
  sealed_token text NOT NULL,
  business_id uuid REFERENCES businesses(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, page_id)
);
CREATE INDEX meta_connections_business_idx ON meta_connections(business_id);
