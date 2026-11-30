import { describe, expect, it } from 'vitest';
import type { AiRequest, AiUsage } from '@hfos/ai';
import { createKeepWarm, KEEP_WARM_AFTER_MS, type FixedPart } from '../src/assistant/keep-warm';

/** 30 November 2026 is on Central Standard Time, six hours behind UTC. */
const central = (hour: number, minute = 0) => Date.UTC(2026, 10, 30, hour + 6, minute);

const tool = (name: string, deferred = false) => ({
  name,
  description: `Does ${name}.`,
  inputSchema: { type: 'object', properties: {} },
  ...(deferred ? { deferred: true } : {}),
});

const OWNERS: FixedPart = {
  system: 'You are Ask HandsFreeOS.',
  tools: [tool('a'), tool('b', true)],
};
const READ: AiUsage = {
  inputTokens: 3,
  outputTokens: 0,
  cacheReadTokens: 35_000,
  cacheWriteTokens: 0,
};

function watching(fail = false) {
  const asked: AiRequest[] = [];
  const said: string[] = [];
  const warm = createKeepWarm();
  warm.start(
    {
      warm: async (request) => {
        asked.push(request);
        if (fail) throw new Error('overloaded');
        return READ;
      },
    },
    {
      info: (_o: unknown, m?: string) => void said.push(m ?? ''),
      warn: (_o: unknown, m?: string) => void said.push(m ?? ''),
    } as never,
  );
  return { warm, asked, said };
}

describe('keeping Ask HandsFreeOS warm', () => {
  it('reads a fixed part a question used today once it has gone 50 minutes unread, kept an hour', async () => {
    const { warm, asked } = watching();
    warm.used(OWNERS, central(9));
    expect(await warm.tick(central(9, 45))).toEqual([]);
    expect(await warm.tick(central(9) + KEEP_WARM_AFTER_MS + 1)).toEqual([READ]);
    expect(asked).toEqual([
      { system: OWNERS.system, tools: OWNERS.tools, messages: [], cacheHour: true },
    ]);
    // Its own read starts the 50 minutes again.
    expect(await warm.tick(central(10, 15))).toEqual([]);
    expect(await warm.tick(central(10, 41))).toEqual([READ]);
  });

  it('starts again from each real question', async () => {
    const { warm, asked } = watching();
    warm.used(OWNERS, central(9));
    warm.used(OWNERS, central(9, 40));
    await warm.tick(central(10, 20));
    expect(asked).toHaveLength(0);
    await warm.tick(central(10, 31));
    expect(asked).toHaveLength(1);
  });

  it('stops for the night, and never pays for a part only yesterday used', async () => {
    const { warm, asked } = watching();
    warm.used(OWNERS, central(20, 30));
    // 9:30 PM and 6:30 AM are outside the working day.
    await warm.tick(central(21, 30));
    await warm.tick(central(30, 30));
    expect(asked).toHaveLength(0);
    // 8 AM the next day: in hours, but nothing has used it today, so it would be a full write, not a read.
    await warm.tick(central(32));
    expect(asked).toHaveLength(0);
  });

  it('minds each set of tools apart, and only the four most recently used', async () => {
    const { warm, asked } = watching();
    const parts = ['a', 'b', 'c', 'd', 'e'].map((n, i) => ({
      part: { system: OWNERS.system, tools: [tool(n)] },
      at: central(9, i),
    }));
    for (const { part, at } of parts) warm.used(part, at);
    // The same tools, one of them now waiting behind search, is another part.
    warm.used({ system: OWNERS.system, tools: [tool('e', true)] }, central(9, 5));
    expect(warm.size()).toBe(4);
    await warm.tick(central(11));
    expect(
      asked.map((r) => r.tools!.map((t) => `${t.name}${t.deferred ? '*' : ''}`).join()),
    ).toEqual(['c', 'd', 'e', 'e*']);
  });

  it('logs a failed read and carries on', async () => {
    const { warm, said } = watching(true);
    warm.used(OWNERS, central(9));
    await expect(warm.tick(central(10))).resolves.toEqual([]);
    expect(said).toEqual(['assistant keep-warm read failed']);
  });

  it('does nothing until it has something to read with', async () => {
    const warm = createKeepWarm();
    warm.used(OWNERS, central(9));
    expect(await warm.tick(central(10))).toEqual([]);
    // And forgets a part a day after it was last used.
    await warm.tick(central(9) + 25 * 3_600_000);
    expect(warm.size()).toBe(0);
  });
});
