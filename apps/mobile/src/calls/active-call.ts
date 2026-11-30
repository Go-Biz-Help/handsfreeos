/**
 * The customer call this phone is on (calls ring the app, 30 Nov 2026), for the call screen: who it is (from what the
 * worker sends with the call: the business, the caller's name and number, their page and lead), how long it's run,
 * and Mute, Keypad, Speaker and Hang up. The phone's own call screen (an iPhone's CallKit, Android's notification)
 * answers it; this follows it from then on, and the app shows it whenever it's open during the call.
 */

/** What the worker sends with every call it rings the team for (apps/worker/src/http/voice.ts, teamTwiml). */
export interface CallDetails {
  readonly workspaceId: string | null;
  readonly lineName: string | null;
  readonly callerName: string | null;
  readonly from: string | null;
  readonly personId: string | null;
  readonly leadTitle: string | null;
}

export function callDetailsOf(params: Readonly<Record<string, string | undefined>>): CallDetails {
  const text = (key: string) => {
    const value = params[key]?.trim();
    return value ? value : null;
  };
  return {
    workspaceId: text('workspaceId'),
    lineName: text('lineName'),
    callerName: text('callerName'),
    from: text('from'),
    personId: text('personId'),
    leadTitle: text('leadTitle'),
  };
}

/** The calling kit's call, as far as the screen needs it. */
export interface KitCall {
  getSid(): string | undefined;
  getState(): string;
  getCustomParameters(): Readonly<Record<string, string>>;
  getInitialConnectedTimestamp(): Date | undefined;
  isMuted(): boolean | undefined;
  mute(on: boolean): Promise<boolean>;
  sendDigits(digits: string): Promise<void>;
  disconnect(): Promise<void>;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  removeAllListeners(event?: string): unknown;
}

export interface CallAudio {
  /** Whether the call is on the phone's loudspeaker now. */
  speakerOn(): Promise<boolean>;
  setSpeaker(on: boolean): Promise<void>;
}

export type CallStage = 'connecting' | 'connected' | 'reconnecting' | 'ended';

export interface ActiveCallView extends CallDetails {
  readonly sid: string | null;
  /** A call this phone placed (the keypad), rather than one it answered. */
  readonly outgoing: boolean;
  readonly stage: CallStage;
  /** When it connected (ms), for the timer. */
  readonly connectedAt: number | null;
  readonly muted: boolean;
  readonly speaker: boolean;
}

/** How long "Call ended" stays up before the screen goes. */
export const ENDED_SHOWN_MS = 1_500;

export class ActiveCalls {
  private view: ActiveCallView | null = null;
  private call: KitCall | null = null;
  private readonly listeners = new Set<() => void>();
  private endTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly audio: CallAudio | null,
    private readonly log?: (message: string, error?: unknown) => void,
    private readonly now: () => number = Date.now,
  ) {}

  readonly getSnapshot = (): ActiveCallView | null => this.view;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(patch: Partial<ActiveCallView> | null) {
    this.view = patch === null || !this.view ? null : { ...this.view, ...patch };
    for (const listener of this.listeners) listener();
  }

  /**
   * Follows a call from now on: one just answered, one just placed from the keypad (`outgoing`), or one already under
   * way when the app opened. `extra` is what came with the call's invite, or what the keypad knows of who it called,
   * for a call that carries none itself.
   */
  follow(
    call: KitCall,
    extra: Readonly<Record<string, string>> = {},
    opts: { readonly outgoing?: boolean } = {},
  ): void {
    const sid = call.getSid() ?? null;
    if (this.call === call || (sid && this.view?.sid === sid && this.view.stage !== 'ended'))
      return;
    if (this.endTimer) clearTimeout(this.endTimer);
    this.endTimer = null;
    this.call?.removeAllListeners();
    this.call = call;
    const state = call.getState();
    const connectedAt = call.getInitialConnectedTimestamp()?.getTime() ?? null;
    this.view = {
      ...callDetailsOf({ ...extra, ...call.getCustomParameters() }),
      sid,
      outgoing: opts.outgoing ?? false,
      stage:
        state === 'connected'
          ? 'connected'
          : state === 'reconnecting'
            ? 'reconnecting'
            : 'connecting',
      connectedAt: connectedAt ?? (state === 'connected' ? this.now() : null),
      muted: call.isMuted() ?? false,
      speaker: false,
    };
    for (const listener of this.listeners) listener();
    // A call this phone placed learns its sid once Twilio has it.
    call.on('connected', () =>
      this.update({
        stage: 'connected',
        sid: call.getSid() ?? this.view?.sid ?? null,
        connectedAt: this.view?.connectedAt ?? this.now(),
      }),
    );
    call.on('reconnecting', () => this.update({ stage: 'reconnecting' }));
    call.on('reconnected', () => this.update({ stage: 'connected' }));
    call.on('disconnected', () => this.ended(call));
    call.on('connectFailure', () => this.ended(call));
    void this.audio
      ?.speakerOn()
      .then((speaker) => {
        if (this.call === call) this.update({ speaker });
      })
      .catch(() => undefined);
  }

  private ended(call: KitCall) {
    if (this.call !== call) return;
    call.removeAllListeners();
    this.call = null;
    this.update({ stage: 'ended' });
    this.endTimer = setTimeout(() => {
      this.endTimer = null;
      if (!this.call) this.update(null);
    }, ENDED_SHOWN_MS);
  }

  async setMuted(on: boolean): Promise<void> {
    const call = this.call;
    if (!call) return;
    this.update({ muted: on });
    try {
      await call.mute(on);
    } catch (error) {
      this.log?.('Muting the call', error);
      if (this.call === call) this.update({ muted: call.isMuted() ?? !on });
    }
  }

  async setSpeaker(on: boolean): Promise<void> {
    if (!this.call || !this.audio) return;
    this.update({ speaker: on });
    try {
      await this.audio.setSpeaker(on);
    } catch (error) {
      this.log?.('Switching the loudspeaker', error);
      this.update({ speaker: !on });
    }
  }

  async press(digit: string): Promise<void> {
    await this.call
      ?.sendDigits(digit)
      .catch((error: unknown) => this.log?.('Sending a key', error));
  }

  async hangUp(): Promise<void> {
    const call = this.call;
    if (!call) {
      this.update(null);
      return;
    }
    try {
      await call.disconnect();
    } catch (error) {
      this.log?.('Hanging up', error);
      this.ended(call);
    }
  }
}
