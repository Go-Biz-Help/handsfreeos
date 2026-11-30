import { createHash } from 'node:crypto';
import { totalTokens, type AiProvider, type AiToolDefinition, type AiUsage } from '@hfos/ai';
import type { Logger } from 'pino';

/**
 * Keeping Ask HandsFreeOS's fixed part in Claude's cache through the working day (the owner's pick, 30 Nov 2026).
 *
 * Every question starts with the same instructions and tools, the same for everyone whose tools are the same, in any
 * business. Claude keeps them for an hour (`AiRequest.cacheHour`), and every read starts the hour again for free. So
 * while people are working, this reads each fixed part a question used today once it has gone 50 minutes unread: a
 * cache read, under a cent, instead of the whole thing written again (about 25¢) when the next question comes. It
 * only reads what a real question or read-ahead already wrote today, so it never pays for the first write, and it
 * stops for the night. HandsFreeOS pays for it: it isn't any one business's, so it's logged, not charged.
 */

/** The part of every request that's the same for everyone with the same tools. */
export interface FixedPart {
  readonly system: string;
  readonly tools: readonly AiToolDefinition[];
}

/** Read again once it's gone this long unread: well inside the hour Claude keeps it. */
export const KEEP_WARM_AFTER_MS = 50 * 60_000;
/** The working day it runs in, where HandsFreeOS is: 7 AM to 9 PM Central covers 8 AM Eastern to 7 PM Pacific. */
export const KEEP_WARM_HOURS = { timeZone: 'America/Chicago', from: 7, until: 21 } as const;
/** The most fixed parts it keeps warm: owners and admins share one, each narrower set of tools has its own. */
const KEEP_AT_MOST = 4;
/** One a day is forgotten after this long unused. */
const FORGET_AFTER_MS = 24 * 60 * 60_000;

interface Seen {
  readonly part: FixedPart;
  /** The last real question or read-ahead that used it. */
  lastUsed: number;
  /** The last time anything read it, a keep-warm read included. */
  lastRead: number;
}

/** Which fixed part it is: the instructions and each tool's name, and whether it waits behind search. */
const keyOf = (part: FixedPart): string =>
  createHash('sha256')
    .update(part.system)
    .update('\n')
    .update(part.tools.map((t) => `${t.name}${t.deferred ? '*' : ''}`).join(','))
    .digest('hex');

/** The hour where HandsFreeOS is (0–23), and when today's working day started there. */
function workingDay(at: number): { readonly hour: number; readonly startedAt: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: KEEP_WARM_HOURS.timeZone,
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date(at));
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const hour = n('hour');
  const sinceMidnight = ((hour * 60 + n('minute')) * 60 + n('second')) * 1000;
  return { hour, startedAt: at - sinceMidnight + KEEP_WARM_HOURS.from * 3_600_000 };
}

export interface KeepWarm {
  /** From the worker's start: the provider it reads with, and where it says what it read. */
  start(provider: Pick<AiProvider, 'warm'>, log: Pick<Logger, 'info' | 'warn'>): void;
  /** A real question or read-ahead used this fixed part just now. */
  used(part: FixedPart, at?: number): void;
  /** Read again each fixed part that needs it now; what it read, for the log and tests. */
  tick(at?: number): Promise<readonly AiUsage[]>;
  /** How many fixed parts it's minding. */
  size(): number;
  clear(): void;
}

export function createKeepWarm(): KeepWarm {
  const seen = new Map<string, Seen>();
  let provider: Pick<AiProvider, 'warm'> | null = null;
  let log: Pick<Logger, 'info' | 'warn'> | null = null;
  return {
    start(p, l) {
      provider = p;
      log = l;
    },
    used(part, at = Date.now()) {
      const key = keyOf(part);
      const was = seen.get(key);
      if (was) {
        was.lastUsed = at;
        was.lastRead = at;
        return;
      }
      seen.set(key, { part, lastUsed: at, lastRead: at });
      // Only the most recently used few.
      if (seen.size > KEEP_AT_MOST) {
        const oldest = [...seen.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0];
        if (oldest) seen.delete(oldest[0]);
      }
    },
    async tick(at = Date.now()) {
      for (const [key, s] of seen) if (at - s.lastUsed > FORGET_AFTER_MS) seen.delete(key);
      if (!provider?.warm) return [];
      const day = workingDay(at);
      if (day.hour < KEEP_WARM_HOURS.from || day.hour >= KEEP_WARM_HOURS.until) return [];
      const read: AiUsage[] = [];
      for (const s of seen.values()) {
        // Only what a real question wrote today, and only once it's gone long enough unread.
        if (s.lastUsed < day.startedAt || at - s.lastRead < KEEP_WARM_AFTER_MS) continue;
        s.lastRead = at;
        try {
          const usage = await provider.warm({
            system: s.part.system,
            tools: s.part.tools,
            messages: [],
            cacheHour: true,
          });
          if (totalTokens(usage) > 0) read.push(usage);
          log?.info(
            {
              cacheRead: usage.cacheReadTokens,
              cacheWrite: usage.cacheWriteTokens,
              input: usage.inputTokens,
            },
            'assistant kept warm',
          );
        } catch (e) {
          log?.warn({ err: e }, 'assistant keep-warm read failed');
        }
      }
      return read;
    },
    size: () => seen.size,
    clear: () => seen.clear(),
  };
}

/** The worker's one: the runtime tells it what each question used, and main.ts has it look every few minutes. */
export const keepWarm = createKeepWarm();

/** How often it looks: a few minutes either side of 50 is well inside the hour. */
export const KEEP_WARM_EVERY_MS = 5 * 60_000;
