'use client';
import type { ReactNode } from 'react';
import { useConversationFocus } from '@/lib/conversation-focus';

/**
 * Where the sidebar sits: it steps aside while a conversation is full screen or in a window of its own
 * (lib/conversation-focus.ts), and otherwise lays out exactly as if this wrapper weren't there.
 */
export function SidebarSlot({ children }: { children: ReactNode }) {
  return (
    <div className={useConversationFocus() ? 'hidden' : 'contents'} data-testid="sidebar-slot">
      {children}
    </div>
  );
}
