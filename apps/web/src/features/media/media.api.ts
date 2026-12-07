import type { PostImage } from "@aou/shared";
import { json, raw } from "../../shared/api/http";

export const mediaApi = {
  images: (pid: string) => json<PostImage[]>("GET", `/posts/${pid}/images`),
  makeImage: (pid: string) => json<PostImage>("POST", `/posts/${pid}/images`),
  reviewImage: (id: string, action: "approve" | "reject") => json<PostImage>("POST", `/images/${id}/${action}`),
  imageBlobUrl: async (id: string) => URL.createObjectURL(await (await raw("GET", `/images/${id}`)).blob()),
};
