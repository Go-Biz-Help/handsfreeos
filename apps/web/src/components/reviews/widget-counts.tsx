'use client';
/**
 * A layout's views and clicks on websites (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md "Embedding extras"): once it's
 * open on a website, it says it was seen, from the visitor's own browser; and each click through it (Leave a review, a
 * review on Google or Facebook, opening a badge) says so too. Only inside another site's frame: the layout opened on
 * its own, a link preview and the editor's preview count nobody. Nothing in it says who.
 */
import { useCallback, useEffect, type ReactNode } from 'react';
import { countWidgetSeen } from '@/lib/api/public-reviews';
import { WidgetClickContext } from './review-widget-view';

export function WidgetCounts({
  site,
  widgetId,
  children,
}: {
  site: string;
  widgetId: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (window.parent !== window) countWidgetSeen(site, widgetId, 'view');
  }, [site, widgetId]);
  const clicked = useCallback(() => {
    if (window.parent !== window) countWidgetSeen(site, widgetId, 'click');
  }, [site, widgetId]);
  return <WidgetClickContext.Provider value={clicked}>{children}</WidgetClickContext.Provider>;
}
