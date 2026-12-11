import type { NextFunction, Response } from "express";
import type { AuthedRequest } from "./route.js";

export interface HeldRead { status: number; body: unknown }

/**
 * A few seconds of one owner's own reads, so moving around the app does not ask the database the
 * same question again.
 *
 * Nothing is shared between accounts: an entry is keyed by the owner the auth gate resolved and by
 * the exact URL, so one person's answer can never be handed to another. Every write that owner
 * makes drops everything held for them before their next read, which is what keeps a stale answer
 * from outliving the change that invalidated it. The window is short on purpose: this is a cushion
 * for navigation, not a copy of the data.
 */
export function createReadCache(ttlMs: number, maxEntries = 1_000) {
  const held = new Map<string, { at: number; read: HeldRead }>();
  const drop = (owner: string) => {
    const prefix = `${owner}\u0000`;
    for (const key of [...held.keys()]) if (key.startsWith(prefix)) held.delete(key);
  };
  return {
    get(owner: string, url: string): HeldRead | undefined {
      const key = `${owner}\u0000${url}`;
      const hit = held.get(key);
      if (!hit) return undefined;
      if (Date.now() - hit.at > ttlMs) { held.delete(key); return undefined; }
      return hit.read;
    },
    set(owner: string, url: string, read: HeldRead) {
      const key = `${owner}\u0000${url}`;
      held.delete(key);
      held.set(key, { at: Date.now(), read });
      while (held.size > maxEntries) {
        const oldest = held.keys().next();
        if (oldest.done) break;
        held.delete(oldest.value);
      }
    },
    drop,
    size: () => held.size,
  };
}
export type ReadCache = ReturnType<typeof createReadCache>;

/**
 * Answers a repeated read from what the owner just read, and forgets it the moment they write.
 *
 * Only JSON answers are held: a file download or an image is streamed and re-asking costs no
 * database work. Failed answers are never held, so an error is retried by the next request.
 */
export function cacheReads(cache: ReadCache) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const owner = req.userId;
    if (!owner) return next();
    if (req.method !== "GET") {
      res.on("finish", () => { if (res.statusCode < 400) cache.drop(owner); });
      return next();
    }
    const url = req.originalUrl;
    const hit = cache.get(owner, url);
    if (hit) {
      res.setHeader("x-read-cache", "hit");
      res.status(hit.status).json(hit.body);
      return;
    }
    res.setHeader("x-read-cache", "miss");
    const send = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode < 400) cache.set(owner, url, { status: res.statusCode, body });
      return send(body);
    }) as Response["json"];
    next();
  };
}
