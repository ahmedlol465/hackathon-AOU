ALTER TABLE posts ADD COLUMN publish_claimed_at timestamptz;
ALTER TABLE posts ADD COLUMN publish_claimed_by text;
