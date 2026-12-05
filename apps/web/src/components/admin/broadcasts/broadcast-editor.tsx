'use client';
/**
 * Admin → Broadcasts → writing one (20261027039900): a draft, or a scheduled one waiting to go.
 *
 * - **What it is**: News (unsubscribe link, the bell only) or an Important notice (everyone, and their phones buzz).
 * - **Send as**: an email, a notification under the bell, or both; the words each needs; an optional button.
 * - **Write with AI** above the words (broadcast-ai.tsx): Write it from what you say, or Improve what's there.
 * - **Who gets it**: owners or whole teams, of every business or some, and how many people that is right now.
 * - **Preview**: the email exactly as core builds it for the worker (`broadcastEmail`), and the bell's line.
 * - **Save draft, Send me a test, Send…** (now or at a time), and for a scheduled one, Don't send yet. Each saves first.
 *
 * Once it starts it isn't changed here: one broadcast's page shows how it went instead (broadcast-results.tsx).
 */
import {
  BROADCAST_BUSINESSES,
  BROADCAST_FROM_NAME,
  BROADCAST_KINDS,
  BROADCAST_LIMITS as L,
  BROADCAST_PEOPLE,
  BROADCAST_WORDS as W,
  broadcastNotificationBody,
  broadcastNotReady,
  type BroadcastBusinesses,
  type BroadcastKind,
  type BroadcastPeople,
} from '@hfos/core';
import { ArrowLeft, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { askFirst } from '@/components/ui/ask-first';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, FieldError, Hint, Label } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { LeaveGuard } from '@/components/ui/leave-guard';
import { RadioCard } from '@/components/ui/radio-card';
import { Segmented } from '@/components/ui/segmented';
import { Textarea } from '@/components/ui/textarea';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { Ok } from '@/lib/api/types';
import { BroadcastAi } from './broadcast-ai';
import { broadcastName, StatusBadge, whenWords } from './broadcast-bits';
import { BroadcastPreview } from './broadcast-preview';

type View = Ok<'/v1/queries/platform.broadcast'>['broadcast'];
type Picked = { readonly id: string; readonly name: string };

interface Draft {
  kind: BroadcastKind;
  sendEmail: boolean;
  sendApp: boolean;
  subject: string;
  fromName: string;
  title: string;
  notificationText: string;
  body: string;
  buttonLabel: string;
  buttonUrl: string;
  people: BroadcastPeople;
  businesses: BroadcastBusinesses;
  picked: Picked[];
}

const draftOf = (b: View | null): Draft =>
  b
    ? {
        kind: b.kind,
        sendEmail: b.sendEmail,
        sendApp: b.sendApp,
        subject: b.subject,
        fromName: b.fromName,
        title: b.title,
        notificationText: b.notificationText,
        body: b.body,
        buttonLabel: b.buttonLabel,
        buttonUrl: b.buttonUrl,
        people: b.audience.people,
        businesses: b.audience.businesses,
        picked: b.audience.workspaces.map((w) => ({ id: w.id, name: w.name })),
      }
    : {
        kind: 'news',
        sendEmail: true,
        sendApp: true,
        subject: '',
        fromName: BROADCAST_FROM_NAME,
        title: '',
        notificationText: '',
        body: '',
        buttonLabel: '',
        buttonUrl: '',
        people: 'owners',
        businesses: 'all',
        picked: [],
      };

/** What Save sends, and what "has it changed?" compares. */
const saveBody = (d: Draft) => ({
  kind: d.kind,
  sendEmail: d.sendEmail,
  sendApp: d.sendApp,
  subject: d.subject,
  fromName: d.fromName,
  title: d.title,
  notificationText: d.notificationText,
  body: d.body,
  buttonLabel: d.buttonLabel,
  buttonUrl: d.buttonUrl,
  audience: {
    people: d.people,
    businesses: d.businesses,
    workspaceIds: d.businesses === 'picked' ? d.picked.map((p) => p.id) : [],
  },
});

/** `datetime-local`'s value for a moment, in the browser's zone. */
const localInput = (d: Date): string => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function Section({
  title,
  children,
  testId,
}: {
  title: string;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <Card className="flex flex-col gap-4 p-5" data-testid={testId}>
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {children}
    </Card>
  );
}

export function BroadcastEditor({
  broadcast,
  firstName,
  fromAddress,
  replyTo,
}: {
  broadcast: View | null;
  firstName: string;
  fromAddress: string;
  replyTo: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => draftOf(broadcast));
  const [saved, setSaved] = useState(() => JSON.stringify(saveBody(draftOf(broadcast))));
  const [id, setId] = useState<string | null>(broadcast?.id ?? null);
  const [busy, setBusy] = useState<'save' | 'test' | 'send' | 'cancel' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState<{ people: number; unsubscribed: number } | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [sendWhen, setSendWhen] = useState<'now' | 'later'>('now');
  const [sendAt, setSendAt] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);

  const locked = broadcast?.status === 'scheduled';
  const body = useMemo(() => saveBody(draft), [draft]);
  const dirty = !locked && JSON.stringify(body) !== saved;
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  // How many people it names right now, a moment after the choice stops changing.
  const audienceKey = JSON.stringify(body.audience);
  useEffect(() => {
    const audience = JSON.parse(audienceKey) as ReturnType<typeof saveBody>['audience'];
    if (audience.businesses === 'picked' && audience.workspaceIds.length === 0) {
      setCount({ people: 0, unsubscribed: 0 });
      return;
    }
    let live = true;
    setCount(null);
    const timer = setTimeout(() => {
      apiBrowser()
        .POST('/v1/queries/platform.broadcast_audience', { body: audience })
        .then(unwrap)
        .then((c) => live && setCount(c))
        .catch(() => live && setCount(null));
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [audienceKey]);

  const notReady = broadcastNotReady(draft);

  /** Saves when there's anything new to save (or it's never been saved); answers its id. */
  const ensureSaved = async (): Promise<string> => {
    if (id && (!dirty || locked)) return id;
    const out = unwrap(
      await apiBrowser().POST('/v1/commands/platform.broadcast.save', {
        body: { ...body, ...(id ? { broadcastId: id } : {}) },
      }),
    );
    setSaved(JSON.stringify(body));
    setId(out.broadcast.id);
    return out.broadcast.id;
  };

  /** After a change, the page as the server now has it (a new draft gets its own address). */
  const show = (savedId: string) => {
    if (!broadcast) router.replace(`/admin/broadcasts/${savedId}`);
    else router.refresh();
  };

  const run = async (what: NonNullable<typeof busy>, fn: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const save = () =>
    run('save', async () => {
      const savedId = await ensureSaved();
      toast.success(W.saved);
      show(savedId);
    });

  const test = () =>
    run('test', async () => {
      const savedId = await ensureSaved();
      unwrap(
        await apiBrowser().POST('/v1/commands/platform.broadcast.test', {
          body: { broadcastId: savedId },
        }),
      );
      toast.success(W.tested);
      if (!broadcast) show(savedId);
    });

  const openSend = () => {
    setError(null);
    if (notReady) {
      setError(notReady);
      return;
    }
    if (draft.businesses === 'picked' && draft.picked.length === 0) {
      setError(W.whoNone);
      return;
    }
    setSendError(null);
    setSendWhen('now');
    setSendAt('');
    setSendOpen(true);
  };

  const send = async () => {
    let at: string | undefined;
    if (sendWhen === 'later') {
      if (!sendAt) {
        setSendError(W.sendAtMissing);
        return;
      }
      const d = new Date(sendAt);
      if (Number.isNaN(d.getTime()) || d.getTime() < Date.now() - 60_000) {
        setSendError(W.sendAtPast);
        return;
      }
      at = d.toISOString();
    }
    setBusy('send');
    setSendError(null);
    try {
      const savedId = await ensureSaved();
      unwrap(
        await apiBrowser().POST('/v1/commands/platform.broadcast.send', {
          body: { broadcastId: savedId, ...(at ? { sendAt: at } : {}) },
        }),
      );
      setSendOpen(false);
      toast.success(at ? W.scheduled(whenWords(at)) : W.sentNow);
      show(savedId);
    } catch (e) {
      setSendError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const cancel = () =>
    run('cancel', async () => {
      if (!id) return;
      unwrap(
        await apiBrowser().POST('/v1/commands/platform.broadcast.cancel', {
          body: { broadcastId: id },
        }),
      );
      toast.success(W.cancelled);
      router.refresh();
    });

  const remove = async () => {
    if (!id) {
      router.push('/admin/broadcasts');
      return;
    }
    if (!(await askFirst({ title: W.removeConfirm, yes: W.remove, danger: true }))) return;
    await run('delete', async () => {
      unwrap(
        await apiBrowser().POST('/v1/commands/platform.broadcast.delete', {
          body: { broadcastId: id },
        }),
      );
      setSaved(JSON.stringify(body));
      toast.success(W.removed);
      router.push('/admin/broadcasts');
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5" data-testid="broadcast-editor">
      <LeaveGuard dirty={dirty} />
      <div className="flex flex-col gap-2">
        <Link
          href="/admin/broadcasts"
          className="inline-flex w-fit items-center gap-1 text-[13px] text-text-2 hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" />
          {W.back}
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="min-w-0 truncate text-[22px] font-semibold tracking-tight">
            {broadcast ? broadcastName(broadcast) : W.newBroadcast}
          </h1>
          {broadcast ? <StatusBadge status={broadcast.status} /> : null}
        </div>
        {broadcast?.createdBy ? (
          <p className="text-[13px] text-text-3">{W.wroteBy(broadcast.createdBy)}</p>
        ) : null}
      </div>

      {locked && broadcast?.sendAt ? (
        <Card
          className="flex flex-wrap items-center justify-between gap-3 border-accent bg-accent-soft p-4"
          data-testid="broadcast-scheduled"
        >
          <p className="text-[14px]">
            <strong className="font-semibold" suppressHydrationWarning>
              {W.scheduledFor(whenWords(broadcast.sendAt))}
            </strong>
            {broadcast.sentBy ? (
              <span className="text-text-2"> · {W.sentBy(broadcast.sentBy)}</span>
            ) : null}
          </p>
          <Button
            variant="secondary"
            onClick={() => void cancel()}
            loading={busy === 'cancel'}
            data-testid="broadcast-cancel"
          >
            {W.cancel}
          </Button>
        </Card>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <fieldset disabled={locked} className="flex min-w-0 flex-col gap-5">
          <Section title={W.sendAs} testId="broadcast-kind">
            <div
              role="radiogroup"
              aria-label={W.sendAs}
              className="flex flex-col gap-2 sm:flex-row"
            >
              {BROADCAST_KINDS.map((k) => (
                <RadioCard
                  key={k}
                  selected={draft.kind === k}
                  onSelect={() => !locked && set('kind', k)}
                  title={W.kinds[k].label}
                  description={W.kinds[k].about}
                  testId={`broadcast-kind-${k}`}
                />
              ))}
            </div>
            <div className="flex flex-col gap-2">
              <Checkbox
                label={W.email}
                checked={draft.sendEmail}
                onChange={(e) => set('sendEmail', e.target.checked)}
                data-testid="broadcast-send-email"
              />
              <Checkbox
                label={draft.kind === 'notice' ? W.appNotice : W.app}
                checked={draft.sendApp}
                onChange={(e) => set('sendApp', e.target.checked)}
                data-testid="broadcast-send-app"
              />
            </div>
          </Section>

          <Section title={W.body}>
            {!locked ? (
              <BroadcastAi
                fields={draft}
                onUse={(w) =>
                  setDraft((d) => ({
                    ...d,
                    subject: w.subject || d.subject,
                    title: w.title || d.title,
                    notificationText: w.notificationText || d.notificationText,
                    body: w.body,
                    buttonLabel: w.buttonLabel || d.buttonLabel,
                  }))
                }
              />
            ) : null}
            {draft.sendEmail ? (
              <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <Field label={W.subject} htmlFor="broadcast-subject">
                  <Input
                    id="broadcast-subject"
                    value={draft.subject}
                    maxLength={L.subject}
                    onChange={(e) => set('subject', e.target.value)}
                    focusOnOpen={!broadcast}
                    data-testid="broadcast-subject"
                  />
                </Field>
                <Field label={W.fromName} htmlFor="broadcast-from">
                  <Input
                    id="broadcast-from"
                    value={draft.fromName}
                    maxLength={L.fromName}
                    onChange={(e) => set('fromName', e.target.value)}
                    data-testid="broadcast-from"
                  />
                </Field>
                <Hint className="-mt-2 sm:col-span-2">{W.fromAbout(fromAddress, replyTo)}</Hint>
              </div>
            ) : null}
            {draft.sendApp ? (
              <Field
                label={W.notificationTitle}
                htmlFor="broadcast-title"
                hint={W.notificationTitleAbout}
              >
                <Input
                  id="broadcast-title"
                  value={draft.title}
                  maxLength={L.title}
                  placeholder={draft.subject || undefined}
                  onChange={(e) => set('title', e.target.value)}
                  data-testid="broadcast-title"
                />
              </Field>
            ) : null}
            {draft.sendApp ? (
              <Field
                label={W.notificationText}
                htmlFor="broadcast-notification-text"
                hint={
                  <span className="flex items-start justify-between gap-3">
                    <span>{W.notificationTextAbout}</span>
                    <span
                      className="flex-none tabular-nums"
                      data-testid="broadcast-notification-text-count"
                    >
                      {W.notificationTextCount(draft.notificationText.length, L.notificationText)}
                    </span>
                  </span>
                }
              >
                <Textarea
                  id="broadcast-notification-text"
                  value={draft.notificationText}
                  maxLength={L.notificationText}
                  rows={2}
                  placeholder={
                    broadcastNotificationBody({ notificationText: '', body: draft.body }) ||
                    undefined
                  }
                  onChange={(e) => set('notificationText', e.target.value)}
                  data-testid="broadcast-notification-text"
                />
              </Field>
            ) : null}
            <Field label={W.body} htmlFor="broadcast-body" hint={W.bodyAbout}>
              <Textarea
                id="broadcast-body"
                value={draft.body}
                maxLength={L.body}
                rows={10}
                placeholder={W.bodyPlaceholder}
                onChange={(e) => set('body', e.target.value)}
                data-testid="broadcast-body"
              />
            </Field>
            <div>
              <Label>{W.button}</Label>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <Input
                  aria-label={W.buttonLabel}
                  placeholder={W.buttonLabel}
                  value={draft.buttonLabel}
                  maxLength={L.buttonLabel}
                  onChange={(e) => set('buttonLabel', e.target.value)}
                  data-testid="broadcast-button-label"
                />
                <Input
                  aria-label={W.buttonUrl}
                  placeholder="https://"
                  type="url"
                  value={draft.buttonUrl}
                  maxLength={L.buttonUrl}
                  onChange={(e) => set('buttonUrl', e.target.value)}
                  data-testid="broadcast-button-url"
                />
              </div>
              <Hint>{W.buttonUrlAbout}</Hint>
            </div>
          </Section>

          <Section title={W.who} testId="broadcast-who">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label>{W.whoPeople}</Label>
                <Segmented
                  value={draft.people}
                  onChange={(v) => !locked && set('people', v)}
                  ariaLabel={W.whoPeople}
                  options={BROADCAST_PEOPLE.map((p) => ({
                    value: p,
                    label: W.people[p],
                    testId: `broadcast-people-${p}`,
                  }))}
                />
              </div>
              <Field label={W.whoBusinesses} htmlFor="broadcast-businesses">
                <Select
                  id="broadcast-businesses"
                  value={draft.businesses}
                  onChange={(e) => set('businesses', e.target.value as BroadcastBusinesses)}
                  data-testid="broadcast-businesses"
                >
                  {BROADCAST_BUSINESSES.map((b) => (
                    <option key={b} value={b}>
                      {W.businesses[b]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {draft.businesses === 'picked' ? (
              <BusinessPicker
                picked={draft.picked}
                onChange={(picked) => set('picked', picked)}
                locked={locked}
              />
            ) : null}
            <div className="flex flex-col gap-1">
              <p
                className="text-[14px] font-medium"
                data-testid="broadcast-count"
                aria-live="polite"
              >
                {count
                  ? W.count(count.people, count.unsubscribed, draft.kind, draft.sendEmail)
                  : W.counting}
              </p>
              <Hint className="mt-0">{W.whoAbout}</Hint>
            </div>
          </Section>
        </fieldset>

        <BroadcastPreview
          broadcast={draft}
          firstName={firstName}
          fromAddress={fromAddress}
          className="lg:sticky lg:top-4 lg:self-start"
        />
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-2 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur md:-mx-8 md:px-8">
        <FieldError>{error}</FieldError>
        {locked ? null : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={openSend}
              loading={busy === 'send'}
              disabled={busy !== null}
              data-testid="broadcast-send"
            >
              {W.send}
            </Button>
            <Button
              variant="secondary"
              onClick={() => void save()}
              loading={busy === 'save'}
              disabled={busy !== null || (!dirty && id !== null)}
              data-testid="broadcast-save"
            >
              {W.save}
            </Button>
            <Button
              variant="secondary"
              onClick={() => void test()}
              loading={busy === 'test'}
              disabled={busy !== null || notReady !== null}
              title={notReady ?? undefined}
              data-testid="broadcast-test"
            >
              {W.test}
            </Button>
            <div className="flex-1" />
            {id ? (
              <Button
                variant="ghost"
                className="text-danger-text"
                onClick={() => void remove()}
                loading={busy === 'delete'}
                disabled={busy !== null}
                data-testid="broadcast-delete"
              >
                {W.remove}
              </Button>
            ) : null}
          </div>
        )}
      </div>

      <Dialog open={sendOpen} onOpenChange={(o) => busy !== 'send' && setSendOpen(o)}>
        <DialogContent
          title={W.sendTitle}
          description={count ? W.sendConfirm(count.people) : undefined}
        >
          <div className="mt-4 flex flex-col gap-3">
            <Segmented
              value={sendWhen}
              onChange={setSendWhen}
              ariaLabel={W.sendAt}
              options={[
                { value: 'now', label: W.sendNow, testId: 'broadcast-send-now' },
                { value: 'later', label: W.sendLater, testId: 'broadcast-send-later' },
              ]}
            />
            {sendWhen === 'later' ? (
              <Field label={W.sendAt} htmlFor="broadcast-send-at">
                <Input
                  id="broadcast-send-at"
                  type="datetime-local"
                  value={sendAt}
                  min={localInput(new Date())}
                  onChange={(e) => setSendAt(e.target.value)}
                  data-testid="broadcast-send-at"
                />
              </Field>
            ) : null}
            <FieldError>{sendError}</FieldError>
            <div className="mt-2 flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setSendOpen(false)}
                disabled={busy === 'send'}
              >
                Cancel
              </Button>
              <Button
                onClick={() => void send()}
                loading={busy === 'send'}
                data-testid="broadcast-send-go"
              >
                {sendWhen === 'later' ? W.schedule : W.sendGo}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Businesses I pick: find one by name, add it, take it off. */
function BusinessPicker({
  picked,
  onChange,
  locked,
}: {
  picked: readonly Picked[];
  onChange: (picked: Picked[]) => void;
  locked: boolean;
}) {
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<
    Ok<'/v1/queries/platform.broadcast_businesses'>['businesses'] | null
  >(null);

  useEffect(() => {
    if (locked) return;
    let live = true;
    const timer = setTimeout(() => {
      apiBrowser()
        .POST('/v1/queries/platform.broadcast_businesses', { body: { search: search.trim() } })
        .then(unwrap)
        .then((out) => live && setFound(out.businesses))
        .catch(() => live && setFound([]));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [search, locked]);

  const pickedIds = new Set(picked.map((p) => p.id));
  const offered = (found ?? []).filter((b) => !pickedIds.has(b.id));

  return (
    <div className="flex flex-col gap-3" data-testid="broadcast-picker">
      {picked.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {picked.map((p) => (
            <li
              key={p.id}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-card-2 pl-2.5 pr-1 text-[13px]"
            >
              {p.name}
              {locked ? null : (
                <button
                  type="button"
                  aria-label={W.pickedRemove(p.name)}
                  onClick={() => onChange(picked.filter((x) => x.id !== p.id))}
                  className="rounded-full p-0.5 text-text-3 hover:bg-card hover:text-text"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-text-3">{W.pickedNone}</p>
      )}
      {locked ? null : (
        <div>
          <Label htmlFor="broadcast-picker-search">{W.whoPicked}</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3" />
            <Input
              id="broadcast-picker-search"
              className="pl-9"
              value={search}
              placeholder={W.pickedSearch}
              onChange={(e) => setSearch(e.target.value)}
              data-testid="broadcast-picker-search"
            />
          </div>
          {found && offered.length === 0 && search.trim() ? (
            <Hint>{W.pickedNoMatch}</Hint>
          ) : offered.length ? (
            <ul className="mt-2 max-h-56 divide-y divide-border overflow-y-auto rounded-menu border border-border">
              {offered.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-[14px]">{b.name}</p>
                    {b.owners ? (
                      <p className="truncate text-[12.5px] text-text-3">{b.owners}</p>
                    ) : null}
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onChange([...picked, { id: b.id, name: b.name }])}
                    disabled={picked.length >= L.workspaces}
                    data-testid="broadcast-picker-add"
                  >
                    {W.pickedAdd}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </div>
  );
}
