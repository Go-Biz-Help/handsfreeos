'use client';
/**
 * AI pictures in the editor (docs/designstudio.md, "AI pictures"): Make a picture, in the Pictures panel, and Remove
 * background, on a picture from Your pictures that's picked.
 *
 * Both take a while, so neither holds the person up: the editor asks, then looks every few seconds for how it went
 * while they keep working. A picture that's made goes on the page; one with its background gone takes the place of
 * the picture it was cut from, as one change that Undo takes back. Either way it's in Your pictures too.
 *
 * Only what's set up is offered (`design.pictures.can`, asked once), and only to people who may add to Your pictures.
 */
import {
  AI_PICTURE_LIMITS,
  AI_PICTURE_PRICE,
  AI_PICTURE_REFUSALS,
  AI_PICTURE_SHAPE_NAMES,
  AI_PICTURE_SHAPES,
  AI_PICTURE_SLOW_MS,
  CUTOUT_PRICE,
  libraryPictureId,
  type AiPictureAsk,
  type AiPictureShape,
  type DesignPicturesCanOutput,
} from '@hfos/core/addons/design/aipictures';
import type { DesignPicture } from '@hfos/core/addons/design/doc';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { workerPost } from '@/lib/api/worker';
import { useFocusOnOpen } from '@/lib/focus-on-open';
import { cn } from '@/lib/utils';

const A = DESIGN_WORDS.editor.aiPictures;

/** How often the editor looks for how a picture went, in milliseconds. */
const LOOK_EVERY_MS = 3000;

type LibraryPicture = Extract<DesignPicture, { from: 'pictures' }>;

/** What a picture is for once it's made: the page, the place of the picture it was cut from, or only Your pictures. */
type Use = { to: 'page' } | { to: 'swap'; layerId: string } | { to: 'library' };

interface Watched {
  readonly id: string;
  readonly kind: AiPictureAsk['kind'];
  readonly ask: string;
  readonly shape: AiPictureShape | null;
  readonly since: number;
  readonly use: Use;
}

/** What the editor does with one that's ready. Each says whether the picture went on the page. */
export interface AiPictureTakes {
  place(picture: LibraryPicture): boolean;
  swap(layerId: string, sourcePath: string, picture: LibraryPicture): boolean;
  /** Whether the Pictures panel is open, where one that failed says so itself. */
  panelOpen(): boolean;
}

export interface AiPictures {
  /** What's set up here; null until it's known, and for people who may not add pictures. */
  readonly can: DesignPicturesCanOutput | null;
  /** How many pictures are being made, and whether one is taking long. */
  readonly making: number;
  readonly slow: boolean;
  /** The last one that wasn't made, until it's dismissed or tried again. */
  readonly failed: { readonly ask: string; readonly shape: AiPictureShape; readonly why: string } | null;
  /** One more each time a picture lands in Your pictures. */
  readonly landed: number;
  dismiss(): void;
  /** Asks for a picture. False when it was refused: the refusal is on screen. */
  make(ask: string, shape: AiPictureShape): Promise<boolean>;
  /** Asks for a picture's background to be removed, for the thing on the page that shows it. */
  cutOut(layerId: string, picture: LibraryPicture): Promise<void>;
  /** Whether that thing's background is being removed now. */
  cutting(layerId: string): boolean;
  /** Looks once for pictures asked for elsewhere (the Assistant, another window) that are still being made. */
  lookForOthers(): void;
}

/**
 * The editor's AI pictures: what's set up, what's being made, and what to do when one is ready. `wanted` turns true
 * the first time something that offers one shows (the Pictures panel, a picked picture), so an editor that never
 * shows one asks nothing.
 */
export function useAiPictures(
  workspaceId: string,
  may: boolean,
  wanted: boolean,
  takes: AiPictureTakes,
): AiPictures {
  const [can, setCan] = useState<DesignPicturesCanOutput | null>(null);
  const [watched, setWatched] = useState<readonly Watched[]>([]);
  const [slow, setSlow] = useState(false);
  const [failed, setFailed] = useState<AiPictures['failed']>(null);
  const [landed, setLanded] = useState(0);
  const takesNow = useRef(takes);
  takesNow.current = takes;

  const asked = useRef(false);
  useEffect(() => {
    if (!may || !wanted || asked.current) return;
    asked.current = true;
    workerPost<DesignPicturesCanOutput>('/v1/addons/design/actions/design.pictures.can', {
      workspaceId,
      input: {},
    }).then(setCan, () => undefined);
  }, [may, wanted, workspaceId]);

  /** One that's finished: used, and said. */
  const finish = useCallback((w: Watched, ask: AiPictureAsk) => {
    const t = takesNow.current;
    if (ask.status === 'ready' && ask.picture) {
      setLanded((n) => n + 1);
      if (w.kind === 'make') {
        const placed = w.use.to === 'page' && t.place(ask.picture);
        toast.success(placed ? A.made : A.madeElsewhere);
      } else {
        const swapped =
          w.use.to === 'swap' &&
          !!ask.sourcePath &&
          t.swap(w.use.layerId, ask.sourcePath, ask.picture);
        toast.success(swapped ? A.cutOutDone : A.cutOutElsewhere);
      }
      return;
    }
    const why = ask.problem ?? '';
    if (w.kind === 'cutout') {
      toast.error(A.cutOutFailed(why));
      return;
    }
    // In the Pictures panel it's said beside the box, with Try again; anywhere else, as a note.
    if (w.use.to === 'page') setFailed({ ask: w.ask, shape: w.shape ?? 'square', why });
    if (w.use.to !== 'page' || !t.panelOpen()) toast.error(A.failed(why));
  }, []);

  const watchedNow = useRef(watched);
  watchedNow.current = watched;
  const waiting = watched.length > 0;
  useEffect(() => {
    if (!waiting) {
      setSlow(false);
      return;
    }
    let on = true;
    let timer = 0;
    const look = async () => {
      const mine = watchedNow.current;
      try {
        const got = unwrap(
          await apiBrowser().POST('/v1/queries/design.picture.asks', {
            body: { workspaceId, ids: mine.slice(0, AI_PICTURE_LIMITS.listed).map((w) => w.id) },
          }),
        );
        if (!on) return;
        const byId = new Map(got.asks.map((a) => [a.id, a]));
        const done = mine.filter((w) => byId.get(w.id)?.status !== 'waiting');
        if (done.length) {
          const gone = new Set(done.map((w) => w.id));
          setWatched((now) => now.filter((w) => !gone.has(w.id)));
          // One that isn't there anymore (the add-on's data was cleared) ends quietly.
          for (const w of done) {
            const ask = byId.get(w.id);
            if (ask) finish(w, ask as AiPictureAsk);
          }
        }
      } catch {
        // The connection dropped for a moment: it's looked for again.
      }
      if (!on) return;
      setSlow(watchedNow.current.some((w) => Date.now() - w.since > AI_PICTURE_SLOW_MS));
      timer = window.setTimeout(() => void look(), LOOK_EVERY_MS);
    };
    timer = window.setTimeout(() => void look(), LOOK_EVERY_MS);
    return () => {
      on = false;
      window.clearTimeout(timer);
    };
  }, [waiting, workspaceId, finish]);

  const watch = (w: Watched) =>
    setWatched((now) => (now.some((x) => x.id === w.id) ? now : [...now, w]));

  const make = async (ask: string, shape: AiPictureShape): Promise<boolean> => {
    setFailed(null);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/design.picture.make', {
          body: { workspaceId, ask, shape },
        }),
      );
      watch({ id: out.askId, kind: 'make', ask, shape, since: Date.now(), use: { to: 'page' } });
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
  };

  const cutOut = async (layerId: string, picture: LibraryPicture): Promise<void> => {
    const pictureId = libraryPictureId(picture.path);
    if (!pictureId) return;
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/design.picture.cut_out', {
          body: { workspaceId, pictureId },
        }),
      );
      watch({
        id: out.askId,
        kind: 'cutout',
        ask: out.name,
        shape: null,
        since: Date.now(),
        use: { to: 'swap', layerId },
      });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const looked = useRef(false);
  const lookForOthers = useCallback(() => {
    if (!may || looked.current) return;
    looked.current = true;
    apiBrowser()
      .POST('/v1/queries/design.picture.asks', { body: { workspaceId } })
      .then((res) => {
        const others = unwrap(res).asks.filter((a) => a.status === 'waiting');
        if (!others.length) return;
        setWatched((now) => [
          ...now,
          ...others
            .filter((a) => !now.some((w) => w.id === a.id))
            .map(
              (a): Watched => ({
                id: a.id,
                kind: a.kind,
                ask: a.ask,
                shape: a.shape,
                since: Date.parse(a.askedAt) || Date.now(),
                use: { to: 'library' },
              }),
            ),
        ]);
      })
      .catch(() => undefined);
  }, [may, workspaceId]);

  return {
    can,
    making: watched.filter((w) => w.kind === 'make').length,
    slow,
    failed,
    landed,
    dismiss: () => setFailed(null),
    make,
    cutOut,
    cutting: (layerId) => watched.some((w) => w.use.to === 'swap' && w.use.layerId === layerId),
    lookForOthers,
  };
}

/** Make a picture, in the Pictures panel: a few words and a shape, then the price on the button. */
export function MakePicture({ ai }: { ai: AiPictures }) {
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState('');
  const [shape, setShape] = useState<AiPictureShape>('square');
  const [asking, setAsking] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useFocusOnOpen(box, open);
  const lookForOthers = ai.lookForOthers;
  useEffect(() => lookForOthers(), [lookForOthers]);

  const stopped = ai.can?.stopped ?? null;
  const go = async (what: string, of: AiPictureShape) => {
    const said = what.trim();
    if (said.length < AI_PICTURE_LIMITS.askLeast) {
      setOpen(true);
      setWrong(AI_PICTURE_REFUSALS.askNeeded);
      box.current?.focus();
      return;
    }
    setWrong(null);
    setAsking(true);
    const asked = await ai.make(said, of);
    setAsking(false);
    if (asked) setAsk('');
  };

  if (!ai.can?.make) return null;
  return (
    <section
      className="flex flex-col gap-2 rounded-menu border border-border bg-card-2 p-3"
      aria-label={A.title}
      data-testid="design-ai-picture"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-control text-left text-[12.5px] font-medium text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        data-testid="design-ai-picture-open"
      >
        <Sparkles className="h-3.5 w-3.5 text-accent-text" strokeWidth={1.75} aria-hidden />
        {A.title}
      </button>
      {open ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!asking) void go(ask, shape);
          }}
        >
          <textarea
            ref={box}
            aria-label={A.ask}
            placeholder={A.askHint}
            rows={3}
            value={ask}
            maxLength={AI_PICTURE_LIMITS.askMost}
            aria-invalid={!!wrong}
            onChange={(e) => {
              setAsk(e.target.value);
              setWrong(null);
            }}
            className="min-h-[68px] resize-y rounded-control border border-border-strong bg-card px-2 py-1.5 text-[13px] leading-snug text-text placeholder:text-text-3 focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-ring"
            data-testid="design-ai-picture-ask"
          />
          {wrong ? (
            <p className="text-[12.5px] leading-snug text-danger-text" role="alert">
              {wrong}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={A.shape}>
            {AI_PICTURE_SHAPES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={shape === s}
                onClick={() => setShape(s)}
                className={cn(
                  'h-7 rounded-full border px-2.5 text-[12.5px] font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                  shape === s
                    ? 'border-accent bg-accent-soft text-accent-text'
                    : 'border-border-strong bg-card text-text-2 hover:text-text',
                )}
                data-testid={`design-ai-picture-${s}`}
              >
                {AI_PICTURE_SHAPE_NAMES[s]}
              </button>
            ))}
          </div>
          <Button
            type="submit"
            size="sm"
            loading={asking}
            disabled={asking || !!stopped}
            data-testid="design-ai-picture-make"
          >
            {A.make(AI_PICTURE_PRICE)}
          </Button>
          <p className="text-[12px] leading-snug text-text-3">
            {stopped ?? A.about(AI_PICTURE_PRICE)}
          </p>
        </form>
      ) : null}
      {ai.making ? (
        <p
          className="text-[12.5px] leading-snug text-text-2"
          role="status"
          data-testid="design-ai-picture-waiting"
        >
          {ai.slow ? A.slow : A.waiting}
        </p>
      ) : ai.failed ? (
        <div className="flex flex-col gap-1.5" role="alert" data-testid="design-ai-picture-failed">
          <p className="text-[12.5px] leading-snug text-danger-text">{A.failed(ai.failed.why)}</p>
          <div className="flex gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              disabled={asking || !!stopped}
              onClick={() => ai.failed && void go(ai.failed.ask, ai.failed.shape)}
              data-testid="design-ai-picture-again"
            >
              {A.again}
            </Button>
            <Button variant="ghost" size="sm" onClick={ai.dismiss}>
              {A.dismiss}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** Remove background, under a picked picture from Your pictures: the price on the button, and what it does. */
export function RemoveBackground({
  busy,
  locked,
  stopped,
  onRun,
}: {
  /** Being removed now. */
  busy: boolean;
  locked: boolean;
  /** Why it can't be asked for just now, in words; null otherwise. */
  stopped: string | null;
  onRun: () => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Button
        variant="secondary"
        size="sm"
        loading={busy}
        disabled={busy || locked || !!stopped}
        onClick={onRun}
        data-testid="design-cut-out"
      >
        <Sparkles className="h-3.5 w-3.5" aria-hidden />
        {A.cutOut(CUTOUT_PRICE)}
      </Button>
      <p
        className="text-[12px] leading-snug text-text-3"
        role={busy ? 'status' : undefined}
        data-testid="design-cut-out-says"
      >
        {busy ? A.cuttingOut : (stopped ?? A.cutOutHint)}
      </p>
    </div>
  );
}
