/**
 * The tool loop the Assistant and the AI teammate share (plan M7, "Worker runtime" step 4). It asks the model,
 * runs the tools it calls, hands their results back, and repeats until the model answers, a tool ends the turn,
 * the round cap or the budget is reached, Stop is pressed, or something fails.
 *
 * - It knows nothing about who is asking or where a run is kept. The caller runs each tool (`execute`), shows
 *   the text as it streams (`onText`), records each turn's tokens (`onTurnUsage`) and says whether another
 *   model call fits the budget (`checkBudget`).
 * - A round's calls run one at a time, in the model's order, and all of them run even when one ends the turn.
 *   Calls side by side that `together` says only read run at once, and their results still go back in the
 *   model's order. `execute` handles its own tools' errors: it answers `isError` (in words from
 *   `toolErrorContent`) and the model reads why. Anything `execute` throws ends the loop.
 * - A tool's answer can say what comes next needs care (`harder`): from that round's results on, the model
 *   thinks at `thinkHarder` for the rest of the loop, and `onThinkHarder` hears it once.
 * - The loop never retries; the provider does (the Anthropic SDK retries 408, 409, 429 and 5xx). A provider
 *   error ends the loop as `aborted` when Stop was pressed, otherwise as `error`, marked `retryable` when the
 *   provider was busy, so "try again in a minute" is the right thing to say.
 * - Stop reaches the model through `signal`; tools already running finish their round first.
 * - With `answerOnly`, text the model writes and then calls a tool on is its own working note, kept in the
 *   conversation but never shown (see `answerOnly`).
 */
import {
  addUsage,
  AiProviderError,
  emptyUsage,
  type AiContent,
  type AiEffort,
  type AiFirstBlock,
  type AiMessage,
  type AiProvider,
  type AiRequest,
  type AiStopReason,
  type AiToolCall,
  type AiToolDefinition,
  type AiToolInput,
  type AiUsage,
} from '@hfos/ai';
import { HfosError } from '@hfos/core/server';

/** Why the loop ended. A tool that ends the turn (`stop`) ends it as `end_turn`, like the model's own answer. */
export type ToolLoopStop = 'end_turn' | 'max_rounds' | 'budget' | 'aborted' | 'error';

/** What one tool call gives back. */
export interface ToolLoopAnswer {
  /** What the model reads, sent as JSON: compact, with anything a customer wrote quoted as data. */
  readonly content: unknown;
  readonly isError?: boolean;
  /** Ends the loop once the round's other calls have run (the teammate's reply and hand-off tools). */
  readonly stop?: boolean;
  /** What comes next needs more care: from the round's results on, the model thinks at `thinkHarder`. */
  readonly harder?: boolean;
}

/** A tool call the loop ran. */
export interface ToolLoopCall extends AiToolCall {
  /** The round it ran in, counting from 1. */
  readonly round: number;
  /** The JSON the model read back. */
  readonly content: string;
  readonly isError: boolean;
  readonly stop: boolean;
}

export interface ToolLoopInput {
  readonly provider: AiProvider;
  /** Fixed instructions (cached by the provider). */
  readonly system: string;
  /** What stays the same for the whole conversation (a call's business and FAQ): cached after `system`. */
  readonly lasting?: string;
  /** What changes per question: the time, the page, the business brief. */
  readonly context?: string;
  /** Keep `system` and `lasting` in the provider's cache for an hour, not five minutes (`AiRequest.cacheHour`). */
  readonly cacheHour?: boolean;
  /** The conversation so far, ending with the person's turn. It isn't changed; the result has the new turns. */
  readonly messages: readonly AiMessage[];
  readonly tools: readonly AiToolDefinition[];
  /** Rounds of tool calls it runs. When the model asks for more, it stops (`max_rounds`) without running them. */
  readonly maxRounds: number;
  /** Per model call. */
  readonly maxTokens: number;
  /** Runs one tool call. */
  readonly execute: (call: AiToolCall) => Promise<ToolLoopAnswer>;
  /**
   * Whether a call only reads, so it may run at the same time as the calls beside it that also only read (a
   * customer and the open times, asked for in one round). Unset: one at a time.
   */
  readonly together?: (call: AiToolCall) => boolean;
  /**
   * How hard the model thinks once a tool says what comes next needs care (`harder`), for the rest of the loop:
   * set only when the provider can (`thinksHarderAt`). Unset: the same all the way.
   */
  readonly thinkHarder?: AiEffort;
  /** The loop started thinking harder: once, before the next model call. */
  readonly onThinkHarder?: () => void;
  /** Each piece of the model's text as it arrives, from every turn (only what's said, with `answerOnly`). */
  readonly onText?: (delta: string) => void;
  /**
   * Only what is said to the person reaches `onText` and `text`. A turn that writes a little and then calls a tool
   * wrote a note to itself ("Need form id; search for list forms."), which Claude Opus 5.5 writes as text between tool
   * calls (its longer notes come as thinking): it stays in the conversation the model reads, and out of the answer.
   * So a turn's text is held until the turn ends without a tool, or until it runs past a note's length
   * (`NOTE_CHARS`), from where it streams as it comes. When the model ends having said nothing else, its last note
   * is said after all, rather than nothing. The turns that are said are kept apart by a blank line.
   */
  readonly answerOnly?: boolean;
  /** Each tool call as the model writes it, before it runs; `answer` counts the model's answers from 1. */
  readonly onToolInput?: (input: AiToolInput, answer: number) => void;
  /** Each model call as it's sent (after the budget check), then as its answer starts: what a stopwatch reads. */
  readonly onAsked?: (answer: number) => void;
  readonly onStarted?: (answer: number, first: AiFirstBlock) => void;
  /** Each model turn's tokens, as soon as the turn ends and before its tools run (awaited). */
  readonly onTurnUsage?: (usage: AiUsage) => void | Promise<void>;
  /** Before every model call, given the tokens the loop has used so far: false ends it (`budget`). */
  readonly checkBudget?: (used: AiUsage) => boolean | Promise<boolean>;
  readonly signal?: AbortSignal;
}

export interface ToolLoopResult {
  /**
   * Every piece of text the model streamed, all turns run together (what the Assistant shows and saves). With
   * `answerOnly`, only what reached `onText`.
   */
  readonly text: string;
  /**
   * The conversation with the loop's turns added: each round's calls and results, then the answer's text. A
   * turn the cap cut off keeps its text and drops its calls; after `error` or `aborted` it can end mid-round.
   */
  readonly messages: AiMessage[];
  /** Tokens across every turn. */
  readonly usage: AiUsage;
  /** Model turns that asked for tools, one the cap cut off included (so maxRounds + 1 at `max_rounds`). */
  readonly rounds: number;
  readonly stoppedBy: ToolLoopStop;
  /** The calls that ran, in order. */
  readonly toolCalls: readonly ToolLoopCall[];
  /** What was thrown, at `error` or `aborted`. */
  readonly error?: unknown;
  /** The provider was busy (rate limited, overloaded or unreachable), so trying again later may work. */
  readonly retryable: boolean;
  /** Why the model's last turn stopped: `refusal` when it declined, `max_tokens` when it ran out of room. */
  readonly lastStop: AiStopReason | null;
}

/** A tool's error in words the model can pass on (never a stack or SQL). */
export function toolErrorContent(e: unknown): { error: string; rule?: string } {
  if (e instanceof HfosError) return { error: e.message, ...(e.rule ? { rule: e.rule } : {}) };
  return { error: 'That didn’t work. Nothing was changed.' };
}

/**
 * How much a turn may write before calling a tool and still be a working note rather than words for the person: a
 * sentence or two, which is as long as Claude Opus 5.5 lets one run as text before it moves it into its thinking.
 */
export const NOTE_CHARS = 280;

export async function runToolLoop(input: ToolLoopInput): Promise<ToolLoopResult> {
  const messages: AiMessage[] = [...input.messages];
  const toolCalls: ToolLoopCall[] = [];
  let text = '';
  /** `answerOnly`: this turn's text not shown yet, whether it is past a note's length, and the last note held back. */
  let held = '';
  let flowing = false;
  let lastNote = '';
  const show = (words: string) => {
    if (!words) return;
    // A turn said after another starts a paragraph of its own, rather than running on from it.
    const piece = text && !text.endsWith('\n') ? `\n\n${words}` : words;
    text += piece;
    input.onText?.(piece);
  };
  /** The turn ended: its held text is said (`answer`) or was a note. */
  const turnEnded = (answer: boolean) => {
    if (answer) show(held);
    else if (held.trim()) lastNote = held;
    held = '';
    flowing = false;
  };
  let usage: AiUsage = emptyUsage;
  let rounds = 0;
  let answers = 0;
  let lastStop: AiStopReason | null = null;
  const end = (stoppedBy: ToolLoopStop, error?: unknown): ToolLoopResult => ({
    text,
    messages,
    usage,
    rounds,
    stoppedBy,
    toolCalls,
    error,
    retryable: error instanceof AiProviderError && error.retryable,
    lastStop,
  });

  /** Where it started thinking harder, kept for every later call so the conversation before it stays the same. */
  let effortFrom: AiRequest['effortFrom'];
  /** A turn the provider paused is carried on by the next response, so that one joins it: one turn, not two. */
  let paused = false;
  const said = (content: string | readonly AiContent[]) => {
    const last = messages[messages.length - 1];
    if (paused && last?.role === 'assistant' && Array.isArray(last.content)) {
      const more: readonly AiContent[] =
        typeof content === 'string' ? [{ type: 'text', text: content }] : content;
      messages[messages.length - 1] = { role: 'assistant', content: [...last.content, ...more] };
    } else messages.push({ role: 'assistant', content });
    paused = false;
  };

  try {
    for (;;) {
      if (input.checkBudget && !(await input.checkBudget(usage))) return end('budget');
      const answer = ++answers;
      const onToolInput = input.onToolInput;
      const onStarted = input.onStarted;
      input.onAsked?.(answer);
      const turn = await input.provider.stream(
        {
          system: input.system,
          ...(input.lasting ? { lasting: input.lasting } : {}),
          ...(input.context ? { context: input.context } : {}),
          ...(input.cacheHour ? { cacheHour: true } : {}),
          messages,
          tools: input.tools,
          maxTokens: input.maxTokens,
          ...(effortFrom ? { effortFrom } : {}),
        },
        {
          ...(input.signal ? { signal: input.signal } : {}),
          onText: (delta) => {
            if (!input.answerOnly || flowing) {
              text += delta;
              input.onText?.(delta);
            } else {
              held += delta;
              if (held.length > NOTE_CHARS) {
                flowing = true;
                show(held);
                held = '';
              }
            }
          },
          ...(onToolInput ? { onToolInput: (call: AiToolInput) => onToolInput(call, answer) } : {}),
          ...(onStarted ? { onStarted: (first: AiFirstBlock) => onStarted(answer, first) } : {}),
        },
      );
      usage = addUsage(usage, turn.usage);
      lastStop = turn.stopReason;
      await input.onTurnUsage?.(turn.usage);
      // The provider paused a long turn of its own tools (a tool search): the turn goes back as it came and the
      // model carries on from there. It counts as a round, so it can't go on for ever.
      if (turn.stopReason === 'pause_turn' && turn.content?.length) {
        if (++rounds > input.maxRounds) return end('max_rounds');
        said(turn.content);
        paused = true;
        continue;
      }
      if (turn.stopReason !== 'tool_use' || turn.toolCalls.length === 0) {
        if (turn.text) said(turn.text);
        turnEnded(true);
        // Nothing said in the whole answer: the last note is better than silence.
        if (input.answerOnly && !text) show(lastNote);
        return end('end_turn');
      }
      turnEnded(false);
      if (++rounds > input.maxRounds) {
        if (turn.text) said(turn.text);
        return end('max_rounds');
      }
      const calls: AiContent[] = turn.toolCalls.map((c) => ({
        type: 'tool_call',
        id: c.id,
        name: c.name,
        arguments: c.arguments,
      }));
      // The turn as the model gave it when the provider kept it, so its reasoning goes back unchanged.
      said(turn.content ?? (turn.text ? [{ type: 'text', text: turn.text }, ...calls] : calls));
      const results: AiContent[] = [];
      let stop = false;
      let harder = false;
      const together = input.together;
      for (let i = 0; i < turn.toolCalls.length;) {
        // A run of look-ups side by side goes at once; anything else on its own, in order.
        let next = i + 1;
        if (together?.(turn.toolCalls[i]!))
          while (next < turn.toolCalls.length && together(turn.toolCalls[next]!)) next++;
        const batch = turn.toolCalls.slice(i, next);
        const answers = await Promise.all(batch.map((call) => input.execute(call)));
        batch.forEach((call, n) => {
          const answer = answers[n]!;
          const content = JSON.stringify(answer.content);
          const isError = !!answer.isError;
          results.push({ type: 'tool_result', callId: call.id, content, isError });
          toolCalls.push({ ...call, round: rounds, content, isError, stop: !!answer.stop });
          if (answer.stop) stop = true;
          if (answer.harder) harder = true;
        });
        i = next;
      }
      messages.push({ role: 'user', content: results });
      if (stop) return end('end_turn');
      // From these results on: the model reads them, and everything after, thinking harder.
      if (harder && input.thinkHarder && !effortFrom) {
        effortFrom = { at: messages.length - 1, effort: input.thinkHarder };
        input.onThinkHarder?.();
      }
    }
  } catch (e) {
    return end(e instanceof AiProviderError && e.code === 'aborted' ? 'aborted' : 'error', e);
  }
}
