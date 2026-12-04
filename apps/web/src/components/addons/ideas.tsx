'use client';
import { ADDON_IDEA_RULES, ADDON_IDEA_WORDS as W } from '@hfos/core';
import { Blocks, ChevronDown, Lightbulb } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { ADDON_UI } from '@/addons/registry';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { addonIdeasHref } from '@/components/shell/nav-links';
import { ApiError, apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { AddonIdea, AddonIdeaList } from '@/lib/api/types';
import { cn, relativeTime } from '@/lib/utils';

/**
 * Ideas from add-ons' AIs (the add-on teamwork plan, round 2): Home's card and each add-on's AI ideas page, one set of
 * components so every add-on shows them the same way and none builds its own. Yes runs what the idea suggests as the
 * person (the server checks their permission then), Got it answers one with nothing to run, and Not now sets it aside.
 */

type Answer = { state: AddonIdea['state']; outcome: string | null };

/** One new idea, with its answers. `onAnswered` hears what became of it. */
function NewIdea({
  workspaceId,
  idea,
  showFrom,
  onAnswered,
}: {
  workspaceId: string;
  idea: AddonIdea;
  /** On Home, which add-on it's from, linking to its list. */
  showFrom: boolean;
  onAnswered: (answer: Answer) => void;
}) {
  const [busy, setBusy] = useState<'yes' | 'not_now' | null>(null);
  const [open, setOpen] = useState(false);
  const Icon = ADDON_UI[idea.addonId]?.icon ?? Blocks;
  const titleId = `addon-idea-${idea.id}`;

  async function say(kind: 'yes' | 'not_now') {
    setBusy(kind);
    try {
      const done = unwrap(
        await apiBrowser().POST(
          kind === 'yes' ? '/v1/commands/addon_idea.yes' : '/v1/commands/addon_idea.not_now',
          { body: { workspaceId, ideaId: idea.id } },
        ),
      );
      if (done.state === 'failed') toast.error(done.outcome ?? W.answered.failed);
      else if (kind === 'not_now') toast.success(W.setAside);
      else if (done.outcome) toast.success(done.outcome);
      onAnswered({ state: done.state, outcome: done.outcome });
    } catch (e) {
      // Someone else answered it first: it goes from here too.
      if (e instanceof ApiError && e.rule === ADDON_IDEA_RULES.answered) {
        toast.message(W.gone);
        onAnswered({ state: 'done', outcome: null });
      } else toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      role="group"
      aria-labelledby={titleId}
      className="flex items-start gap-3"
      data-testid="addon-idea"
      data-idea={idea.id}
      data-addon={idea.addonId}
    >
      <span
        aria-hidden
        className="flex h-8 w-8 flex-none items-center justify-center rounded-menu bg-accent-soft text-accent-text"
      >
        <Icon className="h-4 w-4" strokeWidth={1.5} />
      </span>
      <div className="min-w-0 flex-1">
        {showFrom ? (
          <Link
            href={addonIdeasHref(workspaceId, idea.addonId)}
            className="text-xs font-medium text-text-3 hover:text-accent-text hover:underline"
          >
            {W.from(idea.addonName)}
          </Link>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <h3 id={titleId} className="text-[15px] font-semibold tracking-tight">
            {idea.title}
          </h3>
          {idea.urgent ? <Badge variant="pending">{W.urgent}</Badge> : null}
        </div>
        <p className="mt-0.5 whitespace-pre-line text-[13px] text-text-2">{idea.words}</p>
        {idea.yesWhat ? (
          <p className="mt-1.5 text-[13px] font-medium">{W.ifYes(idea.yesWhat)}</p>
        ) : null}
        {idea.steps.length ? (
          <div className="mt-1.5">
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs font-medium text-text-2 hover:text-text"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
            >
              {W.steps}
              <ChevronDown
                className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')}
                strokeWidth={1.5}
              />
            </button>
            {open ? (
              <ol className="mt-1 list-decimal pl-5 text-xs text-text-2">
                {idea.steps.map((s, i) => (
                  <li key={i}>{s.did}</li>
                ))}
              </ol>
            ) : null}
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Button
            variant="primary"
            size="sm"
            loading={busy === 'yes'}
            disabled={busy !== null}
            onClick={() => void say('yes')}
            data-testid="addon-idea-yes"
          >
            {idea.yesWhat ? W.yes : W.gotIt}
          </Button>
          {idea.yesWhat ? (
            <Button
              variant="ghost"
              size="sm"
              loading={busy === 'not_now'}
              disabled={busy !== null}
              onClick={() => void say('not_now')}
              data-testid="addon-idea-not-now"
            >
              {W.notNow}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/**
 * Home's card: every add-on's new ideas this person may see, a few at a time. Gone once they're all answered; Home
 * asks again next time it opens.
 */
export function AddonIdeasHomeCard({
  workspaceId,
  initial,
}: {
  workspaceId: string;
  initial: AddonIdea[];
}) {
  const [ideas, setIdeas] = useState(initial);
  if (ideas.length === 0) return null;
  return (
    <Card className="p-4" data-testid="addon-ideas-home">
      <div className="mb-3 flex items-start gap-2">
        <Lightbulb className="mt-0.5 h-4 w-4 flex-none text-accent-text" strokeWidth={1.5} />
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight">{W.homeTitle}</h2>
          <p className="mt-0.5 text-[13px] text-text-2">{W.homeDetail}</p>
        </div>
      </div>
      <div className="flex flex-col divide-y divide-border">
        {ideas.map((idea) => (
          <div key={idea.id} className="py-3 first:pt-0 last:pb-0">
            <NewIdea
              workspaceId={workspaceId}
              idea={idea}
              showFrom
              onAnswered={() => setIdeas((all) => all.filter((x) => x.id !== idea.id))}
            />
          </div>
        ))}
      </div>
    </Card>
  );
}

/** One answered (or gone) idea: what it was, and what became of it. */
function AnsweredIdea({ idea }: { idea: AddonIdea }) {
  const state = idea.state === 'new' ? null : W.answered[idea.state];
  return (
    <li className="py-3 first:pt-0 last:pb-0" data-testid="addon-idea-answered" data-idea={idea.id}>
      <p className="text-[14px] font-medium">{idea.title}</p>
      <p className="mt-0.5 text-[13px] text-text-2">{idea.words}</p>
      <p className="mt-1 text-xs text-text-3">
        {state ? W.answeredBy(state, idea.answeredBy) : null}
        {idea.answeredAt ? ` · ${relativeTime(idea.answeredAt)}` : null}
        {idea.outcome ? ` · ${idea.outcome}` : null}
      </p>
    </li>
  );
}

/**
 * An add-on's AI ideas page: its new ideas first, to answer, then the last 30 days answered. Says so when its ideas
 * are switched off here, or paused for the day.
 */
export function AddonIdeasList({
  workspaceId,
  addonName,
  list,
}: {
  workspaceId: string;
  addonName: string;
  list: AddonIdeaList;
}) {
  const [ideas, setIdeas] = useState(list.ideas);
  const fresh = ideas.filter((i) => i.state === 'new');
  const answered = ideas.filter((i) => i.state !== 'new');
  const note = list.on === false ? W.off(addonName) : list.paused ? W.paused(list.capCents) : null;
  return (
    <div className="flex flex-col gap-5" data-testid="addon-ideas-list">
      {note ? (
        <Card className="bg-card-2 p-4 text-[13px] text-text-2" data-testid="addon-ideas-note">
          {note}
        </Card>
      ) : null}
      {fresh.length === 0 && answered.length === 0 ? (
        <Card className="p-6 text-center text-[13px] text-text-2" data-testid="addon-ideas-empty">
          {W.empty(addonName)}
        </Card>
      ) : null}
      {fresh.length ? (
        <Card className="flex flex-col divide-y divide-border p-4">
          {fresh.map((idea) => (
            <div key={idea.id} className="py-3 first:pt-0 last:pb-0">
              <NewIdea
                workspaceId={workspaceId}
                idea={idea}
                showFrom={false}
                onAnswered={(a) =>
                  setIdeas((all) =>
                    all.map((x) =>
                      x.id === idea.id
                        ? {
                            ...x,
                            state: a.state,
                            outcome: a.outcome,
                            answeredAt: new Date().toISOString(),
                            answeredBy: null,
                          }
                        : x,
                    ),
                  )
                }
              />
            </div>
          ))}
        </Card>
      ) : null}
      {answered.length ? (
        <section aria-labelledby="addon-ideas-answered">
          <h2 id="addon-ideas-answered" className="mb-2 text-[13px] font-semibold text-text-2">
            {W.answeredTitle}
          </h2>
          <Card className="p-4">
            <ul className="flex flex-col divide-y divide-border">
              {answered.map((idea) => (
                <AnsweredIdea key={idea.id} idea={idea} />
              ))}
            </ul>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
