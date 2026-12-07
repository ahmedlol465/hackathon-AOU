import type { BusinessStore, MediaStore, PostStore } from "../storage/contracts.js";
import { AppError } from "./errors.js";

export const isUuid = (value: string) => /^[0-9a-f-]{36}$/i.test(value);
type BusinessReader = Pick<BusinessStore, "getBusiness">;
type PostReader = BusinessReader & Pick<PostStore, "getPost">;

export async function ownedBusiness(repository: BusinessReader, ownerId: string, id: string) {
  const business = isUuid(id) ? await repository.getBusiness(id) : null;
  if (!business || business.ownerId !== ownerId) throw new AppError(404, "not_found");
  return business;
}
export async function ownedPost(repository: PostReader, ownerId: string, id: string) {
  const post = isUuid(id) ? await repository.getPost(id) : null;
  if (!post) throw new AppError(404, "not_found");
  await ownedBusiness(repository, ownerId, post.businessId);
  return post;
}
export async function ownedImage(repository: PostReader & Pick<MediaStore, "getImage">, ownerId: string, id: string) {
  const image = isUuid(id) ? await repository.getImage(id) : null;
  if (!image) throw new AppError(404, "not_found");
  await ownedPost(repository, ownerId, image.image.postId);
  return image;
}
