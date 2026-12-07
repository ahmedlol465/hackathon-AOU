-- Scheduled publishing: count failed attempts so a broken channel is not retried forever.
ALTER TABLE posts ADD COLUMN publish_attempts integer NOT NULL DEFAULT 0;
