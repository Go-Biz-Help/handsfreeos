/**
 * The link behind "Post on Google" on the business's own review page (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md parts 1
 * and 3): the review link typed in Settings → Workspace, or else the one Google gave for the place when it was
 * connected. Only an https link, so the page never sends a customer anywhere odd. Browser-safe.
 */
function httpsOnly(raw: unknown): string | null {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export function googleReviewLinkOf(
  settings: unknown,
  fromGoogle: string | null | undefined,
): string | null {
  const links = (settings as { links?: { review?: unknown } } | null)?.links;
  return httpsOnly(links?.review) ?? httpsOnly(fromGoogle);
}
