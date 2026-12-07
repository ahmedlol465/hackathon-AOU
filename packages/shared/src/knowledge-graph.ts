
/** Knowledge graph of a business: what it sells, who it targets, who it competes with. */
export const GRAPH_NODE_TYPES = ["business", "product", "audience", "competitor", "goal", "tone", "value", "location"] as const;
export type GraphNodeType = (typeof GRAPH_NODE_TYPES)[number];
export interface GraphNode { id: string; type: GraphNodeType; label: string }
export interface GraphEdge { from: string; to: string; relation: string }
export interface BusinessGraph { nodes: GraphNode[]; edges: GraphEdge[] }
