/**
 * Write with AI on Admin → Broadcasts (broadcasts/write.ts): what the AI is sent and what comes back, with the scripted
 * stand-in and with an AI that's busy or answers nothing. Needs no database; who may ask is broadcast-write.test.ts.
 */
import {
  AiOutputError,
  AiProviderError,
  emptyUsage,
  type AiProvider,
  type AiRequest,
  type AiTurn,
} from '@hfos/ai';
import { BROADCAST_WRITE_SYSTEM, BroadcastWriteInput, HfosError } from '@hfos/core/server';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { scriptedAi } from '../src/ai/scripted';
import { askBroadcastWrite } from '../src/broadcasts/write';

const deps = { log: pino({ level: 'silent' }), busyWaitMs: 0 };

const input = (over: Record<string, unknown>) =>
  BroadcastWriteInput.parse({ kind: 'news', sendEmail: true, sendApp: true, ...over });

/** A provider that answers each ask with the next of `answers` (an error is thrown), remembering what it was sent. */
function answering(answers: readonly (string | Error)[]) {
  const requests: AiRequest[] = [];
  const provider: AiProvider = {
    id: 'test',
    model: 'test-model',
    stream: async (request) => {
      requests.push(request);
      const next = answers[requests.length - 1] ?? answers.at(-1)!;
      if (next instanceof Error) throw next;
      const turn: AiTurn = {
        text: next,
        toolCalls: [],
        model: 'test-model',
        stopReason: 'end_turn',
        usage: emptyUsage,
      };
      return turn;
    },
  };
  return { provider, requests };
}

describe('Write with AI', () => {
  it('writes from what staff say, with button words only for a button link', async () => {
    const out = await askBroadcastWrite(
      deps,
      scriptedAi(),
      input({
        mode: 'write',
        ask: 'Video calls are now in every plan. Tell owners.',
        buttonUrl: 'https://handsfreeos.com',
      }),
    );
    expect(out).toEqual({
      subject: 'News: Video calls are now in every plan',
      title: 'Video calls are now in every plan',
      notificationText: 'Video calls are now in every plan.',
      body: 'Video calls are now in every plan.\n\nThe HandsFreeOS team',
      buttonLabel: 'See what’s new',
    });
    const none = await askBroadcastWrite(
      deps,
      scriptedAi(),
      input({ mode: 'write', ask: 'Hello all' }),
    );
    expect(none.buttonLabel).toBe('');
  });

  it('improves what’s there, as asked', async () => {
    const out = await askBroadcastWrite(
      deps,
      scriptedAi(),
      input({
        mode: 'improve',
        ask: 'Make it shorter.',
        subject: 'Big news',
        body: 'We added things.',
      }),
    );
    expect(out.subject).toBe('Big news (improved)');
    expect(out.title).toBe('');
    expect(out.body).toBe('We added things. (improved: Make it shorter.)');
  });

  it('sends the rules once, and asks for the five parts as JSON', async () => {
    const { provider, requests } = answering([
      JSON.stringify({ subject: 'S', title: 'T', body: 'B', buttonLabel: '' }),
    ]);
    await askBroadcastWrite(deps, provider, input({ mode: 'write', ask: 'Say hi' }));
    expect(requests).toHaveLength(1);
    expect(requests[0]!.system).toBe(BROADCAST_WRITE_SYSTEM);
    expect(requests[0]!.responseFormat?.schema).toMatchObject({
      required: ['subject', 'title', 'notificationText', 'body', 'buttonLabel'],
    });
    expect(String(requests[0]!.messages[0]!.content)).toContain('<ask>\nSay hi\n</ask>');
  });

  it('asks once more when the AI is busy or writes no message, then says so plainly', async () => {
    const busy = new AiProviderError('overloaded', 'overloaded', true, 529);
    const twice = answering([
      busy,
      JSON.stringify({ subject: 'S', title: '', body: 'B', buttonLabel: '' }),
    ]);
    expect(
      (await askBroadcastWrite(deps, twice.provider, input({ mode: 'write', ask: 'x' }))).body,
    ).toBe('B');
    expect(twice.requests).toHaveLength(2);

    const stillBusy = answering([busy]);
    const e1 = await askBroadcastWrite(
      deps,
      stillBusy.provider,
      input({ mode: 'write', ask: 'x' }),
    ).catch((e: unknown) => e);
    expect(e1).toBeInstanceOf(HfosError);
    expect((e1 as HfosError).rule).toBe('ai_busy');
    expect((e1 as HfosError).status).toBe(503);
    expect(stillBusy.requests).toHaveLength(2);

    const empty = answering([
      JSON.stringify({ subject: 'S', title: '', body: ' ', buttonLabel: '' }),
    ]);
    const e2 = await askBroadcastWrite(
      deps,
      empty.provider,
      input({ mode: 'write', ask: 'x' }),
    ).catch((e: unknown) => e);
    expect((e2 as HfosError).rule).toBe('ai_failed');
    expect((e2 as HfosError).message).toMatch(/Try again, or write it yourself/);
    expect(empty.requests).toHaveLength(2);

    const refused = answering([new AiProviderError('bad key', 'auth', false, 401)]);
    const e3 = await askBroadcastWrite(
      deps,
      refused.provider,
      input({ mode: 'write', ask: 'x' }),
    ).catch((e: unknown) => e);
    expect((e3 as HfosError).rule).toBe('ai_failed');
    expect(refused.requests).toHaveLength(1);
    expect(new AiOutputError('x')).toBeInstanceOf(Error);
  });
});
