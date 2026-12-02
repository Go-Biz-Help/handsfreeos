'use client';
import { Check, Plus, Trash2 } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Segmented } from '@/components/ui/segmented';
import { BULK_WORDS, TASK_GROUPS, TASK_WORDS, tasksSummary } from '@hfos/core';
import { askFirst } from '@/components/ui/ask-first';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { Task } from '@/lib/api/types';
import { useTicks } from '@/lib/ticks';
import { useLiveRefresh } from '@/lib/realtime/live-provider';
import { TaskDialog } from './task-dialog';
import { TaskList } from './task-list';

/** The groups and their order are core's (M10 step 15); the tones are the web's classes. */
const TONE: Record<string, string | undefined> = {
  danger: 'text-danger-text',
  accent: 'text-accent-text',
  muted: undefined,
};
const GROUPS = TASK_GROUPS.map((g) => ({ key: g.key, label: g.label, tone: TONE[g.tone] }));

/** All of a workspace's tasks, grouped by when they are due in the workspace's time zone. */
export function TasksPage({
  workspaceId,
  scope,
  tasks,
  done,
  timezone,
  members,
  myUserId,
  canModerate,
  openedId = null,
  opened,
}: {
  workspaceId: string;
  scope: 'mine' | 'all';
  tasks: Task[];
  done: Task[];
  timezone: string;
  members: { id: string; fullName: string }[];
  myUserId: string;
  canModerate: boolean;
  /** The task a search result asked for (`?task=<id>`), or null when none was. */
  openedId?: string | null;
  /** That task, whoever it's for; null when it isn't there anymore. */
  opened?: Task | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Task | null>(opened ?? null);
  // Another search result's task, on the page already open.
  const [openedFor, setOpenedFor] = useState(opened?.id ?? null);
  if ((opened?.id ?? null) !== openedFor) {
    setOpenedFor(opened?.id ?? null);
    if (opened) setEditing(opened);
  }
  const listHref = scope === 'all' ? `${pathname}?scope=all` : pathname;
  // Said once for each task asked for that isn't there, not on every visit nor each time the list refreshes.
  const gone = !!openedId && !opened;
  useEffect(() => {
    if (gone) toast.error('That task isn’t there anymore. It may have been deleted.');
  }, [openedId, gone]);
  useLiveRefresh(['task', 'lead', 'person', 'company']);
  // "+ New" → Task from any page arrives as `#new` (shell/new-menu.tsx).
  useEffect(() => {
    const read = () => {
      if (window.location.hash !== '#new') return;
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      setCreating(true);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  const groups = GROUPS.map((g) => ({
    ...g,
    items: tasks.filter((t) => t.dueBucket === g.key),
  })).filter((g) => g.items.length > 0);

  // Select: tick open tasks across the groups (Shift-click ticks a run), then mark them done or delete them.
  const [picking, setPicking] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const shown = groups.flatMap((g) => g.items);
  const ticks = useTicks(shown.map((t) => t.id));
  const picked = shown.filter((t) => ticks.ticked.has(t.id));
  const pick = picking
    ? {
        ticked: ticks.ticked,
        onTick: (id: string, on: boolean, shift: boolean) => ticks.tick(id, on, shift),
      }
    : undefined;
  const stopPicking = () => {
    setPicking(false);
    ticks.clear();
  };
  /** Each its own command, so one refused leaves the rest done; then how it went, in one toast. */
  async function bulk(what: 'complete' | 'delete') {
    // A task someone else wrote is theirs to delete, unless this person moderates (the row menu's rule).
    const rows =
      what === 'delete'
        ? picked.filter((t) => canModerate || t.createdBy?.id === myUserId)
        : picked;
    if (rows.length === 0) return;
    if (
      what === 'delete' &&
      !(await askFirst({
        title: BULK_WORDS.deleteTasksAsk(rows.length),
        body: TASK_WORDS.deleteAskBody,
        yes: BULK_WORDS.deleteTasksYes(rows.length),
        danger: true,
      }))
    )
      return;
    setBulkBusy(true);
    const out = await Promise.allSettled(
      rows.map(async (t) => {
        const body = { workspaceId, taskId: t.id };
        return what === 'complete'
          ? unwrap(await apiBrowser().POST('/v1/commands/task.complete', { body }))
          : unwrap(await apiBrowser().POST('/v1/commands/task.delete', { body }));
      }),
    );
    setBulkBusy(false);
    const failed = out.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failed.length === 0)
      toast.success(
        what === 'complete'
          ? BULK_WORDS.completed(rows.length)
          : BULK_WORDS.deletedTasks(rows.length),
      );
    else
      toast.error(
        BULK_WORDS.someFailed(failed.length, rows.length, errorMessage(failed[0]!.reason)),
      );
    stopPicking();
    router.refresh();
  }

  return (
    <div data-testid="tasks-page">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 md:mb-5">
        <div>
          <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.01em] md:text-2xl">
            {TASK_WORDS.title}
          </h1>
          <p className="mt-1 text-text-2">{tasksSummary(tasks.length, timezone)}</p>
        </div>
        <div className="flex items-center gap-2">
          <Segmented
            value={scope}
            onChange={(v) => router.replace(v === 'all' ? `${pathname}?scope=all` : pathname)}
            options={[
              { value: 'mine', label: TASK_WORDS.mine },
              { value: 'all', label: TASK_WORDS.everyone },
            ]}
          />
          {shown.length > 0 ? (
            <Button
              variant="ghost"
              aria-pressed={picking}
              onClick={() => (picking ? stopPicking() : setPicking(true))}
              data-testid="tasks-pick"
            >
              {picking ? BULK_WORDS.done : BULK_WORDS.select}
            </Button>
          ) : null}
          <Button onClick={() => setCreating(true)} data-testid="tasks-new">
            <Plus className="h-[18px] w-[18px]" strokeWidth={1.5} />
            {TASK_WORDS.newTask}
          </Button>
        </div>
      </div>
      {picking ? (
        <div
          className="sticky top-0 z-10 mb-3 flex items-center gap-2 rounded-card border border-border bg-card px-3.5 py-2 text-[13px] shadow-1"
          data-testid="tasks-picked"
        >
          <input
            type="checkbox"
            checked={ticks.all}
            onChange={(e) => ticks.setAll(e.target.checked)}
            aria-label={BULK_WORDS.selectAll}
            className="h-[18px] w-[18px] cursor-pointer accent-accent"
            data-testid="tasks-pick-all"
          />
          <span className="font-medium">{BULK_WORDS.selected(picked.length)}</span>
          <span className="flex-1" />
          <Button
            variant="secondary"
            size="sm"
            disabled={picked.length === 0 || bulkBusy}
            onClick={() => void bulk('complete')}
            data-testid="tasks-complete-picked"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2} />
            {BULK_WORDS.complete}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="text-danger-text hover:text-danger-text"
            disabled={picked.length === 0 || bulkBusy}
            onClick={() => void bulk('delete')}
            data-testid="tasks-delete-picked"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            Delete
          </Button>
        </div>
      ) : null}
      {groups.length === 0 ? (
        <Card>
          <EmptyState
            title={scope === 'mine' ? TASK_WORDS.nothingOnYourList : TASK_WORDS.noOpenTasks}
            actions={
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                New task
              </Button>
            }
          >
            {TASK_WORDS.emptyPageBody}
          </EmptyState>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((g) => (
            <section key={g.key} data-testid={`tasks-group-${g.key}`}>
              <h2
                className={`mb-1.5 text-xs font-semibold uppercase tracking-wide ${g.tone ?? 'text-text-3'}`}
              >
                {g.label} · {g.items.length}
              </h2>
              <Card>
                <TaskList
                  workspaceId={workspaceId}
                  tasks={g.items}
                  members={members}
                  myUserId={myUserId}
                  canModerate={canModerate}
                  showRelated
                  pick={pick}
                />
              </Card>
            </section>
          ))}
        </div>
      )}
      {done.length > 0 ? (
        <section className="mt-6" data-testid="tasks-group-done">
          <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-text-3">
            {TASK_WORDS.recentlyDone} · {done.length}
          </h2>
          <Card>
            <TaskList
              workspaceId={workspaceId}
              tasks={done}
              members={members}
              myUserId={myUserId}
              canModerate={canModerate}
              showRelated
            />
          </Card>
        </section>
      ) : null}
      <TaskDialog
        workspaceId={workspaceId}
        open={creating}
        onOpenChange={setCreating}
        members={members}
        myUserId={myUserId}
        relation={{}}
      />
      <TaskDialog
        workspaceId={workspaceId}
        open={!!editing}
        onOpenChange={(o) => {
          if (o) return;
          setEditing(null);
          // The list as it was, without the task the address named.
          router.replace(listHref);
        }}
        members={members}
        myUserId={myUserId}
        initial={editing ?? undefined}
      />
    </div>
  );
}
