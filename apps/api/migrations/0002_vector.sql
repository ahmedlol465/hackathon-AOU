-- Needs the pgvector extension (the docker-compose image has it). Not run in PGlite tests.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE brand_memory (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES businesses(id),
  content text NOT NULL,
  embedding vector(1536) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX brand_memory_embedding_idx ON brand_memory USING hnsw (embedding vector_cosine_ops);
