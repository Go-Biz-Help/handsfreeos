'use client';
import { nextViewed, readViewed, type Viewed, type ViewedKind } from '@hfos/core';
import { useEffect } from 'react';
import { useWorkspaceShell } from '@/components/shell/workspace-shell';
import { deviceKey, readDevice, useDeviceValue, writeDevice } from './device-store';

/** What this person opened lately in this business (core's `Viewed`), kept in this browser. */
const NAME = 'viewed';

export function useRecentlyViewed(): readonly Viewed[] {
  const { userId, workspaceId } = useWorkspaceShell();
  return useDeviceValue(
    userId && workspaceId ? deviceKey(NAME, userId, workspaceId) : null,
    readViewed,
  );
}

/** Puts a customer, company, invoice or estimate at the top of Recently viewed when its page opens. Draws nothing. */
export function RememberViewed({ kind, id, name }: { kind: ViewedKind; id: string; name: string }) {
  const { userId, workspaceId } = useWorkspaceShell();
  useEffect(() => {
    if (!userId || !workspaceId || !name.trim()) return;
    const key = deviceKey(NAME, userId, workspaceId);
    const href = window.location.pathname;
    writeDevice(
      key,
      nextViewed(readViewed(readDevice(key)), { kind, id, name, href, at: Date.now() }),
    );
  }, [userId, workspaceId, kind, id, name]);
  return null;
}
