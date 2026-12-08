ALTER TABLE calendar_entries ADD COLUMN used_by_post_id uuid REFERENCES posts(id) ON DELETE SET NULL;
