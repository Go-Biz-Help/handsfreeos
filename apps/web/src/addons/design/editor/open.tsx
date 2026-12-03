'use client';
/**
 * Opens the editor (docs/designstudio.md, "The editor"). Its drawing code works only in a browser and is big, so it's
 * fetched here, after the page has arrived, and never drawn on the server.
 */
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import dynamic from 'next/dynamic';
import type { DesignDetail, DesignKit } from '../types';

function Opening() {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-bg text-[13.5px] text-text-2"
      role="status"
      data-testid="design-editor-opening"
    >
      {DESIGN_WORDS.editor.opening}
    </div>
  );
}

const DesignEditor = dynamic(() => import('./editor'), { ssr: false, loading: Opening });

export function OpenEditor(props: { workspaceId: string; design: DesignDetail; kit: DesignKit }) {
  // A new one for each design: nothing of the last one's undo, picks or saving carries over.
  return <DesignEditor key={props.design.id} {...props} />;
}
