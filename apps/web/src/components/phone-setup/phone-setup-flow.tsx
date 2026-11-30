'use client';
/**
 * The guided phone number setup on the web (the owner, 22 Nov 2026, "all your picks except 8b"): seven questions on a
 * page of their own, then Check it over, where Get my number buys the number and sets everything the way they said
 * (phone_setup.save). Every answer is saved as it is given (guided_setup.save_draft), so leaving and coming back opens
 * on the same question with the same answers. A number picked earlier that somebody else has since taken is said so,
 * and they pick another. With the number already there, the same questions open without the ones about getting it
 * ("Run the guided setup again" on Settings → Texting & calls).
 *
 * Next steps (`nextFor`, the owner, 29 Nov 2026): a number just bought without these questions, from Settings' Add a
 * number, the Assistant or the phone app, opens on what is ringing now, asks only what should ring and what happens
 * when nobody picks up, saves, and then watches for a test call and says what happened to it.
 *
 * Which questions a path asks, what is wrong with an answer and the lines beside the questions are core's
 * (guided-setup/phone.ts), shared with the phone.
 */
import {
  GUIDED_SETUP_WORDS as G,
  guidedSetupSavedWhen,
  PHONE_SETUP_WORDS as W,
  phoneMissedNow,
  phoneMissedSummary,
  phoneRingSummary,
  phoneSetupAnswersFromNow,
  phoneSetupAnswersOf,
  phoneSetupFirstProblem,
  phoneRingsOnlyComputer,
  teamOfNumber,
  phoneSetupLines,
  phoneSetupNextStart,
  phoneSetupNumberType,
  phoneSetupProblems,
  phoneSetupQuestions,
  phoneSetupSaveBody,
  phoneSetupStart,
  phoneTryResult,
  formatPhone,
  normalizePhone,
  type PhoneSetupAnswers,
  type PhoneSetupContext,
  type PhoneSetupQuestion,
  type PhoneSetupScreen,
} from '@hfos/core';
import {
  ArrowRight,
  Check,
  CircleAlert,
  MessageCircle,
  Phone,
  PhoneCall,
  TriangleAlert,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Callout } from '@/components/crm/chips';
import {
  ChoiceTile,
  Choices,
  GuidedCard,
  GuidedFooter,
  GuidedNote,
  GuidedPage,
  useGuidedDraft,
  WelcomeBack,
  type GuidedStep,
} from '@/components/guided-setup/frame';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { PhoneSetupStatus } from '@/lib/api/types';
import { numberStillFree } from '@/lib/api/worker';
import { useLiveRefresh } from '@/lib/realtime/live-provider';
import { MissedEditor, QuietEditor, RingEditor } from './editors';
import { NumberPicker } from './number-picker';

/** Why the number question is being asked again: the pick was taken, or buying it failed. */
type Lost = {
  readonly kind: 'gone' | 'failed';
  readonly display: string;
  readonly why: string | null;
};

export function PhoneSetupFlow({
  workspaceId,
  businessName,
  email,
  firstName,
  near,
  status,
  draft,
  done,
  nextFor = null,
  myCell = null,
  me = null,
}: {
  workspaceId: string;
  businessName: string;
  /** Who's signed in, under the card. */
  email: string;
  firstName: string | null;
  /** The business's city and state, where local numbers are looked for first. */
  near: { readonly city: string; readonly state: string } | null;
  status: PhoneSetupStatus;
  /** The answers as they were left (guided_setup.get_draft). */
  draft: { readonly answers: Record<string, unknown> | null; readonly savedAt: string | null };
  /** `?done=1`: back on the page after the number was bought. */
  done: boolean;
  /** `?next=<number>`: the next steps for a number just bought some other way. */
  nextFor?: string | null;
  /** The person's own cell, offered first in the next steps. */
  myCell?: string | null;
  /** Who's signed in, so their own row in What rings says "(you)" and offers Change yours. */
  me?: string | null;
}) {
  useLiveRefresh(['phone_number', 'registration', 'workspace', 'ai_teammate']);
  const router = useRouter();
  const settings = `/app/w/${workspaceId}/settings/texting`;
  // The number the next steps are about, while it's still the business's; `number` is its main one (Home's link).
  const target = nextFor
    ? (status.numbers.find((n) => n.id === nextFor) ??
      (nextFor === 'number' ? status.number : null))
    : null;
  const number = target ?? status.number;
  const usable =
    number && (number.status === 'active' || number.status === 'porting') ? number : null;
  const mode: PhoneSetupContext['mode'] = target ? 'next' : usable ? 'again' : 'new';
  const ctx: PhoneSetupContext = useMemo(
    () => ({
      mode,
      businessName,
      teammate: status.teammate
        ? {
            name: status.teammate.name,
            on: status.teammate.on,
            canManage: status.teammate.canManage,
          }
        : null,
      // The carriers already have the registration, or approved it: wanting to text isn't a question any more.
      textingSettled:
        !!usable &&
        (usable.status === 'active' ? status.nextStep : status.localRegistrationStep) !==
          'submit_registration',
      businessE164: usable?.e164 ?? null,
      // Each person's own pick of where calls ring (call_rings.set): the number's own people, when it has some.
      team: teamOfNumber(status.team, usable?.memberUserIds ?? []),
      me,
    }),
    [
      mode,
      businessName,
      status.teammate,
      status.nextStep,
      status.localRegistrationStep,
      status.team,
      usable,
      me,
    ],
  );

  // What these answers start from, and the saved ones over them when they are for the same path.
  const [first] = useState(() => {
    const fresh = phoneSetupStart(ctx, near);
    const fromNow = (n: NonNullable<typeof number>): PhoneSetupAnswers => ({
      ...fresh,
      ...phoneSetupAnswersFromNow({
        routing: n.routing,
        settings: status.settings,
        teammate: status.teammate,
      }),
    });
    const start: PhoneSetupAnswers =
      mode === 'next' && number
        ? phoneSetupNextStart(fromNow(number), ctx, { firstName, cell: myCell })
        : usable
          ? fromNow(usable)
          : fresh;
    // A next-steps draft is for the number it was about.
    const kept =
      draft.answers &&
      draft.answers['mode'] === mode &&
      (mode !== 'next' || draft.answers['nextFor'] === nextFor)
        ? draft.answers
        : null;
    // The number this draft picked is the one that was just bought: nothing left to ask.
    const bought =
      !!usable && draft.answers?.['mode'] === 'new'
        ? phoneSetupAnswersOf(draft.answers, fresh).number?.e164 === usable.e164
        : false;
    const answers = kept ? phoneSetupAnswersOf(kept, start) : start;
    const failed =
      number?.status === 'failed' && answers.number?.e164 === number.e164
        ? ({ kind: 'failed', display: number.display, why: number.lastError } as const)
        : null;
    return {
      answers: failed ? { ...answers, number: null } : answers,
      kept: !!kept,
      bought,
      failed,
    };
  });
  const [answers, setAnswers] = useState<PhoneSetupAnswers>(first.answers);
  const questions = phoneSetupQuestions(answers, ctx);
  const [screen, setScreen] = useState<PhoneSetupScreen>(() => {
    if (first.failed) return 'number';
    const at = first.kept ? first.answers.at : null;
    const asked = phoneSetupQuestions(first.answers, ctx);
    return at === 'review' || (at && asked.includes(at)) ? at : asked[0]!;
  });
  const [view, setView] = useState<'intro' | 'questions' | 'getting' | 'done' | 'try'>(
    number?.status === 'provisioning'
      ? 'getting'
      : mode === 'next'
        ? first.kept
          ? 'questions'
          : 'intro'
        : (done && usable) || first.bought
          ? 'done'
          : 'questions',
  );
  /** When the test call on Try it now may have started: calls before it aren't the test. */
  const [tryFrom, setTryFrom] = useState<number | null>(null);
  const [lost, setLost] = useState<Lost | null>(first.failed);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /**
   * Where Next goes back to after a detour: Check it over after its Change, or the question they were on when the
   * number they picked turned out to be taken. Not through every question again.
   */
  const [returnTo, setReturnTo] = useState<PhoneSetupScreen | null>(null);
  const [welcome, setWelcome] = useState(
    () =>
      first.kept &&
      !!draft.savedAt &&
      Date.now() - Date.parse(draft.savedAt) > 10 * 60_000 &&
      view === 'questions',
  );
  const [startingOver, setStartingOver] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  // Saved as they are given, with the path they belong to and the screen they were left on.
  const saving = useGuidedDraft(
    workspaceId,
    'phone',
    view === 'questions'
      ? { mode, ...(mode === 'next' ? { nextFor } : {}), ...answers, at: screen }
      : null,
    { hadDraft: first.kept },
  );

  const set = (patch: Partial<PhoneSetupAnswers>) => {
    setAnswers((now) => {
      let next = { ...now, ...patch };
      // Texting or the EIN answer decides the kind of number again, and a number of the other kind is put back.
      if ('texting' in patch || 'ein' in patch) next = { ...next, numberType: null };
      if (next.number && next.number.numberType !== phoneSetupNumberType(next))
        next = { ...next, number: null };
      return next;
    });
    setProblems({});
    setError(null);
  };

  const go = (to: PhoneSetupScreen) => {
    setScreen(to);
    setProblems({});
    setError(null);
    setWelcome(false);
    top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Coming back to a number picked earlier: still free? Asked once, on the way in.
  const checked = useRef(false);
  useEffect(() => {
    const picked = first.answers.number;
    if (checked.current || view !== 'questions' || mode !== 'new' || !first.kept || !picked) return;
    checked.current = true;
    // Where they had got to: past the number question, Next takes them back there once a new one is picked.
    const was = screen;
    const asked = phoneSetupQuestions(first.answers, ctx);
    const past = was === 'review' || asked.indexOf(was) > asked.indexOf('number');
    void numberStillFree({ workspaceId, e164: picked.e164, numberType: picked.numberType }).then(
      (free) => {
        if (free !== false) return;
        setLost({ kind: 'gone', display: picked.display, why: null });
        setAnswers((now) => (now.number?.e164 === picked.e164 ? { ...now, number: null } : now));
        setReturnTo(past ? was : null);
        setScreen('number');
        setWelcome(false);
      },
    );
  }, []);

  // While the number is being bought: check again every few seconds, in case the live channel is down.
  useEffect(() => {
    if (view !== 'getting') return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [view, router]);
  // Bought: the answers are spent. Not bought: back to the number question, with why, and the answers still here.
  useEffect(() => {
    if (view !== 'getting' || !number) return;
    if (number.status === 'active' && mode === 'next') {
      // Bought: its next steps start with what rings now. The answers start again from the number as it is.
      setAnswers(
        phoneSetupNextStart(
          {
            ...answers,
            ...phoneSetupAnswersFromNow({
              routing: number.routing,
              settings: status.settings,
              teammate: status.teammate,
            }),
          },
          ctx,
          { firstName, cell: myCell },
        ),
      );
      setView('intro');
    } else if (number.status === 'active') {
      setView('done');
      void saving.clear();
      router.replace(`/onboarding/${workspaceId}/phone?done=1`);
    } else if (number.status === 'failed' && mode === 'next') {
      setView('questions');
    } else if (number.status === 'failed') {
      saving.resume();
      setLost({ kind: 'failed', display: number.display, why: number.lastError });
      setAnswers((now) => ({ ...now, number: null }));
      setReturnTo('review');
      setScreen('number');
      setView('questions');
    }
  }, [view, number?.status]);
  // Opened on a number this draft already bought: the draft is spent.
  useEffect(() => {
    if (first.bought) void saving.clear();
  }, []);

  const i = screen === 'review' ? questions.length : Math.max(0, questions.indexOf(screen));

  function next() {
    if (screen === 'review') return;
    const found = phoneSetupProblems(screen, answers, ctx);
    if (found.length) {
      setProblems(Object.fromEntries(found.map((p) => [p.path, p.message])));
      return;
    }
    // A number that stays with them is moved, not bought: those screens are on Settings → Texting & calls.
    if (screen === 'have' && answers.have !== 'new') {
      setBusy(true);
      void saving.flush().finally(() => {
        router.push(`${settings}?bring=${answers.have === 'keep' ? 'carrier' : 'choose'}`);
      });
      return;
    }
    if (screen === 'number') setLost(null);
    const after = questions[i + 1];
    // The next steps have no Check it over: the last question, or a Change from Try it now, saves.
    if (mode === 'next' && (returnTo || !after)) {
      setReturnTo(null);
      void finish();
      return;
    }
    if (returnTo || !after) {
      setReturnTo(null);
      // A changed answer can open a question that wasn't asked before (wanting to text asks about the EIN): that
      // one comes first, then back to where they were.
      const at = returnTo && returnTo !== 'review' ? questions.indexOf(returnTo) : -1;
      const before = at < 0 ? questions : questions.slice(0, at);
      const wrong = before.find((q) => phoneSetupProblems(q, answers, ctx).length > 0);
      go(wrong ?? (at < 0 ? 'review' : questions[at]!));
      return;
    }
    go(after);
  }

  const back = () => {
    setReturnTo(null);
    const before = screen === 'review' ? questions[questions.length - 1] : questions[i - 1];
    if (before) go(before);
  };

  async function finish() {
    const wrong = phoneSetupFirstProblem(answers, ctx);
    const body = wrong ? null : phoneSetupSaveBody(answers, ctx, usable?.id ?? null);
    if (wrong || !body) {
      if (wrong) {
        go(wrong);
        setProblems(
          Object.fromEntries(
            phoneSetupProblems(wrong, answers, ctx).map((p) => [p.path, p.message]),
          ),
        );
      }
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const picked = answers.number;
      if (mode === 'new' && picked) {
        const free = await numberStillFree({
          workspaceId,
          e164: picked.e164,
          numberType: picked.numberType,
        });
        if (free === false) {
          setLost({ kind: 'gone', display: picked.display, why: null });
          setAnswers((now) => ({ ...now, number: null }));
          setReturnTo('review');
          go('number');
          return;
        }
      }
      await saving.flush();
      unwrap(
        await apiBrowser().POST('/v1/commands/phone_setup.save', {
          body: { workspaceId, ...body },
        }),
      );
      if (mode === 'new') {
        setView('getting');
        router.refresh();
        return;
      }
      await saving.clear();
      if (mode === 'next') {
        // A little before now, so a call already ringing as they press Save still counts.
        setTryFrom(Date.now() - 15_000);
        setView('try');
        top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        router.refresh();
        return;
      }
      toast.success('Saved. Your number is set up the way you said.');
      router.push(settings);
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    setLeaving(true);
    if (view === 'questions') await saving.flush();
    router.push(settings);
    router.refresh();
  }

  async function startOver() {
    await saving.clear();
    saving.resume();
    const fresh = phoneSetupStart(ctx, near);
    const now: PhoneSetupAnswers = usable
      ? {
          ...fresh,
          ...phoneSetupAnswersFromNow({
            routing: usable.routing,
            settings: status.settings,
            teammate: status.teammate,
          }),
        }
      : fresh;
    setAnswers(mode === 'next' ? phoneSetupNextStart(now, ctx, { firstName, cell: myCell }) : now);
    setLost(null);
    setStartingOver(false);
    setReturnTo(null);
    go(phoneSetupQuestions(fresh, ctx)[0]!);
  }

  const page = (children: ReactNode, leaveLabel?: string) => (
    <GuidedPage
      business={{ name: businessName, home: `/app/w/${workspaceId}` }}
      email={email}
      settingUp={W.settingUp(businessName)}
      saved={view === 'questions' ? saving.state : 'idle'}
      onLeave={() => void leave()}
      leaving={leaving}
      {...(leaveLabel ? { leaveLabel } : {})}
    >
      <div ref={top} className="w-full scroll-mt-20">
        {children}
      </div>
    </GuidedPage>
  );

  if (view === 'getting')
    return page(
      <Card
        className="mx-auto flex w-full max-w-[640px] flex-col items-center gap-3 rounded-dialog p-10 text-center"
        data-testid="phone-setup-getting"
        role="status"
      >
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
        <h1 className="text-[22px] font-semibold tracking-[-0.015em]">
          {W.getting.title(number?.display ?? answers.number?.display ?? 'your number')}
        </h1>
        <p className="text-text-2">{W.getting.hint}</p>
      </Card>,
    );

  if (mode === 'next' && number?.status === 'failed')
    return page(
      <Card
        className="mx-auto flex w-full max-w-[640px] flex-col gap-4 rounded-dialog p-6 sm:p-9"
        data-testid="phone-next-failed"
      >
        <h1 className="text-[22px] font-semibold tracking-[-0.015em]">
          {W.number.failedTitle(number.display)}
        </h1>
        <p className="text-text-2">{W.next.failed(number.lastError)}</p>
        <div>
          <ButtonLink href={settings} variant="primary" size="lg">
            {W.next.toSettings}
          </ButtonLink>
        </div>
      </Card>,
      G.close,
    );

  if (mode === 'next' && view === 'intro' && usable)
    return page(
      <NextIntro
        status={status}
        number={usable}
        leaving={leaving}
        onLater={() => void leave()}
        onStart={() => {
          setView('questions');
          go(questions[0]!);
        }}
      />,
    );

  if (mode === 'next' && view === 'try' && usable && tryFrom !== null) {
    const shown = phoneSetupLines(answers, ctx);
    return page(
      <TryScreen
        workspaceId={workspaceId}
        status={status}
        number={usable}
        from={tryFrom}
        lines={shown}
        forwarding={
          answers.morePhones
            ? answers.phones
                .map((p) => ({
                  e164: normalizePhone(p.number),
                  label: p.label,
                  enabled: p.enabled,
                }))
                .filter((p): p is { e164: string; label: string; enabled: boolean } => !!p.e164)
            : []
        }
        settings={settings}
        onChange={(q) => {
          setReturnTo('review');
          setView('questions');
          go(q);
        }}
      />,
      G.close,
    );
  }

  if (view === 'done' && usable)
    return page(
      <DoneScreen
        workspaceId={workspaceId}
        status={status}
        number={usable}
        settings={settings}
        bought
      />,
      G.close,
    );

  const lines = phoneSetupLines(answers, ctx);
  const steps: GuidedStep[] = [
    ...lines.map((l, at) => ({
      key: l.question,
      label: l.label,
      value: l.value,
      state: at < i ? ('done' as const) : at === i ? ('now' as const) : ('todo' as const),
    })),
    // The next steps end with a test call.
    ...(mode === 'next'
      ? [{ key: 'try', label: W.next.tryStep, value: null, state: 'todo' as const }]
      : []),
  ];
  const when = draft.savedAt ? guidedSetupSavedWhen(draft.savedAt, new Date()) : null;
  const banner = (
    <>
      {welcome && when ? (
        startingOver ? (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-menu bg-card-2 px-3.5 py-3 text-[13.5px]"
            role="alertdialog"
            aria-label={G.startOver}
          >
            <span>{G.startOverConfirm}</span>
            <span className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setStartingOver(false)}>
                Keep my answers
              </Button>
              <Button
                size="sm"
                onClick={() => void startOver()}
                data-testid="guided-start-over-yes"
              >
                {G.startOver}
              </Button>
            </span>
          </div>
        ) : (
          <WelcomeBack
            line={`${G.welcomeBack(firstName, when)}${i > 0 && screen !== 'review' ? ` ${G.stoppedAt(i + 1)}` : ''}`}
            onStartOver={() => setStartingOver(true)}
          />
        )
      ) : null}
      {lost && screen === 'number' ? (
        <Callout
          tone="warning"
          icon={CircleAlert}
          data-testid={lost.kind === 'gone' ? 'number-gone' : 'number-failed'}
        >
          <div className="font-semibold">
            {lost.kind === 'gone'
              ? W.number.goneTitle(lost.display)
              : W.number.failedTitle(lost.display)}
          </div>
          <div>{lost.kind === 'gone' ? W.number.gone : W.number.failed(lost.why)}</div>
        </Callout>
      ) : null}
    </>
  );
  const position =
    mode === 'next' && usable
      ? W.next.kickerStep(i + 1, usable.display)
      : `${G.question(i + 1, questions.length)} · ${W.stop}`;
  const last = returnTo === 'review' || (!returnTo && i === questions.length - 1);
  const footer = (nextLabel?: string) => (
    <GuidedFooter
      onBack={i > 0 ? back : mode === 'next' ? () => setView('intro') : undefined}
      onNext={next}
      busy={busy}
      error={error}
      testId="phone-setup"
      nextLabel={
        nextLabel ?? (last ? (mode === 'next' ? W.next.saveAndTry : G.checkItOver) : G.next)
      }
    />
  );
  const editor = { answers, set, problems, ctx };

  if (screen === 'review') {
    const kind = phoneSetupNumberType(answers);
    const N = W.review.next;
    const happens: (readonly string[])[] = [
      ...(mode === 'new' ? [N.mine] : []),
      ...(ctx.textingSettled
        ? []
        : answers.texting
          ? [N.approval, kind === 'local' ? N.carriersLocal : N.carriersTollFree, N.on]
          : [N.callsOnly]),
    ];
    return page(
      <GuidedCard
        screen="review"
        testId="phone-setup"
        kicker={`${G.checkKicker} · ${W.stop}`}
        title={W.review.title}
        hint={`${mode === 'new' ? W.review.hintNew : W.review.hintAgain} ${G.answersKept}`}
        banner={banner}
        aside={
          happens.length ? (
            <>
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-text-3">
                {W.review.nextTitle}
              </div>
              <ol className="flex flex-col gap-3">
                {happens.map(([title, text], at) => (
                  <li key={title} className="flex items-start gap-2.5">
                    <span
                      aria-hidden
                      className="mt-px inline-flex h-5 w-5 flex-none items-center justify-center rounded-full border border-border-strong text-[11px] font-semibold text-text-2"
                    >
                      {at + 1}
                    </span>
                    <span className="flex flex-col">
                      <span className="text-[13px] font-medium">{title}</span>
                      <span className="text-[13px] text-text-2">{text}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </>
          ) : undefined
        }
        footer={
          <GuidedFooter
            onBack={back}
            onNext={() => void finish()}
            busy={busy}
            error={error}
            nextIcon={false}
            nextLabel={mode === 'new' ? W.review.finishNew : W.review.finishAgain}
            testId="phone-setup"
          />
        }
      >
        <div className="overflow-hidden rounded-menu border border-border">
          {lines
            .filter((l) => l.question !== 'have' && l.question !== 'ein')
            .map((l) => (
              <div
                key={l.question}
                className="flex items-start justify-between gap-4 border-b border-border px-4 py-3 last:border-b-0"
                data-testid={`review-${l.question}`}
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <div className="text-xs font-medium uppercase tracking-[0.04em] text-text-3">
                    {l.label}
                  </div>
                  <div
                    className={
                      l.question === 'number'
                        ? 'font-mono text-[17px] font-medium'
                        : 'font-semibold'
                    }
                  >
                    {l.value}
                  </div>
                  {l.sub ? <div className="text-[13px] text-text-2">{l.sub}</div> : null}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setReturnTo('review');
                    go(l.question);
                  }}
                  data-testid={`review-change-${l.question}`}
                >
                  {G.change}
                </Button>
              </div>
            ))}
        </div>
        {mode === 'new' ? (
          <GuidedNote>
            <div className="mb-1.5 font-medium text-text">{W.review.setTitle}</div>
            <ul className="flex flex-col gap-1">
              {W.review.set
                .filter((_, at) => answers.texting || at === 0)
                .map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <Check
                      className="mt-0.5 h-3.5 w-3.5 flex-none text-success"
                      strokeWidth={2.5}
                    />
                    {line}
                  </li>
                ))}
            </ul>
          </GuidedNote>
        ) : null}
      </GuidedCard>,
    );
  }

  const card = (
    q: PhoneSetupQuestion,
    title: string,
    hint: string,
    children: ReactNode,
    opts: { nextLabel?: string; kicker?: string } = {},
  ) =>
    page(
      <GuidedCard
        screen={q}
        testId="phone-setup"
        kicker={opts.kicker ?? position}
        title={title}
        hint={hint}
        banner={banner}
        steps={steps}
        stepsTitle={mode === 'next' ? W.next.asideTitle : W.soFar}
        footer={footer(opts.nextLabel)}
      >
        {children}
      </GuidedCard>,
    );

  switch (screen) {
    case 'have':
      return card(
        'have',
        W.have.title,
        W.have.hint,
        <>
          <Choices label={W.have.title}>
            {(['new', 'keep', 'twilio'] as const).map((k) => (
              <ChoiceTile
                key={k}
                selected={answers.have === k}
                onSelect={() => set({ have: k })}
                title={W.have[k].title}
                hint={W.have[k].hint}
                testId={`have-${k}`}
              />
            ))}
          </Choices>
          {problems['have'] ? <Problem>{problems['have']}</Problem> : null}
          <GuidedNote>{W.have.note}</GuidedNote>
        </>,
        answers.have && answers.have !== 'new' ? { nextLabel: W.have.moveNext } : {},
      );
    case 'texting':
      return card(
        'texting',
        W.texting.title,
        W.texting.hint,
        <>
          <Choices label={W.texting.title}>
            <ChoiceTile
              selected={answers.texting === true}
              onSelect={() => set({ texting: true })}
              title={W.texting.yes.title}
              hint={mode === 'new' ? W.texting.yes.hint : W.texting.yes.hintAgain}
              best={W.best}
              testId="texting-yes"
            />
            <ChoiceTile
              selected={answers.texting === false}
              onSelect={() => set({ texting: false })}
              title={W.texting.no.title}
              hint={W.texting.no.hint}
              testId="texting-no"
            />
          </Choices>
          {problems['texting'] ? <Problem>{problems['texting']}</Problem> : null}
          <GuidedNote>
            <div className="mb-1.5 font-medium text-text">{W.texting.takesTitle}</div>
            <ul className="flex list-disc flex-col gap-1 pl-4">
              {W.texting.takes.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </GuidedNote>
        </>,
      );
    case 'ein':
      return card(
        'ein',
        W.ein.title,
        W.ein.hint,
        <>
          <Choices label={W.ein.title}>
            <ChoiceTile
              selected={answers.ein === true}
              onSelect={() => set({ ein: true })}
              title={W.ein.yes.title}
              hint={W.ein.yes.hint}
              testId="ein-yes"
            />
            <ChoiceTile
              selected={answers.ein === false}
              onSelect={() => set({ ein: false })}
              title={W.ein.no.title}
              hint={W.ein.no.hint}
              testId="ein-no"
            />
          </Choices>
          {problems['ein'] ? <Problem>{problems['ein']}</Problem> : null}
          <GuidedNote>
            {W.ein.note} {W.ein.unsure}
          </GuidedNote>
        </>,
      );
    case 'number': {
      const kind = phoneSetupNumberType(answers);
      const place = [answers.search.city, answers.search.state].filter(Boolean).join(', ');
      return card(
        'number',
        lost ? W.number.titleAgain : W.number.title,
        `${
          kind === 'toll_free'
            ? W.number.hintTollFree
            : answers.search.city && answers.search.state
              ? W.number.hintNear(place)
              : W.number.hintLocal
        }${lost ? ` ${W.number.goneHint}` : ''}`,
        <>
          <NumberPicker
            workspaceId={workspaceId}
            answers={answers}
            set={set}
            // Only with an EIN can a local number be approved to text, so without one it stays toll-free.
            canSwitchKind={!(answers.texting === true && answers.ein === false)}
          />
          {problems['number'] ? <Problem>{problems['number']}</Problem> : null}
          <GuidedNote>{W.number.notYet}</GuidedNote>
        </>,
        lost && first.kept
          ? { kicker: `Welcome back · ${G.question(i + 1, questions.length)}` }
          : {},
      );
    }
    case 'ring':
      return card('ring', W.ring.title, W.ring.hint, <RingEditor {...editor} />);
    case 'missed':
      return card('missed', W.missed.title, W.missed.hint, <MissedEditor {...editor} />);
    case 'quiet':
      return card(
        'quiet',
        W.quiet.title,
        W.quiet.hint,
        <QuietEditor {...editor} timezone={status.timezone} />,
      );
  }
}

const Problem = ({ children }: { children: ReactNode }) => (
  <p className="text-[13.5px] font-medium text-danger-text" role="alert">
    {children}
  </p>
);

/** The number is theirs: what to try now, and texting approval next for those who want to text. */
function DoneScreen({
  workspaceId,
  status,
  number,
  settings,
  bought,
}: {
  workspaceId: string;
  status: PhoneSetupStatus;
  number: NonNullable<PhoneSetupStatus['number']>;
  settings: string;
  bought: boolean;
}) {
  const local = number.numberType === 'local';
  const texts = status.settings.texting !== 'not_now';
  const ring = phoneRingSummary(
    number.routing.forwarding.map((f) => ({
      label: f.label,
      number: formatPhone(f.e164),
      enabled: f.enabled,
    })),
    number.routing.forwardedCallerId,
    { team: teamOfNumber(status.team, number.memberUserIds), me: null },
  );
  const missedNow = phoneMissedNow({
    routing: number.routing,
    settings: status.settings,
    teammate: status.teammate,
  });
  const missed = phoneMissedSummary(
    { then: missedNow.then, mode: missedNow.mode, ringSeconds: number.routing.ringSeconds },
    status.teammate,
  );
  return (
    <Card
      className="mx-auto flex w-full max-w-[720px] flex-col gap-6 rounded-dialog p-6 sm:p-9"
      data-testid="phone-setup-done"
    >
      <div className="flex flex-col gap-2">
        <div className="text-xs font-medium uppercase tracking-[0.04em] text-text-3">
          {W.done.kicker}
        </div>
        <h1
          className="font-mono text-[30px] font-medium leading-tight tracking-[-0.01em]"
          data-testid="phone-setup-done-number"
        >
          {number.display}
        </h1>
        <p className="text-[15px] text-text-2">{bought ? W.done.mine : W.done.saved}</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <Badge variant="ok">
            <Phone className="h-3.5 w-3.5" strokeWidth={1.75} />
            {W.done.calls}
          </Badge>
          {status.messagingReady ? null : texts ? (
            <Badge variant="pending">
              <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
              {W.done.textingNeeds}
            </Badge>
          ) : (
            <Badge variant="gray">{W.done.textingOff}</Badge>
          )}
        </div>
      </div>
      <GuidedNote>
        <div className="mb-1 flex items-center gap-2 font-medium text-text">
          <PhoneCall className="h-4 w-4" strokeWidth={1.75} />
          {W.done.tryTitle}
        </div>
        <p>{W.done.tryCall(number.display, ring.value)}</p>
        <p>Let it ring out: {missed.value.charAt(0).toLowerCase() + missed.value.slice(1)}.</p>
      </GuidedNote>
      {texts && !status.messagingReady ? (
        <div className="flex flex-col gap-3 rounded-menu border border-border p-4 sm:p-5">
          <div className="text-xs font-medium uppercase tracking-[0.04em] text-text-3">
            {W.done.nextTitle}
          </div>
          <h2 className="text-lg font-semibold tracking-tight">{W.done.approveTitle}</h2>
          <p className="text-text-2">{W.done.approve}</p>
          <ul className="flex list-disc flex-col gap-1 pl-4 text-[13.5px] text-text-2">
            <li>{W.done.approveTime(local)}</li>
            {local ? <li>{W.done.approveFee}</li> : null}
            {local ? <li>{W.done.approveHandy}</li> : null}
          </ul>
          <div className="mt-1 flex flex-wrap gap-2">
            <ButtonLink
              href={`/onboarding/${workspaceId}/texting`}
              variant="primary"
              size="lg"
              data-testid="phone-setup-approval"
            >
              {W.done.start}
            </ButtonLink>
            <ButtonLink
              href={`/app/w/${workspaceId}`}
              variant="ghost"
              size="lg"
              data-testid="phone-setup-later"
            >
              {W.done.later}
            </ButtonLink>
          </div>
        </div>
      ) : (
        <div>
          <ButtonLink
            href={settings}
            variant="primary"
            size="lg"
            data-testid="phone-setup-to-settings"
          >
            {W.done.toSettings}
          </ButtonLink>
        </div>
      )}
    </Card>
  );
}

/** The next steps' first screen: the number is theirs, what rings now, and the three steps ahead. */
function NextIntro({
  status,
  number,
  leaving,
  onLater,
  onStart,
}: {
  status: PhoneSetupStatus;
  number: NonNullable<PhoneSetupStatus['number']>;
  leaving: boolean;
  onLater: () => void;
  onStart: () => void;
}) {
  const now = {
    number,
    settings: status.settings,
    teammate: status.teammate,
    team: teamOfNumber(status.team, number.memberUserIds),
  };
  const only = phoneRingsOnlyComputer(now);
  const then = phoneMissedNow({ ...now, routing: number.routing }).then;
  const steps: readonly (readonly [string, string])[] = [
    [W.next.ringStep, W.next.ringStepHint],
    [W.next.missedStep, W.next.missedStepHint(status.teammate?.name ?? null)],
    [W.next.tryStep, W.next.tryStepHint],
  ];
  return (
    <Card
      className="mx-auto flex w-full max-w-[720px] flex-col gap-6 rounded-dialog p-6 sm:p-9"
      data-testid="phone-next-intro"
    >
      <div className="flex items-start gap-4">
        <span className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-full bg-success-soft text-success-text">
          <Check className="h-5 w-5" strokeWidth={2.5} />
        </span>
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="text-xs font-medium uppercase tracking-[0.04em] text-text-3">
            {W.next.kicker}
          </div>
          <h1 className="font-mono text-[30px] font-medium leading-tight tracking-[-0.01em]">
            {number.display}
          </h1>
          <p className="text-[15px] text-text-2">{W.next.mine}</p>
        </div>
      </div>
      {only ? (
        <Callout tone="warning" icon={TriangleAlert} data-testid="phone-next-only-computer">
          <span>
            <span className="font-semibold">{W.next.onlyComputer}</span>{' '}
            {W.next.onlyComputerThen(then)}
          </span>
        </Callout>
      ) : null}
      <div className="flex flex-col gap-2.5">
        <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-text-3">
          {W.next.stepsTitle}
        </div>
        <ol className="flex flex-col gap-2">
          {steps.map(([title, hint], at) => (
            <li
              key={title}
              className="flex items-start gap-3 rounded-menu border border-border bg-card p-3.5"
            >
              <span
                aria-hidden
                className="mt-px inline-flex h-6 w-6 flex-none items-center justify-center rounded-full border-[1.5px] border-accent text-[12px] font-semibold text-accent-text"
              >
                {at + 1}
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-semibold">{title}</span>
                <span className="text-[13.5px] leading-snug text-text-2">{hint}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
        <span className="text-[13px] text-text-3">{W.next.time}</span>
        <span className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            size="lg"
            onClick={onLater}
            disabled={leaving}
            data-testid="phone-next-later"
          >
            {W.next.later}
          </Button>
          <Button size="lg" onClick={onStart} data-testid="phone-next-start">
            {W.next.start}
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </Button>
        </span>
      </div>
    </Card>
  );
}

/** How often Try it now looks for the test call, and for how long. */
const TRY_EVERY_MS = 3_000;
const TRY_FOR_MS = 15 * 60_000;

/**
 * Try it now: the answers are saved, so call the number from another phone. The page looks for that call in the call
 * log and says what happened to it: answered and where, or why it reached nobody.
 */
function TryScreen({
  workspaceId,
  status,
  number,
  from,
  lines,
  forwarding,
  settings,
  onChange,
}: {
  workspaceId: string;
  status: PhoneSetupStatus;
  number: NonNullable<PhoneSetupStatus['number']>;
  /** When the test may have started: calls before it aren't the test. */
  from: number;
  /** What rings and what happens when nobody picks up, as just saved. */
  lines: ReturnType<typeof phoneSetupLines>;
  /** The phones that ring, as just saved. */
  forwarding: readonly { e164: string; label: string; enabled: boolean }[];
  settings: string;
  onChange: (q: PhoneSetupQuestion) => void;
}) {
  type Call = {
    status: string;
    counterpart: string;
    direction: string;
    occurredAt: string;
    answeredVia: 'browser' | 'forwarding' | 'bridge' | 'ai' | null;
    isVoicemail: boolean;
    answeredBy: { fullName: string } | null;
  };
  const [call, setCall] = useState<Call | null>(null);
  useEffect(() => {
    let cancelled = false;
    const until = Date.now() + TRY_FOR_MS;
    const look = async () => {
      try {
        const got = unwrap(
          await apiBrowser().POST('/v1/queries/call.log', {
            body: { workspaceId, filter: 'all', limit: 10 },
          }),
        );
        if (cancelled) return;
        const test = (got.items as Call[]).find(
          (c) => c.direction === 'inbound' && Date.parse(c.occurredAt) >= from,
        );
        if (test) setCall(test);
      } catch {
        // Looked again on the next tick.
      }
    };
    void look();
    const timer = setInterval(() => {
      if (Date.now() > until) clearInterval(timer);
      else void look();
    }, TRY_EVERY_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [workspaceId, from]);

  const phones = forwarding.filter((f) => f.enabled).map((f) => f.label.trim() || 'a phone');
  const at = call
    ? new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: status.timezone,
      }).format(new Date(call.occurredAt))
    : '';
  const result = call
    ? phoneTryResult(
        {
          status: call.status,
          counterpart: call.counterpart,
          answeredVia: call.answeredVia,
          isVoicemail: call.isVoicemail,
          answeredByName: call.answeredBy?.fullName ?? null,
        },
        { forwarding, teammateName: status.teammate?.name ?? null },
        at,
      )
    : null;
  const rows = lines.filter((l) => l.question === 'ring' || l.question === 'missed');
  return (
    <Card
      className="mx-auto flex w-full max-w-[720px] flex-col gap-5 rounded-dialog p-6 sm:p-9"
      data-testid="phone-next-try"
    >
      <div className="flex flex-col gap-1.5">
        <div className="text-xs font-medium uppercase tracking-[0.04em] text-text-3">
          {W.next.tryKicker}
        </div>
        <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.015em]">
          {W.next.tryTitle}
        </h1>
        <p className="text-[15px] text-text-2">{W.next.tryCall(number.display, phones)}</p>
      </div>

      <div aria-live="polite" data-testid="phone-next-try-result">
        {!result || result.tone === 'waiting' ? (
          <div className="flex items-start gap-3 rounded-menu border border-border bg-card-2 px-4 py-3.5 text-[14px] text-text-2">
            <span
              aria-hidden
              className="mt-0.5 h-[18px] w-[18px] flex-none animate-spin rounded-full border-2 border-accent-soft border-t-accent"
            />
            <span className="flex flex-col gap-0.5">
              <span className={result ? 'font-semibold text-text' : undefined}>
                {result?.title ?? W.next.waiting}
              </span>
              {result?.text ? <span>{result.text}</span> : null}
            </span>
          </div>
        ) : result.tone === 'ok' ? (
          <div
            className="flex items-start gap-3 rounded-menu bg-success-soft px-4 py-3.5 text-[14px] text-success-text"
            data-testid="phone-next-try-works"
          >
            <span className="inline-flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-success text-white">
              <Check className="h-3.5 w-3.5" strokeWidth={3} />
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">{result.title}</span>
              {result.text ? <span>{result.text}</span> : null}
            </span>
          </div>
        ) : (
          <Callout
            tone="warning"
            icon={TriangleAlert}
            data-testid="phone-next-try-missed"
            action={
              <Button size="sm" variant="secondary" onClick={() => onChange('ring')}>
                {W.next.changeRing}
              </Button>
            }
          >
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">{result.title}</span>
              {result.text ? <span>{result.text}</span> : null}
            </span>
          </Callout>
        )}
      </div>

      <div className="overflow-hidden rounded-menu bg-card-2">
        {rows.map((l) => (
          <div
            key={l.question}
            className="flex items-start justify-between gap-4 border-b border-border px-4 py-3 last:border-b-0"
            data-testid={`try-${l.question}`}
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="text-[12.5px] font-semibold text-text-3">{l.label}</div>
              <div className="font-semibold">{l.value}</div>
              {l.sub ? <div className="text-[13px] text-text-2">{l.sub}</div> : null}
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onChange(l.question)}
              data-testid={`try-change-${l.question}`}
            >
              {G.change}
            </Button>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
        <ButtonLink href={settings} variant="ghost" data-testid="phone-next-to-settings">
          {W.next.toSettings}
        </ButtonLink>
        <ButtonLink
          href={`/app/w/${workspaceId}`}
          variant="primary"
          size="lg"
          data-testid="phone-next-done"
        >
          {W.next.done}
        </ButtonLink>
      </div>
    </Card>
  );
}
