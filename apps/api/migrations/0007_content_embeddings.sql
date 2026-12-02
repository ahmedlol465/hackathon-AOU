CREATE TABLE content_embeddings (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES businesses(id),
  kind text NOT NULL,
  ref_id text NOT NULL,
  vector jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX content_embeddings_business_idx ON content_embeddings(business_id);
