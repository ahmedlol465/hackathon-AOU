import type { ErrorRequestHandler, Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { AppError } from "../core/errors.js";

export type AuthedRequest = Request & { userId?: string };
export const route = (handler: (req: AuthedRequest, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { void handler(req, res).catch(next); };
export const owner = (req: AuthedRequest) => {
  if (!req.userId) throw new AppError(401, "unauthorized");
  return req.userId;
};
export function input<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AppError(400, "invalid_input", { issues: parsed.error.issues });
  return parsed.data;
}
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof AppError) return void res.status(error.status).json({ error: error.code, ...error.details });
  if (error?.type === "entity.parse.failed") return void res.status(400).json({ error: "invalid_input" });
  if (error?.type === "entity.too.large") return void res.status(413).json({ error: "invalid_input" });
  console.error("Unhandled application error", error instanceof Error ? error.message : "Unknown error");
  res.status(500).json({ error: "internal_error" });
};
