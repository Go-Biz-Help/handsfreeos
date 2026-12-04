import * as React from 'react';
import type { ScrollView } from 'react-native';

/**
 * Every step starts at its top (the owner, 4 Dec 2026: "when we hit next it brings us to the next page but at the
 * bottom… it should start at the top of the page so we then scroll down"); the web's `useStepTop` in
 * apps/web/src/lib/use-step-top.ts is the same rule.
 *
 * Pass what names the step on screen (`${view}:${screen}`) and the setup's scroller: each time it changes, the new
 * step opens at its top. Every way to a new step counts (Next, Back, a Change on Check it over, the page after Set
 * it up), so none of them has to remember to scroll.
 */
export function useStepTop(
  step: string | number,
  scroller: React.RefObject<ScrollView | null>,
): void {
  const shown = React.useRef(step);
  React.useLayoutEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    scroller.current?.scrollTo({ y: 0, animated: false });
  }, [step, scroller]);
}
