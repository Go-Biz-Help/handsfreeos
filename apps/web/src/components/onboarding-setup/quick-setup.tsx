'use client';
/**
 * The onboarding setup on the web (HANDSFREEOS_ONBOARDING_QUICK_SETUP_IMPLEMENTATION_PLAN.md §6–§7): one question per
 * screen, in stops, with the summary of the setup so far beside them. It replaces Create business, the quick
 * questions and the setup wizard's steps; Getting started's Home card points here until it's finished.
 *
 * - Each Next keeps the answers (`onboarding_setup.save`) and saves what can't wait, so someone can stop and carry on
 *   later, here or on the phone. The address follows the screen (`?at=`), so a page loaded again opens where they
 *   were, and the stops that bring their own part (the number, the customers) get it from the server.
 * - What Ava reads fills in the screens not finished yet, as it arrives (live, or by asking again while it reads),
 *   unless the person already changed that answer (`mergeOnboardingSetupAnswers`).
 * - The logo and colour are kept as they change, by their own commands (look-editor.tsx); the logo was looked for on
 *   the website when the first screen saved it.
 * - The booking page is made as its screen opens: by then it's ready, not a question.
 * - "Stay in the loop" saves the rest (`onboarding_setup.finish`); a business that has a teammate sees what will
 *   change first. Then the test chat, and what already works.
 * - Someone from the business's agency (`state.forClient`, §9) hands it to the owner in place of "Stay in the
 *   loop", leaving them the booking page and payments. The owner then opens on what the agency set up, to check:
 *   "Change something" walks the whole setup, and "Finish my part" only their own screens (`?part=owner`).
 * - What a screen shows and what it still needs come from core, as on the phone.
 */
import {
  AI_SCREEN_OF,
  AI_SETUP_WORDS,
  aiSetupBusinessDraftOf,
  aiSetupFlowFactsOf,
  aiSetupTestQuestions,
  chosenAiSetupTemplate,
  cleanOnboardingSetupAnswers,
  mergeOnboardingSetupAnswers,
  ONBOARDING_SETUP_HAND_OVER_WORDS as HW,
  ONBOARDING_SETUP_WORDS as W,
  onboardingSetupBusinessDraftOf,
  onboardingSetupBusinessOf,
  onboardingSetupDraftLine,
  onboardingSetupHint,
  onboardingSetupNextScreen,
  onboardingSetupOwnerNext,
  onboardingSetupOwnerPart,
  onboardingSetupOwnerPrevious,
  onboardingSetupOwnerProgress,
  onboardingSetupOwnerScreens,
  onboardingSetupPreviousScreen,
  onboardingSetupProblemsOf,
  onboardingSetupProgress,
  onboardingSetupScreenProblemsOf,
  onboardingSetupStateOf,
  onboardingSetupStopName,
  onboardingSetupSummary,
  onboardingSetupTitle,
  onboardingSetupTouchedAfterSave,
  onboardingSetupUnsavedOf,
  onboardingSetupUnsavedRestored,
  planOnboardingBooking,
  planOnboardingSetup,
  SETUP_KIND_LABELS,
  setupKindOf,
  withAiName,
  type AiSetupAnswers,
  type AiSetupProblems,
  type OnboardingSetupAnswers,
  type OnboardingSetupBusinessDraft,
  type OnboardingSetupScreen,
} from '@hfos/core';
import { ArrowLeft, ArrowRight, Check, RotateCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AiSetupScreen } from '@/components/ai-setup/screens';
import {
  EmailOwnScreen,
  EmailRecordsScreen,
  EmailSenderScreen,
} from '@/components/email-setup/screens';
import { TryAva } from '@/components/ai-setup/try-ava';
import { LookEditor } from '@/components/look/look-editor';
import { StepLive } from '@/components/onboarding/step-live';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { aiSetupActions } from '@/lib/ai-setup/actions';
import { ApiError, errorMessage } from '@/lib/api/client';
import { onboardingSetupActions } from '@/lib/onboarding-setup/actions';
import {
  onboardingSetupHref,
  type OnboardingSetupData,
  type OnboardingSetupFinished,
  type OnboardingSetupGot,
} from '@/lib/onboarding-setup/data';
import { useLiveVersion } from '@/lib/realtime/live-provider';
import { usePublicOrigin } from '@/lib/use-origin';
import { useStepTop } from '@/lib/use-step-top';
import { BusinessScreen } from './business';
import { SetupCard } from './frame';
import {
  AboutScreen,
  aiProblemsOf,
  BookingScreen,
  CheckScreen,
  PageScreen,
  CustomersScreen,
  DoneScreen,
  GoalScreen,
  HandOverScreen,
  HoursScreen,
  Loading,
  NumberScreen,
  PaidScreen,
  type BookingMade,
  type OwnScreenProps,
} from './screens';

type Answers = OnboardingSetupAnswers;
type OwnField = Exclude<keyof Answers, 'ai'>;
type AiField = keyof AiSetupAnswers;

/** What changes the screens: Ava reading the website, the teammate, payments, the booking page, customers coming in. */
const LIVE = [
  'knowledge_source',
  'knowledge_scan',
  'knowledge_suggestion',
  'ai_teammate',
  'payment_connection',
  'booking_site',
  'calendar',
  'import',
  'migration',
  'workspace',
  // "Your business email": the domain's records being made and found, its addresses, a mailbox connected.
  'email_domain',
  'email_address',
  'mailbox_connection',
];
/** While Ava reads or the scan runs, the screens also ask again this often, in case live updates are down. */
const POLL_MS = 4_000;
const NOTHING_MADE: BookingMade = { making: false, changes: [], notes: [], error: null };

/** A refusal's messages by path into the answers. */
const apiProblems = (e: unknown): AiSetupProblems =>
  e instanceof ApiError ? onboardingSetupProblemsOf(e.details) : {};

export function OnboardingQuickSetup({
  data,
  payments,
}: {
  data: OnboardingSetupData;
  /** `?payments=` from Stripe's or Square's sign-in, coming back to "Get paid". */
  payments: string | null;
}) {
  const router = useRouter();
  const ws = data.workspaceId;
  const home = `/app/w/${ws}`;
  const actions = useMemo(() => onboardingSetupActions(ws), [ws]);
  /** The AI quick setup's own calls: what the scan found, and the test chat's. */
  const ai = useMemo(() => aiSetupActions(ws), [ws]);
  const [got, setGot] = useState<OnboardingSetupGot>(data.got);
  const [findings, setFindings] = useState(data.findings);
  const state = useMemo(() => onboardingSetupStateOf(got.state), [got.state]);
  const [answers, setAnswers] = useState<Answers>(data.got.answers);
  const [screen, setScreen] = useState<OnboardingSetupScreen>(data.at);
  const [business, setBusinessDraft] = useState<OnboardingSetupBusinessDraft>(() =>
    onboardingSetupBusinessDraftOf(data.got.state),
  );
  const [invites, setInvites] = useState<string[]>(['']);
  const [problems, setProblems] = useState<AiSetupProblems>({});
  const [error, setError] = useState<string | null>(null);
  /** The last save was refused because the sign-in ran out: "Sign in again", with what's on screen kept. */
  const [signedOut, setSignedOut] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [finished, setFinished] = useState<OnboardingSetupFinished | null>(null);
  const [booking, setBooking] = useState<BookingMade>(NOTHING_MADE);
  const [carrying, setCarrying] = useState(data.resumed);
  /** The owner opened what their agency set up: what it did comes first, to check. */
  const [checking, setChecking] = useState(data.checking);
  /** "Finish my part": the owner's own screens, as they stood when it started; null on the whole setup. */
  const [walk, setWalk] = useState<readonly OnboardingSetupScreen[] | null>(() =>
    data.ownerPart
      ? onboardingSetupOwnerScreens(
          data.got.answers,
          onboardingSetupStateOf(data.got.state),
          data.at,
        )
      : null,
  );
  /** "Start from", changed on the first screen since it was last saved: saved answers, or null for our picks. */
  const [startPick, setStartPick] = useState<string | null | undefined>(undefined);
  // Each screen opens at the top of the page: the next question, Back, Check it over, and the check of what an agency
  // set up.
  useStepTop(checking ? 'check' : confirming ? 'confirm' : screen);
  /** Handing it over: the owner's email, to invite them. */
  const [ownerEmail, setOwnerEmail] = useState('');
  /** Answers changed on screen since the last save, as `goal` and `ai.services`: what arrives never overwrites them. */
  const touched = useRef(new Set<string>());
  /** The first screen changed since it was last saved. */
  const businessTouched = useRef(false);
  /** The furthest screen finished, as this person's saves left it. */
  const reached = useRef<OnboardingSetupScreen | null>(data.got.reached);
  const latest = useRef({ answers, state });
  latest.current = { answers, state };

  // Answers changed and not saved yet are kept on this computer until their screen is saved, so a sign-out part way
  // through, a reload or a closed tab doesn't lose them (`onboardingSetupUnsavedOf`).
  const keptKey = `hfos.setup-unsaved.${ws}`;
  const [keptRead, setKeptRead] = useState(false);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(keptKey);
      const kept = raw
        ? onboardingSetupUnsavedRestored(JSON.parse(raw), latest.current.answers, Date.now())
        : null;
      if (kept) {
        for (const key of kept.touched) touched.current.add(key);
        setAnswers(kept.answers);
      }
    } catch {
      // Nothing usable kept, or storage turned off: what the server has is all there is.
    }
    setKeptRead(true);
  }, [keptKey]);
  useEffect(() => {
    if (!keptRead) return;
    try {
      const unsaved = onboardingSetupUnsavedOf(answers, touched.current, Date.now());
      if (unsaved) window.localStorage.setItem(keptKey, JSON.stringify(unsaved));
      else window.localStorage.removeItem(keptKey);
    } catch {
      // Storage turned off or full: the answers are on screen all the same.
    }
    // `busy` too: a save changes what's waiting to be saved without always changing the answers.
  }, [keptRead, keptKey, answers, busy]);

  const facts = aiSetupFlowFactsOf(state);
  const pageOrigin = usePublicOrigin(data.brandedOrigin);
  /** The business's simple page, which the chat goes on when there's no website to paste it into. */
  const pageUrl =
    state.page && !state.website && pageOrigin ? `${pageOrigin}/book/${state.page.slug}` : null;
  const name = answers.ai.name.trim() || 'Ava';
  const forClient = state.forClient;
  // While nobody picked, it follows the kind of business on the first screen.
  const startFrom =
    got.templates.length && !got.state.teammate
      ? {
          templates: got.templates,
          value:
            chosenAiSetupTemplate(
              got.templates,
              startPick !== undefined ? startPick : got.templatePicked ? got.templateId : undefined,
              setupKindOf(business.industry),
            )?.id ?? null,
          onChange: (templateId: string | null) => setStartPick(templateId),
        }
      : null;

  /** Takes in what the server says now: all of it after the first screen, else what isn't answered on screen. */
  const adopt = useCallback((fresh: OnboardingSetupGot, all: boolean) => {
    setGot(fresh);
    // All of it after the first screen, except what's changed on a screen not saved yet (`touched`).
    setAnswers((local) =>
      mergeOnboardingSetupAnswers(
        local,
        fresh.answers,
        touched.current,
        all ? null : reached.current,
      ),
    );
    if (!businessTouched.current) setBusinessDraft(onboardingSetupBusinessDraftOf(fresh.state));
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [fresh, found] = await Promise.all([actions.get(), ai.findings()]);
      adopt(fresh, false);
      setFindings(found);
    } catch {
      // The next change or the next look tries again.
    }
  }, [actions, ai, adopt]);

  // The page drawn again (each screen asks for its own, and a live change elsewhere) brings new data.
  const seen = useRef(data);
  useEffect(() => {
    if (seen.current === data) return;
    seen.current = data;
    adopt(data.got, false);
    setFindings(data.findings);
  }, [data, adopt]);

  // What Ava read, and everything else the summary says, as it arrives.
  const version = useLiveVersion(LIVE, 1_000);
  useEffect(() => {
    if (version) void refresh();
  }, [version, refresh]);
  const waiting = got.state.reading || got.state.scan.state === 'running';
  useEffect(() => {
    if (!waiting || screen === 'try' || screen === 'done') return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, screen, refresh]);

  const summary = useRef<string[]>([]);
  summary.current = useMemo(() => {
    try {
      const lines = onboardingSetupSummary(state, { ...answers, ai: { ...answers.ai, name } });
      // The first screen's line follows what's typed there, before it's saved.
      return screen === 'business'
        ? [onboardingSetupDraftLine(business), ...lines.slice(1)]
        : lines;
    } catch {
      // Part way through typing something the plan can't read yet: keep the last summary.
      return summary.current;
    }
  }, [state, answers, name, screen, business]);

  const clearProblems = (path: string) =>
    setProblems((p) => {
      const left = Object.fromEntries(
        Object.entries(p).filter(([at]) => at !== path && !at.startsWith(`${path}.`)),
      );
      return Object.keys(left).length === Object.keys(p).length ? p : left;
    });

  function set<K extends OwnField>(key: K, value: Answers[K]) {
    touched.current.add(key);
    setAnswers((a) => ({ ...a, [key]: value }));
    clearProblems(key);
  }

  function setAi<K extends AiField>(key: K, value: AiSetupAnswers[K]) {
    touched.current.add(`ai.${key}`);
    setAnswers((a) => ({ ...a, ai: { ...a.ai, [key]: value } }));
    clearProblems(`ai.${key}`);
  }

  function setBusiness(next: OnboardingSetupBusinessDraft) {
    businessTouched.current = true;
    setBusinessDraft(next);
    setProblems((p) => (Object.keys(p).some((k) => k.startsWith('business.')) ? {} : p));
  }

  function go(next: OnboardingSetupScreen, ownerPart = !!walk) {
    setScreen(next);
    setChecking(false);
    setConfirming(false);
    setProblems({});
    setError(null);
    setSignedOut(false);
    // Drawn again for the screen it's now on, which brings what the number and the customers need.
    router.replace(onboardingSetupHref(ws, next, ownerPart), { scroll: false });
  }

  /** "Finish my part": the owner's own screens only, from the first. */
  function finishMyPart() {
    const screens = onboardingSetupOwnerScreens(answers, state);
    setWalk(screens);
    go(screens[0] ?? 'loop', true);
  }

  /** "Change something": the whole setup, from its first screen. */
  function changeSomething() {
    setWalk(null);
    go('business', false);
  }

  /** Back from the first of the owner's screens: checking what the agency set up again. */
  function backToChecking() {
    setWalk(null);
    setChecking(true);
    setConfirming(false);
    setProblems({});
    setError(null);
    router.replace(onboardingSetupHref(ws), { scroll: false });
  }

  /** "Your booking page is ready": made from the answers so far as the screen opens, then shown. */
  const makeBooking = useCallback(async () => {
    setBooking({ ...NOTHING_MADE, making: true });
    try {
      const saved = await actions.save({ screen: 'booking', answers: latest.current.answers });
      reached.current = saved.reached;
      touched.current = onboardingSetupTouchedAfterSave(touched.current, saved.reached);
      setBooking({ ...NOTHING_MADE, changes: saved.changes, notes: saved.notes });
      await refresh();
    } catch (e) {
      setBooking({ ...NOTHING_MADE, error: errorMessage(e) });
    }
  }, [actions, refresh]);
  const bookingTried = useRef(false);
  useEffect(() => {
    if (screen !== 'booking') {
      bookingTried.current = false;
      return;
    }
    if (bookingTried.current) return;
    bookingTried.current = true;
    const { state: now, answers: given } = latest.current;
    // Someone setting it up for the owner leaves it to them: it books the owner's time.
    if (now.forClient) return;
    if (!now.booking.on || planOnboardingBooking(now, given).changes.length) void makeBooking();
  }, [screen, makeBooking]);

  async function next() {
    if (screen === 'try' || screen === 'done') return;
    const found = onboardingSetupScreenProblemsOf(screen, answers, state, business);
    if (Object.keys(found).length) {
      setProblems(found);
      return;
    }
    setBusy(true);
    setError(null);
    setSignedOut(false);
    try {
      const clean = cleanOnboardingSetupAnswers(screen, answers, findings);
      if (screen === 'business') {
        const saved = await actions.save({
          screen,
          answers: clean,
          business: onboardingSetupBusinessOf(business),
          ...(startPick !== undefined ? { templateId: startPick } : {}),
        });
        reached.current = saved.reached;
        const [fresh, read] = await Promise.all([actions.get(), ai.findings()]);
        // Picking where they start from picks those answers again (`onboarding_setup.save`), so they're taken as
        // they are; otherwise what's changed on a screen not saved yet stays.
        touched.current =
          startPick !== undefined
            ? new Set()
            : onboardingSetupTouchedAfterSave(touched.current, saved.reached);
        businessTouched.current = false;
        setStartPick(undefined);
        // Kept as they were, and picked again for the kind of business when that changed.
        adopt(fresh, true);
        setFindings(read);
        setCarrying(false);
        go(
          onboardingSetupNextScreen('business', fresh.answers, aiSetupFlowFactsOf(fresh.state)) ??
            'goal',
        );
      } else if (screen === 'loop') {
        setAnswers(clean);
        if (state.teammate && !confirming) {
          setConfirming(true);
        } else await finish(clean);
      } else {
        const emails = invites.map((e) => e.trim()).filter(Boolean);
        const inviting = screen === 'goal' && clean.teamSize !== 'solo' && emails.length > 0;
        // Only what's sent, so a refused address's place in the list is the one on screen.
        if (inviting) setInvites(emails);
        const saved = await actions.save({
          screen,
          answers: clean,
          ...(inviting ? { invite: emails } : {}),
        });
        reached.current = saved.reached;
        // The server keeps the screens finished; an answer changed further on (then Back) stays changed.
        touched.current = onboardingSetupTouchedAfterSave(touched.current, saved.reached);
        setAnswers(clean);
        setCarrying(false);
        if (saved.notes.length) toast(saved.notes.join(' '));
        if (inviting) {
          setInvites(['']);
          void refresh();
        }
        // The page on or off decides whether Ava's chat can go on it, a few screens on; the email step's next
        // screen shows the domain it just added, and its records.
        if (screen === 'page' || screen === 'email' || screen === 'email_records') await refresh();
        const after = walk
          ? onboardingSetupOwnerNext(walk, screen)
          : onboardingSetupNextScreen(screen, clean, facts);
        if (after) go(after);
      }
    } catch (e) {
      setProblems(apiProblems(e));
      const out = e instanceof ApiError && e.code === 'unauthenticated';
      setSignedOut(out);
      setError(out ? W.signedOut : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function finish(clean: Answers) {
    let result: OnboardingSetupFinished;
    try {
      result = await actions.finish({
        answers: clean,
        baseRevision: state.teammate?.revision ?? null,
        // A chat on the simple page goes on the address the page is shown at.
        ...(state.page && pageOrigin ? { pageOrigin } : {}),
        // Handed to the owner, inviting them now or later from Members.
        ...(state.forClient ? { owner: { email: ownerEmail.trim() || null } } : {}),
      });
    } catch (e) {
      // Someone saved the teammate meanwhile: what will change is worked out again from what they saved.
      if (e instanceof ApiError && e.rule === 'revision_conflict') void refresh();
      throw e;
    }
    touched.current.clear();
    reached.current = 'loop';
    setFinished(result);
    try {
      setGot(await actions.get());
    } catch {
      // Saved all the same: the page drawn again for the test chat brings the teammate.
    }
    go('try');
  }

  /** After the test chat: turned on, or "Not yet". Either way, on to what already works. */
  async function tried(turnedOn: boolean) {
    if (turnedOn) toast.success(withAiName(AI_SETUP_WORDS.turnedOnNote, name));
    try {
      reached.current = (await actions.save({ screen: 'try', answers })).reached;
    } catch {
      // The setup is saved already; only where it opens next time waits.
    }
    void refresh();
    go('done');
  }

  function back() {
    if (confirming) {
      setConfirming(false);
      return;
    }
    if (walk) {
      const before = onboardingSetupOwnerPrevious(walk, screen);
      if (before) go(before);
      else backToChecking();
      return;
    }
    const prev = onboardingSetupPreviousScreen(screen, answers, facts);
    if (prev) go(prev);
  }

  function startOver() {
    touched.current.clear();
    reached.current = null;
    setAnswers(got.starting);
    setCarrying(false);
    go('business');
  }

  const progress = walk
    ? onboardingSetupOwnerProgress(walk, screen)
    : onboardingSetupProgress(screen, answers, facts);
  // The first of the owner's own screens goes back to checking what the agency set up.
  const canGoBack = walk
    ? walk.includes(screen)
    : !!onboardingSetupPreviousScreen(screen, answers, facts);
  const handedOver = got.handedOver;
  const teammate = got.state.teammate;
  const aiBusiness = useMemo(() => aiSetupBusinessDraftOf(state), [state]);
  const aiStep = AI_SCREEN_OF[screen];
  const changes = (() => {
    if (!confirming) return null;
    try {
      return planOnboardingSetup(state, answers).changes;
    } catch {
      return [];
    }
  })();
  const own: OwnScreenProps = { state, answers, set, setAi, problems, data, name };

  const body = (() => {
    if (checking)
      return (
        <CheckScreen
          lines={summary.current}
          part={onboardingSetupOwnerPart(onboardingSetupOwnerScreens(answers, state), answers)}
        />
      );
    if (changes)
      return (
        <ul className="flex flex-col gap-2" data-testid="onboarding-setup-changes">
          {changes.length ? (
            changes.map((line) => (
              <li key={line} className="rounded-menu bg-card-2 px-3.5 py-2.5 text-[14px]">
                {line}
              </li>
            ))
          ) : (
            <li className="text-text-2">{AI_SETUP_WORDS.nothingChanges}</li>
          )}
        </ul>
      );
    // Someone from the agency hands it to the owner in place of staying in the loop.
    if (screen === 'loop' && forClient)
      return (
        <HandOverScreen
          email={ownerEmail}
          onChange={(email) => {
            setOwnerEmail(email);
            clearProblems('owner');
          }}
          role={got.handOverAs ?? 'admin'}
          error={problems['owner.email'] ?? problems['owner']}
        />
      );
    switch (screen) {
      case 'business':
        return (
          <BusinessScreen
            business={business}
            onChange={setBusiness}
            problems={problems}
            name={name}
            startFrom={startFrom}
          />
        );
      case 'goal':
        return <GoalScreen {...own} invites={invites} setInvites={setInvites} />;
      case 'about':
        return <AboutScreen {...own} />;
      case 'hours':
        return <HoursScreen {...own} />;
      case 'look':
        return (
          <LookEditor
            workspaceId={ws}
            look={state.look}
            businessName={state.businessName}
            website={state.website}
            canChange
            onChanged={() => void refresh()}
          />
        );
      case 'page':
        return <PageScreen {...own} />;
      case 'customers':
        return (
          <>
            <StepLive kinds={['migration']} />
            <CustomersScreen {...own} />
          </>
        );
      case 'booking':
        return <BookingScreen {...own} booking={booking} onRetry={() => void makeBooking()} />;
      case 'number':
        return <NumberScreen {...own} />;
      case 'email':
        return (
          <EmailSenderScreen
            workspaceId={ws}
            state={state.email}
            answers={answers.email}
            set={(v) => set('email', v)}
            problems={problems}
          />
        );
      case 'email_records':
        return (
          <EmailRecordsScreen
            workspaceId={ws}
            state={state.email}
            answers={answers.email}
            set={(v) => set('email', v)}
            problems={problems}
            onChanged={refresh}
          />
        );
      case 'email_own':
        return (
          <EmailOwnScreen
            workspaceId={ws}
            state={state.email}
            answers={answers.email}
            set={(v) => set('email', v)}
            problems={problems}
            forClient={forClient}
          />
        );
      case 'paid':
        return <PaidScreen {...own} result={payments} ownerPart={!!walk} />;
      case 'try':
        return teammate ? (
          <TryAva
            workspaceId={ws}
            name={teammate.name}
            questions={aiSetupTestQuestions(state, answers.ai)}
            teammate={{
              id: teammate.id,
              status: teammate.status,
              approvals: state.teammate?.config.autonomy.approvalsNeeded ?? 20,
            }}
            notes={finished?.notes ?? []}
            chat={finished?.chat ?? null}
            brandedOrigin={data.brandedOrigin}
            pageUrl={pageUrl}
            settingsHref={`${home}/ai-team`}
            actions={ai}
            onDone={(on) => void tried(on)}
            saveTo={
              got.saveTo
                ? {
                    organizationId: got.saveTo.organizationId,
                    agency: got.saveTo.name,
                    suggested: SETUP_KIND_LABELS[state.kind],
                  }
                : null
            }
          />
        ) : (
          <Loading />
        );
      case 'done':
        return <DoneScreen lines={summary.current} />;
      default:
        return aiStep && aiStep !== 'try' && aiStep !== 'business' ? (
          <AiSetupScreen
            step={aiStep}
            state={state}
            answers={answers.ai}
            set={setAi}
            problems={aiProblemsOf(problems)}
            business={aiBusiness}
            setBusiness={() => undefined}
            findings={findings}
            data={data}
          />
        ) : null;
    }
  })();

  const footer = checking ? (
    <div className="mt-auto flex flex-wrap-reverse items-center justify-between gap-3 border-t border-border pt-4">
      <Button variant="secondary" onClick={changeSomething} data-testid="onboarding-setup-change">
        {HW.change}
      </Button>
      <Button size="lg" onClick={finishMyPart} data-testid="onboarding-setup-finish-part">
        {HW.finishPart}
        <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
      </Button>
    </div>
  ) : screen === 'done' ? (
    <div className="mt-auto flex justify-end border-t border-border pt-4">
      <Button
        size="lg"
        onClick={() => {
          router.push(`${home}?tour=1`);
          router.refresh();
        }}
        data-testid="onboarding-setup-home"
      >
        {W.goHome}
        <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
      </Button>
    </div>
  ) : screen === 'try' && teammate ? null : (
    <div className="mt-auto flex flex-col gap-3 border-t border-border pt-4">
      {error ? <FieldError>{error}</FieldError> : null}
      {signedOut ? (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => {
            const here = `${window.location.pathname}${window.location.search}`;
            router.push(`/sign-in?next=${encodeURIComponent(here)}`);
          }}
          data-testid="onboarding-setup-sign-in-again"
        >
          {W.signInAgain}
        </Button>
      ) : null}
      <div className="flex flex-wrap-reverse items-center justify-between gap-3">
        {canGoBack || confirming ? (
          <Button
            variant="ghost"
            onClick={back}
            disabled={busy}
            data-testid="onboarding-setup-back"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            {W.back}
          </Button>
        ) : (
          <span />
        )}
        <Button
          size="lg"
          onClick={() => (screen === 'try' ? void tried(false) : void next())}
          loading={busy}
          disabled={booking.making}
          data-testid="onboarding-setup-next"
        >
          {screen === 'loop'
            ? forClient
              ? HW.handOver
              : confirming
                ? AI_SETUP_WORDS.saveChanges
                : AI_SETUP_WORDS.save
            : W.next}
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
        </Button>
      </div>
    </div>
  );

  return (
    <SetupCard
      screen={checking ? 'check' : confirming ? 'confirm' : screen}
      counter={
        checking
          ? HW.checkCounter
          : `${W.position(progress.at, progress.of)} · ${onboardingSetupStopName(progress.stop, forClient)}`
      }
      title={
        checking && handedOver
          ? HW.checkTitle(handedOver.agency)
          : confirming
            ? AI_SETUP_WORDS.willChange
            : onboardingSetupTitle(screen, name, facts, forClient)
      }
      hint={
        checking && handedOver
          ? HW.checkHint(handedOver.name, state.businessName)
          : confirming
            ? ''
            : onboardingSetupHint(screen, name, facts, forClient)
      }
      banner={
        forClient && handedOver && (screen === 'try' || screen === 'done') ? (
          <div
            className="flex items-start gap-2.5 rounded-menu bg-success-soft px-3.5 py-2.5 text-[13.5px] text-success-text"
            data-testid="onboarding-setup-handed-over"
          >
            <Check className="mt-0.5 h-4 w-4 flex-none" strokeWidth={2} />
            <span className="min-w-0 flex-1">
              {handedOver.email ? HW.sent(handedOver.email) : HW.notSent}
            </span>
          </div>
        ) : carrying ? (
          <div
            className="flex flex-wrap items-center gap-3 rounded-menu bg-accent-soft px-3.5 py-2.5 text-[13.5px] text-accent-text"
            data-testid="onboarding-setup-carry-on"
          >
            <span className="min-w-0 flex-1">{W.carryOn}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={startOver}
              data-testid="onboarding-setup-start-over"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
              {W.startOver}
            </Button>
          </div>
        ) : null
      }
      summary={checking || screen === 'done' ? null : summary.current}
      footer={footer}
    >
      {body}
    </SetupCard>
  );
}
