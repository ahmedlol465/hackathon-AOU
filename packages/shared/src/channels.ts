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
 * Make the post fit without losing what it exists for. Tags go first, then the middle of the
 * body: whole lines, then sentences, then an ellipsis. The first line (the hook) and the last
 * line (the ask) are never touched, and if those two alone are too long the post stays over the
 * limit rather than losing one of them.
 */
export function fitToChannel(content: PostContent, channel?: string | null): PostContent {
  const limit = channelLimit(channel);
  let next = { ...content };
  while (next.hashtags.length && postLength(next, channel) > limit.chars) next = { ...next, hashtags: next.hashtags.slice(0, -1) };
  const lines = (body: string) => body.split("\n").filter((line, index, all) => line.trim() || index === 0 || index === all.length - 1);
  const withBody = (body: string) => ({ ...next, body });

  // Whole middle lines, longest first.
  while (postLength(next, channel) > limit.chars && lines(next.body).length > 2) {
    const all = lines(next.body);
    let longest = 1;
    for (let i = 1; i < all.length - 1; i++) if (all[i]!.length > all[longest]!.length) longest = i;
    next = withBody(all.filter((_, i) => i !== longest).join("\n"));
  }
  // Then sentences in the middle.
  while (postLength(next, channel) > limit.chars && lines(next.body).length > 2) {
    const all = lines(next.body);
    const sentences = all.slice(1, -1).join(" ").split(/(?<=[.!?؟])\s+/u).filter(Boolean);
    if (sentences.length <= 1) break;
    next = withBody([all[0]!, sentences.slice(0, -1).join(" "), all[all.length - 1]!].join("\n"));
  }
  // Then an ellipsis, so the hook still leads into the ask.
  if (postLength(next, channel) > limit.chars && lines(next.body).length > 2) {
    const all = lines(next.body);
    next = withBody([all[0]!, "…", all[all.length - 1]!].join("\n"));
  }
  return next;
}
