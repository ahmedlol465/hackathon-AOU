CREATE TABLE llm_usage (
  id uuid PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  model text NOT NULL,
  prompt_tokens integer,
  completion_tokens integer,
  latency_ms integer NOT NULL,
  ok boolean NOT NULL,
  error text
);
CREATE INDEX llm_usage_at_idx ON llm_usage(at DESC);
