import type { AudienceEvidence, GenerationRun, Post, PostContent, SourceInput } from "@aou/shared";
import { json } from "../../shared/api/http";

export const postsApi = {
  posts: (bid: string) => json<Post[]>("GET", `/businesses/${bid}/posts`),
  observation: (bid: string) => json<Observation>("GET", `/businesses/${bid}/posts/observation`),
  observedPost: (bid: string) => json<{ post: Post; observation: Observation }>("POST", `/businesses/${bid}/posts/observed`),
  requestPost: (bid: string, request: string, opts?: { channel?: string; publishAt?: string; entryId?: string; evidence?: AudienceEvidence[] }) => json<Post>("POST", `/businesses/${bid}/posts`, { request, ...opts }),
  saveSource: (bid: string, source: SourceInput) => json<AudienceEvidence>("POST", `/businesses/${bid}/sources`, source),
  post: (id: string, signal?: AbortSignal) => json<Post>("GET", `/posts/${id}`, undefined, signal),
  reviewPost: (id: string, action: "approve" | "reject") => json<Post>("POST", `/posts/${id}/${action}`),
  retryPost: (id: string) => json<Post>("POST", `/posts/${id}/retry`),
  editPost: (id: string, content: PostContent) => json<Post>("PUT", `/posts/${id}/content`, content),
  regeneratePost: (id: string, feedback: string) => json<Post>("POST", `/posts/${id}/regenerate`, { feedback }),
  generations: (id: string, signal?: AbortSignal) => json<GenerationRun[]>("GET", `/posts/${id}/generations`, undefined, signal),
};

/** What the AI looked at before writing, and the day it would fill. */
export interface Observation {
  slot: { date: string; channel: string; pillar: string; topic: string; entryId: string | null };
  judged: number;
  pending: number;
  summary: string;
}
