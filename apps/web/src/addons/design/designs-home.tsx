'use client';
/**
 * Designs and Templates (docs/designstudio.md, "Designs" and "Templates"): everything the business has made, newest
 * change first, each as its small picture, its name, its size and when it last changed. A design opens in the editor.
 * A template is a design saved to start from again: Use this template makes a design from it and opens that.
 *
 * What's shown is in the address (`?q=…&group=print&n=96`), so a saved link opens the same view. The small pictures
 * are asked for after the page arrives, so a long list isn't held up by them; one that's missing or behind its
 * drawing (the brand kit changed, or the Assistant made the design) is drawn here and kept.
 *
 * As Templates, this is the business's own ones (`?show=yours`); the ready-made ones are ./templates-home.tsx.
 */
import type { DesignDoc } from '@hfos/core/addons/design/doc';
import { DESIGN_LIST } from '@hfos/core/addons/design/schemas';
import { DESIGN_GROUPS, pageSizeOf, type DesignGroup } from '@hfos/core/addons/design/sizes';
import { agoWords, DESIGN_GROUP_WORDS, DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { LayoutTemplate, MoreHorizontal, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PageHeader } from '@/components/shell/page-header';
import { Button, ButtonLink } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { apiBrowser, unwrap } from '@/lib/api/client';
import { useLiveRefresh } from '@/lib/realtime/live-provider';
import { DesignPicture, designHref, editorHref, templatesHref } from './bits';
import { RemoveDialog, RenameDialog } from './design-dialogs';
import { drawSmall } from './draw';
import { noteClipFiles } from './editor/clip-files';
import { NewDesignDialog } from './new-design-dialog';
import { TemplateChips } from './template-chips';
import type { DesignList, DesignRow } from './types';
import { useAct } from './use-act';

const W = DESIGN_WORDS;
export type DesignsShow = 'designs' | 'templates';
type GroupPick = DesignGroup | 'all';

/** The small pictures of the designs on the page, asked for once each time one's picture changes. */
function usePictures(
  workspaceId: string,
  designs: readonly DesignRow[],
): Readonly<Record<string, string>> {
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const asked = useRef(new Set<string>());
  const wanted = designs
    .filter((d) => d.previewRevision !== null && !asked.current.has(`${d.id}:${d.previewRevision}`))
    .map((d) => `${d.id}:${d.previewRevision}`);
  const key = wanted.join(',');
  useEffect(() => {
    if (!key) return;
    const keys = key.split(',');
    for (const k of keys) asked.current.add(k);
    const ids = keys.map((k) => k.split(':')[0]!);
    let gone = false;
    void (async () => {
      for (let i = 0; i < ids.length && !gone; i += DESIGN_LIST.page) {
        try {
          const got = unwrap(
            await apiBrowser().POST('/v1/queries/design.design.previews', {
              body: { workspaceId, designIds: ids.slice(i, i + DESIGN_LIST.page) },
            }),
          );
          if (gone) return;
          setPictures((p) => ({
            ...p,
            ...Object.fromEntries(got.previews.map((x) => [x.designId, x.picture])),
          }));
        } catch {
          // A card without its picture still opens: nothing to say.
          return;
        }
      }
    })();
    return () => {
      gone = true;
    };
  }, [key, workspaceId]);

  // The ones whose picture is missing or behind: drawn here, one after another, shown at once and kept for next time.
  const [drawn, setDrawn] = useState<Record<string, string>>({});
  const tried = useRef(new Set<string>());
  const behind = designs
    .filter((d) => d.previewRevision !== d.revision && !tried.current.has(`${d.id}:${d.revision}`))
    .map((d) => `${d.id}:${d.revision}`)
    .join(',');
  useEffect(() => {
    if (!behind) return;
    const keys = behind.split(',');
    for (const k of keys) tried.current.add(k);
    let gone = false;
    void (async () => {
      for (const k of keys) {
        if (gone) return;
        const designId = k.split(':')[0]!;
        try {
          const got = unwrap(
            await apiBrowser().POST('/v1/queries/design.design.get', {
              body: { workspaceId, designId },
            }),
          );
          // A video clip is drawn as its still, which is found by where the design says its clips are kept.
          noteClipFiles(got.clipFiles ?? []);
          const picture = await drawSmall(got.doc as unknown as DesignDoc, pageSizeOf(got));
          if (!gone) setDrawn((p) => ({ ...p, [`${designId}:${got.revision}`]: picture }));
          void apiBrowser()
            .POST('/v1/commands/design.design.keep_preview', {
              body: { workspaceId, designId, revision: got.revision, picture },
            })
            .catch(() => undefined);
        } catch {
          // Its card shows a plain page, and it still opens: the editor draws its picture then.
        }
      }
    })();
    return () => {
      gone = true;
    };
  }, [behind, workspaceId]);

  return Object.fromEntries(
    designs.flatMap((d) => {
      const picture = drawn[`${d.id}:${d.revision}`] ?? pictures[d.id];
      return picture ? [[d.id, picture]] : [];
    }),
  );
}

export function DesignsHome({
  workspaceId,
  show,
  list,
  q,
  group,
  limit,
  business,
  timeZone,
}: {
  workspaceId: string;
  show: DesignsShow;
  list: DesignList;
  q: string;
  group: DesignGroup | null;
  limit: number;
  business: string;
  timeZone: string;
}) {
  useLiveRefresh(['custom_record']);
  const router = useRouter();
  const pathname = usePathname();
  const templates = show === 'templates';
  const P = templates ? W.templates : W.designs;
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<DesignRow | null>(null);
  const [removing, setRemoving] = useState<DesignRow | null>(null);
  const [typed, setTyped] = useState(q);
  const [now] = useState(() => new Date());
  const pictures = usePictures(workspaceId, list.designs);
  const { busy, act } = useAct();

  const go = (next: { q?: string; group?: DesignGroup | null; n?: number }) => {
    const to = { q, group, n: limit, ...next };
    const s = new URLSearchParams();
    if (templates) s.set('show', 'yours');
    if (to.q) s.set('q', to.q);
    if (to.group) s.set('group', to.group);
    if (to.n > DESIGN_LIST.page) s.set('n', String(to.n));
    const query = s.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  // The address follows the search box a moment after the typing stops.
  const going = useRef(go);
  going.current = go;
  useEffect(() => {
    const words = typed.trim();
    if (words === q) return;
    const t = window.setTimeout(() => going.current({ q: words, n: DESIGN_LIST.page }), 300);
    return () => window.clearTimeout(t);
  }, [typed, q]);

  const copy = (d: DesignRow) =>
    act(
      `copy:${d.id}`,
      async () =>
        unwrap(
          await apiBrowser().POST('/v1/commands/design.design.duplicate', {
            body: { workspaceId, designId: d.id },
          }),
        ),
      W.copy.done(W.copy.name(d.name), d.template),
    );
  const saveTemplate = (d: DesignRow) =>
    act(
      `template:${d.id}`,
      async () =>
        unwrap(
          await apiBrowser().POST('/v1/commands/design.template.save', {
            body: { workspaceId, designId: d.id },
          }),
        ),
      W.templates.saved(d.name),
    );
  const use = (d: DesignRow) =>
    act(`use:${d.id}`, async () => {
      const made = unwrap(
        await apiBrowser().POST('/v1/commands/design.template.use', {
          body: { workspaceId, templateId: d.id },
        }),
      );
      router.push(editorHref(workspaceId, made.designId));
    });

  const filtered = !!q || !!group;
  const more = list.total > list.designs.length && limit < DESIGN_LIST.most;

  return (
    <div data-testid={templates ? 'design-templates' : 'design-designs'}>
      <PageHeader
        title={P.title}
        description={templates ? W.templates.yoursSub : W.designs.sub(business)}
        actions={
          <>
            {templates ? (
              <ButtonLink href={designHref(workspaceId)} data-testid="design-to-designs">
                {W.templates.goToDesigns}
              </ButtonLink>
            ) : (
              <ButtonLink href={templatesHref(workspaceId)} data-testid="design-to-templates">
                <LayoutTemplate className="h-4 w-4" aria-hidden />
                {W.designs.templates}
              </ButtonLink>
            )}
            <Button onClick={() => setAdding(true)} data-testid="design-new">
              <Plus className="h-4 w-4" aria-hidden />
              {W.designs.newDesign}
            </Button>
          </>
        }
      />

      {templates ? (
        <div className="mb-4">
          <TemplateChips workspaceId={workspaceId} picked="yours" />
        </div>
      ) : null}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-[340px]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3"
            aria-hidden
          />
          <Input
            focusOnOpen
            type="search"
            className="pl-9"
            value={typed}
            aria-label={P.search}
            placeholder={P.search}
            onChange={(e) => setTyped(e.target.value)}
            data-testid="design-search"
          />
        </div>
        <Segmented<GroupPick>
          value={group ?? 'all'}
          onChange={(g) => go({ group: g === 'all' ? null : g, n: DESIGN_LIST.page })}
          ariaLabel={W.designs.filterLabel}
          options={[
            { value: 'all', label: W.designs.all, testId: 'design-filter-all' },
            ...DESIGN_GROUPS.map((g) => ({
              value: g,
              label: DESIGN_GROUP_WORDS[g],
              testId: `design-filter-${g}`,
            })),
          ]}
        />
        <span className="ml-auto text-[13px] text-text-2" data-testid="design-count">
          {P.count(list.total)}
        </span>
      </div>

      {list.designs.length === 0 ? (
        filtered ? (
          <EmptyState
            title={P.noMatchTitle}
            dashed
            actions={
              <Button
                variant="secondary"
                onClick={() => {
                  setTyped('');
                  go({ q: '', group: null, n: DESIGN_LIST.page });
                }}
              >
                {templates ? W.designs.all : W.designs.showAll}
              </Button>
            }
          >
            {P.noMatch}
          </EmptyState>
        ) : (
          <EmptyState
            title={P.emptyTitle}
            dashed
            className="py-12"
            actions={
              templates ? (
                <ButtonLink href={designHref(workspaceId)}>{W.templates.goToDesigns}</ButtonLink>
              ) : (
                <Button onClick={() => setAdding(true)} data-testid="design-new-empty">
                  <Plus className="h-4 w-4" aria-hidden />
                  {W.designs.newDesign}
                </Button>
              )
            }
          >
            <span className="mx-auto block max-w-[440px]">{P.empty}</span>
          </EmptyState>
        )
      ) : (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {list.designs.map((d) => {
            const href = editorHref(workspaceId, d.id);
            const picture = (
              <DesignPicture width={d.width} height={d.height} picture={pictures[d.id]} />
            );
            return (
              <li
                key={d.id}
                className="overflow-hidden rounded-card border border-border bg-card shadow-1"
                data-testid="design-card"
              >
                {templates ? (
                  <button
                    type="button"
                    className="block w-full focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring"
                    aria-label={`${W.templates.use}: ${d.name}`}
                    disabled={!!busy}
                    onClick={() => void use(d)}
                  >
                    {picture}
                  </button>
                ) : (
                  <Link href={href} tabIndex={-1} aria-hidden className="block">
                    {picture}
                  </Link>
                )}
                <div className="flex items-start gap-1 border-t border-border py-3 pl-3.5 pr-2">
                  <div className="min-w-0 flex-1">
                    {templates ? (
                      <div className="truncate text-[14px] font-medium">{d.name}</div>
                    ) : (
                      <Link
                        href={href}
                        className="block truncate text-[14px] font-medium hover:underline focus-visible:underline focus-visible:outline-none"
                        data-testid="design-open"
                      >
                        {d.name}
                      </Link>
                    )}
                    <div className="truncate text-[12.5px] text-text-2">
                      {d.size}
                      {d.pages > 1 ? ` · ${W.designs.pages(d.pages)}` : null}
                    </div>
                    <div className="truncate text-[12.5px] text-text-3" suppressHydrationWarning>
                      {W.designs.changed(agoWords(new Date(d.updatedAt), now, timeZone))}
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      className="flex h-8 w-8 flex-none items-center justify-center rounded-control text-text-2 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                      aria-label={W.designs.menuLabel(d.name)}
                      data-testid="design-menu"
                    >
                      <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      {templates ? (
                        <>
                          <DropdownMenuItem
                            onSelect={() => void use(d)}
                            data-testid="design-menu-use"
                          >
                            {W.templates.use}
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => router.push(href)}>
                            {W.templates.change}
                          </DropdownMenuItem>
                        </>
                      ) : (
                        <DropdownMenuItem onSelect={() => router.push(href)}>
                          {W.designs.open}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem
                        onSelect={() => setRenaming(d)}
                        data-testid="design-menu-rename"
                      >
                        {W.designs.rename}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => void copy(d)}
                        data-testid="design-menu-copy"
                      >
                        {W.designs.copy}
                      </DropdownMenuItem>
                      {templates ? null : (
                        <DropdownMenuItem
                          onSelect={() => void saveTemplate(d)}
                          data-testid="design-menu-template"
                        >
                          {W.designs.saveTemplate}
                        </DropdownMenuItem>
                      )}
                      {list.canRemove ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            danger
                            onSelect={() => setRemoving(d)}
                            data-testid="design-menu-remove"
                          >
                            {W.designs.remove}
                          </DropdownMenuItem>
                        </>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                {templates ? (
                  <div className="px-3.5 pb-3.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="w-full"
                      loading={busy === `use:${d.id}`}
                      disabled={!!busy}
                      onClick={() => void use(d)}
                      data-testid="design-use-template"
                    >
                      {W.templates.use}
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {more ? (
        <div className="mt-5 flex justify-center">
          <Button
            variant="secondary"
            onClick={() => go({ n: Math.min(DESIGN_LIST.most, limit + DESIGN_LIST.page) })}
            data-testid="design-more"
          >
            {W.designs.showMore}
          </Button>
        </div>
      ) : null}

      <NewDesignDialog open={adding} onOpenChange={setAdding} workspaceId={workspaceId} />
      <RenameDialog workspaceId={workspaceId} design={renaming} onClose={() => setRenaming(null)} />
      <RemoveDialog workspaceId={workspaceId} design={removing} onClose={() => setRemoving(null)} />
    </div>
  );
}
