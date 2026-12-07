import type { PostImage } from "@aou/shared";
import { json, raw } from "../../shared/api/http";

export const mediaApi = {
  images: (pid: string, signal?: AbortSignal) => json<PostImage[]>("GET", `/posts/${pid}/images`, undefined, signal),
  makeImage: (pid: string) => json<PostImage>("POST", `/posts/${pid}/images`),
  reviewImage: (id: string, action: "approve" | "reject") => json<PostImage>("POST", `/images/${id}/${action}`),
  imageBlobUrl: async (id: string, signal?: AbortSignal) => URL.createObjectURL(await (await raw("GET", `/images/${id}`, undefined, signal)).blob()),
};
