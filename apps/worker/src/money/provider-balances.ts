/**
 * What HandsFreeOS has left with the providers it pays ahead (20261027039800, Admin → Money), read every hour.
 *
 * - **Twilio** says it on `Accounts/{sid}/Balance.json`, with the account's own sid and token (the main account's
 *   balance pays for every business's subaccount too).
 * - **Deepgram** says it per project on `projects/{id}/balances`: the key's projects are added up, in dollars.
 * - **fal.ai** says it on `account/billing?expand=credits`, with the key Remove background uses. A key made without
 *   the billing permission is refused: the page then says it hasn't been read, and staff can type it in.
 *
 * Anthropic and OpenAI have no way to ask, so staff type theirs in on the page. Each reading is one row of
 * `platform.provider_balances`; the page works out a day's spend from them. Readings older than 120 days are cleared.
 * A provider that can't be read just now is told in the log and asked again next hour: it never stops the others.
 */
import { asWorker, sql } from '@hfos/db/client';
import type { WorkerEnv } from '../env';
import type { JobHandler, JobMap } from '../jobs';
import { errorMessage } from '../outbox';

export const PROVIDER_BALANCE_JOBS = {
  /** Global, hourly: every provider that can be asked. */
  read: 'provider_balances.read',
} as const;
export const PROVIDER_BALANCE_KEY = 'sweep:provider_balances';

const HOUR = 3_600_000;
const WAIT_MS = 15_000;
const KEEP_DAYS = 120;

export type ReadProvider = 'twilio' | 'deepgram' | 'fal';

/** One provider that can be asked what's left, in cents. */
export interface ProviderBalanceReader {
  readonly provider: ReadProvider;
  read(): Promise<number>;
}

type Fetch = typeof fetch;

/** Dollars as a provider writes them (a number, or "12.34"), as whole cents. */
export function centsOf(value: unknown): number {
  const n = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof n !== 'number' || !Number.isFinite(n))
    throw new Error(`not an amount: ${String(value)}`);
  return Math.round(n * 100);
}

async function askJson(f: Fetch, url: string, headers: Record<string, string>): Promise<unknown> {
  const res = await f(url, { headers, signal: AbortSignal.timeout(WAIT_MS) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export function twilioBalanceReader(
  accountSid: string,
  authToken: string,
  f: Fetch = fetch,
): ProviderBalanceReader {
  const auth = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`;
  return {
    provider: 'twilio',
    async read() {
      const body = record(
        await askJson(
          f,
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Balance.json`,
          { authorization: auth, accept: 'application/json' },
        ),
      );
      return centsOf(body['balance']);
    },
  };
}

export function deepgramBalanceReader(apiKey: string, f: Fetch = fetch): ProviderBalanceReader {
  const headers = { authorization: `Token ${apiKey}`, accept: 'application/json' };
  return {
    provider: 'deepgram',
    async read() {
      const projects = record(await askJson(f, 'https://api.deepgram.com/v1/projects', headers))[
        'projects'
      ];
      const ids = (Array.isArray(projects) ? projects : [])
        .map((p) => record(p)['project_id'])
        .filter((id): id is string => typeof id === 'string' && id.length > 0);
      if (!ids.length) throw new Error('the Deepgram key sees no project');
      let cents = 0;
      for (const id of ids) {
        const balances = record(
          await askJson(
            f,
            `https://api.deepgram.com/v1/projects/${encodeURIComponent(id)}/balances`,
            headers,
          ),
        )['balances'];
        for (const b of Array.isArray(balances) ? balances : []) {
          const units = String(record(b)['units'] ?? 'usd').toLowerCase();
          if (units === 'usd') cents += centsOf(record(b)['amount']);
        }
      }
      return cents;
    },
  };
}

export function falBalanceReader(key: string, f: Fetch = fetch): ProviderBalanceReader {
  return {
    provider: 'fal',
    async read() {
      const body = record(
        await askJson(f, 'https://api.fal.ai/v1/account/billing?expand=credits', {
          authorization: `Key ${key}`,
          accept: 'application/json',
        }),
      );
      return centsOf(record(body['credits'])['current_balance']);
    },
  };
}

/** The providers this worker can ask, from its keys: none locally, where Twilio is the stand-in. */
export function createProviderBalanceReaders(
  env: Pick<
    WorkerEnv,
    | 'telephonyProvider'
    | 'twilioAccountSid'
    | 'twilioAuthToken'
    | 'deepgramApiKey'
    | 'addonPlatformKeys'
  >,
  f: Fetch = fetch,
): ProviderBalanceReader[] {
  const out: ProviderBalanceReader[] = [];
  if (env.telephonyProvider === 'twilio' && env.twilioAccountSid && env.twilioAuthToken)
    out.push(twilioBalanceReader(env.twilioAccountSid, env.twilioAuthToken, f));
  if (env.deepgramApiKey) out.push(deepgramBalanceReader(env.deepgramApiKey, f));
  const fal = env.addonPlatformKeys['design.fal']?.['key']?.trim();
  if (fal) out.push(falBalanceReader(fal, f));
  return out;
}

/** Hourly, for the whole server: each provider asked, and the readings past their time cleared. */
export const readProviderBalances: JobHandler = async (ctx) => {
  const again = { rescheduleAt: new Date(ctx.now + HOUR) };
  const readers = ctx.providerBalances ?? [];
  let read = 0;
  for (const reader of readers) {
    try {
      const cents = await reader.read();
      await asWorker(ctx.db, {}, (tx) =>
        tx.execute(
          sql`insert into platform.provider_balances (provider, balance_cents, source)
              values (${reader.provider}, ${cents}, 'read')`,
        ),
      );
      read += 1;
    } catch (e) {
      // One provider's trouble holds up nobody else's reading: it's asked again next hour.
      ctx.log.warn(
        { provider: reader.provider, err: errorMessage(e) },
        'a provider’s balance could not be read',
      );
    }
  }
  await asWorker(ctx.db, {}, (tx) =>
    tx.execute(
      sql`delete from platform.provider_balances
          where source = 'read' and read_at < now() - make_interval(days => ${KEEP_DAYS})`,
    ),
  );
  if (readers.length) ctx.log.info({ read, of: readers.length }, 'provider balances read');
  return again;
};

export const providerBalanceJobs: JobMap = {
  [PROVIDER_BALANCE_JOBS.read]: readProviderBalances,
};
