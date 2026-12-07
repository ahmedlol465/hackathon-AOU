import { z } from "zod";

export const registerInput = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128).refine((value) => value.trim().length >= 8, "Use at least 8 non-padding characters"),
  name: z.string().trim().min(1).max(100),
});
export type RegisterInput = z.infer<typeof registerInput>;

export const loginInput = z.object({ email: z.string().trim().email(), password: z.string().min(1) });
export type LoginInput = z.infer<typeof loginInput>;
