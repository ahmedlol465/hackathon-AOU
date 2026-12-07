CREATE TABLE generation_runs (
  id uuid PRIMARY KEY,
  post_id uuid NOT NULL REFERENCES posts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL CHECK (status IN ('queued', 'running', 'failed', 'completed')),
  lease_owner text,
  lease_until timestamptz,
  data jsonb NOT NULL
);
CREATE INDEX generation_runs_post ON generation_runs(post_id, created_at);
CREATE UNIQUE INDEX generation_runs_active ON generation_runs(post_id) WHERE status IN ('queued', 'running', 'failed');
