/**
 * Admin → Money (20261027039800): HandsFreeOS's own books, worked out once for the web page and the Assistant.
 *
 * The owner, 2 Dec 2026: what the APIs cost us, the top-ups and balance charges, paid add-ons, plans, the revenue from
 * all of it and what's left after costs, over any dates, with a log of every money event, and how much is left with
 * each provider and when it runs out.
 *
 * - **Money in is what reached HandsFreeOS's Stripe:** plan payments, add-on months, balance top-ups and texting fees.
 *   That's the number Stripe's own statement can be checked against. What a business then uses its balance on is
 *   shown beside it (charged, against what it cost us), and what's still unused sits on their balances.
 * - **Costs are what we paid out for it:** every use's cost as the rate card measured it (`app.usage_ledger`), the
 *   texting fees Twilio passes on, affiliates' shares, Stripe's fees, and what HandsFreeOS pays to run (20261027040300:
 *   Vercel, Supabase, Fly.io, Expo and the rest). Stripe's fees are the ones Stripe says, read by the worker; for days
 *   it hasn't read they're estimated at its standard 2.9% + 30¢ a charge. A platform bill is what staff typed in, a
 *   month, a year or once, spread over the days it covers, or what the service itself says where the worker can read
 *   it (Vercel).
 * - **Our own businesses** (an agency-paid balance, or a practice business) cost money and bring none in. Their use is
 *   counted in the costs and named apart, so it's clear how much of the AI bill is our own outreach.
 *
 * Pure and browser-safe. The database adds up the rows (`private.admin_money_lines`); this sorts them into words.
 */
import { startOfLocalDay, zonedParts } from '../calendar/engine/zoned';
import { CARD_FEE_BP, CARD_FEE_FIXED_CENTS } from '../partners/payouts';
import { money, parseMoney } from './format';

const DAY = 86_400_000;

// ---------- who it's paid to ----------

/** Everyone HandsFreeOS pays for what businesses use. */
export const MONEY_PROVIDERS = [
  'anthropic',
  'openai',
  'twilio',
  'deepgram',
  'rime',
  'zoom',
  'livekit',
  'fal',
  'other',
] as const;
export type MoneyProvider = (typeof MONEY_PROVIDERS)[number];

export const MONEY_PROVIDER_NAMES: Readonly<Record<MoneyProvider, string>> = {
  anthropic: 'Anthropic (Claude)',
  openai: 'OpenAI',
  twilio: 'Twilio',
  deepgram: 'Deepgram',
  rime: 'Rime',
  zoom: 'Zoom',
  livekit: 'LiveKit',
  fal: 'fal.ai',
  other: 'Other',
};

/** What each provider is paid for, in a few words. */
export const MONEY_PROVIDER_FOR: Readonly<Record<MoneyProvider, string>> = {
  anthropic: 'The AI: replies, the Assistant, outreach checks, posts',
  openai: 'Photo pictures, and the AI when Claude is down',
  twilio: 'Numbers, texts, calls and texting registration',
  deepgram: 'Listening on calls, transcripts and the AI’s voice',
  rime: 'The AI’s Rime voices',
  zoom: 'Sales Coach listening in Zoom meetings',
  livekit: 'HandsFreeOS video calls',
  fal: 'Remove background in Design Studio',
  other: 'Anything not named above',
};

const OPENAI_MODEL = /^(gpt|o\d|chatgpt|dall-e|text-embedding|whisper|tts)/i;

/** Who a model is from: Claude's are Anthropic's, GPT's OpenAI's. */
function providerOfModel(model: string | null): MoneyProvider {
  const m = (model ?? '').trim();
  if (/^claude/i.test(m)) return 'anthropic';
  if (OPENAI_MODEL.test(m)) return 'openai';
  return 'other';
}

/**
 * Who was paid for one use: by its rate line, or for an AI request (whose four parts share one row with no line) by its
 * model. `carrier.reconciled` is Twilio's own nightly correction; a texting fee is Twilio's too.
 */
export function moneyProviderOf(item: string, model: string | null): MoneyProvider {
  if (item === '' || item === 'ai.unknown.mtok') return providerOfModel(model);
  if (item === 'ai.image') return 'openai';
  if (item === 'ai.cutout') return 'fal';
  if (item.startsWith('ai.')) return model ? providerOfModel(model) : 'anthropic';
  if (/^(number|sms|mms|voice|a2p|lookup|carrier)\./.test(item)) return 'twilio';
  if (item === 'speech.voice.coda.kchar' || item === 'speech.voice.mist.kchar') return 'rime';
  if (item === 'speech.meeting.minute') return 'zoom';
  if (item.startsWith('speech.')) return 'deepgram';
  if (item === 'video.minute') return 'livekit';
  return 'other';
}

/** A model's family, in words: claude-sonnet-5 is "Claude Sonnet", gpt-6-sol stays as it is. */
function modelWords(model: string | null): string {
  const m = (model ?? '').trim();
  if (!m) return 'AI';
  const family = /(opus|sonnet|haiku)/i.exec(m)?.[1];
  if (family && /^claude/i.test(m))
    return `Claude ${family[0]!.toUpperCase()}${family.slice(1).toLowerCase()}`;
  return m;
}

/** What one use was, in a few words, for the provider's breakdown. */
export function moneyUseWords(item: string, model: string | null): string {
  if (item === '' || item === 'ai.unknown.mtok' || /^ai\.(opus\.)?(input|output|cache)/.test(item))
    return `${modelWords(model)} words`;
  if (item === 'ai.web_search') return 'Web searches';
  if (item === 'ai.image') return 'Pictures made';
  if (item === 'ai.cutout') return 'Backgrounds removed';
  if (item.startsWith('number.')) return 'Phone numbers';
  if (item.startsWith('sms.') || item.startsWith('mms.')) return 'Texts';
  if (item.startsWith('voice.')) return 'Calls';
  if (item.startsWith('a2p.')) return 'Texting registration';
  if (item.startsWith('lookup.')) return 'Number checks';
  if (item === 'carrier.reconciled') return 'Carrier corrections';
  if (item === 'speech.live.minute') return 'Listening on calls';
  if (item === 'speech.recording.minute') return 'Transcripts';
  if (item.startsWith('speech.voice')) return 'The AI’s voice';
  if (item === 'speech.meeting.minute') return 'Meeting transcripts';
  if (item === 'video.minute') return 'Video calls';
  return item;
}

// ---------- Stripe's card fees ----------

/**
 * About what Stripe kept of `charges` card payments adding up to `cents`, at its standard US price (2.9% and 30¢ a
 * charge, the partner payouts' own numbers). An estimate: Stripe's statement has the exact fees.
 */
export const stripeFeesCents = (cents: number, charges: number): number =>
  charges <= 0 || cents <= 0
    ? 0
    : Math.round((cents * CARD_FEE_BP) / 10_000) + CARD_FEE_FIXED_CENTS * charges;

// ---------- what HandsFreeOS pays to run ----------

/** The services Admin → Money names; anything else is a custom one (`custom.<name>`). */
export const PLATFORM_SERVICES = [
  'vercel',
  'supabase',
  'fly',
  'expo',
  'postmark',
  'github',
  'apple',
  'google_play',
  'cloudflare',
  'livekit',
  'google_cloud',
  'opinly',
  'coverr',
] as const;
export type PlatformService = (typeof PLATFORM_SERVICES)[number];

export const PLATFORM_SERVICE_NAMES: Readonly<Record<PlatformService, string>> = {
  vercel: 'Vercel',
  supabase: 'Supabase',
  fly: 'Fly.io',
  expo: 'Expo',
  postmark: 'Postmark',
  github: 'GitHub',
  apple: 'Apple Developer',
  google_play: 'Google Play',
  cloudflare: 'Cloudflare',
  livekit: 'LiveKit',
  google_cloud: 'Google Cloud',
  opinly: 'Opinly',
  coverr: 'Coverr',
};

/** What each is paid for, in a few words. */
export const PLATFORM_SERVICE_FOR: Readonly<Record<PlatformService, string>> = {
  vercel: 'The web app and the website',
  supabase: 'The database, sign-in and files',
  fly: 'The API, the worker and phone sync',
  expo: 'Phone app builds and updates',
  postmark: 'Email',
  github: 'The code, its checks and deploys',
  apple: 'The iPhone app in the App Store',
  google_play: 'The Android app in Google Play',
  cloudflare: 'The web address and robot checks',
  livekit: 'The video calls plan; each call is counted under the providers',
  google_cloud: 'Maps: addresses, drive times and places to meet',
  opinly: 'The website’s blog and search ranking',
  coverr: 'Free videos and music in Design Studio',
};

/** Where to see the bill, for the page's link. */
export const PLATFORM_SERVICE_PAGES: Readonly<Record<PlatformService, string>> = {
  vercel: 'https://vercel.com/dashboard',
  supabase: 'https://supabase.com/dashboard/org/_/billing',
  fly: 'https://fly.io/dashboard',
  expo: 'https://expo.dev/',
  postmark: 'https://account.postmarkapp.com/',
  github: 'https://github.com/settings/billing',
  apple: 'https://developer.apple.com/account',
  google_play: 'https://play.google.com/console',
  cloudflare: 'https://dash.cloudflare.com/?to=/:account/billing',
  livekit: 'https://cloud.livekit.io/',
  google_cloud: 'https://console.cloud.google.com/billing',
  opinly: 'https://opinly.ai',
  coverr: 'https://coverr.co',
};

/** The services the worker reads from their own billing (where its key can see it), and Stripe for its fees. */
export const PLATFORM_READ = ['vercel', 'stripe'] as const;
export type PlatformRead = (typeof PLATFORM_READ)[number];
const READS_BILL: ReadonlySet<string> = new Set<string>(['vercel']);

/** Whether the worker can read a service's bill (so a typed one counts only where it hasn't). */
export const platformServiceReads = (service: string): boolean => READS_BILL.has(service);

export const BILL_EVERY = ['month', 'year', 'once'] as const;
export type BillEvery = (typeof BILL_EVERY)[number];

const CUSTOM_SERVICE = /^custom\.[a-z0-9][a-z0-9-]{0,39}$/;

export const isPlatformService = (s: string): s is PlatformService =>
  (PLATFORM_SERVICES as readonly string[]).includes(s);

/** A service key the database takes: one Admin → Money names, or `custom.<name>`. */
export const isPlatformServiceKey = (s: string): boolean =>
  isPlatformService(s) || CUSTOM_SERVICE.test(s);

/** A custom service's key from the name typed: "Google Workspace" is `custom.google-workspace`. Null with no letters. */
export function customServiceKey(name: string): string | null {
  // Each run of other characters becomes one dash, so an end holds one dash at most: trimmed by hand, not by pattern.
  const dashless = (s: string) =>
    s.slice(s.startsWith('-') ? 1 : 0, s.endsWith('-') ? -1 : undefined);
  const slug = dashless(
    dashless(
      (name ?? '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-'),
    ).slice(0, 40),
  );
  return slug ? `custom.${slug}` : null;
}

/** A service's name: the one Admin → Money gives it, or the one typed for a custom one. */
export function platformServiceName(service: string, typed: string | null | undefined): string {
  if (isPlatformService(service)) return PLATFORM_SERVICE_NAMES[service];
  const name = (typed ?? '').trim();
  return name || service.replace(/^custom\./, '').replace(/-/g, ' ');
}

/** One bill as staff typed it. Days are YYYY-MM-DD; `endsOn` is the last day paid for, null while it still is. */
export interface PlatformBill {
  readonly service: string;
  readonly name: string;
  readonly amountCents: number;
  readonly every: BillEvery;
  readonly startsOn: string;
  readonly endsOn: string | null;
}

const daysInMonth = (day: string): number => {
  const [y, m] = day.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
const daysInYear = (day: string): number => {
  const y = Number(day.slice(0, 4));
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
};

/**
 * What a bill comes to on one day, in cents and parts of one: a month's over that month's days, a year's over the
 * year's, a one-off all on its day. Nothing outside the days it covers.
 */
export function billOnDay(bill: PlatformBill, day: string): number {
  if (day < bill.startsOn || (bill.endsOn !== null && day > bill.endsOn)) return 0;
  switch (bill.every) {
    case 'once':
      return day === bill.startsOn ? bill.amountCents : 0;
    case 'month':
      return bill.amountCents / daysInMonth(day);
    case 'year':
      return bill.amountCents / daysInYear(day);
  }
}

/** What a bill comes to a month: a year's over twelve, a one-off nothing. */
export const billMonthly = (bill: Pick<PlatformBill, 'amountCents' | 'every'>): number =>
  bill.every === 'month'
    ? bill.amountCents
    : bill.every === 'year'
      ? Math.round(bill.amountCents / 12)
      : 0;

/** The bill in force on `day`: the one that covers it, newest first. */
export function billOn<T extends PlatformBill>(bills: readonly T[], day: string): T | null {
  let best: T | null = null;
  for (const b of bills) {
    if (b.startsOn > day || (b.endsOn !== null && b.endsOn < day)) continue;
    if (b.every === 'once' && b.startsOn !== day) continue;
    if (!best || b.startsOn > best.startsOn) best = b;
  }
  return best;
}

/** The stretch of days, where the person is, a service's readings cover: null ends when nothing was read. */
export interface PlatformReadCover {
  readonly service: PlatformRead;
  readonly fromDay: string | null;
  readonly throughDay: string | null;
}

const covers = (
  list: readonly PlatformReadCover[] | undefined,
  service: string,
  day: string,
): boolean =>
  !!list?.some(
    (c) =>
      c.service === service &&
      c.fromDay !== null &&
      c.throughDay !== null &&
      day >= c.fromDay &&
      day <= c.throughDay,
  );

// ---------- the lines the database adds up ----------

export const MONEY_SOURCES = [
  'plan',
  'plan_refund',
  'addon',
  'topup',
  'fee',
  'fee_waived',
  'usage',
  'credit',
  'wallet_refund',
  'commission',
  'platform',
  'stripe_fee',
] as const;
export type MoneySource = (typeof MONEY_SOURCES)[number];

/** One day's events of one kind, added up (`private.admin_money_lines`). */
export interface MoneyBookLine {
  /** YYYY-MM-DD, where the person looking is. */
  readonly day: string;
  readonly source: MoneySource;
  /** The plan, the add-on, the rate line or the fee's purpose. */
  readonly item: string;
  readonly model: string | null;
  /** One of HandsFreeOS's own businesses. */
  readonly own: boolean;
  readonly events: number;
  /** Money that came in (negative going back out). */
  readonly inCents: number;
  /** What a balance was charged, or the free credit given. */
  readonly chargedCents: number;
  /** What it cost HandsFreeOS. */
  readonly costCents: number;
}

/** Paid by card on HandsFreeOS's Stripe, so Stripe kept a fee. */
const BY_CARD: ReadonlySet<MoneySource> = new Set(['plan', 'addon', 'topup', 'fee']);

export interface MoneyUse {
  readonly label: string;
  readonly costCents: number;
  readonly chargedCents: number;
  readonly events: number;
}

export interface MoneyProviderSpend {
  readonly provider: MoneyProvider;
  readonly costCents: number;
  /** What businesses were charged for it (our own businesses left out). */
  readonly chargedCents: number;
  /** Of the cost, what our own businesses used. */
  readonly ownCostCents: number;
  readonly events: number;
  /** What it was for, dearest first. */
  readonly uses: readonly MoneyUse[];
}

export interface MoneyCount {
  readonly cents: number;
  readonly count: number;
}

/** One bar of the chart: a day, or a month over a long stretch. */
export interface MoneyBucket {
  /** YYYY-MM-DD for a day, YYYY-MM for a month. */
  readonly key: string;
  readonly inCents: number;
  readonly costCents: number;
}

/** Where the Stripe fees came from: Stripe's own word, the 2.9% + 30¢ estimate, or some of each. */
export type CardFeesFrom = 'stripe' | 'estimate' | 'both';

/** One service's platform bill over a stretch. */
export interface MoneyPlatformCost {
  readonly service: string;
  readonly name: string;
  readonly cents: number;
  /** Some or all of it is what the service itself said (read by the worker). */
  readonly read: boolean;
}

export interface MoneyBooks {
  /** Plans, add-ons, top-ups and texting fees that came in, before refunds. */
  readonly inCents: number;
  /** What went back out: plan refunds and balance refunds, as a positive amount. */
  readonly refundsCents: number;
  /** Everything it cost: providers, texting fees passed on, Stripe's fees, affiliates' shares and platform bills. */
  readonly costCents: number;
  /** In, less refunds, less costs: Stripe's fees and platform bills taken out. */
  readonly profitCents: number;
  readonly incoming: {
    readonly plans: MoneyCount;
    readonly addons: MoneyCount;
    readonly topups: MoneyCount;
    readonly fees: MoneyCount;
  };
  readonly costs: {
    /** What the providers were paid, as the rate card measured it, texting fees passed on included. */
    readonly providersCents: number;
    /** Stripe's fees: what Stripe said where it was read, estimated where it wasn't. */
    readonly cardFeesCents: number;
    readonly commissionsCents: number;
    /** What HandsFreeOS paid to run: hosting, the database, email, the app stores. */
    readonly platformCents: number;
  };
  readonly cardFeesFrom: CardFeesFrom;
  /** Each service's platform bill, dearest first. */
  readonly platform: readonly MoneyPlatformCost[];
  /** What businesses used from their balances, against what it cost; and what our own businesses cost. */
  readonly usage: {
    readonly chargedCents: number;
    readonly costCents: number;
    readonly ownCostCents: number;
    readonly events: number;
  };
  /** Free credit put on balances (starting credit, support credits): no money came in. */
  readonly credit: MoneyCount;
  readonly providers: readonly MoneyProviderSpend[];
  readonly addons: readonly (MoneyCount & { readonly addonId: string })[];
  readonly bucket: 'day' | 'month';
  readonly buckets: readonly MoneyBucket[];
}

/** A stretch longer than this is charted by the month. */
export const MONEY_DAILY_MOST = 92;

/** Every day from `from` to the day before `to`, YYYY-MM-DD, where `zone` is. */
export function moneyDays(from: string, to: string, zone: string): string[] {
  const start = new Date(from).getTime();
  const end = new Date(to).getTime();
  const out: string[] = [];
  if (!(end > start)) return out;
  const first = zonedParts(start, zone);
  // Noon UTC of each date, so stepping a day never trips over a clock change.
  let at = Date.UTC(first.year, first.month - 1, first.day, 12);
  for (let i = 0; i < 4000; i++) {
    const d = new Date(at);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    if (startOfLocalDay(key, zone) >= end) break;
    out.push(key);
    at += DAY;
  }
  return out;
}

const add = (a: MoneyCount, cents: number, count: number): MoneyCount => ({
  cents: a.cents + cents,
  count: a.count + count,
});
const NONE: MoneyCount = { cents: 0, count: 0 };

/** What the books add to the database's lines: the typed platform bills, and how far each reading reaches. */
export interface MoneyBooksExtra {
  readonly bills?: readonly PlatformBill[];
  readonly covers?: readonly PlatformReadCover[];
}

/**
 * The totals, the providers and the chart, from the database's lines over `days`, with the platform bills spread over
 * them. A service's read charges count instead of its typed bill on the days its readings cover, and Stripe's own
 * fees instead of the estimate.
 */
export function moneyBooks(
  lines: readonly MoneyBookLine[],
  days: readonly string[],
  extra: MoneyBooksExtra = {},
): MoneyBooks {
  let plans = NONE;
  let addons = NONE;
  let topups = NONE;
  let fees = NONE;
  let credit = NONE;
  let refunds = 0;
  let providersCents = 0;
  let cardFees = 0;
  let commissions = 0;
  const usage = { chargedCents: 0, costCents: 0, ownCostCents: 0, events: 0 };
  const byProvider = new Map<
    MoneyProvider,
    {
      cost: number;
      charged: number;
      own: number;
      events: number;
      uses: Map<string, { cost: number; charged: number; events: number }>;
    }
  >();
  const byAddon = new Map<string, MoneyCount>();
  const monthly = days.length > MONEY_DAILY_MOST;
  const keyOf = (day: string) => (monthly ? day.slice(0, 7) : day);
  const buckets = new Map<string, { in: number; cost: number }>();
  for (const d of days) if (!buckets.has(keyOf(d))) buckets.set(keyOf(d), { in: 0, cost: 0 });
  const bucket = (day: string) => {
    const k = keyOf(day);
    let b = buckets.get(k);
    if (!b) {
      b = { in: 0, cost: 0 };
      buckets.set(k, b);
    }
    return b;
  };
  const spend = (
    provider: MoneyProvider,
    label: string,
    line: MoneyBookLine,
    cost: number,
    charged: number,
  ) => {
    let p = byProvider.get(provider);
    if (!p) {
      p = { cost: 0, charged: 0, own: 0, events: 0, uses: new Map() };
      byProvider.set(provider, p);
    }
    p.cost += cost;
    p.charged += charged;
    if (line.own) p.own += cost;
    p.events += line.events;
    const u = p.uses.get(label) ?? { cost: 0, charged: 0, events: 0 };
    u.cost += cost;
    u.charged += charged;
    u.events += line.events;
    p.uses.set(label, u);
  };

  const { bills = [], covers: read = [] } = extra;
  /** Each service's platform cost, in cents and parts of one until the end. */
  const byService = new Map<string, { cents: number; read: boolean; name: string }>();
  const platformCost = (service: string, name: string, cents: number, wasRead: boolean) => {
    const s = byService.get(service) ?? { cents: 0, read: false, name };
    s.cents += cents;
    s.read ||= wasRead;
    if (name) s.name = name;
    byService.set(service, s);
  };
  let feesRead = false;
  let feesGuessed = false;

  for (const line of lines) {
    const b = bucket(line.day);
    let cost = 0;
    if (BY_CARD.has(line.source) && line.inCents > 0) {
      // Stripe's own fees for this day are among the lines where it was read; the estimate stands in where it wasn't.
      if (covers(read, 'stripe', line.day)) feesRead = true;
      else {
        const fee = stripeFeesCents(line.inCents, line.events);
        cardFees += fee;
        cost += fee;
        feesGuessed = true;
      }
    }
    switch (line.source) {
      case 'plan':
        plans = add(plans, line.inCents, line.events);
        break;
      case 'addon': {
        addons = add(addons, line.inCents, line.events);
        byAddon.set(line.item, add(byAddon.get(line.item) ?? NONE, line.inCents, line.events));
        break;
      }
      case 'topup':
        topups = add(topups, line.inCents, line.events);
        break;
      case 'fee':
      case 'fee_waived':
        if (line.source === 'fee') fees = add(fees, line.inCents, line.events);
        providersCents += line.costCents;
        cost += line.costCents;
        spend(
          'twilio',
          line.item === 'month' ? 'Texting campaigns, monthly' : 'Texting registrations',
          line,
          line.costCents,
          line.inCents,
        );
        break;
      case 'plan_refund':
      case 'wallet_refund':
        // Money going back out: under the line on the chart, so a day's profit there matches the tiles'.
        refunds += -line.inCents;
        cost += -line.inCents;
        break;
      case 'credit':
        credit = add(credit, line.chargedCents, line.events);
        break;
      case 'commission':
        commissions += line.costCents;
        cost += line.costCents;
        break;
      case 'stripe_fee':
        cardFees += line.costCents;
        cost += line.costCents;
        feesRead = true;
        break;
      case 'platform':
        platformCost(line.item, platformServiceName(line.item, null), line.costCents, true);
        cost += line.costCents;
        break;
      case 'usage': {
        providersCents += line.costCents;
        cost += line.costCents;
        const charged = line.own ? 0 : line.chargedCents;
        if (line.own) usage.ownCostCents += line.costCents;
        else {
          usage.chargedCents += line.chargedCents;
          usage.costCents += line.costCents;
        }
        usage.events += line.events;
        spend(
          moneyProviderOf(line.item, line.model),
          moneyUseWords(line.item, line.model),
          line,
          line.costCents,
          charged,
        );
        break;
      }
    }
    if (line.source !== 'plan_refund' && line.source !== 'wallet_refund') b.in += line.inCents;
    b.cost += cost;
  }

  // The typed bills, a day at a time: a service the worker reads counts its readings instead where they reach.
  for (const day of days) {
    for (const bill of bills) {
      if (platformServiceReads(bill.service) && covers(read, bill.service, day)) continue;
      const cents = billOnDay(bill, day);
      if (!cents) continue;
      platformCost(bill.service, platformServiceName(bill.service, bill.name), cents, false);
      bucket(day).cost += cents;
    }
  }
  const platform = [...byService.entries()]
    .map(([service, s]) => ({
      service,
      name: s.name,
      cents: Math.round(s.cents),
      read: s.read,
    }))
    .filter((p) => p.cents !== 0 || p.read)
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  const platformCents = platform.reduce((sum, p) => sum + p.cents, 0);
  if (!feesRead && !feesGuessed && days.some((d) => covers(read, 'stripe', d))) feesRead = true;

  const inCents = plans.cents + addons.cents + topups.cents + fees.cents;
  const costCents = providersCents + cardFees + commissions + platformCents;
  return {
    inCents,
    refundsCents: refunds,
    costCents,
    profitCents: inCents - refunds - costCents,
    incoming: { plans, addons, topups, fees },
    costs: {
      providersCents,
      cardFeesCents: cardFees,
      commissionsCents: commissions,
      platformCents,
    },
    cardFeesFrom: feesRead ? (feesGuessed ? 'both' : 'stripe') : 'estimate',
    platform,
    usage,
    credit,
    providers: [...byProvider.entries()]
      .map(([provider, p]) => ({
        provider,
        costCents: p.cost,
        chargedCents: p.charged,
        ownCostCents: p.own,
        events: p.events,
        uses: [...p.uses.entries()]
          .map(([label, u]) => ({
            label,
            costCents: u.cost,
            chargedCents: u.charged,
            events: u.events,
          }))
          .sort((a, b) => b.costCents - a.costCents || a.label.localeCompare(b.label)),
      }))
      .sort((a, b) => b.costCents - a.costCents || a.provider.localeCompare(b.provider)),
    addons: [...byAddon.entries()]
      .map(([addonId, c]) => ({ addonId, ...c }))
      .sort((a, b) => b.cents - a.cents),
    bucket: monthly ? 'month' : 'day',
    buckets: [...buckets.entries()]
      .map(([key, v]) => ({ key, inCents: v.in, costCents: Math.round(v.cost) }))
      .sort((a, b) => a.key.localeCompare(b.key)),
  };
}

// ---------- the dates ----------

export const MONEY_RANGES = [
  'today',
  '7d',
  '30d',
  'this_month',
  'last_month',
  'this_year',
  'all',
] as const;
export type MoneyRange = (typeof MONEY_RANGES)[number];

export const MONEY_RANGE_WORDS: Readonly<Record<MoneyRange, string>> = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  this_month: 'This month',
  last_month: 'Last month',
  this_year: 'This year',
  all: 'All time',
};

/** The first day anything was charged on HandsFreeOS (the ledger's first row, 25 Sep 2026): where All time starts. */
export const MONEY_FIRST_DAY = '2026-09-01';

const ymd = (y: number, m: number, d: number): string => {
  const at = new Date(Date.UTC(y, m - 1, d, 12));
  return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}-${String(at.getUTCDate()).padStart(2, '0')}`;
};

/** A YYYY-MM-DD date, `n` days on (or back). */
export function moneyDayAfter(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return ymd(y!, m!, d! + n);
}

/** Today's date where `zone` is. */
export function moneyToday(now: number, zone: string): string {
  const p = zonedParts(now, zone);
  return ymd(p.year, p.month, p.day);
}

/** A stretch of whole days, from the start of `fromDay` to the end of `toDay`, where `zone` is. */
export function moneyDayRange(
  fromDay: string,
  toDay: string,
  zone: string,
): { from: string; to: string } {
  const [a, b] = fromDay <= toDay ? [fromDay, toDay] : [toDay, fromDay];
  return {
    from: new Date(startOfLocalDay(a, zone)).toISOString(),
    to: new Date(startOfLocalDay(moneyDayAfter(b, 1), zone)).toISOString(),
  };
}

/** The first and last day of one of the page's stretches, where `zone` is. Everything ends today. */
export function moneyRangeDays(
  range: MoneyRange,
  now: number,
  zone: string,
): { fromDay: string; toDay: string } {
  const today = moneyToday(now, zone);
  const [y, m] = today.split('-').map(Number) as [number, number];
  switch (range) {
    case 'today':
      return { fromDay: today, toDay: today };
    case '7d':
      return { fromDay: moneyDayAfter(today, -6), toDay: today };
    case '30d':
      return { fromDay: moneyDayAfter(today, -29), toDay: today };
    case 'this_month':
      return { fromDay: ymd(y, m, 1), toDay: today };
    case 'last_month':
      return { fromDay: ymd(y, m - 1, 1), toDay: ymd(y, m, 0) };
    case 'this_year':
      return { fromDay: ymd(y, 1, 1), toDay: today };
    case 'all':
      return { fromDay: MONEY_FIRST_DAY < today ? MONEY_FIRST_DAY : today, toDay: today };
  }
}

/** The stretch the page reads, as instants. */
export function moneyRange(
  range: MoneyRange,
  now: number,
  zone: string,
): { from: string; to: string } {
  const { fromDay, toDay } = moneyRangeDays(range, now, zone);
  return moneyDayRange(fromDay, toDay, zone);
}

// ---------- what's left with each provider ----------

/** The providers HandsFreeOS pays ahead, whose balance the page follows. */
export const BALANCE_PROVIDERS = [
  'anthropic',
  'openai',
  'twilio',
  'deepgram',
  'fal',
  'zoom',
] as const;
export type BalanceProvider = (typeof BALANCE_PROVIDERS)[number];

/** The ones the worker can ask hourly; the rest staff type in after they top up. */
export const BALANCE_READ: ReadonlySet<BalanceProvider> = new Set(['twilio', 'deepgram', 'fal']);

/** Where to see it and top it up, for the page's link. */
export const BALANCE_PAGES: Readonly<Record<BalanceProvider, string>> = {
  anthropic: 'https://platform.claude.com/settings/billing',
  openai: 'https://platform.openai.com/settings/organization/billing/overview',
  twilio: 'https://console.twilio.com/us1/billing/manage-billing/billing-overview',
  deepgram: 'https://console.deepgram.com/billing',
  fal: 'https://fal.ai/dashboard/billing',
  zoom: 'https://zoom.us/billing',
};

/** Days of spend over which a provider's daily spend is measured. */
export const BALANCE_SPEND_DAYS = 7;
/** How long before it runs out to top up by. */
export const BALANCE_CUSHION_DAYS = 3;

/**
 * A day's spend from a provider's own readings: every drop between two readings, over the time they cover. A top-up
 * is a rise, so it's left out. Null when the readings cover less than a day, which is too little to go on.
 */
export function balanceSpendPerDay(
  readings: readonly { readonly at: number; readonly cents: number }[],
): number | null {
  const sorted = [...readings].sort((a, b) => a.at - b.at);
  if (sorted.length < 2) return null;
  const span = sorted[sorted.length - 1]!.at - sorted[0]!.at;
  if (span < DAY) return null;
  let dropped = 0;
  for (let i = 1; i < sorted.length; i++) {
    const drop = sorted[i - 1]!.cents - sorted[i]!.cents;
    if (drop > 0) dropped += drop;
  }
  return Math.round((dropped * DAY) / span);
}

export type RunOutState = 'out' | 'soon' | 'ok' | 'no_use' | 'unknown';

export interface RunOut {
  readonly state: RunOutState;
  /** Whole and part days left at the day's spend, or null. */
  readonly daysLeft: number | null;
  /** YYYY-MM-DD where the person looking is. */
  readonly runsOutOn: string | null;
  /** A few days before it runs out (today, when that's already gone). */
  readonly fillUpBy: string | null;
}

/** When a balance runs out at a day's spend, and when to top it up by, where `zone` is. */
export function balanceRunOut(
  leftCents: number | null,
  perDayCents: number | null,
  now: number,
  zone: string,
): RunOut {
  if (leftCents === null)
    return { state: 'unknown', daysLeft: null, runsOutOn: null, fillUpBy: null };
  const today = moneyToday(now, zone);
  if (leftCents <= 0) return { state: 'out', daysLeft: 0, runsOutOn: today, fillUpBy: today };
  if (!perDayCents || perDayCents <= 0)
    return { state: 'no_use', daysLeft: null, runsOutOn: null, fillUpBy: null };
  const daysLeft = leftCents / perDayCents;
  // Past ten years it's as good as never.
  const capped = Math.min(daysLeft, 3650);
  return {
    state: daysLeft <= BALANCE_CUSHION_DAYS + 4 ? 'soon' : 'ok',
    daysLeft: Math.round(daysLeft * 10) / 10,
    runsOutOn: moneyToday(now + capped * DAY, zone),
    fillUpBy: moneyToday(now + Math.max(0, capped - BALANCE_CUSHION_DAYS) * DAY, zone),
  };
}

// ---------- the log ----------

export const MONEY_LOG_KINDS = [
  'plan',
  'plan_refund',
  'addon',
  'topup',
  'fee',
  'commission',
  'credit',
  'usage',
  'stripe_fee',
  'platform',
] as const;
export type MoneyLogKind = (typeof MONEY_LOG_KINDS)[number];

/** The log's filters, and the kinds each shows. */
export const MONEY_LOG_VIEWS = {
  payments: ['plan', 'plan_refund', 'addon', 'topup', 'fee', 'commission'],
  usage: ['usage'],
  fees: ['stripe_fee', 'platform'],
  credit: ['credit'],
  everything: [...MONEY_LOG_KINDS],
} as const satisfies Record<string, readonly MoneyLogKind[]>;
export type MoneyLogView = keyof typeof MONEY_LOG_VIEWS;

export const MONEY_LOG_VIEW_WORDS: Readonly<Record<MoneyLogView, string>> = {
  payments: 'Payments',
  usage: 'API use',
  fees: 'Stripe and platform',
  credit: 'Free credit',
  everything: 'Everything',
};

/** What Stripe calls a balance transaction's kind, as the log says it. */
const STRIPE_FEE_WORDS: Readonly<Record<string, string>> = {
  charge: 'Card fee',
  payment: 'Card fee',
  refund: 'Card fee given back',
  payment_refund: 'Card fee given back',
  stripe_fee: 'Stripe’s own fee',
  stripe_fx_fee: 'Currency exchange fee',
  tax_fee: 'Tax on Stripe’s fees',
  payout: 'Payout fee',
  transfer: 'Transfer fee',
  adjustment: 'Fee adjustment',
};

/** A Stripe fee row's words: what Stripe called it, with its own description after a pipe ("stripe_fee|Billing"). */
function stripeFeeWords(detail: string): string {
  const [type = '', description = ''] = detail.split('|');
  const what = STRIPE_FEE_WORDS[type] ?? 'Stripe fee';
  return description.trim() ? `${what}: ${description.trim()}` : what;
}

/** One row of the log, as the query gives it. */
export interface MoneyLogRow {
  readonly kind: MoneyLogKind;
  readonly item: string;
  readonly model: string | null;
  readonly detail: string;
  readonly status: string;
}

const FEE_WORDS: Readonly<Record<string, string>> = {
  registration: 'Texting registration fee',
  month: 'Texting campaign, a month',
};

/** The kind of a log row, as a short tag. */
export function moneyLogTag(row: Pick<MoneyLogRow, 'kind' | 'item' | 'model'>): string {
  switch (row.kind) {
    case 'plan':
      return 'Plan';
    case 'plan_refund':
      return 'Refund';
    case 'addon':
      return 'Add-on';
    case 'topup':
      return 'Top-up';
    case 'fee':
      return 'Texting fee';
    case 'commission':
      return 'Affiliate';
    case 'credit':
      return 'Free credit';
    case 'usage':
      return MONEY_PROVIDER_NAMES[moneyProviderOf(row.item, row.model)];
    case 'stripe_fee':
      return 'Stripe';
    case 'platform':
      return platformServiceName(row.item, null);
  }
}

/** What a log row was, in words. `addonName` names an add-on by its id. */
export function moneyLogWhat(row: MoneyLogRow, addonName: (id: string) => string): string {
  switch (row.kind) {
    case 'plan':
      return row.detail === 'checkout' ? 'Plan, first payment' : 'Plan renewal';
    case 'plan_refund':
      return row.status === 'succeeded' ? 'Plan refund' : `Plan refund (${row.status})`;
    case 'addon':
      return `${addonName(row.item)}, a month`;
    case 'topup':
      return row.status === 'succeeded'
        ? 'Balance top-up'
        : `Top-up declined${row.detail ? `: ${row.detail}` : ''}`;
    case 'fee': {
      const what = FEE_WORDS[row.item] ?? 'Texting fee';
      if (row.status === 'waived') return `${what} (not charged: Twilio still was)`;
      if (row.status === 'failed') return `${what} (card declined)`;
      return what;
    }
    case 'commission':
      return row.item === 'earned'
        ? `Affiliate share for ${row.detail}`
        : row.item === 'taken_back'
          ? `Affiliate share taken back from ${row.detail}`
          : `Affiliate share given back to ${row.detail}`;
    case 'credit':
      return row.detail || 'Free credit';
    case 'usage':
      return row.detail || moneyUseWords(row.item, row.model);
    case 'stripe_fee':
      return stripeFeeWords(row.detail);
    case 'platform':
      return row.detail ? `${row.detail}, a day` : 'Charges for a day';
  }
}

// ---------- the words ----------

/** A count of things, with the word for one or many. */
const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export const MONEY_WORDS = {
  title: 'Money',
  intro:
    'What came in, what it cost, and what’s left, for HandsFreeOS itself. Money in is what reached Stripe; costs are what we paid the providers, Stripe and the platforms we run on.',
  moneyIn: 'Money in',
  costs: 'Costs',
  profit: 'Profit',
  loss: 'Loss',
  refunds: (cents: number) => `${money(cents)} refunded`,
  refundsLine: 'Refunded',
  margin: (profit: number, inCents: number) =>
    inCents > 0 ? `${Math.round((profit / inCents) * 100)}% of money in` : 'Nothing came in yet',
  afterFees: 'After Stripe fees and platform bills',
  // Money in
  plans: 'Plans',
  addons: 'Paid add-ons',
  topups: 'Balance top-ups',
  fees: 'Texting fees',
  payments: (n: number) => count(n, 'payment', 'payments'),
  charges: (n: number) => count(n, 'charge', 'charges'),
  // Costs
  providers: 'API and phone providers',
  providersNote: 'What businesses used, and our own businesses too, at each provider’s price.',
  cardFees: (from: CardFeesFrom) => (from === 'stripe' ? 'Stripe fees' : 'Stripe fees (about)'),
  cardFeesNote: (from: CardFeesFrom) =>
    from === 'stripe'
      ? 'What Stripe kept, as Stripe says: card fees and its own monthly fees.'
      : from === 'both'
        ? 'As Stripe says where it’s been read; 2.9% + 30¢ a charge for the rest.'
        : 'Stripe’s standard 2.9% + 30¢ a charge, until Stripe’s own fees are read.',
  commissions: 'Affiliate shares',
  platform: 'Platform bills',
  platformNote: 'Hosting, the database, email and the app stores, spread over the days they cover.',
  platformNone: 'No platform bills typed in yet. Add them under Platform bills below.',
  platformRead: 'from their billing',
  // Usage
  usageTitle: 'What businesses used from their balances',
  usageCharged: 'Charged to balances',
  usageCost: 'What it cost us',
  usageProfit: 'Kept',
  ownUse: (cents: number) =>
    cents > 0
      ? `Our own businesses (the ones HandsFreeOS pays for, and practice businesses) used ${money(cents)} more, which nobody paid for.`
      : 'Our own businesses didn’t use anything here.',
  credit: (c: MoneyCount) =>
    c.count > 0
      ? `${money(c.cents)} of free credit was put on balances (${count(c.count, 'time', 'times')}). No money came in for it.`
      : null,
  // Providers
  spendTitle: 'What each provider cost',
  spendNote:
    'As our rate card measures it, at each provider’s list price. Their own bill can differ by a little.',
  provider: 'Provider',
  cost: 'Cost',
  charged: 'Charged',
  ourOwn: 'Our own',
  uses: (n: number) => count(n, 'use', 'uses'),
  noSpend: 'Nothing was used in these dates.',
  // Chart
  chartTitle: (bucket: 'day' | 'month') =>
    bucket === 'day' ? 'Money in and costs, by day' : 'Money in and costs, by month',
  chartLabel: (inCents: number, costCents: number) =>
    `Money in ${money(inCents)} and costs ${money(costCents)} over these dates`,
  chartEmpty: 'Nothing came in or went out in these dates.',
  legendIn: 'Money in (above the line)',
  legendCosts: 'Costs (below the line)',
  showChart: 'Chart',
  showTable: 'Table',
  day: 'Day',
  month: 'Month',
  loading: 'Getting the numbers…',
  // Right now
  nowTitle: 'Right now',
  nowNote: 'As things stand today, whatever the dates. Our own businesses aren’t counted.',
  payingPlans: 'Paying plans',
  trialPlans: 'Plans in a free trial',
  pastDuePlans: 'Plans behind on payment',
  freePlans: 'Free plans',
  stoppingPlans: (n: number) => (n > 0 ? `${count(n, 'plan', 'plans')} set to stop` : null),
  payingAddons: 'Paid add-ons',
  trialAddons: 'Add-ons in a free trial',
  perMonth: (cents: number) => `${money(cents)} a month`,
  afterTrial: (cents: number) => `${money(cents)} a month after`,
  monthly: 'Coming in each month',
  monthlyNote: 'Plans and add-ons that are paying now, a yearly plan counted as a twelfth a month.',
  billsMonthly: 'Platform bills each month',
  billsMonthlyNote:
    'As typed in now, a yearly bill as a twelfth; Vercel as it read the last 30 days.',
  leftMonthly: 'Left each month after platform bills',
  leftMonthlyNote: 'Before what businesses use, Stripe’s fees and affiliate shares.',
  held: 'Unused on businesses’ balances',
  heldNote: (n: number) =>
    `Paid to us ahead by ${count(n, 'business', 'businesses')}, not used yet.`,
  owed: 'Balances under zero',
  owedNote: (n: number) => `${count(n, 'business', 'businesses')} used more than they had.`,
  // Balances
  balancesTitle: 'What’s left with each provider',
  balancesNote:
    'Twilio, Deepgram and fal.ai are read every hour. Anthropic, OpenAI and Zoom (its Developer Pack credits) don’t let us ask, so type in what their billing page says after you top up, and this counts down from there.',
  left: 'Left',
  perDay: (cents: number) => `About ${money(cents)} a day`,
  perDayFrom: (read: boolean) =>
    read ? 'from its own readings, last 7 days' : 'as we measured it, last 7 days',
  runsOut: (day: string) => `Runs out about ${day}`,
  daysLeft: (days: number) =>
    days >= 365
      ? 'over a year left'
      : `${days < 10 ? days : Math.round(days)} ${days === 1 ? 'day' : 'days'} left`,
  fillUpBy: (day: string) => `Top up by ${day}`,
  out: 'Out now: top it up',
  noUse: 'Nothing used in the last 7 days',
  unknown: 'Not known yet',
  readAt: (when: string) => `Read ${when}`,
  typedAt: (when: string, by: string | null) => `Typed in ${when}${by ? ` by ${by}` : ''}`,
  usedSince: (cents: number) => `${money(cents)} used since then`,
  readsHourly: 'Read every hour',
  typeItIn: 'You type it in',
  neverRead: 'Not read yet. It’s read within the hour once its key is set.',
  neverTyped: 'Not typed in yet.',
  setBalance: 'Set the balance',
  setBalanceTitle: (name: string) => `What’s left at ${name}`,
  setBalanceHelp:
    'Type what their billing page says now. The page counts down from it by what we measure, until you type a new one.',
  amount: 'Amount left',
  note: 'Note (optional)',
  notePlaceholder: 'Topped up $100 on their billing page',
  underZeroHint: 'Twilio lets a balance go under zero: type a minus sign first, like -3.20.',
  cancel: 'Cancel',
  save: 'Save',
  openBilling: 'Open their billing page',
  // Platform bills
  billsTitle: 'Platform bills',
  billsNote:
    'What HandsFreeOS pays to run. Type each bill in once, a month, a year or one time, and it’s counted in the costs from the day it starts. Vercel is read from its own billing when it can be; Stripe’s fees are read from Stripe.',
  billNotSet: 'Not typed in yet',
  billEvery: { month: 'a month', year: 'a year', once: 'one time' } as Record<BillEvery, string>,
  billEveryLabel: { month: 'Monthly', year: 'Yearly', once: 'One time' } as Record<
    BillEvery,
    string
  >,
  billAmount: (cents: number, every: BillEvery) =>
    every === 'once'
      ? `${money(cents)} one time`
      : `${money(cents)} ${every === 'month' ? 'a month' : 'a year'}`,
  billSince: (day: string) => `Since ${day}`,
  billStarts: (day: string) => `Starts ${day}`,
  billStopped: (day: string) => `Stopped after ${day}`,
  billOnce: (day: string) => `Paid ${day}`,
  billLast30: (cents: number) => `${money(cents)} over the last 30 days`,
  billReads: 'Read from its billing every hour',
  billReadAt: (when: string) => `Read ${when}`,
  billReadProblem: (problem: string) =>
    `Couldn’t read it: ${problem}. The amount typed in counts until it can be.`,
  billNotReadYet: 'Not read yet. Until it is, the amount typed in counts.',
  billTypeIt: 'You type it in',
  setBill: 'Set the bill',
  changeBill: 'Change',
  stopBill: 'Stop',
  addBill: 'Add another bill',
  setBillTitle: (name: string) => `${name}: what it costs`,
  addBillTitle: 'Another platform bill',
  setBillHelp:
    'Type what their bill says. A new amount counts from the day you pick; before that, the old one still does.',
  billName: 'What it’s for',
  billNamePlaceholder: 'Google Workspace',
  billAmountLabel: 'Amount',
  billEveryField: 'How often',
  billStartsField: 'Starting',
  billStartsHint: 'The first day this amount counts. Pick an earlier day to count it back then.',
  stopBillTitle: (name: string) => `Stop counting ${name}`,
  stopBillHelp:
    'For a service you no longer pay. It stops counting after the day you pick; what it cost before stays.',
  stopLastDay: 'Last day paid for',
  stopSave: 'Stop it',
  billsTotal: (cents: number) => `${money(cents)} a month in all`,
  stripeFeesTitle: 'Stripe’s fees',
  stripeFeesRead: (when: string) =>
    `Read from Stripe ${when}. Profit takes out what Stripe really kept.`,
  stripeFeesProblem: (problem: string) =>
    `Couldn’t read Stripe’s fees: ${problem}. Until it can, they’re estimated at 2.9% + 30¢ a charge.`,
  stripeFeesNotRead:
    'Not read from Stripe yet. Until they are, they’re estimated at 2.9% + 30¢ a charge.',
  // Log
  logTitle: 'Money log',
  logNote: 'Every money event in these dates, newest first.',
  logWhen: 'When',
  logBusiness: 'Business',
  logWhat: 'What',
  logIn: 'In',
  logCharged: 'Charged',
  logCost: 'Cost',
  logEmpty: 'Nothing here in these dates.',
  logMore: 'Show more',
  download: 'Download CSV',
  downloading: 'Getting every row…',
  ownTag: 'Our own',
  goneBusiness: 'A business since deleted',
  ourselves: 'HandsFreeOS',
  // Dates
  from: 'From',
  to: 'To',
  custom: 'Pick dates',
  datesLabel: 'Which dates',
  apply: 'Show',
} as const;

/** A bill as typed on Set the bill: "$35", "1,250.00". Cents, or what to fix. */
export function parseBillAmount(
  text: string,
): { readonly cents: number } | { readonly problem: string } {
  const t = (text ?? '').trim();
  if (!t) return { problem: 'Type what the bill is, like 35.00.' };
  if (/^[-−]/.test(t))
    return { problem: 'A bill can’t be under zero. Type what you pay, like 35.00.' };
  const cents = parseMoney(t);
  if (cents === null)
    return { problem: 'That isn’t an amount. Type it in dollars and cents, like 35.00.' };
  if (cents > 100_000_000) return { problem: 'That’s more than any bill here. Check the amount.' };
  return { cents };
}

/**
 * A balance as typed on Set the balance: "$125.40", "1,250" or, for Twilio, which lets a balance go under zero,
 * "-3.20". Cents, or what to fix.
 */
export function parseBalanceAmount(
  text: string,
): { readonly cents: number } | { readonly problem: string } {
  const t = (text ?? '').trim();
  if (!t) return { problem: 'Type what’s left, like 125.40.' };
  const under = /^[-−]/.test(t);
  const cents = parseMoney(under ? t.slice(1) : t);
  if (cents === null)
    return { problem: 'That isn’t an amount. Type it in dollars and cents, like 125.40.' };
  if (cents > 10_000_000_000)
    return { problem: 'That’s more than any balance holds. Check the amount.' };
  if (under && cents > 10_000_000)
    return { problem: 'That’s further under zero than any balance goes. Check the amount.' };
  return { cents: under && cents ? -cents : cents };
}
