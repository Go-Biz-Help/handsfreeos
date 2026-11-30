/**
 * The IRS letter a business adds for its texting registration (core's `messaging/irs-letter.ts`): the CP 575 or 147C
 * that gave it its EIN. The AI reads which letter it is, the legal name, the EIN and the date off it; the letter is
 * kept, and the registration's checks hold the typed name and EIN against what it says. When Twilio turns the brand
 * down over the EIN anyway (a new EIN isn't in its databases for up to 90 days), the same letter goes with the appeal.
 *
 * The letter sits in the private `attachments` bucket with no `app.files` row, so nobody can open it with their own
 * session: only through a link from here, for the business (channels.manage) or for staff working its appeal.
 *
 * POST /v1/telephony/irs-letter {workspaceId, name, mimeType, data} → IrsLetterOut
 * POST /v1/telephony/irs-letter/link {workspaceId, letterId, appealId?} → {url}
 * 403 without channels.manage (or support access, with an appeal); 400 when the file can't be opened;
 * 429 `budget_reached` or `rate_limited`; 402 `wallet_empty`; 503 `ai_not_configured` or `ai_busy`; 502 `ai_failed`.
 */
import { randomUUID } from 'node:crypto';
import rateLimit from '@fastify/rate-limit';
import { AI_DOCUMENT_MAX_PAGES, type AiContent } from '@hfos/ai';
import {
  executeCommand,
  executeQuery,
  HfosError,
  IRS_LETTER_ASK,
  IRS_LETTER_MAX_BASE64,
  IRS_LETTER_MAX_BYTES,
  IRS_LETTER_SCHEMA,
  IRS_LETTER_SYSTEM,
  IrsLetterAnswer,
  IrsLetterLinkInput,
  ReadIrsLetterInput,
  readingFromAnswer,
  registrationAppealForStaff,
  registrationRecordLetter,
  workspaceGet,
  type HumanActor,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import type { IrsLetterOut } from '@hfos/core/server';
import {
  AI_BUDGET_MESSAGE,
  AI_BUSY_MESSAGE,
  AI_UNAVAILABLE_MESSAGE,
  AiAskError,
  askStructured,
} from '../ai/ask';
import { uprightJpeg } from '../contacts/card-picture';
import { authenticate, parseBody, requirePermission, type HttpDeps } from '../http/common';
import { systemActor, workerMeta } from '../services';

/** Letters one address may send a minute. The daily AI limit applies on top. */
export const IRS_LETTER_PER_MINUTE = 6;
/** The longest side of a photo the AI sees: about what it reads at, so a bigger picture only costs more. */
const AI_EDGE = 1568;
/** How long a link to a letter works. */
const LINK_SECONDS = 10 * 60;

const BUCKET = 'attachments';
const EXTENSIONS: Readonly<Record<ReadIrsLetterInput['mimeType'], string>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const FAILED =
  'The AI couldn’t read your letter just now. Try again in a minute, or type the date on it instead.';
const UNREADABLE =
  'That file couldn’t be opened. Add the letter again as a PDF, or a clear photo of it.';
const TOO_BIG = 'That file is over 10 MB. Add a smaller PDF, or a photo of the letter.';

function aiError(e: unknown): unknown {
  if (!(e instanceof AiAskError)) return e;
  switch (e.code) {
    case 'ai_unavailable':
      return HfosError.rule('ai_not_configured', 503, AI_UNAVAILABLE_MESSAGE);
    case 'budget_reached':
      return HfosError.rule('budget_reached', 429, e.message || AI_BUDGET_MESSAGE);
    case 'wallet_empty':
      return HfosError.rule('wallet_empty', 402, e.message);
    case 'provider_error':
      return e.retryable
        ? HfosError.rule('ai_busy', 503, AI_BUSY_MESSAGE)
        : HfosError.rule('ai_failed', 502, FAILED);
    case 'bad_output':
      return HfosError.rule('ai_failed', 502, FAILED);
  }
}

/** A rough page count, only so a 300-page upload isn't sent to the model: PDFs mark each page `/Type /Page`. */
export function pdfPages(bytes: Buffer): number {
  return bytes.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g)?.length ?? 0;
}

export type IrsLetterDeps = Pick<HttpDeps, 'httpDb' | 'ai' | 'log' | 'wallet' | 'store'>;

/** Reads the letter with the AI, keeps it, and says what it read. */
export async function readIrsLetter(
  deps: IrsLetterDeps,
  actor: HumanActor,
  input: ReadIrsLetterInput,
): Promise<z.infer<typeof IrsLetterOut>> {
  await requirePermission(deps, actor.userId, input.workspaceId, 'channels.manage');
  const bytes = Buffer.from(input.data, 'base64');
  if (bytes.length > IRS_LETTER_MAX_BYTES) throw HfosError.rule('letter_too_big', 413, TOO_BIG);

  let file: AiContent;
  if (input.mimeType === 'application/pdf') {
    if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-')
      throw HfosError.rule('letter_unreadable', 400, UNREADABLE);
    const pages = pdfPages(bytes);
    if (pages > AI_DOCUMENT_MAX_PAGES)
      throw HfosError.rule(
        'letter_too_long',
        400,
        `That PDF has ${pages} pages. Add just the IRS letter: it’s one or two pages.`,
      );
    file = {
      type: 'document',
      mediaType: 'application/pdf',
      data: bytes.toString('base64'),
      title: input.name,
      ...(pages ? { pages } : {}),
    };
  } else {
    let upright: Awaited<ReturnType<typeof uprightJpeg>>;
    try {
      upright = await uprightJpeg(bytes, AI_EDGE);
    } catch {
      throw HfosError.rule('letter_unreadable', 400, UNREADABLE);
    }
    file = { type: 'image', mediaType: 'image/jpeg', data: upright.jpeg.toString('base64') };
  }

  if (!deps.ai.provider) throw HfosError.rule('ai_not_configured', 503, AI_UNAVAILABLE_MESSAGE);
  const { workspace } = await executeQuery(
    deps.httpDb,
    workspaceGet,
    { workspaceId: input.workspaceId },
    actor,
    { correlationId: randomUUID(), channel: 'web' },
  );
  const scope = { workspaceId: input.workspaceId, organizationId: workspace.organizationId };
  let answer: IrsLetterAnswer;
  try {
    ({ value: answer } = await askStructured(
      { db: deps.httpDb, ai: deps.ai, log: deps.log, wallet: deps.wallet },
      scope,
      {
        system: IRS_LETTER_SYSTEM,
        messages: [{ role: 'user', content: [file, { type: 'text', text: IRS_LETTER_ASK }] }],
        schema: IRS_LETTER_SCHEMA,
        zod: IrsLetterAnswer,
        maxTokens: 600,
        usage: { source: 'irs_letter', userId: actor.userId },
      },
    ));
  } catch (e) {
    throw aiError(e);
  }

  const letterId = randomUUID();
  const objectPath = `${input.workspaceId}/registration-letters/${letterId}/letter.${EXTENSIONS[input.mimeType]}`;
  await deps.store.upload(BUCKET, objectPath, bytes, input.mimeType);
  try {
    const { output } = await executeCommand(
      deps.httpDb,
      registrationRecordLetter,
      {
        workspaceId: input.workspaceId,
        letterId,
        objectPath,
        name: input.name,
        mimeType: input.mimeType,
        sizeBytes: bytes.length,
        reading: readingFromAnswer(answer),
        uploadedBy: actor.userId,
      },
      systemActor(scope, actor.userId),
      workerMeta(),
    );
    return output;
  } catch (e) {
    await deps.store.remove(BUCKET, objectPath).catch(() => undefined);
    throw e;
  }
}

/** A short link to open a letter: for the business that added it, or for staff working its appeal. */
export async function irsLetterLink(
  deps: Pick<HttpDeps, 'httpDb' | 'store'>,
  actor: HumanActor,
  input: z.infer<typeof IrsLetterLinkInput>,
): Promise<{ url: string }> {
  if (input.appealId) {
    const { appeal } = await executeQuery(
      deps.httpDb,
      registrationAppealForStaff,
      { appealId: input.appealId },
      actor,
      { correlationId: randomUUID(), channel: 'web' },
    );
    if (!appeal || appeal.letterId !== input.letterId || appeal.workspaceId !== input.workspaceId)
      throw HfosError.notFound('That letter isn’t with this appeal.');
  } else {
    await requirePermission(deps, actor.userId, input.workspaceId, 'channels.manage');
  }
  const [row] = await asWorker(deps.httpDb, { workspaceId: input.workspaceId }, (tx) =>
    rows<{ object_path: string; name: string }>(
      tx,
      sql`select object_path, name from app.registration_letters
          where id = ${input.letterId} and workspace_id = ${input.workspaceId}`,
    ),
  );
  if (!row || !row.object_path.startsWith(`${input.workspaceId}/`))
    throw HfosError.notFound('That letter isn’t there anymore. Add it again.');
  return { url: await deps.store.signedUrl(BUCKET, row.object_path, LINK_SECONDS) };
}

export async function registerIrsLetterRoutes(app: FastifyInstance, deps: HttpDeps): Promise<void> {
  await app.register(async (scoped) => {
    await scoped.register(rateLimit, {
      global: false,
      errorResponseBuilder: () =>
        new HfosError(
          'rule_violation',
          429,
          'That’s a lot of letters in a row. Wait a minute and try again.',
          undefined,
          'rate_limited',
        ),
    });
    scoped.post(
      '/v1/telephony/irs-letter',
      {
        bodyLimit: IRS_LETTER_MAX_BASE64 + 64 * 1024,
        config: { rateLimit: { max: IRS_LETTER_PER_MINUTE, timeWindow: 60_000 } },
      },
      async (req) => {
        const actor = await authenticate(deps, req);
        return readIrsLetter(deps, actor, parseBody(ReadIrsLetterInput, req.body));
      },
    );
    scoped.post(
      '/v1/telephony/irs-letter/link',
      { config: { rateLimit: { max: 60, timeWindow: 60_000 } } },
      async (req) => {
        const actor = await authenticate(deps, req);
        return irsLetterLink(deps, actor, parseBody(IrsLetterLinkInput, req.body));
      },
    );
  });
}
