
export interface PostImage {
  id: string;
  postId: string;
  prompt: string;
  mime: string;
  status: "draft" | "approved" | "rejected";
}
