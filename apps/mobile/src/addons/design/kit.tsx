import { DESIGN_WORDS as W } from '@hfos/core/addons/design/words';
import * as React from 'react';

import { ChangeError } from '@/changes';
import { CloudOff } from '@/components/icons';
import { useBusiness } from '@/components/shell/business-context';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { openWebPath } from '@/home/open';
import { errorMessage } from '@/lib/api';
import { useLiveAnswer, type LiveAnswer, type LiveAnswerOptions } from '@/lib/live-answer';
import { useNetwork } from '@/lib/network';

/**
 * What Design Studio's screens on the phone share (docs/designstudio.md, "On the phone"): who is looking, where its
 * screens live, and how a screen says what needs signal. Its words are core's (`@hfos/core/addons/design/words`).
 * Everything it shows comes from HandsFreeOS with signal: the phone keeps none of it.
 */

/** Its permission, as its manifest names it. */
export const DESIGN_USE = 'design.use';

/** A page's address, the web's own: `/app/w/<business>/a/design/<design>?page=2`; no design is Designs. */
export function designPath(workspaceId: string, designId = '', query = ''): string {
  return `/app/w/${workspaceId}/a/design${designId ? `/${designId}` : ''}${query ? `?${query}` : ''}`;
}

/** Opens one of its pages: the phone's screen (the route map decides), or the web's on a build without it. */
export const openDesign = (workspaceId: string, designId = '', query = '') =>
  openWebPath(designPath(workspaceId, designId, query));

export interface DesignContext {
  readonly workspaceId: string;
  /** The business's own time zone, for "changed yesterday". */
  readonly timeZone: string;
  readonly online: boolean;
}

export function useDesignContext(): DesignContext {
  const { business } = useBusiness();
  const { online } = useNetwork();
  return React.useMemo(
    () => ({ workspaceId: business.id, timeZone: business.timezone || 'UTC', online }),
    [business.id, business.timezone, online],
  );
}

/** One of HandsFreeOS's answers for a screen: with no signal, the screen says it needs signal, plainly. */
export function useDesignAnswer<T>(
  load: (() => Promise<T>) | null,
  key: string,
  screen: string,
  options?: LiveAnswerOptions,
): LiveAnswer<T> {
  return useLiveAnswer(load, key, W.phone.needsSignal(screen), options);
}

/** A refusal's own words, whichever way it came. */
export const refusalWords = (e: unknown): string =>
  e instanceof ChangeError ? e.message : errorMessage(e);

/** A screen, or part of one, that needs HandsFreeOS, with no signal or after a failure: what it is, and Try again. */
export function NeedsSignal({
  words,
  onRetry,
  testID,
}: {
  words: string;
  onRetry?: () => void;
  testID?: string;
}) {
  return (
    <Card className="items-center gap-3 px-5 py-8" testID={testID ?? 'design-needs-signal'}>
      <Icon as={CloudOff} className="size-6 text-text-3" />
      <Text className="text-center text-[14.5px] leading-[21px] text-text-2">{words}</Text>
      {onRetry ? (
        <Button
          variant="secondary"
          className="self-stretch"
          onPress={onRetry}
          testID="design-retry"
        >
          {W.phone.tryAgain}
        </Button>
      ) : null}
    </Card>
  );
}

/** A small line of help or state. */
export function Note({ children, testID }: { children: React.ReactNode; testID?: string }) {
  return (
    <Text className="text-[13px] leading-[18px] text-text-2" testID={testID}>
      {children}
    </Text>
  );
}
