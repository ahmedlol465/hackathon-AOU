import type { Post } from "@aou/shared";
import { json, raw } from "../../shared/api/http";

export const publishingApi = {
  publishPost: (postId: string) => json<Post>("POST", `/posts/${postId}/publish`),
  exportBlobUrl: async (postId: string) => URL.createObjectURL(await (await raw("GET", `/posts/${postId}/export`)).blob()),
};
