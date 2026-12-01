import { z } from "zod";

export const registerInput = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(100),
});
export type RegisterInput = z.infer<typeof registerInput>;

export const loginInput = z.object({ email: z.string().email(), password: z.string().min(1) });
export type LoginInput = z.infer<typeof loginInput>;

export const businessInput = z.object({
  name: z.string().min(1).max(120),
  industry: z.string().min(1).max(80),
  website: z.string().url().optional(),
  country: z.string().length(2).optional(),
  description: z.string().max(2000).optional(),
});
export type BusinessInput = z.infer<typeof businessInput>;

export interface Business extends BusinessInput {
  id: string;
  ownerId: string;
  createdAt: string;
}
