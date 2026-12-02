'use client';
/**
 * Templates, the ready-made ones (docs/designstudio.md, "Ready-made templates"): starters from HandsFreeOS, each
 * already in the business's logo, color, font and details, with words for its line of work. Use this template makes a
 * design from one and opens it in the editor.
 *
 * They arrive as drawings, filled by the server (`design.starter.list`), and each one's picture is drawn here, in the
 * browser, as its card comes near the screen. Which kind is shown is in the address (`?kind=flyer`).
 */
import type { DesignDoc } from '@hfos/core/addons/design/doc';
import type { StarterKind } from '@hfos/core/addons/design/starters/def';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { Plus, Type } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { apiBrowser, unwrap } from '@/lib/api/client';
import { logoSrc } from '@/lib/look';
import { cn } from '@/lib/utils';
import { DesignPicture, editorHref } from './bits';
import { drawSmall } from './draw';
import { NewDesignDialog } from './new-design-dialog';
import { TemplateChips } from './template-chips';
import type { DesignKit, StarterRow } from './types';
import { useAct } from './use-act';

const W = DESIGN_WORDS;
const T = W.templates;

/** Each drawing's picture, kept while the page is open: going from one kind to another draws nothing twice. */
const drawn = new WeakMap<object, string>();

/** A ready-made template's picture: drawn once its card is near the screen. */
function StarterPicture({ starter }: { starter: StarterRow }) {
  const doc = starter.doc as unknown as DesignDoc;
  const [picture, setPicture] = useState<string | null>(() => drawn.get(doc) ?? null);
  const [failed, setFailed] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const had = drawn.get(doc);
    setPicture(had ?? null);
    setFailed(false);
    const el = holder.current;
    if (had || !el) return;
    let on = true;
    const start = () => {
      watch.disconnect();
      drawSmall(doc, { width: starter.width, height: starter.height }).then(
        (made) => {
          drawn.set(doc, made);
          if (on) setPicture(made);
        },
        () => {
          if (on) setFailed(true);
        },
      );
    };
    const watch = new IntersectionObserver(
      (seen) => {
        if (seen.some((s) => s.isIntersecting)) start();
      },
      { rootMargin: '400px' },
    );
    watch.observe(el);
    return () => {
      on = false;
      watch.disconnect();
    };
  }, [doc, starter.width, starter.height]);
  return (
    <div ref={holder} data-drawn={picture ? 'yes' : failed ? 'failed' : 'no'}>
      <DesignPicture
        width={starter.width}
        height={starter.height}
        picture={picture}
        empty={failed ? T.drawFailed : T.drawing}
      />
    </div>
  );
}

/** The strip that says whose logo, color and font the templates are wearing. */
function KitStrip({ workspaceId, kit }: { workspaceId: string; kit: DesignKit }) {
  const any = !!kit.logo || !!kit.color || !!kit.font;
  return (
    <div
      className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-card border border-border bg-card px-4 py-3 shadow-1"
      data-testid="design-templates-kit"
    >
      {any ? (
        <>
          <span className="text-[13px] text-text-2">{T.kit}</span>
          <span className="hidden h-6 w-px bg-border sm:block" aria-hidden />
          {kit.logo ? (
            <img
              src={logoSrc(kit.logo.path)}
              alt={kit.business.name}
              className="h-7 max-w-[160px] object-contain"
              draggable={false}
            />
          ) : (
            <span className="text-[14px] font-semibold text-text">{kit.business.name}</span>
          )}
          {kit.color ? (
            <span className="flex items-center gap-2 text-[13.5px] text-text">
              <span
                className="h-5 w-5 flex-none rounded-full border border-border-strong"
                style={{ backgroundColor: kit.color }}
                aria-hidden
              />
              <span aria-label={T.kitColor(kit.color)}>{kit.color.toUpperCase()}</span>
            </span>
          ) : null}
          {kit.font ? (
            <span className="flex items-center gap-2 text-[13.5px] text-text">
              <Type className="h-4 w-4 text-text-2" aria-hidden />
              <span aria-label={T.kitFont(kit.font)}>{kit.font}</span>
            </span>
          ) : null}
        </>
      ) : (
        <span className="max-w-[640px] text-[13px] leading-snug text-text-2">{T.kitEmpty}</span>
      )}
      {kit.canChangeKit ? (
        <Link
          href={`/app/w/${workspaceId}/settings/workspace`}
          className="ml-auto text-[13.5px] font-medium text-accent-text hover:underline focus-visible:underline focus-visible:outline-none"
          data-testid="design-templates-change-kit"
        >
          {T.changeKit}
        </Link>
      ) : null}
    </div>
  );
}

export function TemplatesHome({
  workspaceId,
  kit,
  kind,
}: {
  workspaceId: string;
  kit: DesignKit;
  kind: StarterKind | null;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState<readonly StarterRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { busy, act } = useAct();

  useEffect(() => {
    let on = true;
    void (async () => {
      try {
        const got = unwrap(
          await apiBrowser().POST('/v1/queries/design.starter.list', { body: { workspaceId } }),
        );
        if (on) setAll(got.starters);
      } catch {
        if (on) setFailed(true);
      }
    })();
    return () => {
      on = false;
    };
  }, [workspaceId]);

  const shown = all ? (kind ? all.filter((s) => s.kind === kind) : all) : null;

  const use = (s: StarterRow) =>
    act(`use:${s.key}`, async () => {
      const made = unwrap(
        await apiBrowser().POST('/v1/commands/design.starter.use', {
          body: { workspaceId, starterKey: s.key },
        }),
      );
      router.push(editorHref(workspaceId, made.designId));
    });

  return (
    <div data-testid="design-templates">
      <PageHeader
        title={T.title}
        description={T.sub}
        actions={
          <Button onClick={() => setAdding(true)} data-testid="design-new">
            <Plus className="h-4 w-4" aria-hidden />
            {W.designs.newDesign}
          </Button>
        }
      />
      <KitStrip workspaceId={workspaceId} kit={kit} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <TemplateChips workspaceId={workspaceId} picked={kind ?? 'all'} />
        {shown ? (
          <span className="ml-auto text-[13px] text-text-2" data-testid="design-count">
            {T.count(shown.length)}
          </span>
        ) : null}
      </div>

      {failed ? (
        <EmptyState title={T.title} dashed>
          {T.loadFailed}
        </EmptyState>
      ) : !shown ? (
        <p className="py-16 text-center text-[13.5px] text-text-2" role="status">
          {T.loading}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
          {shown.map((s) => {
            const starting = busy === `use:${s.key}`;
            return (
              <li
                key={s.key}
                className="group relative overflow-hidden rounded-card border border-border bg-card shadow-1 focus-within:shadow-2 hover:shadow-2"
                data-testid="design-starter"
                data-starter={s.key}
              >
                <button
                  type="button"
                  className="relative block w-full text-left focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring"
                  aria-label={`${T.use}: ${s.name}`}
                  disabled={!!busy}
                  onClick={() => void use(s)}
                  data-testid="design-use-starter"
                >
                  <StarterPicture starter={s} />
                  {s.forYou ? (
                    <span className="absolute left-2.5 top-2.5 rounded-full bg-card px-2 py-0.5 text-[11.5px] font-medium text-text shadow-1">
                      {T.forYou}
                    </span>
                  ) : null}
                  <span
                    className={cn(
                      'absolute inset-0 flex items-center justify-center bg-[#1a1d23]/35 transition-opacity',
                      starting
                        ? 'opacity-100'
                        : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100',
                    )}
                    aria-hidden
                  >
                    <span className="rounded-control bg-accent px-4 py-2 text-[13.5px] font-medium text-white shadow-2">
                      {starting ? T.starting : T.use}
                    </span>
                  </span>
                </button>
                <div className="border-t border-border px-3.5 py-3">
                  <div className="truncate text-[14px] font-medium text-text">{s.name}</div>
                  <div className="truncate text-[12.5px] text-text-2">{s.sizeName}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <NewDesignDialog open={adding} onOpenChange={setAdding} workspaceId={workspaceId} />
    </div>
  );
}
