/**
 * Cutting text short without cutting a character in half (29 Nov 2026). An emoji, and many other characters, take two
 * of JavaScript's string units, so `text.slice(0, n)` can end on the first half of one. That half shows as "�", and
 * written to a json or jsonb column it was refused: "Unicode low surrogate must follow a high surrogate". It stopped
 * Social Outreach's Instagram for a day, from a post cut short at 200 for its card that ended "…clips! 😂".
 * Lengths still count string units, as every `z.string().max()` does, so the start still fits the same limit.
 * Browser-safe: the web, the phone and the extension read it.
 */

/** True for the first half of a two-unit character (a high surrogate). */
const firstHalf = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff;

/** The first `units` units of `text`, or one fewer when the last of them would be the first half of a character. */
export function wholeStart(text: string, units: number): string {
  if (text.length <= units) return text;
  const end = Math.max(0, units);
  return text.slice(0, end > 0 && firstHalf(text.charCodeAt(end - 1)) ? end - 1 : end);
}
