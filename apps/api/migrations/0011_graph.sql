CREATE TABLE graph_nodes (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES businesses(id),
  type text NOT NULL,
  label text NOT NULL
);
CREATE INDEX graph_nodes_business_idx ON graph_nodes(business_id);
CREATE TABLE graph_edges (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES businesses(id),
  from_id uuid NOT NULL REFERENCES graph_nodes(id),
  to_id uuid NOT NULL REFERENCES graph_nodes(id),
  relation text NOT NULL
);
CREATE INDEX graph_edges_business_idx ON graph_edges(business_id);
