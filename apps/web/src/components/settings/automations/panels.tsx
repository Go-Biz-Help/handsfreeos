'use client';
/**
 * Settings → Automations' Adjust panels: the timing, thresholds and wording behind each automation. Most of them
 * are the Action Center's settings (design/m8/Settings.dc.html), moved here when that page became part of
 * Automations, with the same test ids so what the tests pinned still holds.
 *
 * Each panel saves the moment something changes, through the settings document it belongs to.
 */
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AUTO_CANCEL_WINDOW_MINUTES,
  AUTO_RECENT_PERSON_HOURS,
  CALL_TRIES_MAX,
  callConsentWords,
  checkNudgeTemplate,
  CONTACT_AI_GUIDE_MAX,
  DEFAULT_FOLLOW_UP_LADDER,
  DEFAULT_FOLLOW_UP_REPEATS,
  DEFAULT_INTAKE_MESSAGE,
  DEFAULT_MAINTENANCE_PLAN_TEMPLATE,
  DEFAULT_MAINTENANCE_TEMPLATE,
  DEFAULT_NUDGE_TEMPLATE,
  DEFAULT_REENGAGE_TEMPLATE,
  FOLLOW_UP_MAX_MINUTES,
  FOLLOW_UP_MAX_REPEATS,
  FOLLOW_UP_MAX_STEPS,
  FOLLOW_UP_MIN_MINUTES,
  FOLLOW_UP_REPEAT_UNITS,
  FOLLOW_UP_UNITS,
  followUpLadderWords,
  followUpRepeatCount,
  followUpRepeatProblem,
  followUpRepeatWords,
  followUpScheduleMinutes,
  followUpScheduleWords,
  followUpSpanMinutes,
  followUpStepBetween,
  followUpStepMinutes,
  followUpStepWords,
  formatClock,
  guessStageRole,
  intakeMessageProblem,
  LINE_CHECK_DAYS,
  lineCheckPriceWords,
  maintenanceTemplateProblem,
  NUDGE_SAMPLE,
  QUIET_FOLLOW_UP_MINUTES,
  renderIntakeMessage,
  renderMaintenance,
  renderNudge,
  shortBusinessName,
  sentSmsSegments,
  STAGE_ROLE_LABELS,
  STAGE_ROLES,
  type AdjustPanel,
  type AttentionKind,
  type AttentionSettings,
  type AutomationSettings,
  type CallVoicemailChoice,
  type FollowUpRepeat,
  type FollowUpRepeatUnit,
  type FollowUpSpan,
  type FollowUpStep,
  type FollowUpUnit,
  type LineCheckCents,
  type NudgeCheckContext,
  type NudgePlaceholder,
  type NudgeProblemCode,
  type RoleOverride,
  type SettingKey,
} from '@hfos/core';
import { GripVertical, Moon, Plus, ShieldCheck, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useNow } from '@/components/calendar/appt';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { LeaveGuard } from '@/components/ui/leave-guard';
import { fieldErrors } from '@/lib/api/field-errors';
import type { Pipeline, Role } from '@/lib/api/types';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { SetRow } from '../set-row';
import { Check1, MoneyBox, NumberBox, tomorrowLabel } from './inputs';
import { SETTING_TARGET, settingAttrs } from '../setting-anchor';

type Save<T> = (
  change: (s: T) => T,
  done?: string,
  onError?: (e: unknown) => void,
) => Promise<boolean>;
type SaveAttention = Save<AttentionSettings>;

/** The AI teammate's follow-up settings, as its config holds them. */
export interface FollowUpView {
  readonly enabled: boolean;
  readonly ladder: readonly FollowUpStep[];
  readonly repeats: readonly FollowUpRepeat[];
}

/** What every panel may need: the business, the Action Center's settings and how to save them. */
export interface PanelEnv {
  readonly workspaceId: string;
  readonly role: Role;
  readonly businessName: string;
  readonly attention: AttentionSettings;
  readonly saveAttention: SaveAttention;
  readonly automations: AutomationSettings;
  readonly saveAutomations: Save<AutomationSettings>;
  /** The AI teammate's follow-ups, or null with no teammate yet. */
  readonly followUp: FollowUpView | null;
  /** Saves a change to them in the teammate's settings. */
  readonly saveFollowUp: (patch: Partial<FollowUpView>, done: string) => Promise<boolean>;
  /** What HandsFreeOS works out for a lead with no value, when the business hasn't set its own. */
  readonly workedOut: number;
  readonly typicalFrom: 'won_median' | 'default';
  readonly pipelines: readonly Pipeline[];
  /** Texting & calls' reply time: a customer waiting this long opens an item. */
  readonly replyMinutes: number;
  /** The business's own number, links and addresses: the only ones the wording may give. */
  readonly check: NudgeCheckContext;
  /** The preview's {senderName}: the person reading. */
  readonly senderName: string;
  readonly teammateName: string | null;
  /** The business's forms (not archived), for "Intake questions". */
  readonly forms: readonly IntakeFormOption[];
  /** What checking a number costs ("Business landlines"), or null to someone who can't see prices. */
  readonly lineCheckCents: LineCheckCents | null;
}

/** A form "Intake questions" may send. Only a live one goes out. */
export interface IntakeFormOption {
  readonly id: string;
  readonly name: string;
  readonly status: 'draft' | 'live' | 'closed' | 'archived';
}

const heading = 'text-[11.5px] font-semibold uppercase tracking-[0.04em] text-text-3';
const linkCls = 'text-accent-text hover:underline';

function Note({ children }: { children: ReactNode }) {
  return <p className="text-[13px] leading-[1.5] text-text-2">{children}</p>;
}

function Block({
  title,
  setting,
  children,
}: {
  title?: string;
  /** An Adjust field settings search finds on its own (core's catalogue, `adjust.*`). */
  setting?: SettingKey;
  children: ReactNode;
}) {
  return (
    <div
      {...settingAttrs(setting)}
      className={cn(
        'flex flex-col gap-1 border-t border-border pt-4 first:border-t-0 first:pt-0',
        setting && SETTING_TARGET,
      )}
    >
      {title ? <h3 className={heading}>{title}</h3> : null}
      {children}
    </div>
  );
}

function SafetyNote({ env }: { env: PanelEnv }) {
  const ai = env.teammateName ?? 'your AI teammate';
  return (
    <div className="mt-1.5 flex items-start gap-2 rounded-[9px] bg-card-2 px-[11px] py-[9px] text-[12.5px] leading-[1.45] text-text-2">
      <ShieldCheck className="mt-px h-4 w-4 flex-none" strokeWidth={1.75} aria-hidden />
      <span>
        Every automatic message waits {AUTO_CANCEL_WINDOW_MINUTES} minutes so you can cancel,
        follows texting consent and quiet hours, goes once per item and never within{' '}
        {env.attention.nudge.cooldownDays} days of another. It skips anyone your team or {ai} is
        talking with, anyone with a draft waiting or in a workflow, and anyone a person messaged in
        the last {Math.round(AUTO_RECENT_PERSON_HOURS / 24)} days. STOP always wins.
      </span>
    </div>
  );
}

/** One Action Center kind's own switch, inside a row that covers more than one. */
function KindSwitch({
  env,
  kind,
  title,
  description,
  noun,
  children,
}: {
  env: PanelEnv;
  kind: AttentionKind;
  title: string;
  description: ReactNode;
  noun: string;
  children?: ReactNode;
}) {
  const on = env.attention.kinds[kind];
  return (
    <SetRow
      title={title}
      description={description}
      body={children ? <div className="mt-1.5">{children}</div> : null}
    >
      <Switch
        checked={on}
        label={`Look for ${noun}`}
        onChange={(next) =>
          void env.saveAttention(
            (s) => ({ ...s, kinds: { ...s.kinds, [kind]: next } }),
            next
              ? `HandsFreeOS looks for ${noun} again.`
              : `HandsFreeOS stops looking for ${noun}. Their cards leave Home within the hour.`,
          )
        }
        testId={`ac-kind-switch-${kind}`}
      />
    </SetRow>
  );
}

// ---- Leads ----

function NewLeadPanel({ env }: { env: PanelEnv }) {
  const ai = env.teammateName ?? 'Your AI teammate';
  return (
    <Block>
      <Note>
        {ai} sends the first message 8 seconds after a new lead or form comes in, unless you pick
        another wait: a text when they agreed to texts, otherwise an email. The wait, text or email,
        and what happens outside working hours are set on{' '}
        <Link href={`/app/w/${env.workspaceId}/ai-team`} className={linkCls}>
          AI teammate
        </Link>
        , under Respond.
      </Note>
      <Note>
        Outside working hours it sends on the same wait, even at night for someone who came in on
        their own, or holds it until working hours start, as you choose there. A lead someone typed
        in waits for quiet hours to end. While {ai} is training, each greeting waits for you to
        approve it.
      </Note>
    </Block>
  );
}

function HotLeadPanel({ env }: { env: PanelEnv }) {
  const s = env.attention;
  const on = s.kinds.hot_lead;
  const ai = env.teammateName ?? 'your AI teammate';
  return (
    <>
      <Block>
        <Note>
          A lead waiting on you with a strong sign, like qualified by {ai} or asking to book, or two
          smaller signs. It goes to the top of Home, and you get an email and a push when it has
          waited too long.
        </Note>
      </Block>
      <Block title="Timing and value">
        <SetRow
          first
          center
          setting="adjust.urgent_after"
          title="Urgent after"
          description="How long a hot lead may wait."
        >
          <NumberBox
            value={s.hot.urgentAfterMinutes}
            min={1}
            max={240}
            unit="min"
            label="A hot lead is urgent after this many minutes"
            disabled={!on}
            onCommit={(n) =>
              void env.saveAttention(
                (x) => ({ ...x, hot: { ...x.hot, urgentAfterMinutes: n } }),
                `A hot lead is urgent after ${n} min.`,
              )
            }
            testId="ac-threshold-hot_lead"
          />
        </SetRow>
        <SetRow
          center
          setting="adjust.big_job"
          title="A big job starts at"
          description="One of the smaller signs of a hot lead."
        >
          <MoneyBox
            cents={s.hot.minValueCents}
            label="A big job starts at"
            onCommit={(cents) =>
              void env.saveAttention(
                (x) => ({ ...x, hot: { ...x.hot, minValueCents: cents ?? 0 } }),
                `A big job starts at ${formatMoney(cents ?? 0)}.`,
              )
            }
            testId="ac-big-job"
          />
        </SetRow>
        <TypicalValueRow env={env} />
      </Block>
    </>
  );
}

function TypicalValueRow({ env }: { env: PanelEnv }) {
  const s = env.attention;
  return (
    <SetRow
      center
      setting="adjust.typical_value"
      title="When a lead has no value, use"
      description={
        s.typicalJobValueCents !== null
          ? `Cards show it as “About ${formatMoney(s.typicalJobValueCents)}”, and it never counts toward $ affected. Empty it to use the middle of the leads you won in the last year.`
          : env.typicalFrom === 'won_median'
            ? `The middle of the leads you won in the last year. Cards show it as “About ${formatMoney(env.workedOut)}”, and it never counts toward $ affected.`
            : `You haven’t won a lead in the last year, so cards show “About ${formatMoney(env.workedOut)}”. It never counts toward $ affected.`
      }
    >
      <MoneyBox
        cents={s.typicalJobValueCents}
        optional
        placeholder={formatMoney(env.workedOut)}
        label="Typical job value"
        onCommit={(cents) =>
          void env.saveAttention(
            (x) => ({ ...x, typicalJobValueCents: cents }),
            cents === null
              ? 'Leads with no value use the middle of the leads you won.'
              : `Leads with no value count as about ${formatMoney(cents)}.`,
          )
        }
        testId="ac-typical-value"
      />
    </SetRow>
  );
}

function UnansweredPanel({ env }: { env: PanelEnv }) {
  const s = env.attention;
  return (
    <Block title="What it looks for">
      <KindSwitch
        env={env}
        kind="unanswered_lead"
        title="New leads nobody answered"
        noun="unanswered leads"
        description="Only open hours count."
      >
        <NumberBox
          value={s.unanswered.afterOpenMinutes}
          min={1}
          max={480}
          unit="min"
          label="A new lead shows after this many open-hours minutes"
          disabled={!s.kinds.unanswered_lead}
          onCommit={(n) =>
            void env.saveAttention(
              (x) => ({ ...x, unanswered: { afterOpenMinutes: n } }),
              `Unanswered leads show after ${n} min of open hours.`,
            )
          }
          testId="ac-threshold-unanswered_lead"
        />
      </KindSwitch>
      <KindSwitch
        env={env}
        kind="customer_waiting"
        title="Customers waiting on a reply"
        noun="customers waiting on a reply"
        description={
          <>
            After {env.replyMinutes ? `${env.replyMinutes} min` : 'no time at all'}. The time is set
            in{' '}
            <Link href={`/app/w/${env.workspaceId}/settings/texting`} className={linkCls}>
              Texting &amp; calls
            </Link>
            .
          </>
        }
      />
    </Block>
  );
}

/** A follow-up's unit in the menu: "hour" beside 1, "hours" beside anything else. */
const unitWord = (unit: FollowUpUnit | FollowUpRepeatUnit, n: number) =>
  n === 1 ? unit.slice(0, -1) : unit;

/** What's wrong with one follow-up's time on its own, or null. */
function stepRangeProblem(s: FollowUpStep): string | null {
  if (!Number.isInteger(s.after) || s.after < 1) return 'Use a whole number, 1 or more.';
  const m = followUpStepMinutes(s);
  if (m < FOLLOW_UP_MIN_MINUTES) return `At least ${FOLLOW_UP_MIN_MINUTES} minutes.`;
  if (m > FOLLOW_UP_MAX_MINUTES) return 'At most 5 years.';
  return null;
}

/**
 * What's wrong with step `i` of a ladder being edited, or null. The steps sort themselves by time, so the only
 * clash between them is two at the same time.
 */
function stepProblem(ladder: readonly FollowUpStep[], i: number): string | null {
  const s = ladder[i]!;
  const m = followUpStepMinutes(s);
  const same = ladder.findIndex((x, j) => j !== i && followUpStepMinutes(x) === m);
  return (
    stepRangeProblem(s) ??
    (same === -1 ? null : `Same time as follow-up ${same + 1}. Change one of them.`)
  );
}

/** What's wrong with a follow-up about to be added, or null. */
function addProblem(ladder: readonly FollowUpStep[], s: FollowUpStep): string | null {
  const m = followUpStepMinutes(s);
  const same = ladder.findIndex((x) => followUpStepMinutes(x) === m);
  return (
    stepRangeProblem(s) ??
    (same === -1
      ? null
      : `Follow-up ${same + 1} already goes after ${followUpStepWords(ladder[same]!)}. Pick another time.`)
  );
}

/** A step on screen, with a key that stays with it when the list sorts itself. */
interface ShownStep {
  readonly key: number;
  readonly step: FollowUpStep;
}
let stepKeys = 0;
const shownSteps = (ladder: readonly FollowUpStep[]): ShownStep[] =>
  ladder.map((step) => ({ key: ++stepKeys, step }));
const stepsOf = (list: readonly ShownStep[]) => list.map((s) => s.step);
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** How often a new repeat goes: the next of these after the last repeat's. */
const REPEAT_EVERY: readonly FollowUpSpan[] = [
  { n: 1, unit: 'weeks' },
  { n: 2, unit: 'weeks' },
  { n: 1, unit: 'months' },
  { n: 3, unit: 'months' },
  { n: 6, unit: 'months' },
  { n: 1, unit: 'years' },
];

/** A repeat added at the end: less often than the last one, for a year (or 5 when it's twice a year or less). */
function repeatAfter(last: FollowUpRepeat | undefined): FollowUpRepeat {
  if (!last) return { every: { n: 1, unit: 'months' }, for: { n: 6, unit: 'months' } };
  const was = followUpSpanMinutes(last.every);
  const every = REPEAT_EVERY.find((s) => followUpSpanMinutes(s) > was) ?? { n: 1, unit: 'years' };
  return {
    every: { ...every },
    for: {
      n: followUpSpanMinutes(every) >= followUpSpanMinutes({ n: 6, unit: 'months' }) ? 5 : 1,
      unit: 'years',
    },
  };
}

/** A follow-up's number, kept while it's typed and handed on when it's left (or on Enter). */
function StepNumber({
  value,
  label,
  invalid,
  onCommit,
  testId,
}: {
  value: number;
  label: string;
  invalid: boolean;
  onCommit: (next: number) => void;
  testId: string;
}) {
  const [text, setText] = useState(String(value));
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(String(value));
  }
  return (
    <Input
      inputSize="sm"
      inputMode="numeric"
      aria-label={label}
      invalid={invalid}
      value={text}
      onChange={(e) => setText(e.target.value.replace(/[^0-9]/g, ''))}
      onBlur={() => {
        const n = Number(text.trim() || '0');
        if (n !== value) onCommit(n);
        else setText(String(value));
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className="w-16 px-2.5 tabular-nums"
      data-testid={testId}
    />
  );
}

/** A unit menu: "month" beside 1, "months" beside anything else. */
function UnitSelect<U extends FollowUpUnit | FollowUpRepeatUnit>({
  value,
  n,
  units,
  label,
  onChange,
  testId,
}: {
  value: U;
  n: number;
  units: readonly U[];
  label: string;
  onChange: (unit: U) => void;
  testId: string;
}) {
  return (
    <Select
      selectSize="sm"
      className="w-[94px] sm:w-[108px]"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as U)}
      data-testid={testId}
    >
      {units.map((u) => (
        <option key={u} value={u}>
          {unitWord(u, n)}
        </option>
      ))}
    </Select>
  );
}

/** A follow-up's row, with a handle to drag it somewhere else in the list. */
function SortableStep({
  id,
  n,
  lit,
  first,
  children,
}: {
  id: string;
  n: number;
  lit: 'added' | 'moved' | null;
  first: boolean;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-step-key={id}
      className={cn(
        'flex flex-col gap-1 bg-card py-2.5 transition-colors duration-700',
        !first && 'border-t border-border',
        lit && '-mx-2.5 rounded-[8px] border-transparent bg-accent-soft px-2.5',
        isDragging && 'relative z-10 -mx-2.5 rounded-[8px] px-2.5 shadow-2',
      )}
      data-testid={`followup-row-${n - 1}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <span className="flex items-center gap-1">
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Drag follow-up ${n} somewhere else in the list`}
            className="-ml-1.5 flex h-7 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded text-text-3 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring active:cursor-grabbing"
            data-testid={`followup-drag-${n - 1}`}
          >
            <GripVertical className="h-4 w-4" strokeWidth={1.75} aria-hidden />
          </button>
          <span className="text-[13px] font-medium">
            Follow-up {n}
            {lit ? (
              <span
                className="ml-1.5 text-[11px] font-semibold text-accent-text"
                data-testid="followup-lit"
              >
                {lit === 'added' ? 'Added' : 'Moved here'}
              </span>
            ) : null}
          </span>
        </span>
        {children}
      </div>
    </div>
  );
}

/** The follow-up being added, before it goes into the list. */
interface AddingStep {
  readonly after: string;
  readonly unit: FollowUpUnit;
}

function FollowUpsPanel({ env }: { env: PanelEnv }) {
  const ai = env.teammateName ?? 'Your AI teammate';
  const f = env.followUp;
  const saved = f?.ladder ?? DEFAULT_FOLLOW_UP_LADDER;
  const savedRepeats = f?.repeats ?? DEFAULT_FOLLOW_UP_REPEATS;
  // Edits wait here until every step makes sense, so a change that takes two moves (a number, then its unit)
  // isn't refused halfway. A saved schedule that changes underneath (a save undone) replaces it; the one this
  // panel just saved coming back doesn't, so the rows keep their keys (and focus) as they sort.
  const [draft, setDraft] = useState<readonly ShownStep[]>(() => shownSteps(saved));
  const [repeatDraft, setRepeatDraft] = useState<readonly FollowUpRepeat[]>(savedRepeats);
  const [shown, setShown] = useState({ saved, savedRepeats });
  if (shown.saved !== saved || shown.savedRepeats !== savedRepeats) {
    setShown({ saved, savedRepeats });
    if (!sameJson(saved, stepsOf(draft))) setDraft(shownSteps(saved));
    if (!sameJson(savedRepeats, repeatDraft)) setRepeatDraft(savedRepeats);
  }
  // The row that just went in or moved, lit up for a moment so the eye follows it.
  const [lit, setLit] = useState<{ key: number; how: 'added' | 'moved' } | null>(null);
  useEffect(() => {
    if (!lit) return;
    document
      .querySelector(`[data-step-key="${lit.key}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const t = window.setTimeout(() => setLit(null), 2600);
    return () => window.clearTimeout(t);
  }, [lit]);
  const [adding, setAdding] = useState<AddingStep | null>(null);

  const steps = stepsOf(draft);
  const problems = steps.map((_, i) => stepProblem(steps, i));
  const repeatProblems = repeatDraft.map((_, i) => followUpRepeatProblem(repeatDraft, i));
  const stepsValid = problems.every((p) => p === null);
  const repeatsValid = repeatProblems.every((p) => p === null);
  const schedule = {
    ladder: stepsValid ? steps : saved,
    repeats: repeatsValid ? repeatDraft : savedRepeats,
  };
  const inAll = followUpScheduleMinutes(schedule).length;

  /** Takes a new list of steps: once every one makes sense, sorts it by time and saves. */
  function editSteps(
    next: readonly ShownStep[],
    touched?: { key: number; how: 'added' | 'moved' },
  ) {
    const list = stepsOf(next);
    if (!list.every((_, i) => stepProblem(list, i) === null)) {
      setDraft(next);
      return;
    }
    const sorted = [...next].sort(
      (a, b) => followUpStepMinutes(a.step) - followUpStepMinutes(b.step),
    );
    setDraft(sorted);
    if (touched) {
      // Where it was on screen before this change: a dragged row has already moved in `next`.
      const from = draft.findIndex((s) => s.key === touched.key);
      const to = sorted.findIndex((s) => s.key === touched.key);
      setLit(touched.how === 'added' || from !== to ? touched : null);
    }
    const ladder = stepsOf(sorted);
    void env.saveFollowUp({ ladder }, `Follow-ups: ${followUpLadderWords(ladder)}.`);
  }
  const setStep = (key: number, step: FollowUpStep) =>
    editSteps(
      draft.map((s) => (s.key === key ? { key, step } : s)),
      { key, how: 'moved' },
    );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  /**
   * Dropped somewhere else: the list always runs in time order, so the row takes a time between its new
   * neighbors (between 15 minutes and 1 day, 4 hours), and can be fine-tuned from there.
   */
  function onDragEnd(e: DragEndEvent) {
    const key = Number(e.active.id);
    const from = draft.findIndex((s) => s.key === key);
    const to = e.over ? draft.findIndex((s) => String(s.key) === String(e.over!.id)) : -1;
    if (from === -1 || to === -1 || from === to) return;
    const moved = arrayMove([...draft], from, to);
    const before = moved[to - 1]?.step;
    const after = moved[to + 1]?.step;
    const step = followUpStepBetween(before, after);
    if (!step) {
      toast(
        before && after
          ? `There’s no time between ${followUpStepWords(before)} and ${followUpStepWords(after)}. Change one of them first.`
          : before
            ? `Nothing can go after ${followUpStepWords(before)}: 5 years is the latest.`
            : `Nothing can go before ${followUpStepWords(after!)}: ${FOLLOW_UP_MIN_MINUTES} minutes is the soonest.`,
      );
      return;
    }
    editSteps(
      moved.map((s) => (s.key === key ? { key, step } : s)),
      { key, how: 'moved' },
    );
  }

  const addingStep: FollowUpStep | null =
    adding && adding.after.trim() ? { after: Number(adding.after), unit: adding.unit } : null;
  const addingProblem = addingStep ? addProblem(steps, addingStep) : null;
  function add() {
    if (!addingStep || addingProblem) return;
    const key = ++stepKeys;
    setAdding(null);
    editSteps([...draft, { key, step: addingStep }], { key, how: 'added' });
  }

  function editRepeats(next: readonly FollowUpRepeat[]) {
    setRepeatDraft(next);
    if (next.every((_, i) => followUpRepeatProblem(next, i) === null))
      void env.saveFollowUp(
        { repeats: next },
        next.length
          ? `Then ${next.map(followUpRepeatWords).join(', then ')}.`
          : 'No repeats: follow-ups stop after the last one.',
      );
  }
  const setRepeat = (i: number, r: FollowUpRepeat) =>
    editRepeats(repeatDraft.map((x, j) => (j === i ? r : x)));

  const isDefault =
    sameJson(saved, DEFAULT_FOLLOW_UP_LADDER) && sameJson(savedRepeats, DEFAULT_FOLLOW_UP_REPEATS);
  const full = draft.length >= FOLLOW_UP_MAX_STEPS;

  return (
    <>
      <Block>
        <Note>
          When a customer stops replying to {ai}, it follows up on this schedule, counted from the
          message they didn’t answer. It stops the moment they reply, book, say no, their lead is
          won or lost, or they text STOP.
        </Note>
        <Note>
          Leads a person is handling get their own follow-up text in your words: see Stale
          opportunities.
        </Note>
      </Block>
      {f ? (
        <>
          <Block title="When they go">
            <p className="text-xs text-text-3" data-testid="followup-ladder-words">
              {followUpScheduleWords(schedule)}. {inAll} follow-ups in all.
            </p>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext
                items={draft.map((s) => String(s.key))}
                strategy={verticalListSortingStrategy}
              >
                <div className="mt-2 flex flex-col">
                  {draft.map(({ key, step: s }, i) => {
                    const problem = problems[i];
                    const n = i + 1;
                    return (
                      <SortableStep
                        key={key}
                        id={String(key)}
                        n={n}
                        first={i === 0}
                        lit={lit?.key === key ? lit.how : null}
                      >
                        <span className="flex items-center gap-1.5">
                          <span className="text-xs text-text-3">after</span>
                          <StepNumber
                            value={s.after}
                            label={`Follow-up ${n}: how long after the unanswered message`}
                            invalid={!!problem}
                            onCommit={(after) => setStep(key, { ...s, after })}
                            testId={`followup-step-${i}`}
                          />
                          <UnitSelect
                            value={s.unit}
                            n={s.after}
                            units={FOLLOW_UP_UNITS}
                            label={`Follow-up ${n}: unit`}
                            onChange={(unit) => setStep(key, { ...s, unit })}
                            testId={`followup-unit-${i}`}
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove follow-up ${n}`}
                            title={draft.length === 1 ? 'Keep at least one follow-up' : undefined}
                            disabled={draft.length === 1}
                            onClick={() => editSteps(draft.filter((x) => x.key !== key))}
                            data-testid={`followup-remove-${i}`}
                          >
                            <X className="h-4 w-4" aria-hidden />
                          </Button>
                        </span>
                        {problem ? (
                          <p
                            className="w-full text-right text-xs text-danger"
                            role="alert"
                            data-testid={`followup-problem-${i}`}
                          >
                            {problem}
                          </p>
                        ) : null}
                      </SortableStep>
                    );
                  })}
                </div>
              </SortableContext>
            </DndContext>
            <p className="text-xs text-text-3">
              Drag one by its handle and it takes a time between its new neighbors.
            </p>
            {adding ? (
              <div className="mt-1 flex flex-col gap-1" data-testid="followup-adding">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-[10px] border border-dashed border-border-strong px-3 py-2.5">
                  <span className="text-[13px] font-medium">New follow-up</span>
                  <span className="flex items-center gap-1.5">
                    <span className="text-xs text-text-3">after</span>
                    <Input
                      inputSize="sm"
                      inputMode="numeric"
                      autoFocus
                      aria-label="New follow-up: how long after the unanswered message"
                      invalid={!!addingProblem}
                      value={adding.after}
                      onChange={(e) =>
                        setAdding({ ...adding, after: e.target.value.replace(/[^0-9]/g, '') })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          add();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setAdding(null);
                        }
                      }}
                      className="w-16 px-2.5 tabular-nums"
                      data-testid="followup-add-after"
                    />
                    <UnitSelect
                      value={adding.unit}
                      n={Number(adding.after || '0')}
                      units={FOLLOW_UP_UNITS}
                      label="New follow-up: unit"
                      onChange={(unit) => setAdding({ ...adding, unit })}
                      testId="followup-add-unit"
                    />
                    <Button
                      size="sm"
                      disabled={!addingStep || !!addingProblem}
                      onClick={add}
                      data-testid="followup-add-save"
                    >
                      Add
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Don’t add it"
                      onClick={() => setAdding(null)}
                      data-testid="followup-add-cancel"
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </Button>
                  </span>
                </div>
                {addingProblem ? (
                  <p
                    className="text-right text-xs text-danger"
                    role="alert"
                    data-testid="followup-add-problem"
                  >
                    {addingProblem}
                  </p>
                ) : (
                  <p className="text-xs text-text-3">It goes into the list where its time fits.</p>
                )}
              </div>
            ) : (
              <div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="-ml-2.5"
                  disabled={full}
                  title={full ? `Up to ${FOLLOW_UP_MAX_STEPS} follow-ups` : undefined}
                  onClick={() => setAdding({ after: '', unit: 'days' })}
                  data-testid="followup-add"
                >
                  <Plus className="h-4 w-4" aria-hidden />
                  Add a follow-up
                </Button>
              </div>
            )}
          </Block>
          <Block title="Then repeat">
            <Note>
              After the last follow-up, it keeps checking in. Each one starts when the one above
              ends.
            </Note>
            <div className="mt-1 flex flex-col">
              {repeatDraft.map((r, i) => {
                const problem = repeatProblems[i];
                const n = i + 1;
                const count = followUpRepeatCount(r);
                return (
                  <div
                    key={i}
                    className={cn('flex flex-col gap-1 py-2.5', i > 0 && 'border-t border-border')}
                    data-testid={`followup-repeat-${i}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
                        <span className="flex items-center gap-1.5">
                          <span className="w-9 text-xs text-text-3">Every</span>
                          <StepNumber
                            value={r.every.n}
                            label={`Repeat ${n}: how often`}
                            invalid={!!problem}
                            onCommit={(v) => setRepeat(i, { ...r, every: { ...r.every, n: v } })}
                            testId={`followup-repeat-every-${i}`}
                          />
                          <UnitSelect
                            value={r.every.unit}
                            n={r.every.n}
                            units={FOLLOW_UP_REPEAT_UNITS}
                            label={`Repeat ${n}: how often, unit`}
                            onChange={(unit) => setRepeat(i, { ...r, every: { ...r.every, unit } })}
                            testId={`followup-repeat-every-unit-${i}`}
                          />
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="w-9 text-xs text-text-3">for</span>
                          <StepNumber
                            value={r.for.n}
                            label={`Repeat ${n}: for how long`}
                            invalid={!!problem}
                            onCommit={(v) => setRepeat(i, { ...r, for: { ...r.for, n: v } })}
                            testId={`followup-repeat-for-${i}`}
                          />
                          <UnitSelect
                            value={r.for.unit}
                            n={r.for.n}
                            units={FOLLOW_UP_REPEAT_UNITS}
                            label={`Repeat ${n}: for how long, unit`}
                            onChange={(unit) => setRepeat(i, { ...r, for: { ...r.for, unit } })}
                            testId={`followup-repeat-for-unit-${i}`}
                          />
                        </span>
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove repeat ${n}`}
                        onClick={() => editRepeats(repeatDraft.filter((_, j) => j !== i))}
                        data-testid={`followup-repeat-remove-${i}`}
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </Button>
                    </div>
                    {problem ? (
                      <p
                        className="text-xs text-danger"
                        role="alert"
                        data-testid={`followup-repeat-problem-${i}`}
                      >
                        {problem}
                      </p>
                    ) : (
                      <p className="text-xs text-text-3" data-testid={`followup-repeat-count-${i}`}>
                        {count} {count === 1 ? 'follow-up' : 'follow-ups'}
                      </p>
                    )}
                  </div>
                );
              })}
              {repeatDraft.length === 0 ? (
                <p className="py-1 text-xs text-text-3" data-testid="followup-repeats-none">
                  None: follow-ups stop after the last one above.
                </p>
              ) : null}
            </div>
            <div>
              <Button
                variant="ghost"
                size="sm"
                className="-ml-2.5"
                disabled={repeatDraft.length >= FOLLOW_UP_MAX_REPEATS}
                title={
                  repeatDraft.length >= FOLLOW_UP_MAX_REPEATS
                    ? `Up to ${FOLLOW_UP_MAX_REPEATS} repeats`
                    : undefined
                }
                onClick={() => editRepeats([...repeatDraft, repeatAfter(repeatDraft.at(-1))])}
                data-testid="followup-repeat-add"
              >
                <Plus className="h-4 w-4" aria-hidden />
                Add a repeat
              </Button>
            </div>
            {!stepsValid || !repeatsValid ? (
              <p className="text-xs text-text-3" data-testid="followup-unsaved">
                Not saved yet: fix the one in red and it saves.
              </p>
            ) : null}
            <div
              className="mt-2 flex items-start gap-2 rounded-[9px] bg-card-2 px-[11px] py-[9px] text-[12.5px] leading-[1.45] text-text-2"
              data-testid="followup-quiet-note"
            >
              <Moon className="mt-px h-4 w-4 flex-none" strokeWidth={1.75} aria-hidden />
              <span>
                Anything over {QUIET_FOLLOW_UP_MINUTES} minutes won’t send in quiet hours. It goes
                at a random time early on the first day it can, within the hour after quiet hours
                end. {QUIET_FOLLOW_UP_MINUTES} minutes or less still sends, since the conversation
                is fresh.{' '}
                <Link
                  href={`/app/w/${env.workspaceId}/settings/texting#quiet-hours`}
                  className={linkCls}
                  data-testid="followup-quiet-link"
                >
                  Edit quiet hours
                </Link>
              </span>
            </div>
            <div className="flex justify-end">
              <Button
                variant="ghost"
                size="sm"
                disabled={isDefault && stepsValid && repeatsValid}
                onClick={() => {
                  setDraft(shownSteps(DEFAULT_FOLLOW_UP_LADDER));
                  setRepeatDraft(DEFAULT_FOLLOW_UP_REPEATS);
                  setAdding(null);
                  void env.saveFollowUp(
                    {
                      ladder: DEFAULT_FOLLOW_UP_LADDER.map((x) => ({ ...x })),
                      repeats: DEFAULT_FOLLOW_UP_REPEATS.map((r) => ({
                        every: { ...r.every },
                        for: { ...r.for },
                      })),
                    },
                    'The schedule is back to the original.',
                  );
                }}
                data-testid="followup-reset"
              >
                Reset
              </Button>
            </div>
          </Block>
        </>
      ) : (
        <Block>
          <Note>
            Set up your{' '}
            <Link href={`/app/w/${env.workspaceId}/ai-team`} className={linkCls}>
              AI teammate
            </Link>{' '}
            to change when follow-ups go.
          </Note>
        </Block>
      )}
    </>
  );
}

function NeverRepliedPanel({ env }: { env: PanelEnv }) {
  const ai = env.teammateName ?? 'Your AI teammate';
  return (
    <Block>
      <Note>
        When someone fills in a form or gets in touch and never answers {ai}’s first message, it
        follows up on the same schedule as Follow-ups after silence. Each follow-up is written from
        what they asked for on the form, so it reads like a person remembered them.
      </Note>
    </Block>
  );
}

function ChaseTimesPanel({ env }: { env: PanelEnv }) {
  const ai = env.teammateName ?? 'Your AI teammate';
  return (
    <Block>
      <Note>
        When {ai} offered times and they went quiet, the first follow-up comes sooner: before the
        earliest of those times, but never within an hour of offering them. It checks which times
        are still open, offers those again, and finds new ones if they’ve all gone.
      </Note>
    </Block>
  );
}

// ---- Appointments ----

function DayBeforePanel({ env }: { env: PanelEnv }) {
  const replyC = env.attention.replyToConfirm;
  // Null while the server renders, so the sample's date only ever comes from the browser.
  const now = useNow();
  return (
    <>
      <Block>
        <Note>
          Reminders go the day before at 4 PM and 2 hours before, unless a calendar says otherwise.
          Change the times on each calendar in{' '}
          <Link href={`/app/w/${env.workspaceId}/settings/calendars`} className={linkCls}>
            Calendars
          </Link>
          . Texts wait for quiet hours to end, or go by email if that would be too late.
        </Note>
      </Block>
      <Block title="Reply C to confirm" setting="adjust.reply_c">
        <SetRow
          first
          title="Ask them to reply C"
          description="The day-before text ends with “Reply C to confirm.” While we’re waiting on an answer, YES confirms too."
        >
          <Switch
            checked={replyC}
            label="Reply C to confirm"
            onChange={(on) =>
              void env.saveAttention(
                (s) => ({ ...s, replyToConfirm: on }),
                on
                  ? 'Reminders end with “Reply C to confirm.” again.'
                  : 'Reminders won’t ask for a C. The Confirm button stays.',
              )
            }
            testId="ac-replyc-switch"
          />
        </SetRow>
        <div className="flex flex-col rounded-xl border border-border bg-card-2 px-4 py-3.5">
          <div
            className="max-w-[92%] self-end rounded-2xl rounded-br-[5px] bg-accent px-[13px] py-2.5 text-sm leading-[1.45] text-white [overflow-wrap:anywhere]"
            data-testid="ac-replyc-preview"
          >
            Reminder from {env.businessName}: your appointment is tomorrow
            {now === null ? '' : `, ${tomorrowLabel(now)}`} at 10:00 AM. {env.senderName} is coming
            to 2210 Oak St.{replyC ? ' Reply C to confirm.' : ''}
          </div>
        </div>
        <p className="mt-1.5 text-[12.5px] text-text-3">
          Email reminders get a Confirm button instead.
        </p>
      </Block>
    </>
  );
}

function UnconfirmedPanel({ env }: { env: PanelEnv }) {
  const s = env.attention;
  return (
    <>
      <Block title="When it shows">
        <SetRow
          first
          center
          title="Visits that start within"
          description="A one-on-one visit the customer hasn’t confirmed shows on Home this long before it starts."
        >
          <NumberBox
            value={s.appointments.windowHours}
            min={1}
            max={168}
            unit="h"
            label="Visits that start within this many hours"
            disabled={!s.kinds.unconfirmed_appointment}
            onCommit={(n) =>
              void env.saveAttention(
                (x) => ({ ...x, appointments: { windowHours: n } }),
                `Unconfirmed visits show ${n} h before they start.`,
              )
            }
            testId="ac-threshold-unconfirmed_appointment"
          />
        </SetRow>
      </Block>
      <Block title="On its own">
        <SetRow
          first
          title="Ask customers to confirm visits"
          description="One text or email per visit, 1 to 2 days before. A reply of C, or the Confirm button, confirms it."
        >
          <Switch
            checked={s.auto.confirmRequests}
            label="Ask customers to confirm visits"
            onChange={(on) =>
              void env.saveAttention(
                (x) => ({ ...x, auto: { ...x.auto, confirmRequests: on } }),
                on
                  ? 'HandsFreeOS asks customers to confirm again.'
                  : 'HandsFreeOS won’t ask customers to confirm. Reminders still go.',
              )
            }
            testId="ac-confirm-switch"
          />
        </SetRow>
        <SafetyNote env={env} />
      </Block>
    </>
  );
}

function WaitlistPanel({ env }: { env: PanelEnv }) {
  return (
    <Block>
      <Note>
        When a one-on-one visit is cancelled or moved, the time is offered to the next person on
        that calendar’s waitlist whose window it fits. They get a text or email with a link to take
        it, and if they don’t, it goes to the next person. Offers never go during quiet hours.
      </Note>
      <Note>
        Each calendar turns its own waitlist on in{' '}
        <Link href={`/app/w/${env.workspaceId}/settings/calendars`} className={linkCls}>
          Calendars
        </Link>
        .
      </Note>
    </Block>
  );
}

function IntakePanel({ env }: { env: PanelEnv }) {
  const intake = env.automations.intake;
  const live = env.forms.filter((f) => f.status === 'live');
  const chosen = env.forms.find((f) => f.id === intake.formId) ?? null;
  const [draft, setDraft] = useState(intake.message);
  const [error, setError] = useState<string | null>(null);
  const problem = intakeMessageProblem(draft);
  const dirty = draft.trim() !== intake.message;
  const preview = renderIntakeMessage(draft, {
    firstName: NUDGE_SAMPLE.firstName,
    businessName: env.businessName,
    link: 'https://…/f/your-form',
  });
  const formsHref = `/app/w/${env.workspaceId}/forms`;
  return (
    <>
      <LeaveGuard dirty={dirty} />
      <Block>
        <Note>
          Right after a customer books their first visit, they get your intake form by text, or by
          email when they can’t be texted. It goes a couple of minutes after the booking
          confirmation, only when the customer is told about the booking, and never to a returning
          customer or someone who already filled it in.
        </Note>
      </Block>
      <Block title="The form">
        {live.length ? (
          <Select
            selectSize="sm"
            aria-label="Intake form"
            value={chosen?.id ?? ''}
            data-testid="intake-form"
            onChange={(e) => {
              const formId = e.target.value || null;
              const name = env.forms.find((f) => f.id === formId)?.name;
              void env.saveAutomations(
                (s) => ({ ...s, intake: { ...s.intake, formId } }),
                name ? `First-time customers get “${name}”.` : 'No intake form is sent.',
              );
            }}
          >
            <option value="">Pick a form…</option>
            {live.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>
        ) : (
          <Note>
            You don’t have a live form yet. The “Before your first visit” starter in{' '}
            <Link href={formsHref} className={linkCls}>
              Forms
            </Link>{' '}
            is a good place to begin.
          </Note>
        )}
        {chosen && chosen.status !== 'live' ? (
          <p className="text-[12.5px] text-warning-text" data-testid="intake-form-not-live">
            “{chosen.name}” isn’t live, so nothing goes until it is.
          </p>
        ) : null}
        <Note>
          Change the questions in{' '}
          <Link href={formsHref} className={linkCls}>
            Forms
          </Link>
          .
        </Note>
      </Block>
      <Block title="The message">
        <Textarea
          aria-label="Intake message"
          value={draft}
          rows={3}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          data-testid="intake-message"
        />
        <p className="text-[12.5px] text-text-3">
          Use {'{firstName}'}, {'{businessName}'} and {'{link}'}. The link is the form’s.
        </p>
        {problem || error ? (
          <p className="text-[12.5px] text-danger-text" data-testid="intake-message-error">
            {problem ?? error}
          </p>
        ) : null}
        <div className="rounded-[9px] bg-card-2 px-[11px] py-[9px] text-[13px] leading-[1.45]">
          <span className="text-text-3">What {NUDGE_SAMPLE.firstName} gets: </span>
          <span data-testid="intake-preview">{preview}</span>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={!dirty || !!problem}
            onClick={() =>
              void env.saveAutomations(
                (s) => ({ ...s, intake: { ...s.intake, message: draft.trim() } }),
                'Saved the intake message.',
                (e) => {
                  const f = fieldErrors(e);
                  setError(Object.values(f)[0] ?? 'That didn’t save.');
                },
              )
            }
            data-testid="intake-message-save"
          >
            Save
          </Button>
          {draft.trim() !== DEFAULT_INTAKE_MESSAGE ? (
            <Button size="sm" variant="ghost" onClick={() => setDraft(DEFAULT_INTAKE_MESSAGE)}>
              Use the standard wording
            </Button>
          ) : null}
        </div>
      </Block>
    </>
  );
}

// ---- Maintenance due ----

/** One maintenance wording: the box, its problems, a preview, and Save. */
function MaintenanceWording({ env, which }: { env: PanelEnv; which: 'template' | 'planTemplate' }) {
  const plan = which === 'planTemplate';
  const saved = env.automations.maintenance[which];
  const fallback = plan ? DEFAULT_MAINTENANCE_PLAN_TEMPLATE : DEFAULT_MAINTENANCE_TEMPLATE;
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const problem = maintenanceTemplateProblem(draft, { plan });
  const preview = renderMaintenance(draft, {
    firstName: NUDGE_SAMPLE.firstName,
    businessName: env.businessName,
    service: 'AC tune-up',
    link: 'https://…/book/your-calendar',
    plan: plan ? 'Comfort Club' : null,
  });
  const id = plan ? 'maint-plan' : 'maint';
  return (
    <div className="flex flex-col gap-2">
      <Textarea
        aria-label={plan ? 'Maintenance message for plan members' : 'Maintenance message'}
        value={draft}
        rows={3}
        onChange={(e) => {
          setDraft(e.target.value);
          setError(null);
        }}
        data-testid={`${id}-message`}
      />
      <p className="text-[12.5px] text-text-3">
        Use {'{firstName}'}, {'{businessName}'}, {'{service}'}
        {plan ? <>, {'{plan}'}</> : null} and {'{link}'}. The link opens your booking page on that
        service.
      </p>
      {problem || error ? (
        <p className="text-[12.5px] text-danger-text" data-testid={`${id}-error`}>
          {problem ?? error}
        </p>
      ) : null}
      <div className="rounded-[9px] bg-card-2 px-[11px] py-[9px] text-[13px] leading-[1.45]">
        <span className="text-text-3">What {NUDGE_SAMPLE.firstName} gets: </span>
        <span data-testid={`${id}-preview`}>{preview}</span>
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={draft.trim() === saved || !!problem}
          onClick={() =>
            void env.saveAutomations(
              (s) => ({ ...s, maintenance: { ...s.maintenance, [which]: draft.trim() } }),
              'Saved the maintenance message.',
              (e) => setError(Object.values(fieldErrors(e))[0] ?? 'That didn’t save.'),
            )
          }
          data-testid={`${id}-save`}
        >
          Save
        </Button>
        {draft.trim() !== fallback ? (
          <Button size="sm" variant="ghost" onClick={() => setDraft(fallback)}>
            Use the standard wording
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function MaintenancePanel({ env }: { env: PanelEnv }) {
  const m = env.automations.maintenance;
  const saveNumber = (key: 'leadDays' | 'secondAfterDays' | 'maxPerDay', n: number, done: string) =>
    void env.saveAutomations((s) => ({ ...s, maintenance: { ...s.maintenance, [key]: n } }), done);
  return (
    <>
      <Block>
        <Note>
          When a customer’s regular service comes round again, they get a text in your words with a
          link to book it. If they don’t book, a second text goes, and then a card on Home asks
          someone to call them. Booking it at any point stops the rest.
        </Note>
        <Note>
          How often comes from the service’s “Repeats every” in{' '}
          <Link href={`/app/w/${env.workspaceId}/settings/calendars/services`} className={linkCls}>
            Services
          </Link>
          , from a maintenance plan that covers it, or from a customer’s own schedule on their page.
          Only people who agreed to texts get one; STOP always wins.
        </Note>
      </Block>
      <Block title="When">
        <SetRow first center title="First text" description="Before the visit is due.">
          <NumberBox
            value={m.leadDays}
            min={0}
            max={60}
            unit="days before"
            label="Days before the visit is due"
            onCommit={(n) => saveNumber('leadDays', n, `The first text goes ${n} days before.`)}
            testId="maint-lead-days"
          />
        </SetRow>
        <SetRow
          center
          title="Second text, then a card"
          description="If they haven’t booked, after this long each time."
        >
          <NumberBox
            value={m.secondAfterDays}
            min={1}
            max={30}
            unit="days"
            label="Days between the texts, and before the card"
            onCommit={(n) => saveNumber('secondAfterDays', n, `${n} days between each step.`)}
            testId="maint-second-days"
          />
        </SetRow>
        <SetRow
          center
          title="At most a day"
          description="Customers already overdue go a few at a time, most overdue first."
        >
          <NumberBox
            value={m.maxPerDay}
            min={1}
            max={200}
            unit="texts"
            label="At most this many first reminders a day"
            onCommit={(n) => saveNumber('maxPerDay', n, `At most ${n} a day.`)}
            testId="maint-max-per-day"
          />
        </SetRow>
      </Block>
      <Block title="The message">
        <MaintenanceWording env={env} which="template" />
      </Block>
      <Block title="For customers on a maintenance plan" setting="adjust.maintenance_plan">
        <MaintenanceWording env={env} which="planTemplate" />
      </Block>
    </>
  );
}

// ---- After the job ----

function ThankYouPanel({ env }: { env: PanelEnv }) {
  const ai = env.teammateName ?? 'Your AI teammate';
  return (
    <Block>
      <Note>
        Two hours after a job is marked done, {ai} texts the customer a short thank-you that
        mentions the job. It asks for nothing: no review, no payment. While it’s training, the
        thank-you waits in Approvals for you.
      </Note>
      <Note>
        It skips anyone someone already wrote to since the job, anyone who can’t be reached, and
        calendars with their own “job done” workflow. With no AI teammate switched on, or when
        someone on the team has their conversation, a card on Home reminds you to thank them
        instead.
      </Note>
    </Block>
  );
}

// ---- Money ----

function InvoicesPanel({ env }: { env: PanelEnv }) {
  const s = env.attention;
  return (
    <>
      <Block>
        <Note>
          HandsFreeOS writes the follow-up from the invoice’s own figures and waits for a person to
          read it and press send. Money is never chased on its own.
        </Note>
        <Note>
          The reminders that go with every invoice (3 days before, on the day, then 3, 7 and 14 days
          after) are set in{' '}
          <Link href={`/app/w/${env.workspaceId}/settings/payments`} className={linkCls}>
            Payments
          </Link>
          .
        </Note>
      </Block>
      <Block title="When it shows">
        <SetRow
          first
          center
          title="Days after the due day"
          description="0 shows it the morning after it was due."
        >
          <NumberBox
            value={s.money.invoiceOverdueDays}
            min={0}
            max={60}
            unit="days"
            label="Show an unpaid invoice this many days after its due day"
            onCommit={(n) =>
              void env.saveAttention(
                (x) => ({ ...x, money: { ...x.money, invoiceOverdueDays: n } }),
                n === 0
                  ? 'Unpaid invoices show the morning after they’re due.'
                  : `Unpaid invoices show ${n} ${n === 1 ? 'day' : 'days'} after they’re due.`,
              )
            }
            testId="ac-invoice-days"
          />
        </SetRow>
        <SetRow
          center
          setting="adjust.ignore_balances"
          title="Ignore balances under"
          description="So a few dollars left on a bill doesn’t take up Home."
        >
          <MoneyBox
            cents={s.money.minBalanceCents}
            label="Ignore balances under"
            onCommit={(cents) =>
              void env.saveAttention(
                (x) => ({ ...x, money: { ...x.money, minBalanceCents: cents ?? 0 } }),
                `Balances under ${formatMoney(cents ?? 0)} won’t show.`,
              )
            }
            testId="ac-invoice-min"
          />
        </SetRow>
      </Block>
    </>
  );
}

function EstimatesPanel({ env }: { env: PanelEnv }) {
  const s = env.attention;
  return (
    <>
      <Block>
        <Note>
          Every estimate already gets one check-in on day three. If there’s still no answer, it
          shows on Home with a follow-up written for a person to send.
        </Note>
      </Block>
      <Block title="When it shows">
        <SetRow first center title="Days after it went out">
          <NumberBox
            value={s.money.estimateWaitingDays}
            min={1}
            max={60}
            unit="days"
            label="Show an estimate with no answer this many days after it went out"
            onCommit={(n) =>
              void env.saveAttention(
                (x) => ({ ...x, money: { ...x.money, estimateWaitingDays: n } }),
                `Estimates with no answer show after ${n} ${n === 1 ? 'day' : 'days'}.`,
              )
            }
            testId="ac-estimate-days"
          />
        </SetRow>
      </Block>
    </>
  );
}

function BalancePanel({ env }: { env: PanelEnv }) {
  return (
    <Block>
      <Note>
        Shows when your balance is near the point it tops up at, and only when there’s something to
        do about it: with a card on file and automatic top-up on, it fixes itself. An empty balance
        or a declined card always shows. See{' '}
        <Link href={`/app/w/${env.workspaceId}/settings/usage`} className={linkCls}>
          Billing &amp; Usage
        </Link>
        .
      </Note>
    </Block>
  );
}

// ---- Briefings ----

function MorningPanel({ env }: { env: PanelEnv }) {
  return (
    <Block>
      <Note>
        At 7 AM where the business is, everyone on the team gets one email: today’s jobs (with the
        ones not confirmed yet), who to call (follow-ups due, hot leads, quotes waiting on a yes,
        visits not confirmed), then whatever else needs them, urgent first. A member sees their own
        jobs and items and the ones nobody has taken; owners and admins see everything.
      </Note>
      <Note>
        Anyone can turn off their own copy in{' '}
        <Link href={`/app/w/${env.workspaceId}/settings`} className={linkCls}>
          Account
        </Link>
        . This switch turns it off for the whole team.
      </Note>
    </Block>
  );
}

/**
 * "Move deals along for you": which of the business's open stages means what. Each shows its guess from the
 * name until someone picks, and a pick back to the guess goes back to following the name.
 */
function StagesPanel({ env }: { env: PanelEnv }) {
  const roles = env.automations.pipeline.roles;
  const openStages = env.pipelines
    .map((p) => ({ ...p, open: p.stages.filter((st) => st.kind === 'open') }))
    .filter((p) => p.open.length > 0);
  const choose = (stage: { id: string; name: string }, next: RoleOverride) => {
    const guess = guessStageRole(stage.name) ?? 'none';
    const words =
      next === 'none'
        ? `Deals won’t be moved into ${stage.name}.`
        : `${stage.name}: ${STAGE_ROLE_LABELS[next].toLowerCase()}.`;
    void env.saveAutomations((s) => {
      const nextRoles = { ...s.pipeline.roles };
      if (next === guess) delete nextRoles[stage.id];
      else nextRoles[stage.id] = next;
      return { ...s, pipeline: { ...s.pipeline, roles: nextRoles } };
    }, words);
  };
  return (
    <>
      <Block>
        <Note>
          A deal moves to the stage that matches what just happened, and its timeline says why. It
          only moves forward, and never out of won or lost. When the customer accepts a quote or the
          job is done, it moves to won.
        </Note>
        <Note>
          We guessed each stage from its name. Pick another where the guess is wrong, or “Nothing”
          for a stage deals should only reach by hand.
        </Note>
      </Block>
      <Block title="What each stage means" setting="adjust.stage_meanings">
        <div data-testid="stage-roles">
          {openStages.length ? (
            openStages.map((p) => (
              <div key={p.id}>
                <div className={`mb-1 mt-3 whitespace-nowrap ${heading}`}>{p.name}</div>
                {p.open.map((st) => {
                  const value = roles[st.id] ?? guessStageRole(st.name) ?? 'none';
                  return (
                    <div
                      key={st.id}
                      className="grid grid-cols-[minmax(0,1fr)_minmax(0,220px)] items-center gap-2.5 border-t border-border py-[7px] text-[13.5px]"
                    >
                      <span className="truncate">{st.name}</span>
                      <Select
                        selectSize="sm"
                        aria-label={`${p.name}, ${st.name}: what moves a deal here`}
                        value={value}
                        onChange={(e) => choose(st, e.target.value as RoleOverride)}
                        data-testid={`stage-role-${st.id}`}
                      >
                        {STAGE_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {STAGE_ROLE_LABELS[r]}
                          </option>
                        ))}
                        <option value="none">Nothing</option>
                      </Select>
                    </div>
                  );
                })}
              </div>
            ))
          ) : (
            <Note>No pipeline has an open stage yet.</Note>
          )}
        </div>
      </Block>
    </>
  );
}

/** "6:00 PM" choices for the evening email, noon to 10 PM on the half hour. */
const EVENING_TIMES = Array.from({ length: 21 }, (_, i) => {
  const minutes = 12 * 60 + i * 30;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const value = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const label = `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  return { value, label };
});

function EveningPanel({ env }: { env: PanelEnv }) {
  const at = env.automations.briefings.eveningAt;
  return (
    <>
      <Block>
        <Note>
          Owners and admins get one email at the end of the day: the day in numbers (new leads and
          how many were reached, jobs booked, done and missed, money in, what the AI teammate did),
          today’s jobs nobody marked done, and what’s still open on Home.
        </Note>
        <Note>
          Anyone can turn off their own copy in{' '}
          <Link href={`/app/w/${env.workspaceId}/settings`} className={linkCls}>
            Account
          </Link>
          . This switch turns it off for everyone.
        </Note>
      </Block>
      <Block title="When">
        <SetRow first center title="Sends at" description="Where the business is.">
          <Select
            selectSize="sm"
            aria-label="When the evening email goes"
            value={at}
            onChange={(e) => {
              const next = e.target.value;
              const label = EVENING_TIMES.find((t) => t.value === next)?.label ?? next;
              void env.saveAutomations(
                (s) => ({ ...s, briefings: { ...s.briefings, eveningAt: next } }),
                `The end-of-day email goes at ${label}.`,
              );
            }}
            data-testid="evening-at"
          >
            {EVENING_TIMES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </SetRow>
      </Block>
    </>
  );
}

// ---- Wording in the business's own words: the stale-lead follow-up, and re-engaging dead leads ----

/** The chips that put a placeholder in the wording, with the words the canvas gives them. */
const INSERTS: readonly (readonly [NudgePlaceholder, string])[] = [
  ['firstName', 'First name'],
  ['senderName', 'Your name'],
  ['businessName', 'Business name'],
  ['leadTitle', 'Lead title'],
  ['businessPhone', 'Business phone'],
];

/**
 * A message in the business's own words, with its live preview and checks, and "Looks good, turn on" for an
 * owner: nothing in these words goes out until an owner has read them (Chris's rule for automatic messages).
 * Test ids start with `prefix`, so the stale follow-up keeps the Action Center's (`ac-…`).
 */
function WordingEditor({
  env,
  prefix,
  label,
  template,
  defaultTemplate,
  sampleLeadTitle,
  on,
  reviewed,
  noun,
  onNote,
  saveTemplate,
  lookGood,
}: {
  env: PanelEnv;
  prefix: string;
  /** "Follow-up wording": the box's name, for screen readers. */
  label: string;
  /** What's saved now. */
  template: string;
  defaultTemplate: string;
  sampleLeadTitle: string;
  on: boolean;
  reviewed: boolean;
  /** "follow-ups", "re-engage texts": what turning it on turns on. */
  noun: string;
  /** Under the On badge, once it's on. */
  onNote: string;
  saveTemplate: (text: string, done: string, onError: (e: unknown) => void) => Promise<boolean>;
  lookGood: (text: string, onError: (e: unknown) => void) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(template);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [turningOn, setTurningOn] = useState(false);
  const [turnedOnNow, setTurnedOnNow] = useState(false);
  const boxId = `${prefix}-wording-box`;
  const owner = env.role === 'owner';
  const onError = (e: unknown) => {
    const f = fieldErrors(e);
    const wording = f.template ?? Object.entries(f).find(([k]) => k.endsWith('template'))?.[1];
    if (wording) setTemplateError(wording);
  };

  const phone = env.check.businessPhone?.trim() || NUDGE_SAMPLE.businessPhone;
  const preview = renderNudge(draft, {
    firstName: NUDGE_SAMPLE.firstName,
    businessName: env.businessName,
    leadTitle: sampleLeadTitle,
    senderName: env.senderName,
    businessPhone: phone,
  }).text;
  const verdict = checkNudgeTemplate(draft, env.check);
  const has = (code: NudgeProblemCode) => verdict.problems.some((p) => p.code === code);
  const segments = sentSmsSegments(preview);
  const dirty = draft.trim() !== template;
  const short = shortBusinessName(env.businessName);

  async function saveWording(): Promise<boolean> {
    if (!dirty) return true;
    if (!verdict.ok) return false;
    setTemplateError(null);
    return saveTemplate(draft.trim(), 'Wording saved.', onError);
  }

  function insert(name: NudgePlaceholder) {
    const el = document.getElementById(boxId) as HTMLTextAreaElement | null;
    const token = `{${name}}`;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const before = draft.slice(0, start);
    const after = draft.slice(end);
    const pad = before && !/\s$/.test(before) ? ' ' : '';
    setDraft(`${before}${pad}${token}${after}`);
    setTemplateError(null);
    const at = before.length + pad.length + token.length;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at, at);
    });
  }

  async function turnOn() {
    if (!verdict.ok) return;
    setTurningOn(true);
    const ok = await lookGood(draft.trim(), onError);
    setTurningOn(false);
    if (ok) setTurnedOnNow(true);
  }

  return (
    <>
      <LeaveGuard dirty={dirty} />
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs text-text-3">
          Plain words, no prices and no links. It goes from your business number.
        </p>
        <Button
          variant="ghost"
          size="sm"
          disabled={draft === defaultTemplate}
          onClick={() => {
            setDraft(defaultTemplate);
            setTemplateError(null);
            void saveTemplate(defaultTemplate, 'The wording is back to the original.', onError);
          }}
          data-testid={`${prefix}-reset`}
        >
          Reset
        </Button>
      </div>
      <div id={`${prefix}-wording`} className="scroll-mt-24" />
      <Textarea
        id={boxId}
        aria-label={label}
        value={draft}
        maxLength={480}
        invalid={!verdict.ok || !!templateError}
        onChange={(e) => {
          setDraft(e.target.value);
          setTemplateError(null);
        }}
        onBlur={() => void saveWording()}
        className="mt-2 min-h-[92px] rounded-[10px] px-[11px] py-[9px] text-[13.5px] leading-[1.65] max-md:min-h-[128px]"
        data-testid={`${prefix}-template`}
      />
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-text-3">Insert:</span>
        {INSERTS.map(([name, chip]) => (
          <button
            key={name}
            type="button"
            // Keeps the cursor in the box, so the slot lands where it was.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insert(name)}
            className="inline-flex h-[26px] items-center rounded-full border border-border-strong bg-card px-[9px] text-xs font-medium text-text-2 hover:bg-card-2"
            data-testid={`${prefix}-insert-${name}`}
          >
            {chip}
          </button>
        ))}
      </div>
      <div className="mt-3.5 flex flex-col gap-1.5">
        <span className={heading}>Preview for {NUDGE_SAMPLE.firstName}</span>
        <div className="flex flex-col rounded-xl border border-border bg-card-2 px-4 py-3.5">
          {preview ? (
            <div
              className="max-w-[92%] self-end rounded-2xl rounded-br-[5px] bg-accent px-[13px] py-2.5 text-sm leading-[1.45] text-white [overflow-wrap:anywhere]"
              data-testid={`${prefix}-preview`}
            >
              {preview}
            </div>
          ) : (
            <span className="text-[13px] text-text-3" data-testid={`${prefix}-preview`}>
              Nothing to send yet.
            </span>
          )}
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5" data-testid={`${prefix}-checks`}>
        <Check1 ok={!has('money')} testId={`${prefix}-check-money`}>
          No prices or amounts
        </Check1>
        <Check1 ok={!has('link')} testId={`${prefix}-check-link`}>
          No links
        </Check1>
        <Check1 ok={!has('length') && !has('empty')} testId={`${prefix}-check-length`}>
          {segments.units} characters · {segments.segments || 1}{' '}
          {segments.segments > 1 ? 'texts' : 'text'}
        </Check1>
      </div>
      {verdict.problems.length || templateError ? (
        <ul
          role="alert"
          className="mt-2 flex flex-col gap-1 text-[12.5px] text-warning-text"
          data-testid={`${prefix}-problems`}
        >
          {verdict.problems.map((p) => (
            <li key={p.message}>{p.message}</li>
          ))}
          {templateError && !verdict.problems.some((p) => p.message === templateError) ? (
            <li>{templateError}</li>
          ) : null}
        </ul>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-border pt-3.5">
        {on ? (
          <>
            <Badge variant="ok" data-testid={`${prefix}-on`}>
              On
            </Badge>
            <span className="text-xs text-text-3">
              {turnedOnNow ? `Turned on by ${env.senderName} just now. ${onNote}` : onNote}
            </span>
          </>
        ) : owner ? (
          <>
            <Button
              onClick={() => void turnOn()}
              loading={turningOn}
              disabled={!verdict.ok}
              data-testid={`${prefix}-look-good`}
            >
              Looks good, turn on
            </Button>
            <span className="text-xs text-text-3">
              Turns on {noun} for all of {short}. Only owners see this button.
            </span>
          </>
        ) : (
          <span className="text-xs text-text-3" data-testid={`${prefix}-owner-only`}>
            {reviewed
              ? `${noun[0]!.toUpperCase()}${noun.slice(1)} are off. Turn them on above.`
              : `An owner turns ${noun} on after reading the wording.`}
          </span>
        )}
      </div>
    </>
  );
}

function StalePanel({ env }: { env: PanelEnv }) {
  const settings = env.attention;
  const save = (
    change: (s: AttentionSettings) => AttentionSettings,
    done?: string,
    onError?: (e: unknown) => void,
  ) => env.saveAttention(change, done, onError);

  // ---- Gone quiet, by stage ----
  const staleOf = (stageId: string) => settings.stale.stageDays[stageId] ?? settings.stale.days;
  const setStale = (stage: { id: string; name: string }, days: number) =>
    void save(
      (s) => {
        const stageDays = { ...s.stale.stageDays };
        if (days === s.stale.days) delete stageDays[stage.id];
        else stageDays[stage.id] = days;
        return { ...s, stale: { ...s.stale, stageDays } };
      },
      `${stage.name} goes quiet after ${days} ${days === 1 ? 'day' : 'days'}.`,
    );
  const openStages = env.pipelines
    .map((p) => ({ ...p, open: p.stages.filter((st) => st.kind === 'open') }))
    .filter((p) => p.open.length > 0);

  const reviewed = settings.auto.nudgeReviewedAt !== null;
  const nudgesOn = settings.auto.nudges && reviewed;
  const firstOnes = `The first ones go after the ${AUTO_CANCEL_WINDOW_MINUTES}-minute wait.`;

  function toggleNudges(on: boolean) {
    if (on && !reviewed) {
      toast('Read the wording first, then use Looks good, turn on.');
      document.getElementById('ac-wording')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    void save(
      (s) => ({ ...s, auto: { ...s.auto, nudges: on } }),
      on ? `Follow-ups are on. ${firstOnes}` : 'Follow-ups are off. Nothing waiting will go.',
    );
  }

  return (
    <>
      <Block title="Gone quiet after" setting="adjust.gone_quiet">
        <p className="text-xs text-text-3">
          Days with no text, email, call, chat or visit, either way. Missed calls don’t count.
        </p>
        <div data-testid="ac-stale">
          {openStages.length ? (
            openStages.map((p) => (
              <div key={p.id}>
                <div className={`mb-1 mt-3 whitespace-nowrap ${heading}`}>{p.name}</div>
                {p.open.map((st) => (
                  <div
                    key={st.id}
                    className="grid grid-cols-[minmax(0,1fr)_96px] items-center gap-2.5 border-t border-border py-[7px] text-[13.5px]"
                  >
                    <span className="truncate">{st.name}</span>
                    <NumberBox
                      value={staleOf(st.id)}
                      min={1}
                      max={365}
                      unit="days"
                      label={`${p.name}, ${st.name}: gone quiet after this many days`}
                      className="w-14"
                      onCommit={(n) => setStale(st, n)}
                      testId={`ac-stale-${st.id}`}
                    />
                  </div>
                ))}
              </div>
            ))
          ) : (
            <div className="mt-3 grid grid-cols-[minmax(0,1fr)_96px] items-center gap-2.5 border-t border-border py-[7px] text-[13.5px]">
              <span>Every stage</span>
              <NumberBox
                value={settings.stale.days}
                min={1}
                max={365}
                unit="days"
                label="Gone quiet after this many days"
                className="w-14"
                onCommit={(n) =>
                  void save(
                    (s) => ({ ...s, stale: { ...s.stale, days: n } }),
                    `Leads go quiet after ${n} days.`,
                  )
                }
              />
            </div>
          )}
        </div>
        <p className="mt-1.5 text-[12.5px] text-text-3">Won and lost stages never go quiet.</p>
      </Block>

      <Block title="Follow up on its own">
        <SetRow
          first
          title={
            <span className="flex flex-wrap items-center gap-2">
              Text leads that went quiet
              {reviewed ? null : (
                <Badge variant="pending" data-testid="ac-nudge-badge">
                  Off until an owner reads the wording
                </Badge>
              )}
            </span>
          }
          description="One follow-up per lead, in the words below. It also goes when a lead’s planned follow-up is overdue."
        >
          <Switch
            checked={nudgesOn}
            label="Follow up on leads that went quiet"
            onChange={toggleNudges}
            testId="ac-nudge-switch"
          />
        </SetRow>
        <SafetyNote env={env} />
      </Block>

      <Block title="Follow-up wording">
        <WordingEditor
          env={env}
          prefix="ac"
          label="Follow-up wording"
          template={settings.nudge.template}
          defaultTemplate={DEFAULT_NUDGE_TEMPLATE}
          sampleLeadTitle={NUDGE_SAMPLE.leadTitle}
          on={nudgesOn}
          reviewed={reviewed}
          noun="follow-ups"
          onNote={`Each follow-up waits ${AUTO_CANCEL_WINDOW_MINUTES} minutes, so you can cancel it on Home.`}
          saveTemplate={(text, done, onError) =>
            save((s) => ({ ...s, nudge: { ...s.nudge, template: text } }), done, onError)
          }
          lookGood={(text, onError) =>
            save(
              (s) => ({
                ...s,
                nudge: { ...s.nudge, template: text },
                auto: {
                  ...s.auto,
                  nudges: true,
                  nudgeReviewedAt: s.auto.nudgeReviewedAt ?? new Date().toISOString(),
                },
              }),
              `Follow-ups are on. ${firstOnes}`,
              onError,
            )
          }
        />
      </Block>
    </>
  );
}

// ---- Re-engage dead leads ----

function ReengagePanel({ env }: { env: PanelEnv }) {
  const a = env.automations;
  const r = a.reengage;
  const reviewed = r.reviewedAt !== null;
  const on = a.switches.reengage && reviewed;
  const saveNumber = (key: 'afterDays' | 'maxPerDay' | 'cooldownDays', n: number, done: string) =>
    void env.saveAutomations((s) => ({ ...s, reengage: { ...s.reengage, [key]: n } }), done);
  return (
    <>
      <Block>
        <Note>
          Once a day at 10 AM, one text in your words to open leads nobody has been in touch with
          for a while. Only people who agreed to texts, never anyone who texted STOP, and never
          anyone your team or AI teammate has talked to since. Lost leads are left alone. A reply
          lands in your inbox like any other.
        </Note>
      </Block>
      <Block title="Who and how many">
        <SetRow
          first
          center
          setting="adjust.gone_cold"
          title="Gone cold after"
          description="No message either way for this long."
        >
          <NumberBox
            value={r.afterDays}
            min={30}
            max={730}
            unit="days"
            label="A lead has gone cold after this many days"
            onCommit={(n) => saveNumber('afterDays', n, `Leads count as cold after ${n} days.`)}
            testId="re-after-days"
          />
        </SetRow>
        <SetRow center title="At most a day" description="So a long list doesn't all go at once.">
          <NumberBox
            value={r.maxPerDay}
            min={1}
            max={200}
            unit="texts"
            label="At most this many re-engage texts a day"
            onCommit={(n) => saveNumber('maxPerDay', n, `At most ${n} a day.`)}
            testId="re-max-per-day"
          />
        </SetRow>
        <SetRow
          center
          title="Not again for"
          description="Never to the same lead again within this long."
        >
          <NumberBox
            value={r.cooldownDays}
            min={30}
            max={730}
            unit="days"
            label="Not to the same lead again for this many days"
            onCommit={(n) => saveNumber('cooldownDays', n, `Not again for ${n} days.`)}
            testId="re-cooldown-days"
          />
        </SetRow>
      </Block>
      <Block title="The message">
        <WordingEditor
          env={env}
          prefix="re"
          label="Re-engage wording"
          template={r.template}
          defaultTemplate={DEFAULT_REENGAGE_TEMPLATE}
          sampleLeadTitle={NUDGE_SAMPLE.leadTitle}
          on={on}
          reviewed={reviewed}
          noun="re-engage texts"
          onNote="The next ones go at 10 AM."
          saveTemplate={(text, done, onError) =>
            env.saveAutomations(
              (s) => ({ ...s, reengage: { ...s.reengage, template: text } }),
              done,
              onError,
            )
          }
          lookGood={(text, onError) =>
            env.saveAutomations(
              (s) => ({
                ...s,
                switches: { ...s.switches, reengage: true },
                reengage: {
                  ...s.reengage,
                  template: text,
                  reviewedAt: s.reengage.reviewedAt ?? new Date().toISOString(),
                },
              }),
              'Re-engaging dead leads is on. The first texts go at 10 AM.',
              onError,
            )
          }
        />
      </Block>
    </>
  );
}

/** The calling hours a business can pick, on the hour: inside the legal 8 AM to 9 PM. */
const CALL_CLOCKS = Array.from({ length: 14 }, (_, i) => `${String(8 + i).padStart(2, '0')}:00`);
const TRY_CHOICES: readonly { value: number; label: string }[] = [
  { value: 1, label: 'Once' },
  { value: 2, label: 'Twice, a day apart' },
  { value: 3, label: '3 times over 3 days' },
];

const VOICEMAIL_CHOICES: readonly { value: CallVoicemailChoice; label: string }[] = [
  { value: 'text', label: 'Hang up and send a text instead' },
  { value: 'message', label: 'Leave a short message' },
  { value: 'hang_up', label: 'Just hang up' },
];

/** AI outbound calls: how its calls go, and what it does when a voicemail box answers. */
function AiCallsPanel({ env }: { env: PanelEnv }) {
  const ai = env.teammateName ?? 'Your AI teammate';
  const choice = env.automations.calls.voicemail;
  const askConsent = env.automations.calls.askConsent;
  const hours = env.automations.calls.hours;
  const tries = env.automations.calls.tries;
  const landlines = env.automations.calls.businessLandlines;
  const callWords = callConsentWords(env.businessName);
  const saveHours = (next: typeof hours, done: string) =>
    void env.saveAutomations((s) => ({ ...s, calls: { ...s.calls, hours: next } }), done);
  return (
    <>
      <Block>
        <Note>
          {ai} calls from your business number, in open hours only and never in quiet hours. Every
          call starts with who it is, that it’s an AI and that the call is recorded. While it’s
          training, each call waits for someone to approve it on the Approvals page; a call about a
          quote always does. Anyone who asks not to be called again isn’t.
        </Note>
      </Block>
      <Block title="When a voicemail box answers" setting="adjust.voicemail_box">
        <SetRow
          first
          title="What it does"
          description="The carrier tells a person from a voicemail box."
        >
          <Select
            selectSize="sm"
            aria-label="When a voicemail box answers"
            value={choice}
            data-testid="ai-calls-voicemail"
            onChange={(e) => {
              const voicemail = e.target.value as CallVoicemailChoice;
              void env.saveAutomations(
                (s) => ({ ...s, calls: { ...s.calls, voicemail } }),
                voicemail === 'text'
                  ? 'It hangs up and texts them instead.'
                  : voicemail === 'message'
                    ? 'It leaves a short message after the beep.'
                    : 'It just hangs up.',
              );
            }}
          >
            {VOICEMAIL_CHOICES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </SetRow>
      </Block>
      <Block title="Calling hours for leads" setting="adjust.calling_hours">
        <p className="mb-2 text-[12.5px] text-text-3" data-testid="ai-calls-hours-note">
          Campaign and workflow calls go only in these hours, in each lead’s own time, and never
          outside the legal hours where they are: 8 AM to 9 PM, or stricter where a state is (8 PM
          in Florida, Oklahoma and Maryland, 9 AM and noon on Sundays in Texas, no Sundays or
          holidays in Alabama, Louisiana, Mississippi, Rhode Island and Utah). They stay in your
          open hours and out of quiet hours too.
        </p>
        <SetRow first title="Start" description="The earliest a call goes.">
          <Select
            selectSize="sm"
            aria-label="Calls start"
            value={hours.start}
            data-testid="ai-calls-hours-start"
            onChange={(e) => {
              const start = e.target.value;
              // An end less than an hour on moves with it.
              const hourOn = CALL_CLOCKS[CALL_CLOCKS.indexOf(start) + 1]!;
              const end = hours.end >= hourOn ? hours.end : hourOn;
              saveHours({ ...hours, start, end }, `Calls to leads start at ${formatClock(start)}.`);
            }}
          >
            {CALL_CLOCKS.slice(0, -1).map((c) => (
              <option key={c} value={c}>
                {formatClock(c)}
              </option>
            ))}
          </Select>
        </SetRow>
        <SetRow title="End" description="The last call starts 15 minutes before.">
          <Select
            selectSize="sm"
            aria-label="Calls end"
            value={hours.end}
            data-testid="ai-calls-hours-end"
            onChange={(e) =>
              saveHours(
                { ...hours, end: e.target.value },
                `Calls to leads end at ${formatClock(e.target.value)}.`,
              )
            }
          >
            {CALL_CLOCKS.filter((c) => c > hours.start).map((c) => (
              <option key={c} value={c}>
                {formatClock(c)}
              </option>
            ))}
          </Select>
        </SetRow>
        <SetRow title="Weekends" description="Saturdays and Sundays, where the law allows them.">
          <Switch
            checked={hours.weekends}
            label="Call at weekends"
            onChange={(on) =>
              saveHours(
                { ...hours, weekends: on },
                on ? 'Calls to leads go at weekends too.' : 'Calls to leads go on weekdays only.',
              )
            }
            testId="ai-calls-hours-weekends"
          />
        </SetRow>
      </Block>
      <Block title="When a lead doesn’t answer" setting="adjust.call_tries">
        <SetRow
          first
          title="Tries"
          description="For campaign and workflow calls, when nobody answers, the line’s busy or a voicemail box picks up. What it does for a voicemail box comes after the last try."
        >
          <Select
            selectSize="sm"
            aria-label="Tries when a lead doesn’t answer"
            value={String(tries)}
            data-testid="ai-calls-tries"
            onChange={(e) => {
              const next = Math.min(CALL_TRIES_MAX, Math.max(1, Number(e.target.value)));
              void env.saveAutomations(
                (s) => ({ ...s, calls: { ...s.calls, tries: next } }),
                next === 1
                  ? 'It calls each lead once.'
                  : `It tries each lead up to ${next} times, a day apart.`,
              );
            }}
          >
            {TRY_CHOICES.map((c) => (
              <option key={c.value} value={String(c.value)}>
                {c.label}
              </option>
            ))}
          </Select>
        </SetRow>
      </Block>
      <Block title="Ask for an OK to call" setting="adjust.ok_to_call">
        <SetRow
          first
          title="Show the box on your pages"
          description="Under the text box on your forms, booking page, waitlist and website chat. It’s never ticked for them. A tick counts as agreed in writing, so campaign calls can go to them."
        >
          <Switch
            checked={askConsent}
            label="Ask for an OK to call"
            onChange={(on) =>
              void env.saveAutomations(
                (s) => ({ ...s, calls: { ...s.calls, askConsent: on } }),
                on
                  ? 'Your forms, booking page and chat now ask for an OK to call.'
                  : 'The box is off. Every yes you already have stays.',
              )
            }
            testId="ai-calls-ask-consent"
          />
        </SetRow>
        <div
          className="rounded-xl border border-border bg-card-2 px-4 py-3.5"
          data-testid="ai-calls-consent-preview"
        >
          <p className="text-[13px] font-medium">☐ {callWords.title}</p>
          <p className="mt-1 text-xs text-text-3">{callWords.detail}</p>
        </div>
        <p className="mt-1.5 text-[12.5px] text-text-3">
          Each yes shows on the customer’s Details with where they said it, like “Form: Get a
          quote”. It never undoes a “Doesn’t want calls”.
        </p>
      </Block>
      <Block title="Business landlines" setting="adjust.business_landlines">
        <SetRow
          first
          title="Call business landlines without a yes"
          description={`For campaign and workflow calls to someone who hasn’t agreed in writing. Just before the call, the phone company is asked what the number is, and the answer is kept for ${LINE_CHECK_DAYS} days. It’s called only when it’s a landline and a business’s: registered to one, or a company’s number here. Mobiles, home lines and internet numbers still need the yes, even when used for work.`}
        >
          <Switch
            checked={landlines}
            label="Call business landlines without a yes"
            onChange={(on) =>
              void env.saveAutomations(
                (s) => ({ ...s, calls: { ...s.calls, businessLandlines: on } }),
                on
                  ? 'Calls can now go to business landlines without a yes.'
                  : 'Calls go only to people who agreed in writing.',
              )
            }
            testId="ai-calls-business-landlines"
          />
        </SetRow>
        <p className="mt-1.5 text-[12.5px] text-text-2" data-testid="ai-calls-landline-price">
          {env.lineCheckCents
            ? `Each check is charged to your balance: ${lineCheckPriceWords(env.lineCheckCents)}. A new campaign shows the most its checks could cost before it starts.`
            : 'Each check is charged to your balance. Settings → Usage shows the price.'}
        </p>
        <p className="mt-1.5 text-[12.5px] text-text-3">
          The AI still says who it is, that it’s an AI and that the call is recorded, and “don’t
          call me again” is kept. Some states don’t make an exception for business numbers, so ask
          your lawyer before turning this on.
        </p>
      </Block>
    </>
  );
}

// ---- The AI's tags and details (0107) ----

function AiTagsPanel({ env }: { env: PanelEnv }) {
  const guide = env.automations.contactAi.guide;
  const [draft, setDraft] = useState(guide);
  const [error, setError] = useState<string | null>(null);
  const dirty = draft.trim() !== guide;
  const tooLong = draft.trim().length > CONTACT_AI_GUIDE_MAX;
  return (
    <>
      <LeaveGuard dirty={dirty} />
      <Block>
        <Note>
          A few minutes after a customer’s message, call, visit, deal, payment or form, the AI reads
          what the business knows about them and puts on the tags that fit, or takes off ones it put
          on that no longer do. A tag someone on your team put on stays. It looks at one customer at
          most every half hour.
        </Note>
        <Note>
          With “Keep contact details up to date” on, it also fills in or fixes their name, email,
          number and address when they tell you — only what they actually wrote or said, never from
          a website chat whose visitor didn’t prove who they are. An email or number it replaces
          stays on file as “Previous”.
        </Note>
        <Note>
          Every change is in the audit log as “HandsFreeOS AI”, with its reason. To go through
          everyone you already have, use{' '}
          <Link href={`/app/w/${env.workspaceId}/settings/tags`} className={linkCls}>
            Tags
          </Link>
          .
        </Note>
      </Block>
      <Block title="How you tag customers" setting="adjust.how_you_tag">
        <Textarea
          aria-label="How you tag customers"
          value={draft}
          rows={4}
          placeholder="VIP: has spent over $2,000 with us. Commercial: a business, not a home."
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          data-testid="ai-tags-guide"
        />
        <p className="text-[12.5px] text-text-3">
          In your own words. The AI reads it every time it looks at a customer’s tags.
        </p>
        {tooLong || error ? (
          <p className="text-[12.5px] text-danger-text">
            {tooLong ? `Keep it under ${CONTACT_AI_GUIDE_MAX} characters.` : error}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={!dirty || tooLong}
            onClick={() =>
              void env.saveAutomations(
                (s) => ({ ...s, contactAi: { ...s.contactAi, guide: draft.trim() } }),
                'Saved how you tag customers.',
                (e) => {
                  const f = fieldErrors(e);
                  setError(Object.values(f)[0] ?? 'That didn’t save.');
                },
              )
            }
            data-testid="ai-tags-guide-save"
          >
            Save
          </Button>
        </div>
      </Block>
    </>
  );
}

const PANELS: Readonly<Record<AdjustPanel, (props: { env: PanelEnv }) => ReactNode>> = {
  new_lead: NewLeadPanel,
  hot_lead: HotLeadPanel,
  unanswered: UnansweredPanel,
  follow_ups: FollowUpsPanel,
  never_replied: NeverRepliedPanel,
  chase_times: ChaseTimesPanel,
  reengage: ReengagePanel,
  day_before: DayBeforePanel,
  unconfirmed: UnconfirmedPanel,
  waitlist: WaitlistPanel,
  intake: IntakePanel,
  maintenance: MaintenancePanel,
  thank_you: ThankYouPanel,
  invoices: InvoicesPanel,
  morning: MorningPanel,
  evening: EveningPanel,
  stages: StagesPanel,
  stale: StalePanel,
  estimates: EstimatesPanel,
  balance: BalancePanel,
  ai_calls: AiCallsPanel,
  ai_tags: AiTagsPanel,
};

/** One automation's Adjust panel. */
export function AdjustPanelView({ panel, env }: { panel: AdjustPanel; env: PanelEnv }) {
  const Panel = PANELS[panel];
  return (
    <div className="flex flex-col gap-4" data-testid={`adjust-${panel}`}>
      <Panel env={env} />
    </div>
  );
}
