/**
 * A brand colour the owner typed, as something a screen can actually show.
 *
 * Owners write "أزرق", "blue", "أحمر غامق" or a hex. A swatch given a word renders as nothing,
 * which is why the palette collapsed to black and white. Unknown values return a neutral that
 * reads as "not a colour" instead of pretending to be one.
 */
const NAMED: Record<string, string> = {
  "اسود": "#111111", "black": "#111111",
  "ابيض": "#ffffff", "white": "#ffffff",
  "احمر": "#c62828", "red": "#c62828",
  "ازرق": "#1e6fd9", "blue": "#1e6fd9",
  "اخضر": "#2e7d32", "green": "#2e7d32",
  "اصفر": "#f2b705", "yellow": "#f2b705",
  "برتقالي": "#ef6c00", "orange": "#ef6c00",
  "بني": "#6d4c41", "brown": "#6d4c41",
  "بنفسجي": "#6a1b9a", "purple": "#6a1b9a",
  "وردي": "#d81b60", "pink": "#d81b60",
  "رمادي": "#757575", "grey": "#757575", "gray": "#757575",
  "ذهبي": "#c9a227", "gold": "#c9a227",
  "فضي": "#b0bec5", "silver": "#b0bec5",
  "تركواز": "#00acc1", "turquoise": "#00acc1", "teal": "#00897b",
  "بيج": "#d7c4a3", "beige": "#d7c4a3",
  "كحلي": "#1a237e", "navy": "#1a237e",
  "زيتي": "#556b2f", "olive": "#556b2f",
};

/** Arabic writes the same letters several ways, and owners add "غامق" or "فاتح" after a colour. */
const normalise = (value: string) => value
  .replace(/[\u064B-\u0652\u0640]/g, "")
  .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
  .trim().toLowerCase();

export const UNKNOWN_COLOR = "var(--line, #d8d8d8)";

export function cssColor(value: string): string {
  const raw = value.trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(raw)) return raw;
  if (/^(rgb|hsl)a?\(/i.test(raw)) return raw;
  if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw}`;
  const key = normalise(raw);
  if (NAMED[key]) return NAMED[key]!;
  // "أحمر غامق", "أزرق فاتح": the colour word decides, the shade word only darkens or lightens.
  for (const [name, hex] of Object.entries(NAMED)) {
    if (!key.includes(name)) continue;
    if (/غامق|dark/.test(key)) return `color-mix(in srgb, ${hex} 78%, black)`;
    if (/فاتح|light/.test(key)) return `color-mix(in srgb, ${hex} 62%, white)`;
    return hex;
  }
  return UNKNOWN_COLOR;
}
