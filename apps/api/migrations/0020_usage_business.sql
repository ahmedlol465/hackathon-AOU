ALTER TABLE llm_usage ADD COLUMN business_id uuid REFERENCES businesses(id) ON DELETE SET NULL;
CREATE INDEX llm_usage_business_idx ON llm_usage(business_id, at DESC);
