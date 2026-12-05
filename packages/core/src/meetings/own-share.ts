/**
 * The person sharing their screen in a HandsFreeOS video call, seeing their own share (docs/video-calls.md, "Your own
 * shared screen", the owner's ask of 5 December 2026). When what they share has the call in it (the call's own tab,
 * the browser window it's in, or the whole screen it's on), showing them their share would put the call inside
 * itself, again and again, like two mirrors facing. So their own page shows a short note instead; everyone else sees
 * the share as usual.
 *
 * A browser says only whether a tab, a window or a whole screen was picked, and how big it is:
 *
 * - **A tab**: it's this one when it carries this page's capture handle (Chrome and Edge, the only browsers that
 *   share a tab), or when Chrome names it the current tab.
 * - **A window or a whole screen**: no browser says which, so it counts as this call's when it's the same shape as
 *   the browser window (for a window) or the screen the window is on (for a whole screen). Another window or screen
 *   of the same shape looks the same, so the note offers **Show it anyway**.
 * - **Nothing said** (an older browser): any of the three.
 */

/** What the browser says about the picked surface: `MediaTrackSettings.displaySurface`. */
export type ShareSurface = 'browser' | 'window' | 'monitor';

export interface OwnShareSeen {
  /** What was picked, where the browser says (`displaySurface`). */
  readonly surface?: string | undefined;
  /** The shared picture's size, in any unit (only its shape counts). */
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  /** The shared tab is this page's own: its capture handle, or Chrome's word for the current tab. */
  readonly thisTab: boolean;
}

export interface OwnShareCallPlace {
  /** The browser window around the call (`outerWidth` and `outerHeight`). */
  readonly window: { readonly width: number; readonly height: number };
  /** The screen that window is on (`screen.width` and `screen.height`). */
  readonly screen: { readonly width: number; readonly height: number };
}

/** How far apart two shapes may be, as a share of the wider one, and still count as the same. */
export const SAME_SHAPE_WITHIN = 0.04;

/** Chrome's label for a share of the tab it was asked from. */
const CURRENT_TAB_LABEL = 'current-web-contents-media-stream://';

/** Whether a shared track's label says it's the tab it was asked from (Chrome). */
export function labelIsThisTab(label: string | undefined): boolean {
  return typeof label === 'string' && label.startsWith(CURRENT_TAB_LABEL);
}

function sameShape(
  a: { readonly width?: number | undefined; readonly height?: number | undefined },
  b: { readonly width: number; readonly height: number },
): boolean | null {
  if (!a.width || !a.height || a.width <= 0 || a.height <= 0) return null;
  if (b.width <= 0 || b.height <= 0) return null;
  const x = a.width / a.height;
  const y = b.width / b.height;
  return Math.abs(x - y) / Math.max(x, y) <= SAME_SHAPE_WITHIN;
}

/**
 * Whether showing the person their own share would show the call inside itself. A window or a whole screen whose
 * size isn't known yet counts as this call's: a note for a moment is better than the mirror.
 */
export function ownShareRepeats(share: OwnShareSeen, here: OwnShareCallPlace): boolean {
  switch (share.surface) {
    case 'browser':
      return share.thisTab;
    case 'window':
      return sameShape(share, here.window) ?? true;
    case 'monitor':
      return sameShape(share, here.screen) ?? true;
    default:
      return (
        share.thisTab ||
        sameShape(share, here.window) === true ||
        sameShape(share, here.screen) === true
      );
  }
}

/** What the person sharing sees in place of their own share. */
export const OWN_SHARE_WORDS = {
  title: 'You’re sharing your screen',
  /** Under the title, on the big picture. */
  hint: 'Everyone else sees it. It’s hidden here so the call doesn’t show inside itself over and over.',
  show: 'Show it anyway',
  /** Once it's shown anyway. */
  hide: 'Hide it',
  hideHint: 'Hide your own view of what you’re sharing',
} as const;
