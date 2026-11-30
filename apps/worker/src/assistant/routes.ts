import { randomUUID } from 'node:crypto';
import rateLimit from '@fastify/rate-limit';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import {
  ADDON_SERVER_MODULES,
  addonAiToolByName,
  ASSISTANT_PICTURE_EDGE,
  ASSISTANT_FILES_MAX_BASE64,
  ASSISTANT_PICTURE_MAX_BASE64,
  ASSISTANT_PICTURES_MAX,
  AssistantAskInput,
  AssistantDecisionInput,
  AssistantWarmInput,
  assistantConsentOf,
  assistantToolByName,
  FILE_KEEP_DAYS,
  HfosError,
  screenPlace,
  type AddonServerModule,
  type AssistantEvent,
  type Catalog,
  type HumanActor,
} from '@hfos/core/server';
import { asUser } from '@hfos/db/client';
import { users } from '@hfos/db/schema';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { authenticate, parseBody, requirePermission, type HttpDeps } from '../http/common';
import { openStream } from '../http/sse';
import { ADDON_WORKER_MODULES } from '../addons/modules';
import type { AddonWorkerModule } from '../addons/types';
import { filesForModel } from './attachments';
import { FILES_BUCKET, madeFileGone, madeFilePath } from './files-out/store';
import { madeFileName } from './tools-files-out';
import { personQuery, questionContext } from './context';
import { uprightJpeg } from '../contacts/card-picture';
import {
  ask,
  SHUTTING_DOWN,
  warmUp,
  type AssistantModelPicture,
  type ToolContext,
  type ToolExecutor,
} from './runtime';
import { addonActionToolByName } from './tools-addons';
import { screenActionToolByName } from './tools-screen-actions';
import * as store from './store';
import type { AiProvider } from '@hfos/ai';

/**
 * What the worker needs to answer: a model and the tools' hands. Each business's daily AI limit is its own, in the
 * database (ai/budget.ts), and each question is charged to its balance (`deps.wallet`).
 */
export interface AssistantServices {
  readonly provider: AiProvider;
  readonly tools: ToolExecutor;
  /** The add-ons whose operations can be tools (default: every one HandsFreeOS ships; tests bring their own). */
  readonly addons?: readonly AddonServerModule[];
  /** The add-on catalogue the model's directory is written from (default: HandsFreeOS's). */
  readonly addonCatalog?: Catalog;
  /** The add-ons' worker halves, whose actions can be tools (default: every one HandsFreeOS ships). */
  readonly workerAddons?: readonly AddonWorkerModule[];
}

/**
 * The person's OK to send what they ask about to an AI service (assistant.consent), read as them. Without it the
 * question isn't asked: a refusal the panels answer with the consent step (disposition "ask").
 */
async function assertConsented(deps: HttpDeps, actor: HumanActor): Promise<void> {
  const consent = await consentOf(deps, actor);
  if (consent.needed)
    throw new HfosError(
      'rule_violation',
      409,
      'The Assistant sends what you ask about to an AI service to answer you. Say OK once, on the web or your phone, and it won’t ask again.',
      { version: consent.version, command: 'assistant.consent' },
      'assistant_consent_required',
    );
}

async function consentOf(deps: HttpDeps, actor: HumanActor) {
  const [me] = await asUser(deps.httpDb, actor.claims, (tx) =>
    tx.select({ settings: users.settings }).from(users).where(eq(users.id, actor.userId)),
  );
  return assistantConsentOf(me?.settings);
}

/**
 * When each person last had the AI read ahead, on this machine: once in 50 minutes is enough, since the provider
 * keeps what it read for an hour (`cacheHour`), and every question in between starts the hour again.
 */
const warmed = new Map<string, number>();
const WARM_EVERY_MS = 50 * 60_000;
/** Warm-ups one address may ask for a minute: it spends AI, like the worker's other AI routes. */
export const WARMS_PER_MINUTE = 12;
/** Downloads of files the Assistant made, a minute, from one address. */
export const FILE_LINKS_PER_MINUTE = 30;
/**
 * Questions one address may ask a minute. Each spends AI and may carry pictures to open and links to fetch; a person
 * has one answer going at a time, so this only stops a script, and leaves room for a busy office on one address.
 */
export const ASKS_PER_MINUTE = 30;

/** The most a question may weigh: its pictures and files, and room for the words and everything else it carries. */
export const ASK_BODY_LIMIT =
  ASSISTANT_PICTURES_MAX * ASSISTANT_PICTURE_MAX_BASE64 + ASSISTANT_FILES_MAX_BASE64 + 256 * 1024;

/**
 * Pictures sent with a question, as the model is shown them: turned upright (a phone photo's EXIF), no bigger than
 * ASSISTANT_PICTURE_EDGE on their longest side, and JPEGs, whatever the apps sent. One that can't be opened refuses
 * the question before anything is asked, so nothing is half-read.
 */
export async function picturesForModel(
  pictures: readonly { readonly data: string }[],
): Promise<AssistantModelPicture[]> {
  const out: AssistantModelPicture[] = [];
  for (const [i, picture] of pictures.entries()) {
    try {
      const { jpeg } = await uprightJpeg(
        Buffer.from(picture.data, 'base64'),
        ASSISTANT_PICTURE_EDGE,
      );
      out.push({ mediaType: 'image/jpeg', data: jpeg.toString('base64') });
    } catch {
      throw HfosError.rule(
        'picture_unreadable',
        400,
        pictures.length > 1
          ? `Picture ${i + 1} couldn’t be opened. Take it again, or send a screenshot or a JPEG or PNG instead.`
          : 'That picture couldn’t be opened. Take it again, or send a screenshot or a JPEG or PNG instead.',
      );
    }
  }
  return out;
}

/** Runs in progress on this machine, so Stop can reach them. */
const running = new Map<string, { readonly userId: string; readonly stop: AbortController }>();

/**
 * Every question being answered on this machine, whether or not anyone is still listening (most people ask and
 * leave), so a shutdown can let them finish: `settleAssistantRuns`.
 */
const answering = new Set<{ readonly stop: AbortController; readonly done: Promise<void> }>();

/** After a shutdown's grace runs out, how long the answers it stopped get to save their line. */
const SAVE_AFTER_STOP_MS = 5_000;

/**
 * For a shutdown (main.ts): waits up to `graceMs` for the questions being answered here to finish and save. Any
 * still going then are stopped, and each saves what it had with a line saying an update cut it off
 * (`CUT_OFF_BY_UPDATE`), so the person comes back to that rather than to a question with nothing under it. Answers
 * how many were going.
 */
export async function settleAssistantRuns(graceMs: number): Promise<number> {
  const going = [...answering];
  if (!going.length) return 0;
  const all = () => Promise.allSettled(going.map((a) => a.done));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = await Promise.race([
    all().then(() => false),
    new Promise<boolean>((done) => (timer = setTimeout(() => done(true), graceMs))),
  ]);
  clearTimeout(timer);
  if (late) {
    for (const a of going) a.stop.abort(SHUTTING_DOWN);
    await Promise.race([all(), new Promise((done) => setTimeout(done, SAVE_AFTER_STOP_MS))]);
  }
  return going.length;
}

export function registerAssistantRoutes(
  app: FastifyInstance,
  deps: HttpDeps,
  assistant: AssistantServices | null,
): void {
  const notConfigured = () =>
    HfosError.rule(
      'assistant_not_configured',
      503,
      'The Assistant hasn’t been set up for HandsFreeOS yet, so it can’t answer. Everything else works as usual.',
    );

  async function askRoute(req: FastifyRequest, reply: FastifyReply) {
    const receivedAt = Date.now();
    const actor = await authenticate(deps, req);
    const input = parseBody(AssistantAskInput, req.body);
    await requirePermission(deps, actor.userId, input.workspaceId, 'assistant.use');
    if (!assistant) throw notConfigured();
    await assertConsented(deps, actor);
    const pictures = await picturesForModel(input.pictures);
    const files = await filesForModel(input.files);
    const context = await questionContext(
      deps.httpDb,
      actor,
      input.workspaceId,
      input.page,
      randomUUID(),
      new Date(),
      {
        modules: assistant.addons,
        catalog: assistant.addonCatalog,
        workerModules: assistant.workerAddons,
      },
    );
    // The screen they asked from, named as the maps name it, so "this" can mean the page or setting that's open.
    const prompt = {
      ...context.prompt,
      place: screenPlace(input.path, context.places),
      ...(input.spoken ? { spoken: true } : {}),
      // Asked on the phone: its ways first, and the web app's address for what only the web does.
      ...(input.app === 'phone'
        ? {
            fromPhone: {
              webApp: deps.webUrl,
              accountPage: `${deps.webUrl}/app/w/${input.workspaceId}/settings`,
            },
          }
        : {}),
      // Asked on the phone: what its Changes on this phone shows, which never reached HandsFreeOS.
      ...(input.deviceChanges ? { deviceChanges: input.deviceChanges } : {}),
    };
    const stream = openStream<AssistantEvent>(reply);
    const stop = new AbortController();
    let runId: string | null = null;
    const answer = async () => {
      try {
        // The run finishes and saves even if the browser or the phone app goes away; only Stop ends it early (and
        // a shutdown, once its grace runs out: settleAssistantRuns).
        await ask(
          {
            db: deps.httpDb,
            provider: assistant.provider,
            tools: assistant.tools,
            wallet: deps.wallet,
            log: deps.log,
          },
          {
            actor,
            workspaceId: input.workspaceId,
            organizationId: context.organizationId,
            ...(input.threadId ? { threadId: input.threadId } : {}),
            text: input.text,
            ...(pictures.length ? { pictures } : {}),
            ...(files.length ? { files } : {}),
            page: input.page,
            tools: context.tools,
            prompt,
            receivedAt,
          },
          (event) => {
            if (event.type === 'run') {
              runId = event.runId;
              running.set(event.runId, { userId: actor.userId, stop });
            }
            stream.send(event);
          },
          stop.signal,
        );
      } catch (e) {
        const busyElsewhere = e instanceof HfosError && e.rule === 'already_running';
        if (!busyElsewhere && !(e instanceof HfosError))
          deps.log.error({ err: e }, 'assistant question failed');
        stream.send({
          type: 'error',
          code: busyElsewhere ? 'already_running' : 'failed',
          message:
            e instanceof HfosError
              ? e.message
              : 'Something went wrong on our side. Try again in a minute.',
        });
      } finally {
        if (runId) running.delete(runId);
        stream.end();
      }
    };
    const entry = { stop, done: answer() };
    answering.add(entry);
    try {
      await entry.done;
    } finally {
      answering.delete(entry);
    }
  }

  /**
   * A question, and the panel opening. Both spend AI, so each address is held to a number a minute (ASKS_PER_MINUTE,
   * WARMS_PER_MINUTE), on top of each business's daily AI limit.
   *
   * The panel opened: while the person types, the AI reads the instructions, their tools and the business ahead of
   * the question, so the answer starts sooner (runtime.ts, warmUp). Best effort and quiet: without their OK to use
   * the AI service, or within 50 minutes of the last one, nothing is sent; anything that goes wrong is only logged.
   */
  void app.register(async (scoped) => {
    await scoped.register(rateLimit, {
      global: false,
      errorResponseBuilder: () =>
        new HfosError(
          'rule_violation',
          429,
          'That’s a lot of requests in a row. Wait a minute and try again.',
          undefined,
          'rate_limited',
        ),
    });
    scoped.post(
      '/v1/assistant/messages',
      {
        bodyLimit: ASK_BODY_LIMIT,
        config: { rateLimit: { max: ASKS_PER_MINUTE, timeWindow: 60_000 } },
      },
      (req, reply) => askRoute(req, reply),
    );
    scoped.post(
      '/v1/assistant/warm',
      { config: { rateLimit: { max: WARMS_PER_MINUTE, timeWindow: 60_000 } } },
      (req) => warmRoute(req),
    );
    scoped.post(
      '/v1/assistant/files/link',
      { config: { rateLimit: { max: FILE_LINKS_PER_MINUTE, timeWindow: 60_000 } } },
      (req) => fileLinkRoute(req),
    );
  });

  async function warmRoute(req: FastifyRequest) {
    const actor = await authenticate(deps, req);
    const input = parseBody(AssistantWarmInput, req.body);
    await requirePermission(deps, actor.userId, input.workspaceId, 'assistant.use');
    if (!assistant?.provider.warm) return { warmed: false };
    const key = `${input.workspaceId}:${actor.userId}`;
    const now = Date.now();
    if (now - (warmed.get(key) ?? 0) < WARM_EVERY_MS) return { warmed: false };
    if ((await consentOf(deps, actor)).needed) return { warmed: false };
    warmed.set(key, now);
    for (const [k, at] of warmed) if (now - at >= WARM_EVERY_MS) warmed.delete(k);
    try {
      const context = await questionContext(
        deps.httpDb,
        actor,
        input.workspaceId,
        null,
        randomUUID(),
        new Date(),
        {
          modules: assistant.addons,
          catalog: assistant.addonCatalog,
          workerModules: assistant.workerAddons,
        },
      );
      const done = await warmUp(
        { db: deps.httpDb, provider: assistant.provider, wallet: deps.wallet, log: deps.log },
        {
          userId: actor.userId,
          workspaceId: input.workspaceId,
          organizationId: context.organizationId,
          tools: context.tools,
          prompt: context.prompt,
        },
      );
      return { warmed: done };
    } catch (e) {
      warmed.delete(key);
      deps.log.warn({ err: e }, 'assistant warm-up failed');
      return { warmed: false };
    }
  }

  app.post<{ Params: { id: string } }>('/v1/assistant/runs/:id/stop', async (req) => {
    const actor = await authenticate(deps, req);
    const run = running.get(req.params.id);
    if (run && run.userId === actor.userId) run.stop.abort();
    return { stopping: !!run && run.userId === actor.userId };
  });

  /** The card's tool call, if it is this person's; their permission is checked on the way in. */
  async function ownCall(req: FastifyRequest<{ Params: { id: string } }>) {
    const actor = await authenticate(deps, req);
    const input = parseBody(AssistantDecisionInput, req.body);
    await requirePermission(deps, actor.userId, input.workspaceId, 'assistant.use');
    if (!assistant) throw notConfigured();
    const scope = { workspaceId: input.workspaceId, organizationId: '' };
    const call = await store.getToolCall(deps.httpDb, scope, req.params.id);
    // An add-on's card is confirmed with its tool whether or not the add-on still runs: the kernel checks that, and
    // the permission, when it runs, and a card for an add-on turned off since says so. A screen's own command is
    // found the same way, by its tool's name.
    const tool = call
      ? (assistantToolByName.get(call.tool) ??
        screenActionToolByName(call.tool) ??
        addonAiToolByName(assistant.addons ?? ADDON_SERVER_MODULES, call.tool) ??
        addonActionToolByName(assistant.workerAddons ?? ADDON_WORKER_MODULES, call.tool))
      : undefined;
    if (!call || call.user_id !== actor.userId || !tool)
      throw HfosError.notFound(
        'That card isn’t there anymore. Ask the Assistant again for a fresh one.',
      );
    const ctx = await toolContext(actor, input.workspaceId);
    return { actor, input, scope, call, tool, ctx, executor: assistant.tools };
  }

  async function toolContext(actor: HumanActor, workspaceId: string): Promise<ToolContext> {
    const correlationId = randomUUID();
    const { workspace } = await personQuery<{
      workspace: { timezone: string; organizationId: string };
    }>(deps.httpDb, 'workspace.get', { workspaceId }, actor, correlationId);
    return {
      actor,
      workspaceId,
      organizationId: workspace.organizationId,
      correlationId,
      timezone: workspace.timezone,
    };
  }

  const out = (
    id: string,
    tool: string,
    status: string,
    outcome: string | null,
    href: string | null,
    error: string | null,
    undone = false,
  ) => ({
    id,
    tool,
    status,
    outcome,
    href,
    error,
    undone,
  });

  /** A refused card says first that nothing changed, then why, unless the refusal says so already. */
  const nothingChanged = (message: string) =>
    /nothing (was|has been) (changed|done|saved)/i.test(message)
      ? message
      : `Nothing was changed. ${message}`;

  app.post<{ Params: { id: string } }>('/v1/assistant/tool-calls/:id/confirm', async (req) => {
    const { input, scope, call, tool, ctx, executor } = await ownCall(req);
    if (!(await store.claimToolCall(deps.httpDb, scope, call.id, 'confirmed')))
      throw HfosError.conflict(
        'This card was already answered, or it expired. Ask again for a fresh one.',
        'already_answered',
      );
    try {
      const done = await executor.commit(tool, call.arguments, ctx, {
        toolCallId: call.id,
        ...(input.lostReason ? { lostReason: input.lostReason } : {}),
      });
      // Kept with the call, for the model's later questions: what the card says and what the command answered. A
      // link or code shown only once is never kept: it goes back to this card alone, this once.
      await store.updateToolCall(deps.httpDb, scope, call.id, {
        status: 'confirmed',
        result: {
          outcome: done.outcome,
          href: done.href,
          command: done.command,
          ...(done.answer !== undefined ? { answer: done.answer } : {}),
        },
      });
      return out(call.id, call.tool, 'confirmed', done.shownOnce ?? done.outcome, done.href, null);
    } catch (e) {
      const message =
        e instanceof HfosError
          ? nothingChanged(e.message)
          : 'Something went wrong on our side, so nothing was changed. Try again in a minute.';
      if (!(e instanceof HfosError))
        deps.log.error({ err: e, toolCallId: call.id }, 'assistant confirm failed');
      await store.updateToolCall(deps.httpDb, scope, call.id, { status: 'failed', error: message });
      return out(call.id, call.tool, 'failed', null, null, message);
    }
  });

  app.post<{ Params: { id: string } }>('/v1/assistant/tool-calls/:id/cancel', async (req) => {
    const { scope, call } = await ownCall(req);
    if (!(await store.claimToolCall(deps.httpDb, scope, call.id, 'cancelled')))
      throw HfosError.conflict(
        'This card was already answered, or it expired, so there’s nothing to cancel.',
        'already_answered',
      );
    return out(call.id, call.tool, 'cancelled', null, null, null);
  });

  // Tasks and notes the Assistant added on its own can be taken back.
  app.post<{ Params: { id: string } }>('/v1/assistant/tool-calls/:id/undo', async (req) => {
    const { scope, call, tool, ctx, executor } = await ownCall(req);
    const record = call.result ?? {};
    if (call.status !== 'done' || call.autonomy !== 'auto' || record['undone'])
      throw HfosError.conflict(
        record['undone']
          ? 'This was already undone.'
          : call.autonomy !== 'auto'
            ? 'Only what the Assistant did on its own can be undone here. Change this one from its own page instead.'
            : 'This didn’t go through, so there’s nothing to undo.',
        'nothing_to_undo',
      );
    const outcome = await executor.undo(tool, record, ctx);
    await store.updateToolCall(deps.httpDb, scope, call.id, {
      status: 'done',
      result: { ...record, undone: true, outcome },
    });
    return out(call.id, call.tool, 'done', outcome, null, null, true);
  });

  /**
   * Download on a file the Assistant made (tools-files-out.ts): a link to it for five minutes, saving it under its
   * name. Only the person who asked gets one: the file is kept under their own id (files-out/store.ts), so anyone
   * else's key opens nothing.
   */
  async function fileLinkRoute(req: FastifyRequest) {
    const actor = await authenticate(deps, req);
    const input = parseBody(MadeFileLinkInput, req.body);
    await requirePermission(deps, actor.userId, input.workspaceId, 'assistant.use');
    const path = madeFilePath(input.workspaceId, actor.userId, input.fileKey);
    if (
      !path ||
      madeFileGone(input.fileKey, Date.now()) ||
      !(await deps.store.exists(FILES_BUCKET, path))
    )
      throw HfosError.notFound(
        `That file is gone: files are kept ${FILE_KEEP_DAYS} days. Ask the Assistant for it again to make a fresh one.`,
      );
    const name = await madeFileName(deps.httpDb, actor.claims, input.workspaceId, input.fileKey);
    return { url: await deps.store.signedUrl(FILES_BUCKET, path, 300, { download: name }), name };
  }
}

const MadeFileLinkInput = z.object({
  workspaceId: z.uuid(),
  fileKey: z.string().regex(/^\d{8}_[0-9a-f-]{36}\.(?:xlsx|csv|pdf)$/),
});
