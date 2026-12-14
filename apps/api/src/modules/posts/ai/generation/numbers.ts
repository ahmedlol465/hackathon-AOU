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
