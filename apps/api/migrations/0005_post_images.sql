CREATE TABLE post_images (
  id uuid PRIMARY KEY,
  post_id uuid NOT NULL REFERENCES posts(id),
  prompt text NOT NULL,
  mime text NOT NULL,
  data_base64 text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX post_images_post_idx ON post_images(post_id);
