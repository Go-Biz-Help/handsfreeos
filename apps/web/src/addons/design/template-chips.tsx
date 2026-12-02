'use client';
/**
 * The row of choices along the top of Templates (docs/designstudio.md, "Templates"): every ready-made template, one
 * kind of them, or the business's own. Each is a link, so what's shown is in the address and a saved link opens the
 * same view.
 */
import { STARTER_KINDS, type StarterKind } from '@hfos/core/addons/design/starters/def';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { templatesHref } from './bits';

const W = DESIGN_WORDS.templates;
export type TemplatesPick = StarterKind | 'all' | 'yours';

export function TemplateChips({
  workspaceId,
  picked,
}: {
  workspaceId: string;
  picked: TemplatesPick;
}) {
  const chip = (value: TemplatesPick, label: string, href: string) => (
    <Link
      key={value}
      href={href}
      replace
      scroll={false}
      aria-current={picked === value ? 'page' : undefined}
      className={cn(
        'inline-flex h-9 items-center whitespace-nowrap rounded-full border px-4 text-[13.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
        picked === value
          ? 'border-text bg-text text-bg'
          : 'border-border-strong bg-card text-text-2 hover:border-text-3 hover:text-text',
      )}
      data-testid={`design-templates-${value}`}
    >
      {label}
    </Link>
  );
  return (
    <nav className="flex flex-wrap items-center gap-2" aria-label={W.filterLabel}>
      {chip('all', W.all, templatesHref(workspaceId))}
      {STARTER_KINDS.map((k) => chip(k, W.kinds[k], templatesHref(workspaceId, { kind: k })))}
      <span className="mx-1 hidden h-6 w-px bg-border-strong sm:block" aria-hidden />
      {chip('yours', W.yours, templatesHref(workspaceId, { yours: true }))}
    </nav>
  );
}
