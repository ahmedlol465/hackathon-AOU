import type { AudienceEvidence, GenerationRun, Post, PostContent } from "@aou/shared";
import { json } from "../../shared/api/http";

export const postsApi = {
  posts: (bid: string) => json<Post[]>("GET", `/businesses/${bid}/posts`),
  requestPost: (bid: string, request: string, opts?: { channel?: string; publishAt?: string; entryId?: string; evidence?: AudienceEvidence[] }) => json<Post>("POST", `/businesses/${bid}/posts`, { request, ...opts }),
  post: (id: string, signal?: AbortSignal) => json<Post>("GET", `/posts/${id}`, undefined, signal),
  reviewPost: (id: string, action: "approve" | "reject") => json<Post>("POST", `/posts/${id}/${action}`),
  retryPost: (id: string) => json<Post>("POST", `/posts/${id}/retry`),
  editPost: (id: string, content: PostContent) => json<Post>("PUT", `/posts/${id}/content`, content),
  regeneratePost: (id: string, feedback: string) => json<Post>("POST", `/posts/${id}/regenerate`, { feedback }),
  generations: (id: string, signal?: AbortSignal) => json<GenerationRun[]>("GET", `/posts/${id}/generations`, undefined, signal),
};
