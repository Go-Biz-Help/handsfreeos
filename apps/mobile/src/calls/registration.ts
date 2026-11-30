import { CALL_RINGS_WORDS as W } from '@hfos/core';

import { ApiError, errorMessage } from '@/lib/api';
import type { SessionState } from '@/lib/auth/session';

/**
 * Customers' calls ringing this phone (30 Nov 2026, Part 2 of the owner's "it should be able to ring cells and the
 * app. the user chooses which they want."): the phone signs up with the calling kit (Twilio Voice) under the person's
 * app identity, once for each business whose calls they've picked to ring the app, and comes off again when they turn
 * it off or sign out. Signed up, a call rings like a normal one, even with the app closed: iPhones use the phone's own
 * call screen (CallKit), Android a full-screen call.
 *
 * - **Which businesses**: the worker says, with the token (`/v1/telephony/voice-token` with `app`): `rings` is the
 *   person's pick for the app (call_rings.set). Their picks on this phone's copy of their profile say when to ask
 *   again: as soon as one changes (here or on the web), otherwise every 12 hours, when the app comes to the front.
 * - **Signing out** comes off every business first, while HandsFreeOS still knows who they are. A phone still signed
 *   up under someone else (signed out with no signal) is caught when a call comes: it's declined, never shown.
 * - **Not here**: a business without a number (or still being set up) has nothing to ring, and says so quietly. A
 *   build without the calling kit (tests, and installs older than 1.0.1, which never load this) can't ring at all.
 * - **The stand-in carrier** (laptops and test builds) signs up nothing: it says Ready, so the flows can follow it.
 */

export type PhoneCallStatus =
  /** Signed up: this business's calls ring here. */
  | 'ready'
  /** The person's pick leaves the app off for this business. */
  | 'off'
  | 'signing-up'
  /** The business has no number yet, or its calling is still being set up. */
  | 'no-number'
  /** HandsFreeOS hasn't put in the keys phones ring with yet. */
  | 'not-set-up'
  /** It signs up once there's signal. */
  | 'waiting-for-signal'
  /** The worker or the calling kit refused; `message` says why. */
  | 'failed';

export interface PhoneCallState {
  readonly status: PhoneCallStatus;
  readonly message: string | null;
}

export interface PhoneCallsSnapshot {
  /** Whether this build has the calling kit. */
  readonly available: boolean;
  readonly businesses: Readonly<Record<string, PhoneCallState>>;
}

export interface AppVoiceToken {
  readonly token: string;
  /** "twilio", or "fake" for the stand-in carrier. */
  readonly provider: string;
  /** Whether the person's pick rings the app for this business. */
  readonly rings: boolean;
}

export interface PhoneCallsStore {
  get<T>(key: string): T | undefined;
  set(key: string, value: unknown): void;
  remove(key: string): void;
}

export interface PhoneCallsDeps {
  /** The calling kit, or null in a build without it. */
  readonly voice: {
    register(token: string): Promise<void>;
    unregister(token: string): Promise<void>;
  } | null;
  /** The worker's token for this phone in a business; throws an ApiError with the words to show. */
  readonly voiceToken: (workspaceId: string) => Promise<AppVoiceToken>;
  /** The businesses whose calls could ring for this person: the ones they work the inbox in. */
  readonly businesses: (userId: string) => readonly string[];
  readonly session: { getState(): SessionState; subscribe(listener: () => void): () => void };
  readonly network: { online(): boolean; subscribe(listener: () => void): () => void };
  readonly appActive: { isActive(): boolean; subscribe(listener: () => void): () => void };
  readonly store: PhoneCallsStore;
  readonly now?: () => number;
  readonly log?: (message: string, error?: unknown) => void;
}

/** What this phone is signed up for: whose, and when each business last took it. */
export interface SignedUp {
  readonly userId: string;
  readonly at: Readonly<Record<string, number>>;
}

const SIGNED_UP_KEY = 'calls.signedUp';
/** Signed up again this often (when the app comes to the front), so a lapsed sign-up comes back by itself. */
export const SIGN_UP_AGAIN_MS = 12 * 60 * 60 * 1000;

const quiet = new Set(['no_number', 'calls_not_ready']);

export class PhoneCalls {
  private snapshot: PhoneCallsSnapshot;
  private readonly listeners = new Set<() => void>();
  private queue: Promise<void> = Promise.resolve();
  private started = false;
  private signingOut = false;
  /** The person's pick for the app in each business, from this phone's copy of their profile, once it's read. */
  private picks: Readonly<Record<string, boolean>> | null = null;
  private readonly now: () => number;

  constructor(private readonly deps: PhoneCallsDeps) {
    this.now = deps.now ?? Date.now;
    this.snapshot = { available: deps.voice !== null, businesses: {} };
  }

  readonly getSnapshot = (): PhoneCallsSnapshot => this.snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(workspaceId: string, status: PhoneCallStatus, message: string | null = null) {
    const was = this.snapshot.businesses[workspaceId];
    if (was?.status === status && was.message === message) return;
    this.snapshot = {
      ...this.snapshot,
      businesses: { ...this.snapshot.businesses, [workspaceId]: { status, message } },
    };
    for (const listener of this.listeners) listener();
  }

  private clear() {
    if (Object.keys(this.snapshot.businesses).length === 0) return;
    this.snapshot = { ...this.snapshot, businesses: {} };
    for (const listener of this.listeners) listener();
  }

  /** Runs one step after another; a failure is logged and never stops the next. */
  private run(step: () => Promise<void>): Promise<void> {
    const next = this.queue.then(step).catch((error: unknown) => {
      this.deps.log?.('Signing this phone up for calls', error);
    });
    this.queue = next;
    return next;
  }

  /** Waits for every step asked for so far. */
  settled(): Promise<void> {
    return this.queue;
  }

  /** What this phone is signed up for, and for whom. */
  signedUp(): SignedUp | null {
    const value = this.deps.store.get<SignedUp>(SIGNED_UP_KEY);
    return value && typeof value.userId === 'string' && value.at && typeof value.at === 'object'
      ? value
      : null;
  }

  private remember(userId: string, workspaceId: string, at: number | null) {
    const earlier = this.signedUp();
    const kept = earlier?.userId === userId ? { ...earlier.at } : {};
    if (at === null) delete kept[workspaceId];
    else kept[workspaceId] = at;
    this.deps.store.set(SIGNED_UP_KEY, { userId, at: kept } satisfies SignedUp);
  }

  private userId(): string | null {
    const state = this.deps.session.getState();
    return state.status === 'signedIn' ? state.person.userId : null;
  }

  /** Follows the sign-in, signal and the app coming to the front from now on. */
  start(): void {
    if (this.started) return;
    this.started = true;
    let userId = this.userId();
    this.deps.session.subscribe(() => {
      const next = this.userId();
      if (next === userId) return;
      userId = next;
      this.picks = null;
      void this.sync();
    });
    let online = this.deps.network.online();
    this.deps.network.subscribe(() => {
      const next = this.deps.network.online();
      if (next && !online) void this.sync();
      online = next;
    });
    this.deps.appActive.subscribe(() => {
      if (this.deps.appActive.isActive()) void this.sync();
    });
    if (this.deps.appActive.isActive()) void this.sync();
  }

  /**
   * The person's picks, as this phone's copy of their profile has them: a business whose pick differs from what
   * this phone is signed up for is asked about now.
   */
  picksChanged(picks: Readonly<Record<string, boolean>>): Promise<void> {
    this.picks = picks;
    return this.sync();
  }

  /** Asks the worker about one business now, whatever was asked before: the switch on this phone was just flipped. */
  syncNow(workspaceId: string): Promise<void> {
    return this.run(async () => {
      const userId = this.userId();
      if (userId && !this.signingOut) await this.syncBusiness(userId, workspaceId, true);
    });
  }

  /** Brings what this phone is signed up for in line with the person's picks. */
  sync(): Promise<void> {
    return this.run(async () => {
      const userId = this.userId();
      if (!userId || this.signingOut) {
        this.clear();
        return;
      }
      if (!this.deps.voice) return;
      const earlier = this.signedUp();
      const ids = new Set(this.deps.businesses(userId));
      // A business left since (or the phone signed up for someone else before) is asked about too, to come off it.
      if (earlier?.userId === userId) for (const id of Object.keys(earlier.at)) ids.add(id);
      for (const id of ids) await this.syncBusiness(userId, id, false);
    });
  }

  private async syncBusiness(userId: string, workspaceId: string, force: boolean): Promise<void> {
    if (!this.deps.voice) return;
    const earlier = this.signedUp();
    const at = earlier?.userId === userId ? earlier.at[workspaceId] : undefined;
    const want = this.picks?.[workspaceId];
    if (!force) {
      // Signed up lately and still wanted (or the picks aren't read yet): nothing to do.
      if (at !== undefined && this.now() - at < SIGN_UP_AGAIN_MS && want !== false)
        return this.set(workspaceId, 'ready');
      // Not signed up, and not wanted (or not known yet): nothing to do either.
      if (at === undefined && want !== true) {
        if (want === false) this.set(workspaceId, 'off');
        return;
      }
    }
    if (!this.deps.network.online()) return this.set(workspaceId, 'waiting-for-signal');
    this.set(workspaceId, 'signing-up');
    let ticket: AppVoiceToken;
    try {
      ticket = await this.deps.voiceToken(workspaceId);
    } catch (error) {
      if (error instanceof ApiError && error.rule && quiet.has(error.rule))
        return this.set(workspaceId, 'no-number');
      if (error instanceof ApiError && error.rule === 'app_calls_not_set_up')
        return this.set(workspaceId, 'not-set-up', error.message);
      if (error instanceof TypeError) return this.set(workspaceId, 'waiting-for-signal');
      this.deps.log?.('Asking for this phone’s calling token', error);
      return this.set(workspaceId, 'failed', errorMessage(error));
    }
    if (this.userId() !== userId) return;
    const standIn = ticket.provider === 'fake';
    if (ticket.rings) {
      try {
        if (!standIn) await this.deps.voice.register(ticket.token);
      } catch (error) {
        this.deps.log?.('Signing this phone up with the calling kit', error);
        return this.set(workspaceId, 'failed', W.app.notReady);
      }
      this.remember(userId, workspaceId, this.now());
      return this.set(workspaceId, 'ready');
    }
    if (at !== undefined) {
      try {
        if (!standIn) await this.deps.voice.unregister(ticket.token);
      } catch (error) {
        // Still signed up with the kit: the worker no longer rings this person's app here, so nothing rings.
        this.deps.log?.('Taking this phone off the calling kit', error);
      }
      this.remember(userId, workspaceId, null);
    }
    this.set(workspaceId, 'off');
  }

  /**
   * The person is signing out: this phone comes off every business first, while HandsFreeOS still knows who they
   * are. With no signal it can't; a call for them that still reaches this phone is declined when it comes.
   */
  async beforeSignOut(): Promise<void> {
    this.signingOut = true;
    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        this.queue,
        new Promise((resolve) => {
          timer = setTimeout(resolve, 2_000);
        }),
      ]);
      clearTimeout(timer);
      const userId = this.userId();
      const earlier = this.signedUp();
      this.deps.store.remove(SIGNED_UP_KEY);
      this.clear();
      const voice = this.deps.voice;
      if (!voice || !earlier || earlier.userId !== userId || !this.deps.network.online()) return;
      await Promise.all(
        Object.keys(earlier.at).map(async (workspaceId) => {
          try {
            const ticket = await this.deps.voiceToken(workspaceId);
            if (ticket.provider !== 'fake') await voice.unregister(ticket.token);
          } catch (error) {
            this.deps.log?.('Taking this phone off the calling kit at sign-out', error);
          }
        }),
      );
    } finally {
      this.signingOut = false;
    }
  }
}
