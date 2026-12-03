'use client';
/**
 * Music, on the editor's left (docs/designstudio.md, "Sound" and "Free videos and music"): where a design gets its
 * one sound. Your sound takes a file from the person's own computer, says which sound the design has, swaps it and
 * takes it off. Where free music is set up, and for someone who may add a file, a second list beside it: Free music
 * (./stock.tsx).
 *
 * How the sound plays (how loud, when it starts, which part, its fades and its beat) is on the right, under Motion
 * with nothing picked (./motion-panel.tsx): Change how it plays opens it.
 */
import { secondsShown } from '@hfos/core/addons/design/film';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { Music, SlidersHorizontal } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { SoundPanel } from './motion-panel';
import { SOUND_ACCEPT } from './sound';
import { FreeSongs, StockCredit, useFreeStart } from './stock';

const W = DESIGN_WORDS.editor;
const S = W.sound;

const Hint = ({ children }: { children: ReactNode }) => (
  <p className="text-[12.5px] leading-snug text-text-3">{children}</p>
);

export function MusicPanel({ workspaceId, sound }: { workspaceId: string; sound: SoundPanel }) {
  const picker = useRef<HTMLInputElement>(null);
  // Free music is offered only where it's set up: asked once as the editor opens, with nothing to look for.
  const { on } = useFreeStart(workspaceId);
  const free = sound.free && on ? sound.free : null;
  const [tab, setTab] = useState<'yours' | 'free'>('yours');
  const now = sound.now;
  const tabs = free ? (
    <div className="grid grid-cols-2 gap-1 rounded-control bg-card-2 p-1" role="group">
      {(['yours', 'free'] as const).map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={tab === t}
          onClick={() => setTab(t)}
          className={cn(
            'h-7 rounded-[6px] text-[12.5px] font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
            tab === t ? 'bg-card text-text shadow-1' : 'text-text-2 hover:text-text',
          )}
          data-testid={`design-music-${t}`}
        >
          {t === 'yours' ? W.stock.yoursSound : W.stock.music}
        </button>
      ))}
    </div>
  ) : null;
  if (free && tab === 'free')
    return (
      <div className="flex flex-col gap-2.5">
        {tabs}
        {/* A song that's used is the design's sound: Your sound says so, and where its settings are. */}
        <FreeSongs free={free} onUsed={() => setTab('yours')} />
      </div>
    );
  return (
    <div className="flex flex-col gap-2.5">
      {tabs}
      <Hint>{S.hint}</Hint>
      {now ? (
        <div
          className="flex flex-col gap-0.5 rounded-control border border-border-strong bg-card-2 px-2.5 py-2"
          data-testid="design-music-now"
        >
          <p className="truncate text-[13px] font-medium text-text" title={now.name}>
            {now.name}
          </p>
          <p className="text-[12px] tabular-nums text-text-3">{secondsShown(now.seconds)}</p>
          {now.stock ? <StockCredit kind="song" /> : null}
          {sound.gone ? (
            <p className="mt-1 text-[12.5px] leading-snug text-danger-text">{S.gone}</p>
          ) : null}
        </div>
      ) : null}
      {sound.may ? (
        <>
          <input
            ref={picker}
            type="file"
            accept={SOUND_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              // Picking the same file again is still a pick.
              e.target.value = '';
              if (file) sound.add(file);
            }}
            data-testid="design-sound-file"
          />
          <Button
            variant="secondary"
            size="sm"
            loading={sound.adding}
            disabled={sound.adding}
            onClick={() => picker.current?.click()}
            data-testid={now ? 'design-sound-another' : 'design-sound-add'}
          >
            <Music className="h-3.5 w-3.5" aria-hidden />
            {sound.adding ? S.adding : now ? S.another : S.add}
          </Button>
          <Hint>
            {S.kinds} {S.rights}
          </Hint>
        </>
      ) : (
        <Hint>{S.notYours}</Hint>
      )}
      {now ? (
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={sound.plays}
            className="mt-1.5"
            data-testid="design-music-plays"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
            {S.plays}
          </Button>
          <Hint>{S.playsHint}</Hint>
          <Button
            variant="secondary"
            size="sm"
            disabled={sound.adding}
            onClick={sound.remove}
            className="mt-1.5"
            data-testid="design-music-remove"
          >
            {S.remove}
          </Button>
        </>
      ) : null}
    </div>
  );
}
