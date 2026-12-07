import { z } from "zod";

export const registerInput = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128).refine((value) => value.trim().length >= 8, "Use at least 8 non-padding characters"),
  name: z.string().trim().min(1).max(100),
});
export type RegisterInput = z.infer<typeof registerInput>;

export const loginInput = z.object({ email: z.string().trim().email(), password: z.string().min(1) });
export type LoginInput = z.infer<typeof loginInput>;

/** Asks for a reset link. The answer never says whether the address exists. */
export const forgotPasswordInput = z.object({ email: z.string().email().max(254) });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordInput>;

export const resetPasswordInput = z.object({ token: z.string().min(10).max(200), password: z.string().min(8).max(128) });
export type ResetPasswordInput = z.infer<typeof resetPasswordInput>;

export const verifyEmailInput = z.object({ token: z.string().min(10).max(200) });
export type VerifyEmailInput = z.infer<typeof verifyEmailInput>;

/** What the signed-in user sees about their own account. */
export interface Account {
  id: string;
  name: string;
  email: string;
  emailVerifiedAt: string | null;
}
