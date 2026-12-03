'use client';
/**
 * Download (docs/designstudio.md, "Getting a file"): the design as a PNG, a JPG or a PDF, drawn in the browser from
 * the same drawing the editor shows, so the file matches the screen. A design to post comes out at its own pixels; one
 * to print at up to 300 dots an inch; and each page at its own size. A PNG can be see-through; a PDF holds every page,
 * and for a print shop can carry print edges. Pages that come down as pictures come in one zip. Save to Your pictures
 * keeps the page that's showing in the business's library, where a campaign email, a form or a booking page can use
 * it.
 *
 * A video (docs/designstudio.md, "A video") is the design playing, made here too (./video.ts): it says how far along
 * it is, and Stop gives it up. A design's sound goes in it, and the dialog says first when it can't.
 */
import { fontsIn, hasClip, type DesignDoc } from '@hfos/core/addons/design/doc';
import { filmOf, secondsBefore, secondsShown } from '@hfos/core/addons/design/film';
import type { PageSize } from '@hfos/core/addons/design/layout';
import { designPdf, type PdfWriter } from '@hfos/core/addons/design/pdf';
import {
  BLEED_UNITS,
  DOWNLOAD_DPI,
  downloadSizeOf,
  pageSizeOf,
  sizeOnPage,
  type DesignSizeKept,
} from '@hfos/core/addons/design/sizes';
import { soundParts } from '@hfos/core/addons/design/sound';
import { VIDEO_SECONDS_MOST, videoSizeOf, videoTooLong } from '@hfos/core/addons/design/video';
import { DESIGN_WORDS, designFileName } from '@hfos/core/addons/design/words';
import { PICTURE_MAX_SIDE } from '@hfos/core';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { pictureActions } from '@/lib/picture-actions';
import { cn } from '@/lib/utils';
import { fontsReady } from './fonts';
import { bytesOf, hand } from './save-file';
import { soundBytes, type SoundSrc } from './sound';
import { srcOf } from './src';
import { drawFile } from './stage';
import {
  makeVideo,
  VideoCant,
  VideoClipUnread,
  videoHere,
  VideoSoundUnread,
  VideoStopped,
  type VideoHere,
  type VideoSound,
} from './video';
import { makeZip } from './zip';

const L = DESIGN_WORDS.download;
const STILLS = ['png', 'jpg', 'pdf'] as const;
const KINDS = [...STILLS, 'video'] as const;
type Kind = (typeof KINDS)[number];
const HINTS: Readonly<Record<Kind, string>> = {
  png: L.pngHint,
  jpg: L.jpgHint,
  pdf: L.pdfHint,
  video: L.videoHint,
};

export function DownloadDialog({
  open,
  onOpenChange,
  workspaceId,
  name,
  size,
  sizeWords,
  page,
  doc,
  showing,
  canKeep,
  video,
  soundSrc,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  name: string;
  /** The design's size: what a page that says no size of its own is. */
  size: DesignSizeKept;
  /** "Flyer · 8.5 × 11 in", or that its pages are of several sizes. */
  sizeWords: string;
  /** The page the design's size makes. Each page is drawn at its own size. */
  page: PageSize;
  doc: DesignDoc;
  /** The page that's showing in the editor, counted from 0. */
  showing: number;
  /** Whether the person may add to Your pictures. */
  canKeep: boolean;
  /** Whether a video is offered: the design can move. */
  video: boolean;
  /** Where the bytes of the design's sound are, for a video: null when it has none, or its file is gone. */
  soundSrc: SoundSrc | null;
}) {
  const [kind, setKind] = useState<Kind>('png');
  const [all, setAll] = useState(true);
  const [clear, setClear] = useState(false);
  const [edges, setEdges] = useState(false);
  const [busy, setBusy] = useState<'download' | 'keep' | null>(null);
  /** How much of a video is made, in whole percent. */
  const [made, setMade] = useState(0);
  const stop = useRef<AbortController | null>(null);
  const many = doc.pages.length;
  const which = many > 1 && all ? doc.pages.map((_, i) => i) : [Math.min(showing, many - 1)];
  // Each page comes out at its own size, as sharp as a page that size is drawn.
  const sizeOn = (i: number) => sizeOnPage(doc.pages[i], size);
  const outs = which.map((i) => downloadSizeOf(sizeOn(i)));
  const out = outs[0]!;
  const oneSize = outs.every((o) => o.width === out.width && o.height === out.height);
  // The least sharp of them is what's said: a poster among flyers.
  const dpis = outs.flatMap((o) => (o.dpi ? [o.dpi] : []));
  const dpi = dpis.length ? Math.min(...dpis) : null;
  const print = which.some((i) => sizeOn(i).unit === 'in');
  const withEdges = kind === 'pdf' && print && edges;

  // A video: the pages one after another from the first of them, in the frame the first makes.
  const filming = kind === 'video';
  const film = filmOf(doc, page, { from: which[0]!, only: which.length === 1 });
  const filmSize = videoSizeOf(film.frame);
  const tooLong = videoTooLong(film.seconds);
  const still = !film.pages.some(
    (p) =>
      p.turn || hasClip(doc.pages[p.index]!) || doc.pages[p.index]!.layers.some((l) => l.motion),
  );
  /** What this browser makes a video as, and its sound: not asked yet, or `null` when it can't make one. */
  const [here, setHere] = useState<VideoHere | null | undefined>(undefined);
  const videoAs = here === undefined ? undefined : (here?.kind ?? null);
  const { width: filmWide, height: filmTall } = filmSize;
  useEffect(() => {
    if (!open || !filming) return;
    let on = true;
    setHere(undefined);
    videoHere({ width: filmWide, height: filmTall })
      .then((as) => on && setHere(as))
      .catch(() => on && setHere(null));
    return () => {
      on = false;
    };
  }, [open, filming, filmWide, filmTall]);
  // The design's sound, where any of it is under what the video shows: a page past where it ran out has none.
  const before = secondsBefore(doc, which[0]!);
  const sound =
    doc.sound &&
    (doc.sound.volume ?? 1) > 0 &&
    soundParts(doc.sound, film.seconds, before).length > 0
      ? doc.sound
      : null;
  const withSound = !!sound && !!soundSrc && !!here?.sound;
  // Leaving the editor gives up a video that's being made.
  useEffect(() => () => stop.current?.abort(), []);

  const downloadVideo = async () => {
    const going = new AbortController();
    stop.current = going;
    setMade(0);
    setBusy('download');
    try {
      let under: VideoSound | null = null;
      if (sound && soundSrc && here?.sound) {
        try {
          under = { sound, bytes: await soundBytes(soundSrc), before };
        } catch {
          toast.error(L.videoSoundFailed);
          return;
        }
      }
      await fontsReady(fontsIn(doc));
      let said = 0;
      const out = await makeVideo(doc, page, srcOf, {
        from: which[0]!,
        only: which.length === 1,
        signal: going.signal,
        sound: under,
        onProgress: (share) => {
          const percent = Math.floor(share * 100);
          if (percent === said) return;
          said = percent;
          setMade(percent);
        },
      });
      const fileName = designFileName(name, out.kind);
      hand(out.blob, fileName);
      toast.success(L.done(fileName));
      onOpenChange(false);
    } catch (err) {
      if (err instanceof VideoStopped) toast(L.videoStopped);
      else
        toast.error(
          err instanceof VideoCant
            ? L.videoCant
            : err instanceof VideoSoundUnread
              ? L.videoSoundUnread
              : err instanceof VideoClipUnread
                ? L.videoClipUnread(err.clip)
                : L.videoFailed,
        );
    } finally {
      stop.current = null;
      setBusy(null);
    }
  };

  const download = async () => {
    if (kind === 'video') return downloadVideo();
    setBusy('download');
    try {
      await fontsReady(fontsIn(doc));
      if (kind === 'pdf') {
        const pictures = [];
        for (const i of which) {
          const file = await drawFile(doc, page, srcOf, {
            scale: downloadSizeOf(sizeOn(i)).scale,
            type: 'image/jpeg',
            quality: 0.92,
            page: i,
            ...(withEdges ? { bleed: BLEED_UNITS } : {}),
          });
          pictures.push({
            bytes: await bytesOf(file.blob),
            type: 'image/jpeg' as const,
            size: sizeOn(i),
          });
        }
        const lib = await import('pdf-lib');
        const pdf = await designPdf(lib as unknown as PdfWriter, {
          name,
          size,
          pages: pictures,
          edges: withEdges,
        });
        const fileName = designFileName(name, 'pdf');
        hand(new Blob([pdf as BlobPart], { type: 'application/pdf' }), fileName);
        toast.success(L.done(fileName));
      } else {
        const files = [];
        for (const i of which) {
          const file = await drawFile(doc, page, srcOf, {
            scale: downloadSizeOf(sizeOn(i)).scale,
            type: kind === 'png' ? 'image/png' : 'image/jpeg',
            ...(kind === 'jpg' ? { quality: 0.92 } : {}),
            page: i,
            clear: kind === 'png' && clear,
          });
          files.push({
            name: designFileName(which.length > 1 ? `${name} ${i + 1}` : name, kind),
            blob: file.blob,
          });
        }
        if (files.length === 1) {
          hand(files[0]!.blob, files[0]!.name);
          toast.success(L.done(files[0]!.name));
        } else {
          const zipName = designFileName(name, 'zip');
          const zipped = [];
          for (const f of files) zipped.push({ name: f.name, bytes: await bytesOf(f.blob) });
          hand(makeZip(zipped), zipName);
          toast.success(L.done(zipName));
        }
      }
      onOpenChange(false);
    } catch {
      toast.error(L.failed);
    } finally {
      setBusy(null);
    }
  };

  const keep = async () => {
    setBusy('keep');
    try {
      await fontsReady(fontsIn(doc));
      // The library keeps a copy at most this many pixels on its longer side, so nothing bigger is sent.
      const at = Math.min(showing, many - 1);
      const on = pageSizeOf(sizeOn(at));
      const scale = Math.min(
        downloadSizeOf(sizeOn(at)).scale,
        PICTURE_MAX_SIDE / Math.max(on.width, on.height),
      );
      const file = await drawFile(doc, page, srcOf, { scale, type: 'image/png', page: at });
      const fileName = designFileName(name, 'png');
      await pictureActions(workspaceId).upload(
        new File([file.blob], fileName, { type: 'image/png' }),
      );
      toast.success(L.kept(name));
      onOpenChange(false);
    } catch {
      toast.error(L.keepFailed);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (busy ? undefined : onOpenChange(o))}>
      <DialogContent title={L.title} description={L.sub(name, sizeWords)}>
        <fieldset className="mt-4" disabled={!!busy}>
          <legend className="mb-2 text-[13px] font-medium text-text">{L.kind}</legend>
          <div className={cn('grid gap-2', video ? 'grid-cols-2' : 'grid-cols-3')}>
            {(video ? KINDS : STILLS).map((k) => (
              <label
                key={k}
                className={cn(
                  'cursor-pointer rounded-control border px-3 py-2.5 focus-within:ring-[3px] focus-within:ring-ring',
                  kind === k
                    ? 'border-accent bg-accent-soft'
                    : 'border-border-strong hover:bg-card-2',
                )}
              >
                <input
                  type="radio"
                  name="design-file-kind"
                  className="sr-only"
                  checked={kind === k}
                  onChange={() => setKind(k)}
                  data-testid={`design-download-${k}`}
                />
                <span className="block text-sm font-semibold text-text">{L[k]}</span>
                <span className="block text-[12.5px] leading-snug text-text-2">{HINTS[k]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {many > 1 ? (
          <fieldset className="mt-4" disabled={!!busy}>
            <legend className="mb-2 text-[13px] font-medium text-text">{L.which}</legend>
            <div className="grid grid-cols-2 gap-2">
              {[true, false].map((every) => (
                <label
                  key={String(every)}
                  className={cn(
                    'cursor-pointer rounded-control border px-3 py-2 text-sm font-medium text-text focus-within:ring-[3px] focus-within:ring-ring',
                    all === every
                      ? 'border-accent bg-accent-soft'
                      : 'border-border-strong hover:bg-card-2',
                  )}
                >
                  <input
                    type="radio"
                    name="design-file-pages"
                    className="sr-only"
                    checked={all === every}
                    onChange={() => setAll(every)}
                    data-testid={every ? 'design-download-all' : 'design-download-this'}
                  />
                  {every
                    ? filming
                      ? L.videoAll(many)
                      : L.allPages(many)
                    : L.thisPage(Math.min(showing, many - 1) + 1)}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        {kind === 'png' ? (
          <div className="mt-4">
            <Checkbox
              label={L.clear}
              checked={clear}
              disabled={!!busy}
              onChange={(e) => setClear(e.target.checked)}
              data-testid="design-download-clear"
            />
            <p className="mt-1 pl-[28px] text-[12.5px] leading-snug text-text-3">{L.clearHint}</p>
          </div>
        ) : null}
        {kind === 'pdf' && print ? (
          <div className="mt-4">
            <Checkbox
              label={L.edges}
              checked={edges}
              disabled={!!busy}
              onChange={(e) => setEdges(e.target.checked)}
              data-testid="design-download-edges"
            />
            <p className="mt-1 pl-[28px] text-[12.5px] leading-snug text-text-3">{L.edgesHint}</p>
          </div>
        ) : null}
        <p className="mt-4 text-[13px] text-text-2" data-testid="design-download-size">
          {filming
            ? `${L.videoComesOut(filmSize.width, filmSize.height, secondsShown(film.seconds))}${withSound ? `, ${L.videoWithSound}` : ''}`
            : kind === 'pdf'
              ? L.pdfComesOut(which.length, dpi)
              : oneSize
                ? L.comesOut(out.width, out.height, out.dpi)
                : L.comesOutEach}
          {!filming && kind !== 'pdf' && which.length > 1 ? ` · ${L.zipped(which.length)}` : ''}
        </p>
        {!filming && dpi && dpi < DOWNLOAD_DPI ? (
          <p className="mt-1 text-[12.5px] text-text-3">{L.lessSharp(dpi)}</p>
        ) : null}
        {filming ? (
          <>
            {tooLong ? (
              <p
                className="mt-1 text-[12.5px] text-danger-text"
                data-testid="design-video-too-long"
              >
                {L.videoTooLong(secondsShown(film.seconds), secondsShown(VIDEO_SECONDS_MOST))}
              </p>
            ) : videoAs === null ? (
              <p className="mt-1 text-[12.5px] text-danger-text" data-testid="design-video-cant">
                {L.videoCant}
              </p>
            ) : (
              <>
                {still ? (
                  <p className="mt-1 text-[12.5px] text-text-3" data-testid="design-video-still">
                    {L.videoStill}
                  </p>
                ) : null}
                {videoAs === 'webm' ? (
                  <p className="mt-1 text-[12.5px] text-text-3" data-testid="design-video-webm">
                    {L.videoWebm}
                  </p>
                ) : null}
                {doc.sound && !soundSrc ? (
                  <p
                    className="mt-1 text-[12.5px] text-danger-text"
                    data-testid="design-video-sound-gone"
                  >
                    {L.videoSoundGone}
                  </p>
                ) : sound && here && !here.sound ? (
                  <p
                    className="mt-1 text-[12.5px] text-danger-text"
                    data-testid="design-video-no-sound"
                  >
                    {L.videoNoSound}
                  </p>
                ) : sound && here?.kind === 'mp4' && here.sound === 'opus' ? (
                  <p
                    className="mt-1 text-[12.5px] text-text-3"
                    data-testid="design-video-sound-some"
                  >
                    {L.videoSoundSome}
                  </p>
                ) : null}
              </>
            )}
            {busy === 'download' ? (
              <div
                className="mt-4 h-2 overflow-hidden rounded-full bg-card-3"
                role="progressbar"
                aria-label={L.videoProgress}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={made}
                data-testid="design-video-progress"
              >
                <div
                  className="h-full rounded-full bg-accent transition-[width]"
                  style={{ width: `${made}%` }}
                />
              </div>
            ) : null}
          </>
        ) : null}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {filming && busy === 'download' ? (
            <Button
              variant="secondary"
              onClick={() => stop.current?.abort()}
              data-testid="design-video-stop"
            >
              {L.videoStop}
            </Button>
          ) : null}
          {canKeep && !filming ? (
            <Button
              variant="secondary"
              loading={busy === 'keep'}
              disabled={!!busy}
              onClick={() => void keep()}
              data-testid="design-keep"
            >
              {busy === 'keep' ? L.keeping : L.keep}
            </Button>
          ) : null}
          <Button
            loading={busy === 'download'}
            disabled={!!busy || (filming && (tooLong || !videoAs))}
            onClick={() => void download()}
            data-testid="design-download-go"
          >
            {busy === 'download'
              ? filming
                ? L.videoWorking(made)
                : L.working
              : filming && videoAs === undefined
                ? L.videoChecking
                : L.go(kind)}
          </Button>
        </div>
        {filming ? null : (
          <p className="mt-3 text-[12.5px] leading-snug text-text-3">
            {canKeep ? L.keepHint : L.keepNotYours}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
