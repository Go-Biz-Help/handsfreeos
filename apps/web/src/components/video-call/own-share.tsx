'use client';
/**
 * Your own shared screen (docs/video-calls.md, "Your own shared screen"): when what you share has the call in it,
 * your tile shows a note in place of your share, so the call doesn't show inside itself over and over. Everyone else
 * sees the share as usual. Which shares count is core's (`meetings/own-share.ts`); this file asks the browser.
 *
 * - **This tab's capture handle** (`markThisTab`, once the call opens): a share of this very tab carries it, so it can
 *   be told from another tab of the same size. Chrome and Edge, the browsers that share tabs, have it.
 * - **It's looked at again every second,** and as the window changes size or the shared tab changes ("Share this tab
 *   instead"), since a share can move from one thing to another while it goes.
 * - **Show it anyway** is kept for that share, for when another window or screen of the same shape was shared.
 */
import { OWN_SHARE_WORDS, labelIsThisTab, ownShareRepeats } from '@hfos/core';
import type { TrackReferenceOrPlaceholder } from '@livekit/components-react';
import { Track } from 'livekit-client';
import { EyeOff, MonitorUp } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

interface CaptureHandleConfig {
  readonly handle: string;
  readonly exposeOrigin: boolean;
  readonly permittedOrigins: readonly string[];
}
type HandleDevices = MediaDevices & {
  setCaptureHandleConfig?: (config: CaptureHandleConfig) => void;
};
type HandleTrack = MediaStreamTrack & {
  getCaptureHandle?: () => { readonly handle?: string } | null;
};

/** This tab's capture handle, once it has one. */
let thisTabHandle: string | null = null;

/** Gives this tab a capture handle, once, so a share of it can be told apart. Nothing where the browser can't. */
export function markThisTab(): void {
  if (thisTabHandle || typeof navigator === 'undefined') return;
  const devices = navigator.mediaDevices as HandleDevices | undefined;
  if (typeof devices?.setCaptureHandleConfig !== 'function') return;
  const handle = `hfos-call:${
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2)
  }`;
  try {
    // Only this site's pages may read it, and they never see which site it came from.
    devices.setCaptureHandleConfig({
      handle,
      exposeOrigin: false,
      permittedOrigins: [window.location.origin],
    });
    thisTabHandle = handle;
  } catch {
    // Inside a frame, where only the page around it may: the shape is all there is to go on.
  }
}

/** Whether showing this share here would show the call inside itself, from what the browser says now. */
function repeatsNow(track: HandleTrack): boolean {
  const settings = track.getSettings();
  const handle = track.getCaptureHandle?.()?.handle;
  return ownShareRepeats(
    {
      surface: settings.displaySurface,
      width: settings.width,
      height: settings.height,
      thisTab: (thisTabHandle !== null && handle === thisTabHandle) || labelIsThisTab(track.label),
    },
    {
      window: { width: window.outerWidth, height: window.outerHeight },
      screen: { width: window.screen.width, height: window.screen.height },
    },
  );
}

/** Shares this page was told to show anyway, by their track. */
const shownAnyway = new Set<string>();

/**
 * For a tile: whether it's this page's own share showing the call inside itself (`repeats`), and so is hidden
 * (`hidden`) unless they asked to see it anyway. Never for anyone else's screen, or a camera.
 */
export function useOwnShare(trackRef: TrackReferenceOrPlaceholder): {
  readonly repeats: boolean;
  readonly hidden: boolean;
  readonly show: () => void;
  readonly hide: () => void;
} {
  const own = trackRef.participant.isLocal && trackRef.source === Track.Source.ScreenShare;
  const local = own ? trackRef.publication?.track : undefined;
  const sid = trackRef.publication?.trackSid ?? '';
  const [repeats, setRepeats] = useState(() =>
    local ? repeatsNow(local.mediaStreamTrack as HandleTrack) : false,
  );
  const [, changed] = useState(0);
  const shown = shownAnyway.has(sid);
  useEffect(() => {
    if (!local) return;
    const first = local.mediaStreamTrack;
    const look = () => setRepeats(repeatsNow(local.mediaStreamTrack as HandleTrack));
    look();
    const every = window.setInterval(look, 1000);
    first.addEventListener('capturehandlechange', look);
    window.addEventListener('resize', look);
    return () => {
      window.clearInterval(every);
      first.removeEventListener('capturehandlechange', look);
      window.removeEventListener('resize', look);
    };
  }, [local]);
  const show = useCallback(() => {
    shownAnyway.add(sid);
    changed((n) => n + 1);
  }, [sid]);
  const hide = useCallback(() => {
    shownAnyway.delete(sid);
    changed((n) => n + 1);
  }, [sid]);
  const mirrors = Boolean(local) && repeats;
  return { repeats: mirrors, hidden: mirrors && !shown, show, hide };
}

/** In place of the person's own share. The big picture says why and offers to show it anyway. */
export function OwnShareNote({ big, onShow }: { big: boolean; onShow: () => void }) {
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-white"
      data-testid="call-own-share-hidden"
    >
      <span className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-full bg-white/10">
        <MonitorUp size={22} aria-hidden />
      </span>
      <p className="text-[15px] font-medium">{OWN_SHARE_WORDS.title}</p>
      {big ? (
        <>
          <p className="max-w-[360px] text-[13px] leading-snug text-white/70">
            {OWN_SHARE_WORDS.hint}
          </p>
          <button
            type="button"
            className="mt-1 rounded-full bg-white/10 px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-white/60"
            onClick={onShow}
            data-testid="call-own-share-show"
          >
            {OWN_SHARE_WORDS.show}
          </button>
        </>
      ) : null}
    </div>
  );
}

/** On the person's own share once it's shown anyway: hides it again. */
export function OwnShareHide({ onHide }: { onHide: () => void }) {
  return (
    <button
      type="button"
      className="absolute left-2 top-2 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[12px] text-white hover:bg-black/75 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-white/60"
      title={OWN_SHARE_WORDS.hideHint}
      aria-label={OWN_SHARE_WORDS.hideHint}
      onClick={onHide}
      data-testid="call-own-share-hide"
    >
      <EyeOff size={13} aria-hidden />
      {OWN_SHARE_WORDS.hide}
    </button>
  );
}
