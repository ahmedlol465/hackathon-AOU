import type { PostContent } from "@aou/shared";

/** Arabic-Indic and Persian digits read as digits, so a number cannot hide in a different script. */
const OTHER_DIGITS: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

/** Every number written in a text, as plain digits: "٢" and "2" are the same number. */
export function numbersIn(text: string): string[] {
  const plain = [...text].map((ch) => OTHER_DIGITS[ch] ?? ch).join("");
  // Read as plain digits, but report the number the way the text wrote it.
  return [...plain.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => text.slice(m.index, m.index + m[0]!.length).replace(",", "."));
}

/** "02", "2.0" and "2" are one number when the question is whether the owner ever said it. */
const same = (n: string) => String(Number(n));

/**
 * The numbers in a post that the owner's own facts never mention. A post may only claim a
 * number the business itself states - a lead time, a price, a size - so anything else was invented.
 */
export function unsupportedNumbers(content: Pick<PostContent, "headline" | "body">, facts: string): string[] {
  const allowed = new Set(numbersIn(facts).map(same));
  return [...new Set(numbersIn(`${content.headline}\n${content.body}`))].filter((n) => !allowed.has(same(n)));
}

/** Arabic is written with optional marks and interchangeable letters; matching ignores both. */
const normalise = (text: string) => text
  .replace(/[\u064B-\u0652\u0640]/g, "")
  .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
  .toLowerCase();

/** Quantities written as words, which no digit check can see. */
const NUMBER_WORDS: Record<string, number> = {
  "واحد": 1, "واحده": 1, "one": 1, "اثنين": 2, "اتنين": 2, "اثنتين": 2, "اثنان": 2, "two": 2, "couple": 2,
  "ثلاث": 3, "ثلاثه": 3, "تلات": 3, "تلاته": 3, "three": 3, "اربع": 4, "اربعه": 4, "four": 4,
  "خمس": 5, "خمسه": 5, "five": 5, "ست": 6, "سته": 6, "six": 6, "سبع": 7, "سبعه": 7, "seven": 7,
  "ثمان": 8, "ثمانيه": 8, "تمانيه": 8, "eight": 8, "تسع": 9, "تسعه": 9, "nine": 9,
  "عشر": 10, "عشره": 10, "ten": 10, "نص": 0.5, "نصف": 0.5, "half": 0.5,
};

const UNIT_WORDS: Record<string, string> = {
  "ساعه": "hour", "ساعات": "hour", "hour": "hour", "hours": "hour", "hr": "hour", "hrs": "hour",
  "دقيقه": "minute", "دقايق": "minute", "دقائق": "minute", "minute": "minute", "minutes": "minute", "mins": "minute",
  "يوم": "day", "ايام": "day", "day": "day", "days": "day",
  "اسبوع": "week", "اسابيع": "week", "week": "week", "weeks": "week",
  "شهر": "month", "شهور": "month", "month": "month", "months": "month",
  "جنيه": "money", "جنيهات": "money", "ريال": "money", "درهم": "money", "دولار": "money",
  "pound": "money", "pounds": "money", "egp": "money", "usd": "money", "sar": "money", "aed": "money", "dollars": "money",
  "%": "percent", "بالميه": "percent", "percent": "percent",
};

/** A dual form is a number and a unit in one word: ساعتين is two hours. */
const DUALS: Record<string, { value: number; unit: string }> = {
  "ساعتين": { value: 2, unit: "hour" }, "يومين": { value: 2, unit: "day" },
  "اسبوعين": { value: 2, unit: "week" }, "شهرين": { value: 2, unit: "month" },
};

export interface Quantity { value: number; unit: string; phrase: string }

/** Every quantity a text states, whether it is written in digits or in words. */
export function quantitiesIn(text: string): Quantity[] {
  const plain = [...text].map((ch) => OTHER_DIGITS[ch] ?? ch).join("");
  const words = plain.split(/[^\p{L}\p{N}%]+/u).filter(Boolean);
  const found: Quantity[] = [];
  words.forEach((raw, index) => {
    const word = normalise(raw);
    const dual = DUALS[word];
    if (dual) { found.push({ ...dual, phrase: raw }); return; }
    const digits = /^\d+(?:[.,]\d+)?$/.test(word) ? Number(word.replace(",", ".")) : undefined;
    const value = digits ?? NUMBER_WORDS[word];
    if (value === undefined) return;
    // The unit can sit on either side of the number, at most one word away.
    for (const neighbour of [words[index + 1], words[index + 2], words[index - 1]]) {
      const unit = neighbour ? UNIT_WORDS[normalise(neighbour)] : undefined;
      if (!unit) continue;
      found.push({ value, unit, phrase: `${raw} ${neighbour}`.trim() });
      return;
    }
  });
  return found;
}

/**
 * Quantities in a post that the owner's facts never state, written in words as well as digits.
 * "ساعتين" against a one-hour ceiling is the error this exists for: no digit, still a claim.
 */
export function unsupportedQuantities(content: Pick<PostContent, "headline" | "body">, facts: string): string[] {
  // Value and unit together: a fact mentioning 2 of something else does not license "ساعتين".
  const allowed = new Set(quantitiesIn(facts).map((q) => `${q.value}:${q.unit}`));
  const bad = quantitiesIn(`${content.headline}\n${content.body}`).filter((q) => !allowed.has(`${q.value}:${q.unit}`));
  return [...new Set(bad.map((q) => q.phrase))];
}

/**
 * The last resort before a post would be blocked: take out the sentences that make a claim
 * the business cannot support. A false hold then costs a rewrite, not a lost post.
 */
export function dropClaims(content: PostContent, claims: string[], fallbackLabel: string): PostContent {
  const bad = claims.map((c) => c.toLowerCase()).filter(Boolean);
  const hit = (line: string) => bad.some((claim) => line.toLowerCase().includes(claim));
  const body = content.body.split("\n")
    .map((line) => (hit(line) ? line.split(/(?<=[.!?؟])\s+/u).filter((sentence) => !hit(sentence)).join(" ").trim() : line))
    .filter((line) => line.trim())
    .join("\n")
    .trim();
  return { ...content, headline: hit(content.headline) ? fallbackLabel.trim().slice(0, 300) || content.headline : content.headline, body };
}

/**
 * A citation the run cannot stand behind. A bracketed domain is kept only when it is a domain this
 * run actually searched or a source it actually holds; anything else is a citation the model made up,
 * and a made-up source is worse than no source.
 */
export function unsupportedCitations(content: Pick<PostContent, "headline" | "body">, allowed: string[]): string[] {
  const known = new Set(allowed.map((d) => d.trim().toLowerCase()));
  const brackets = [...`${content.headline}\n${content.body}`.matchAll(/\[([^\]\n]{3,60})\]/g)].map((m) => m[1]!.trim().toLowerCase());
  return [...new Set(brackets.filter((value) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(value) && !known.has(value) && !known.has(value.replace(/^www\./, ""))))];
}

/** Remove the brackets that cite a domain this run never searched, leaving the claim itself alone. */
export function dropUnsupportedCitations(content: PostContent, unsupported: string[]): PostContent {
  const bad = new Set(unsupported);
  const clean = (text: string) => text.replace(/[ \t]*\[([^\]\n]{3,60})\]/g, (whole, value: string) => (bad.has(value.trim().toLowerCase()) ? "" : whole));
  return { ...content, headline: clean(content.headline).trim(), body: clean(content.body).replace(/[ \t]+$/gm, "").trim() };
}
