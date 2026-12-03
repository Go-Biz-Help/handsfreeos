'use client';
/**
 * Make one for each customer (docs/designstudio.md, "One for each customer"): one design, a copy for each customer
 * ticked, with their own details in its blanks. The copies come down as one PDF or as pictures, drawn in the browser
 * from the same drawing the editor shows, or go on each customer's page as a file the worker draws.
 */
import {
  blankLabel,
  blanksIn,
  DESIGN_MANY,
  filledDoc,
  type DesignFillValues,
} from '@hfos/core/addons/design/blanks';
import { fontsIn, type DesignDoc } from '@hfos/core/addons/design/doc';
import type { PageSize } from '@hfos/core/addons/design/layout';
import { designPdf, type PdfWriter } from '@hfos/core/addons/design/pdf';
import {
  downloadSizeOf,
  pageSizeOn,
  sizeOnPage,
  type DesignSizeKept,
} from '@hfos/core/addons/design/sizes';
import { DESIGN_WORDS, designFileName } from '@hfos/core/addons/design/words';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import { DesignPicture } from '../bits';
import { drawSmall } from '../draw';
import { fontsReady } from './fonts';
import { bytesOf, hand } from './save-file';
import { srcOf } from './src';
import { drawFile } from './stage';
import { makeZip } from './zip';

const L = DESIGN_WORDS.many;
const GETS = ['pdf', 'zip', 'files'] as const;
type Get = (typeof GETS)[number];
const STANDINGS = ['all', 'client', 'lead'] as const;
type StandingPick = (typeof STANDINGS)[number];
const STANDING_WORDS: Readonly<Record<StandingPick, string>> = {
  all: L.everyone,
  client: L.clients,
  lead: L.leads,
};
/** How many customers the list shows at a time. */
const SHOWN = 50;

interface Row {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
}
interface Fill {
  readonly recordId: string;
  readonly name: string;
  readonly values: DesignFillValues;
}

export function ManyDialog({
  open,
  onOpenChange,
  workspaceId,
  designId,
  name,
  size,
  page,
  doc,
  flush,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  designId: string;
  name: string;
  /** The design's size, and the page it makes: what a page that says no size of its own is. */
  size: DesignSizeKept;
  page: PageSize;
  doc: DesignDoc;
  /** Saves what the editor hasn't saved yet. False when it couldn't. */
  flush: () => Promise<boolean>;
}) {
  const [q, setQ] = useState('');
  const [tagId, setTagId] = useState('');
  const [standing, setStanding] = useState<StandingPick>('all');
  const [tags, setTags] = useState<{ id: string; name: string }[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [more, setMore] = useState(false);
  /** Who's ticked, in the order they were ticked: the order their copies come out in. */
  const [picked, setPicked] = useState<Row[]>([]);
  const [fills, setFills] = useState<Record<string, Fill>>({});
  const [fillsFailed, setFillsFailed] = useState(false);
  const [at, setAt] = useState(0);
  const [picture, setPicture] = useState<string | 'failed' | null>(null);
  const [get, setGet] = useState<Get>('pdf');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const blanks = useMemo(() => blanksIn(doc), [doc]);
  const pages = doc.pages.length;
  // Each page comes out at its own size, as sharp as a page that size is drawn.
  const sizeOn = (pageNo: number) => sizeOnPage(doc.pages[pageNo], size);
  const first = pageSizeOn(doc.pages[0], page);

  useEffect(() => {
    if (!open) return;
    setQ('');
    setTagId('');
    setStanding('all');
    // Whoever the last search found isn't who this one starts on.
    setRows(null);
    setCursor(null);
    setLoadFailed(false);
    setPicked([]);
    setFills({});
    setFillsFailed(false);
    setAt(0);
    setPicture(null);
    setGet('pdf');
    setError(null);
    let on = true;
    apiBrowser()
      .POST('/v1/queries/tag.list', { body: { workspaceId } })
      .then(unwrap)
      .then((r) => on && setTags(r.tags.map((t) => ({ id: t.id, name: t.name }))))
      // Without the tags the list still works: there's just nothing to narrow it by.
      .catch(() => on && setTags([]));
    return () => {
      on = false;
    };
  }, [open, workspaceId]);

  // The customers to tick: as the search and the filters stand, a little after the last letter typed.
  useEffect(() => {
    if (!open) return;
    let on = true;
    const timer = window.setTimeout(
      () => {
        apiBrowser()
          .POST('/v1/queries/person.list', {
            body: {
              workspaceId,
              limit: SHOWN,
              sort: 'name',
              ...(q.trim() ? { q: q.trim() } : {}),
              ...(tagId ? { tagId } : {}),
              ...(standing === 'all' ? {} : { standing }),
            },
          })
          .then(unwrap)
          .then((r) => {
            if (!on) return;
            setRows(r.items.map(rowOf));
            setCursor(r.nextCursor);
            setLoadFailed(false);
          })
          .catch(() => on && setLoadFailed(true));
      },
      q.trim() ? 250 : 0,
    );
    return () => {
      on = false;
      window.clearTimeout(timer);
    };
  }, [open, workspaceId, q, tagId, standing]);

  const showMore = async () => {
    if (!cursor) return;
    setMore(true);
    try {
      const r = unwrap(
        await apiBrowser().POST('/v1/queries/person.list', {
          body: {
            workspaceId,
            limit: SHOWN,
            sort: 'name',
            cursor,
            ...(q.trim() ? { q: q.trim() } : {}),
            ...(tagId ? { tagId } : {}),
            ...(standing === 'all' ? {} : { standing }),
          },
        }),
      );
      setRows((had) => [...(had ?? []), ...r.items.map(rowOf)]);
      setCursor(r.nextCursor);
    } catch {
      setLoadFailed(true);
    } finally {
      setMore(false);
    }
  };

  // Each ticked customer's details, read once: what the picture and the notes under it go by.
  const pickedKey = picked.map((p) => p.id).join(',');
  const fillsNow = useRef(fills);
  fillsNow.current = fills;
  useEffect(() => {
    if (!open) return;
    const need = pickedKey.split(',').filter((id) => id && !fillsNow.current[id]);
    if (!need.length) return;
    let on = true;
    const timer = window.setTimeout(() => {
      readFills(workspaceId, need)
        .then((got) => {
          if (!on) return;
          setFills((had) => ({ ...had, ...byId(got) }));
          setFillsFailed(false);
        })
        // The picture says it couldn't be shown; making them reads again.
        .catch(() => on && setFillsFailed(true));
    }, 150);
    return () => {
      on = false;
      window.clearTimeout(timer);
    };
  }, [open, workspaceId, pickedKey]);

  const shown = Math.min(at, Math.max(0, picked.length - 1));
  const showing = picked[shown] ?? null;
  const showingFill = showing ? (fills[showing.id] ?? null) : null;
  useEffect(() => {
    if (!open || !showingFill) {
      setPicture(null);
      return;
    }
    let on = true;
    setPicture(null);
    drawSmall(filledDoc(doc, showingFill.values).doc, page)
      .then((p) => on && setPicture(p))
      .catch(() => on && setPicture('failed'));
    return () => {
      on = false;
    };
  }, [open, doc, page, showingFill]);

  /** For each blank on the design, who has nothing for it. A blank with a default written in is never missing. */
  const missing = useMemo(() => {
    const who = new Map<string, string[]>();
    for (const p of picked) {
      const fill = fills[p.id];
      if (!fill) continue;
      for (const path of filledDoc(doc, fill.values).missing)
        who.set(path, [...(who.get(path) ?? []), fill.name]);
    }
    return blanks.flatMap((path) => {
      const names = who.get(path);
      return names ? [{ path, names }] : [];
    });
  }, [picked, fills, doc, blanks]);

  const pickedIds = useMemo(() => new Set(picked.map((p) => p.id)), [picked]);
  const full = picked.length >= DESIGN_MANY.most;
  const tick = (row: Row) => {
    setError(null);
    setPicked((had) =>
      had.some((p) => p.id === row.id)
        ? had.filter((p) => p.id !== row.id)
        : had.length >= DESIGN_MANY.most
          ? had
          : [...had, row],
    );
  };
  const tickShown = () => {
    setError(null);
    setPicked((had) => {
      const have = new Set(had.map((p) => p.id));
      const add = (rows ?? []).filter((r) => !have.has(r.id));
      return [...had, ...add].slice(0, DESIGN_MANY.most);
    });
  };

  const drawn = picked.length * pages;
  const tooMany = get !== 'files' && drawn > DESIGN_MANY.pages;

  const go = async () => {
    if (!picked.length) {
      setError(L.pickFirst);
      return;
    }
    if (tooMany) {
      setError(L.tooManyPages(drawn, DESIGN_MANY.pages));
      return;
    }
    setError(null);
    setBusy(L.asking);
    try {
      if (get === 'files') {
        if (!(await flush())) {
          setError(L.unsaved);
          return;
        }
        const asked = unwrap(
          await apiBrowser().POST('/v1/commands/design.design.attach_many', {
            body: {
              workspaceId,
              designId,
              recordType: 'person',
              recordIds: picked.map((p) => p.id),
              kind: 'pdf',
            },
          }),
        );
        toast.success(L.asked(asked.count, asked.fileName, 'customer'));
        onOpenChange(false);
        return;
      }
      // Read again as they are now: someone may have been changed, or removed, since they were ticked.
      const got = await readFills(
        workspaceId,
        picked.map((p) => p.id),
      );
      if (!got.length) {
        setError(L.gone(picked.length));
        return;
      }
      await fontsReady(fontsIn(doc));
      const files: { name: string; bytes: Uint8Array; size: DesignSizeKept }[] = [];
      const names = new Map<string, number>();
      for (const [i, fill] of got.entries()) {
        setBusy(L.drawing(i + 1, got.length));
        const filled = filledDoc(doc, fill.values).doc;
        // Two customers of one name still get a file each.
        const count = (names.get(fill.name) ?? 0) + 1;
        names.set(fill.name, count);
        const who = count > 1 ? `${fill.name} ${count}` : fill.name;
        for (let pageNo = 0; pageNo < pages; pageNo++) {
          const file = await drawFile(filled, page, srcOf, {
            scale: downloadSizeOf(sizeOn(pageNo)).scale,
            type: 'image/jpeg',
            quality: 0.92,
            page: pageNo,
          });
          files.push({
            name: designFileName(
              L.copyName(name, pages > 1 ? `${who} ${pageNo + 1}` : who),
              'jpg',
            ),
            bytes: await bytesOf(file.blob),
            size: sizeOn(pageNo),
          });
        }
      }
      const all = L.allName(name, got.length);
      let fileName: string;
      if (get === 'pdf') {
        const lib = await import('pdf-lib');
        const pdf = await designPdf(lib as unknown as PdfWriter, {
          name: all,
          size,
          pages: files.map((f) => ({
            bytes: f.bytes,
            type: 'image/jpeg' as const,
            size: f.size,
          })),
          edges: false,
        });
        fileName = designFileName(all, 'pdf');
        hand(new Blob([pdf as BlobPart], { type: 'application/pdf' }), fileName);
      } else if (files.length === 1) {
        fileName = files[0]!.name;
        hand(new Blob([files[0]!.bytes as BlobPart], { type: 'image/jpeg' }), fileName);
      } else {
        fileName = designFileName(all, 'zip');
        hand(makeZip(files), fileName);
      }
      toast.success(L.done(fileName));
      if (got.length < picked.length) toast.message(L.gone(picked.length - got.length));
      onOpenChange(false);
    } catch (e) {
      setError(errorMessage(e) || L.failed);
    } finally {
      setBusy(null);
    }
  };

  const hints: Readonly<Record<Get, string>> = {
    pdf: L.pdfHint(Math.max(1, drawn)),
    zip: L.zipHint(Math.max(1, drawn)),
    files: L.filesHint,
  };
  const fresh = (rows ?? []).filter((r) => !pickedIds.has(r.id)).length;

  return (
    <Dialog open={open} onOpenChange={(o) => (busy ? undefined : onOpenChange(o))}>
      <DialogContent
        title={L.title}
        description={L.sub(name)}
        className="max-h-[calc(100vh-32px)] w-[min(760px,calc(100vw-32px))] overflow-y-auto"
      >
        <p className="mt-3 text-[13px] leading-snug text-text-2" data-testid="design-many-blanks">
          {blanks.length ? L.fills(blanks.map(blankLabel)) : L.noBlanks}
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_230px]">
          <fieldset disabled={!!busy} className="min-w-0">
            <legend className="mb-2 text-[13px] font-medium text-text">{L.who}</legend>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3"
                aria-hidden
              />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={L.search}
                aria-label={L.search}
                className="pl-8"
                data-testid="design-many-search"
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select
                value={standing}
                onChange={(e) => setStanding(e.target.value as StandingPick)}
                aria-label={L.who}
                className={selectClass}
                data-testid="design-many-standing"
              >
                {STANDINGS.map((s) => (
                  <option key={s} value={s}>
                    {STANDING_WORDS[s]}
                  </option>
                ))}
              </select>
              {tags.length ? (
                <select
                  value={tagId}
                  onChange={(e) => setTagId(e.target.value)}
                  aria-label={L.anyTag}
                  className={selectClass}
                  data-testid="design-many-tag"
                >
                  <option value="">{L.anyTag}</option>
                  {tags.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 text-[12.5px]">
              <span className="text-text-2" role="status" data-testid="design-many-picked">
                {L.picked(picked.length)}
              </span>
              <span className="flex gap-3">
                {fresh && !full ? (
                  <button
                    type="button"
                    onClick={tickShown}
                    className={linkClass}
                    data-testid="design-many-tick-shown"
                  >
                    {L.tickShown(fresh)}
                  </button>
                ) : null}
                {picked.length ? (
                  <button
                    type="button"
                    onClick={() => setPicked([])}
                    className={linkClass}
                    data-testid="design-many-untick"
                  >
                    {L.untick}
                  </button>
                ) : null}
              </span>
            </div>
            {loadFailed ? (
              <p className="mt-2 text-[13px] text-danger-text" role="alert">
                {L.loadFailed}
              </p>
            ) : !rows ? (
              <p className="mt-2 text-[13px] text-text-2" role="status">
                {L.loading}
              </p>
            ) : !rows.length ? (
              <p className="mt-2 text-[13px] text-text-2">{L.none}</p>
            ) : (
              <ul
                aria-label={L.who}
                className="mt-2 max-h-[236px] space-y-0.5 overflow-y-auto rounded-control border border-border p-1"
                data-testid="design-many-list"
              >
                {rows.map((r) => {
                  const on = pickedIds.has(r.id);
                  return (
                    <li key={r.id}>
                      <label
                        className={cn(
                          'flex cursor-pointer items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-sm',
                          on ? 'bg-accent-soft' : 'hover:bg-card-2',
                          !on && full && 'cursor-not-allowed opacity-60',
                        )}
                      >
                        <input
                          type="checkbox"
                          className="h-[18px] w-[18px] flex-none cursor-pointer rounded-[5px] border border-border-strong accent-accent"
                          checked={on}
                          disabled={!on && full}
                          onChange={() => tick(r)}
                          data-testid="design-many-tick"
                        />
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-text">{r.name}</span>
                          {r.detail ? (
                            <span className="block truncate text-[12.5px] text-text-3">
                              {r.detail}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  );
                })}
                {cursor ? (
                  <li className="px-2 py-1.5">
                    <button
                      type="button"
                      onClick={() => void showMore()}
                      disabled={more}
                      className={linkClass}
                      data-testid="design-many-more"
                    >
                      {L.more}
                    </button>
                  </li>
                ) : null}
              </ul>
            )}
            {full ? <p className="mt-2 text-[12.5px] text-text-3">{L.full(DESIGN_MANY.most)}</p> : null}
          </fieldset>
          <div>
            <p className="mb-2 text-[13px] font-medium text-text">{L.preview}</p>
            <DesignPicture
              width={first.width}
              height={first.height}
              picture={picture && picture !== 'failed' ? picture : null}
              empty={
                !showing
                  ? L.previewNone
                  : picture === 'failed' || (fillsFailed && !showingFill)
                    ? L.previewFailed
                    : L.drawingOne
              }
              className="rounded-control"
            />
            {showing ? (
              <div className="mt-2 flex items-center justify-between gap-1">
                <button
                  type="button"
                  aria-label={L.previous}
                  title={L.previous}
                  disabled={shown === 0}
                  onClick={() => setAt(shown - 1)}
                  className={stepClass}
                  data-testid="design-many-previous"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
                <span
                  className="min-w-0 truncate text-[12.5px] text-text-2"
                  data-testid="design-many-showing"
                >
                  {L.previewOf(showing.name, shown + 1, picked.length)}
                </span>
                <button
                  type="button"
                  aria-label={L.next}
                  title={L.next}
                  disabled={shown >= picked.length - 1}
                  onClick={() => setAt(shown + 1)}
                  className={stepClass}
                  data-testid="design-many-next"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            ) : null}
          </div>
        </div>
        {missing.length ? (
          <div
            className="mt-3 rounded-control border border-border bg-card-2 px-3 py-2 text-[12.5px] leading-snug text-text-2"
            data-testid="design-many-missing"
          >
            {missing.map((m) => (
              <p key={m.path}>{L.missing(m.names, blankLabel(m.path))}</p>
            ))}
            <p className="mt-1 text-text-3">{L.missingFix}</p>
          </div>
        ) : null}
        <fieldset className="mt-4" disabled={!!busy}>
          <legend className="mb-2 text-[13px] font-medium text-text">{L.get}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {GETS.map((g) => (
              <label
                key={g}
                className={cn(
                  'cursor-pointer rounded-control border px-3 py-2.5 focus-within:ring-[3px] focus-within:ring-ring',
                  get === g ? 'border-accent bg-accent-soft' : 'border-border-strong hover:bg-card-2',
                )}
              >
                <input
                  type="radio"
                  name="design-many-get"
                  className="sr-only"
                  checked={get === g}
                  onChange={() => {
                    setGet(g);
                    setError(null);
                  }}
                  data-testid={`design-many-${g}`}
                />
                <span className="block text-sm font-semibold text-text">{L[g]}</span>
                <span className="block text-[12.5px] leading-snug text-text-2">{hints[g]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {error ? (
          <p className="mt-3 text-[13px] text-danger-text" role="alert" data-testid="design-many-error">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex items-center justify-end gap-3">
          {busy ? (
            <span className="text-[12.5px] text-text-3" role="status">
              {busy}
            </span>
          ) : null}
          <Button
            loading={!!busy}
            disabled={!!busy}
            onClick={() => void go()}
            data-testid="design-many-go"
          >
            {L.go[get]}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const selectClass =
  'h-9 max-w-full rounded-control border border-border-strong bg-card px-2 text-[13px] text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring';
const linkClass =
  'font-medium text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-50';
const stepClass =
  'flex h-7 w-7 flex-none items-center justify-center rounded-control text-text-2 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40';

const rowOf = (p: {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  company: { name: string } | null;
}): Row => ({
  id: p.id,
  name: p.fullName || p.email || p.phone || L.noName,
  detail: [p.company?.name, p.email ?? p.phone].filter(Boolean).join(' · '),
});

const byId = (fills: readonly Fill[]): Record<string, Fill> =>
  Object.fromEntries(fills.map((f) => [f.recordId, f]));

/** Each customer's details, as the design's blanks read them. */
async function readFills(workspaceId: string, ids: readonly string[]): Promise<Fill[]> {
  const got = unwrap(
    await apiBrowser().POST('/v1/queries/design.fill.list', {
      body: { workspaceId, recordType: 'person', recordIds: [...ids] },
    }),
  );
  return got.fills;
}
