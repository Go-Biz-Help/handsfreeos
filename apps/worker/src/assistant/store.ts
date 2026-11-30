import { HfosError, uuidArray } from '@hfos/core/server';
import { asWorker, rows, sql, type Db } from '@hfos/db/client';
import type { AiUsage } from '@hfos/ai';

/** The worker's writes for the Assistant: threads, runs, messages and tool calls, inside one workspace. */
export interface Scope {
  readonly workspaceId: string;
  readonly organizationId: string;
}

export interface StartedRun {
  readonly runId: string;
  readonly threadId: string;
  readonly correlationId: string;
}

/** A new chat's name: its first question, or what came with it when that was only a picture or a file. */
const title = (question: string, pictures = 0, files: readonly string[] = []) => {
  const t = question.replace(/\s+/g, ' ').trim();
  if (!t && files.length) return files.length > 1 ? 'Files' : files[0]!.slice(0, 60);
  if (!t) return pictures > 1 ? 'Pictures' : 'A picture';
  return t.length > 60 ? `${t.slice(0, 57).trimEnd()}…` : t;
};

/** Opens (or continues) a thread, starts a run and saves the question. One run per person at a time. */
export async function startRun(
  db: Db,
  scope: Scope,
  input: {
    readonly userId: string;
    readonly threadId?: string;
    readonly question: string;
    /** How many pictures came with it: kept in the message's context, never the pictures themselves. */
    readonly pictures?: number;
    /** The names of the files that came with it: kept the same way, never the files themselves. */
    readonly files?: readonly string[];
    readonly context: Record<string, unknown>;
    readonly model: string;
    readonly correlationId: string;
  },
): Promise<StartedRun> {
  return asWorker(db, scope, async (tx) => {
    // A run a crash left behind would block the person forever.
    await tx.execute(sql`update app.assistant_runs set status = 'failed', error = 'Interrupted', ended_at = now()
      where user_id = ${input.userId} and status = 'running' and started_at < now() - interval '5 minutes'`);
    let threadId: string | undefined;
    if (input.threadId) {
      const [t] = await rows<{ id: string }>(
        tx,
        sql`select id from app.assistant_threads where id = ${input.threadId} and user_id = ${input.userId}
              and workspace_id = ${scope.workspaceId} and archived_at is null`,
      );
      if (!t) throw HfosError.notFound('That chat is gone. Start a new one.');
      threadId = t.id;
    } else {
      const [t] = await rows<{ id: string }>(
        tx,
        sql`insert into app.assistant_threads (workspace_id, user_id, title)
            values (${scope.workspaceId}, ${input.userId}, ${title(input.question, input.pictures, input.files)}) returning id`,
      );
      threadId = t!.id;
    }
    const running = await rows<{ id: string }>(
      tx,
      sql`select id from app.assistant_runs where user_id = ${input.userId} and status = 'running'`,
    );
    if (running.length)
      throw HfosError.conflict(
        'The Assistant is still answering your last question, maybe in another tab. Wait for it to finish, then ask again.',
        'already_running',
      );
    const [run] = await rows<{ id: string }>(
      tx,
      sql`insert into app.assistant_runs (workspace_id, user_id, thread_id, model, correlation_id)
          values (${scope.workspaceId}, ${input.userId}, ${threadId}, ${input.model}, ${input.correlationId}) returning id`,
    );
    await tx.execute(sql`insert into app.assistant_messages (workspace_id, user_id, thread_id, role, text, context, run_id)
      values (${scope.workspaceId}, ${input.userId}, ${threadId}, 'user', ${input.question},
              ${JSON.stringify({
                ...input.context,
                ...(input.pictures ? { pictures: input.pictures } : {}),
                ...(input.files?.length ? { files: input.files } : {}),
              })}::jsonb,
              ${run!.id})`);
    await tx.execute(
      sql`update app.assistant_threads set last_message_at = now() where id = ${threadId}`,
    );
    return { runId: run!.id, threadId, correlationId: input.correlationId };
  });
}

export async function finishRun(
  db: Db,
  scope: Scope,
  runId: string,
  end: {
    readonly status: 'done' | 'failed' | 'cancelled';
    readonly usage: AiUsage;
    readonly toolRounds: number;
    readonly error?: string | null;
  },
): Promise<void> {
  await asWorker(db, scope, (tx) =>
    tx.execute(sql`update app.assistant_runs set status = ${end.status}, ended_at = now(),
      input_tokens = ${end.usage.inputTokens}, output_tokens = ${end.usage.outputTokens},
      cache_read_tokens = ${end.usage.cacheReadTokens}, cache_write_tokens = ${end.usage.cacheWriteTokens},
      cache_write_hour_tokens = ${end.usage.cacheWriteHourTokens ?? 0},
      tool_rounds = ${end.toolRounds}, error = ${end.error ? end.error.slice(0, 2000) : null}
      where id = ${runId}`),
  );
}

/**
 * Adds one model call's tokens to a run still going, so the daily limit counts them before the run ends (the
 * business's other questions, and this one's next call, see them). finishRun then writes the run's total.
 */
export async function addRunUsage(
  db: Db,
  scope: Scope,
  runId: string,
  usage: AiUsage,
): Promise<void> {
  await asWorker(db, scope, (tx) =>
    tx.execute(sql`update app.assistant_runs set
      input_tokens = input_tokens + ${usage.inputTokens}, output_tokens = output_tokens + ${usage.outputTokens},
      cache_read_tokens = cache_read_tokens + ${usage.cacheReadTokens},
      cache_write_tokens = cache_write_tokens + ${usage.cacheWriteTokens},
      cache_write_hour_tokens = cache_write_hour_tokens + ${usage.cacheWriteHourTokens ?? 0}
      where id = ${runId}`),
  );
}

export async function saveAnswer(
  db: Db,
  scope: Scope,
  input: {
    readonly userId: string;
    readonly threadId: string;
    readonly runId: string;
    readonly text: string;
    readonly cards: readonly unknown[];
  },
): Promise<string> {
  return asWorker(db, scope, async (tx) => {
    const [m] = await rows<{ id: string }>(
      tx,
      sql`insert into app.assistant_messages (workspace_id, user_id, thread_id, role, text, cards, run_id)
          values (${scope.workspaceId}, ${input.userId}, ${input.threadId}, 'assistant', ${input.text.slice(0, 20000)},
                  ${JSON.stringify(input.cards)}::jsonb, ${input.runId}) returning id`,
    );
    await tx.execute(
      sql`update app.assistant_threads set last_message_at = now() where id = ${input.threadId}`,
    );
    return m!.id;
  });
}

export interface ToolCallRow {
  readonly id: string;
  readonly user_id: string;
  readonly thread_id: string;
  readonly run_id: string;
  readonly provider_call_id: string | null;
  readonly tool: string;
  readonly arguments: Record<string, unknown>;
  readonly autonomy: 'auto' | 'confirm';
  readonly status: string;
  readonly result: Record<string, unknown> | null;
  readonly error: string | null;
}

export async function recordToolCall(
  db: Db,
  scope: Scope,
  input: {
    readonly userId: string;
    readonly threadId: string;
    readonly runId: string;
    readonly providerCallId: string;
    readonly tool: string;
    readonly arguments: Record<string, unknown>;
    readonly autonomy: 'auto' | 'confirm';
    readonly status: string;
    readonly result?: unknown;
    readonly error?: string | null;
    readonly command?: string | null;
    readonly correlationId: string;
  },
): Promise<string> {
  const [row] = await asWorker(db, scope, (tx) =>
    rows<{ id: string }>(
      tx,
      sql`insert into app.assistant_tool_calls (workspace_id, user_id, thread_id, run_id, provider_call_id, tool,
            arguments, autonomy, status, result, error, command, correlation_id)
          values (${scope.workspaceId}, ${input.userId}, ${input.threadId}, ${input.runId}, ${input.providerCallId},
            ${input.tool}, ${JSON.stringify(input.arguments)}::jsonb, ${input.autonomy}, ${input.status},
            ${input.result == null ? null : JSON.stringify(input.result)}::jsonb, ${input.error ?? null},
            ${input.command ?? null}, ${input.correlationId})
          returning id`,
    ),
  );
  return row!.id;
}

export async function updateToolCall(
  db: Db,
  scope: Scope,
  id: string,
  patch: {
    readonly status: string;
    readonly result?: unknown;
    readonly error?: string | null;
    readonly confirmed?: boolean;
  },
): Promise<void> {
  await asWorker(db, scope, (tx) =>
    tx.execute(sql`update app.assistant_tool_calls set status = ${patch.status},
      result = coalesce(${patch.result == null ? null : JSON.stringify(patch.result)}::jsonb, result),
      error = ${patch.error ?? null},
      confirmed_at = case when ${!!patch.confirmed} then now() else confirmed_at end
      where id = ${id}`),
  );
}

export async function getToolCall(db: Db, scope: Scope, id: string): Promise<ToolCallRow | null> {
  const [row] = await asWorker(db, scope, (tx) =>
    rows<ToolCallRow & Record<string, unknown>>(
      tx,
      sql`select id, user_id, thread_id, run_id, provider_call_id, tool, arguments, autonomy, status, result, error
          from app.assistant_tool_calls where id = ${id} and workspace_id = ${scope.workspaceId}`,
    ),
  );
  return row ?? null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * When a card was drawn, so a change that gathers what waits (Accept all) takes only what its card listed, never
 * something that arrived after. Null for a call that was never kept.
 */
export async function toolCallDrawnAt(db: Db, scope: Scope, id: string): Promise<Date | null> {
  if (!UUID.test(id)) return null;
  const [row] = await asWorker(db, scope, (tx) =>
    rows<{ created_at: Date | string }>(
      tx,
      sql`select created_at from app.assistant_tool_calls
          where id = ${id} and workspace_id = ${scope.workspaceId}`,
    ),
  );
  return row ? new Date(row.created_at) : null;
}

/**
 * The screen the question that drew a card was asked from (`screen` in its context, the app's own route words and ids
 * after /app/w/<workspaceId>): null when it wasn't kept.
 */
export async function toolCallScreen(db: Db, scope: Scope, id: string): Promise<string | null> {
  if (!UUID.test(id)) return null;
  const [row] = await asWorker(db, scope, (tx) =>
    rows<{ screen: string | null }>(
      tx,
      sql`select m.context ->> 'screen' as screen
          from app.assistant_tool_calls c
          join app.assistant_messages m on m.run_id = c.run_id and m.role = 'user'
          where c.id = ${id} and c.workspace_id = ${scope.workspaceId}
          limit 1`,
    ),
  );
  return row?.screen ?? null;
}

/** Moves a waiting card to its answer, once: a double click or a second tab finds it already answered. */
export async function claimToolCall(
  db: Db,
  scope: Scope,
  id: string,
  to: 'confirmed' | 'cancelled',
): Promise<boolean> {
  const claimed = await asWorker(db, scope, (tx) =>
    rows<{ id: string }>(
      tx,
      sql`update app.assistant_tool_calls set status = ${to},
            confirmed_at = case when ${to} = 'confirmed' then now() else confirmed_at end
          where id = ${id} and status = 'awaiting_confirmation' returning id`,
    ),
  );
  return claimed.length === 1;
}

/**
 * Cards keep waiting while the person asks other things (a follow-up mid-voice shouldn't throw them away), until a
 * newer answer shows cards of its own: those replace every card still waiting from before, so only the newest set can
 * be confirmed and nothing they didn't OK ever runs.
 */
export async function replaceWaiting(
  db: Db,
  scope: Scope,
  threadId: string,
  runId: string,
): Promise<void> {
  await asWorker(db, scope, (tx) =>
    tx.execute(sql`update app.assistant_tool_calls set status = 'expired'
      where thread_id = ${threadId} and run_id <> ${runId} and status = 'awaiting_confirmation'`),
  );
}

/** The file names kept in a question's context, whatever shape the row has. */
const fileNames = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((n): n is string => typeof n === 'string').slice(0, 10) : [];

export interface HistoryItem {
  readonly role: 'user' | 'assistant';
  readonly text: string;
  /** How many pictures came with a question (0 for an answer). */
  readonly pictures: number;
  /** The names of the files that came with a question (none for an answer). */
  readonly files: readonly string[];
  readonly actions: readonly {
    readonly tool: string;
    readonly status: string;
    readonly result: unknown;
    /** Why it failed, when it did. */
    readonly error?: string | null;
  }[];
}

/** The thread so far for the model: what was said, plus what each answer did (compact, newest last). */
export async function history(
  db: Db,
  scope: Scope,
  threadId: string,
  limit = 20,
): Promise<HistoryItem[]> {
  return asWorker(db, scope, async (tx) => {
    const msgs = await rows<{
      role: 'user' | 'assistant';
      text: string;
      pictures: number;
      files: unknown;
      run_id: string | null;
    }>(
      tx,
      sql`select role, text, pictures, files, run_id from (
            select role, text, coalesce((context->>'pictures')::int, 0) as pictures, context->'files' as files,
                   run_id, created_at, id
            from app.assistant_messages
            where thread_id = ${threadId} order by created_at desc, id desc limit ${limit}
          ) m order by created_at, id`,
    );
    // Only the runs of the messages read, found by the run index (thread_id has none): a long thread's older
    // tool calls are never loaded.
    const runIds = [
      ...new Set(msgs.flatMap((m) => (m.role === 'assistant' && m.run_id ? [m.run_id] : []))),
    ];
    const calls = runIds.length
      ? await rows<{
          run_id: string;
          tool: string;
          status: string;
          result: unknown;
          error: string | null;
        }>(
          tx,
          sql`select run_id, tool, status, result, error from app.assistant_tool_calls
              where run_id = any(${uuidArray(runIds)}) and thread_id = ${threadId}
              order by run_id, created_at`,
        )
      : [];
    return msgs.map((m) => ({
      role: m.role,
      text: m.text,
      pictures: Number(m.pictures) || 0,
      files: fileNames(m.files),
      actions:
        m.role === 'assistant'
          ? calls
              .filter((c) => c.run_id === m.run_id)
              .map((c) => ({
                tool: c.tool,
                status: c.status,
                result: c.result,
                ...(c.status === 'failed' && c.error ? { error: c.error } : {}),
              }))
          : [],
    }));
  });
}
