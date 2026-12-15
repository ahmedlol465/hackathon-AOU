import type { PostContent } from "./posts.js";

/** What a channel will accept, so a post is never silently unpostable. */
export interface ChannelLimit {
  chars: number;
  lines: number;
  /** X counts every link as 23 characters whatever its real length. */
  linksAs?: number;
}

const X: ChannelLimit = { chars: 280, lines: 4, linksAs: 23 };
export const CHANNEL_LIMITS: Record<string, ChannelLimit> = {
  x: X,
  twitter: X,
  linkedin: { chars: 3000, lines: 5 },
  instagram: { chars: 2200, lines: 4 },
  facebook: { chars: 63206, lines: 6 },
};
/** An unknown channel gets the widest limit, so nothing is trimmed for a channel we do not know. */
export const DEFAULT_LIMIT: ChannelLimit = CHANNEL_LIMITS.facebook!;

export const channelLimit = (channel?: string | null): ChannelLimit =>
  CHANNEL_LIMITS[(channel ?? "").trim().toLowerCase()] ?? DEFAULT_LIMIT;

/** The text a person copies out of the studio: the body, then the tags, line breaks included. */
const posted = (content: Pick<PostContent, "body" | "hashtags">) =>
  [content.body.trim(), content.hashtags.join(" ").trim()].filter(Boolean).join("\n");

/** Characters as the channel counts them: X counts each link as 23, everyone else counts what is there. */
export function postLength(content: Pick<PostContent, "body" | "hashtags">, channel?: string | null): number {
  const limit = channelLimit(channel);
  const text = posted(content);
  const counted = limit.linksAs ? text.replace(/https?:\/\/\S+/g, "x".repeat(limit.linksAs)) : text;
  return [...counted].length;
}

export function overLimit(content: Pick<PostContent, "body" | "hashtags">, channel?: string | null) {
  const limit = channelLimit(channel);
  const length = postLength(content, channel);
  return { length, limit: limit.chars, over: Math.max(0, length - limit.chars) };
}

/**
 * Make the post fit. Tags go first, because they are the least load-bearing part, then whole
 * lines from the end of the body. A post that cannot fit is cut rather than handed over broken.
 */
export function fitToChannel(content: PostContent, channel?: string | null): PostContent {
  const limit = channelLimit(channel);
  let next = { ...content };
  while (next.hashtags.length && postLength(next, channel) > limit.chars) next = { ...next, hashtags: next.hashtags.slice(0, -1) };
  while (postLength(next, channel) > limit.chars) {
    const lines = next.body.split("\n");
    if (lines.length <= 1) break;
    next = { ...next, body: lines.slice(0, -1).join("\n").trim() };
  }
  const length = postLength(next, channel);
  if (length > limit.chars) next = { ...next, body: [...next.body].slice(0, limit.chars - (next.hashtags.length ? postLength({ body: "", hashtags: next.hashtags }, channel) + 1 : 0)).join("").trim() };
  return next;
}
