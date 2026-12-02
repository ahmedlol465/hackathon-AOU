CREATE TABLE post_metrics (
  post_id uuid PRIMARY KEY REFERENCES posts(id),
  business_id uuid NOT NULL REFERENCES businesses(id),
  reach integer NOT NULL DEFAULT 0,
  likes integer NOT NULL DEFAULT 0,
  comments integer NOT NULL DEFAULT 0,
  shares integer NOT NULL DEFAULT 0,
  notes text,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX post_metrics_business_idx ON post_metrics(business_id);
