CREATE TABLE strategies (
  business_id uuid PRIMARY KEY REFERENCES businesses(id),
  strategy jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE calendar_entries (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES businesses(id),
  date date NOT NULL,
  channel text NOT NULL,
  pillar text NOT NULL,
  topic text NOT NULL,
  status text NOT NULL DEFAULT 'draft'
);
CREATE INDEX calendar_entries_business_idx ON calendar_entries(business_id, date);
