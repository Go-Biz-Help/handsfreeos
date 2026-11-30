import { createHmac, randomBytes } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

/**
 * The fake carrier's master account and token (not secrets: apps/worker/src/telephony/fake.ts). Webhooks
 * signed with them reach the worker like Twilio's; the worker routes an inbound text by the number texted.
 */
const FAKE_MASTER_SID = 'ACfakemasteraccount';
const FAKE_AUTH_TOKEN = 'fake-twilio-auth-token';
export const WORKER_URL = (process.env.WORKER_URL ?? 'http://127.0.0.1:4100').replace(/\/+$/, '');

function sign(url: string, params: Record<string, string>): string {
  let data = url;
  for (const key of Object.keys(params).sort()) data += key + params[key];
  return createHmac('sha1', FAKE_AUTH_TOKEN).update(data, 'utf8').digest('base64');
}

/** Fake message ids read like Twilio's but never look like secrets. */
export const fakeMessageSid = (): string =>
  `SMfake${randomBytes(12)
    .toString('base64url')
    .replace(/[^A-Za-z]/g, '')}`;

/** Fake call ids, like the message ids. */
export const fakeCallSid = (): string =>
  `CAfake${randomBytes(12)
    .toString('base64url')
    .replace(/[^A-Za-z]/g, '')}`;

/**
 * Posts a call webhook to the worker as Twilio would, signed with the fake carrier's token. Pass the
 * workspace's subaccount (the voice token's `sub`), so status reports land in the right workspace.
 * Returns the TwiML (or nothing, for status reports).
 */
export async function postVoice(path: string, params: Record<string, string>): Promise<string> {
  const url = `${WORKER_URL}/webhooks/twilio/voice/${path}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-twilio-signature': sign(url, params),
    },
    body: new URLSearchParams(params),
  });
  if (res.status >= 300) throw new Error(`the worker refused the ${path} webhook (${res.status})`);
  return res.text();
}

const unescapeXml = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** The <Parameter> values our TwiML hands the browsers (who is calling, what else rings). */
export function twimlParameters(xml: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of xml.matchAll(/<Parameter name="([^"]+)" value="([^"]*)"\/>/g))
    out[m[1]!] = unescapeXml(m[2]!);
  return out;
}

/** A 1x1 PNG, for picture messages. */
export const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
export const TINY_PNG_BYTES = Buffer.from(TINY_PNG.split(',')[1]!, 'base64');

/** A customer texts the business number: posted to the worker the way Twilio would, signed. */
export async function textFromCustomer(opts: {
  from: string;
  to: string;
  body: string;
  mediaUrls?: string[];
}): Promise<string> {
  const sid = fakeMessageSid();
  const params: Record<string, string> = {
    AccountSid: FAKE_MASTER_SID,
    MessageSid: sid,
    From: opts.from,
    To: opts.to,
    Body: opts.body,
    NumMedia: String(opts.mediaUrls?.length ?? 0),
  };
  opts.mediaUrls?.forEach((url, i) => {
    params[`MediaUrl${i}`] = url;
    params[`MediaContentType${i}`] = 'image/png';
  });
  const url = `${WORKER_URL}/webhooks/twilio/messaging/inbound`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-twilio-signature': sign(url, params),
    },
    body: new URLSearchParams(params),
  });
  if (res.status !== 200) throw new Error(`the worker refused the inbound text (${res.status})`);
  return sid;
}

/**
 * A customer taps a reply button on an RCS message (0103): posted to the worker the way Twilio would, signed. An
 * RCS message arrives at the business's sender, not at one of its numbers, so it names the business's Twilio
 * account (Settings → Texting & calls shows it) — the fake's stand-in senders have the same id in every account.
 */
export async function tapFromCustomer(opts: {
  accountSid: string;
  from: string;
  sender: string;
  title: string;
  payload: string;
}): Promise<string> {
  const sid = fakeMessageSid();
  const params: Record<string, string> = {
    AccountSid: opts.accountSid,
    MessageSid: sid,
    From: `rcs:${opts.from}`,
    To: `rcs:${opts.sender}`,
    Body: opts.title,
    ButtonPayload: opts.payload,
    ButtonText: opts.title,
    ButtonType: 'QUICK_REPLY',
    NumMedia: '0',
  };
  const url = `${WORKER_URL}/webhooks/twilio/messaging/inbound`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-twilio-signature': sign(url, params),
    },
    body: new URLSearchParams(params),
  });
  if (res.status !== 200) throw new Error(`the worker refused the button tap (${res.status})`);
  return sid;
}

/** The stand-in website playwright.config.ts serves, which the worker may open (FETCH_TEST_ORIGINS). */
export const KNOWLEDGE_SITE = 'http://127.0.0.1:4190';

/** The guided setup's Next: on to the screen named, or Check it over. */
export async function nextTo(page: Page, screen: string): Promise<void> {
  const card = page.getByTestId('phone-setup');
  // On a cold dev server the page can show before its script runs, and a click then does nothing: press again
  // until the screen changes.
  await expect(async () => {
    if ((await card.getAttribute('data-screen')) !== screen)
      await page.getByTestId('phone-setup-next').click();
    await expect(card).toHaveAttribute('data-screen', screen, { timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
}

/**
 * The guided phone number setup with the fake carrier, one question at a time: a new number, texting wanted (or
 * `texting: false` for calls only), toll-free unless `ein`, the first number offered, only HandsFreeOS ringing,
 * voicemail when nobody picks up, and texts held at night unless `anyHour`. Ends on "It's yours". Returns the number
 * in E.164.
 */
export async function getNumber(
  page: Page,
  workspaceId: string,
  opts: { anyHour?: boolean; texting?: boolean; ein?: boolean } = {},
): Promise<string> {
  const texting = opts.texting ?? true;
  await page.goto(`/onboarding/${workspaceId}/phone`);
  const card = page.getByTestId('phone-setup');
  await expect(card).toHaveAttribute('data-screen', 'have', { timeout: 60_000 });
  // 1. A new number is already picked.
  await nextTo(page, 'texting');
  // 2. Do you want to text?
  if (!texting) await page.getByTestId('texting-no').click();
  if (texting) {
    await nextTo(page, 'ein');
    // 3. An EIN gets a local number; without one it is toll-free, which the carriers approve in days.
    await page.getByTestId(opts.ein ? 'ein-yes' : 'ein-no').click();
  }
  await nextTo(page, 'number');
  // 4. The first number offered. A local search with no address to look near waits for an area code.
  const first = page.getByTestId('number-results').getByRole('radio').first();
  await expect(async () => {
    if (!(await first.isVisible())) await page.getByTestId('show-numbers').click();
    await expect(first).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
  await first.click();
  await expect(first).toHaveAttribute('aria-checked', 'true');
  const display = (await first.locator('.font-mono').textContent())!.trim();
  // 5. What rings: HandsFreeOS alone.
  await nextTo(page, 'ring');
  // 6. Nobody picks up: the voicemail, so no test's AI teammate starts answering calls it wasn't asked to.
  await nextTo(page, 'missed');
  await page.getByTestId('missed-voicemail').click();
  // 7. Quiet hours, for a business that texts.
  if (texting) {
    await nextTo(page, 'quiet');
    if (opts.anyHour) await page.getByTestId('quiet-never').click();
  }
  await nextTo(page, 'review');
  await expect(page.getByTestId('review-number')).toContainText(display);
  await page.getByTestId('phone-setup-next').click();
  // The purchase is taken at once, then the worker sets the number up with the (fake) carrier while the page checks
  // back every few seconds. On a busy runner the worker is still working through what earlier tests left it.
  await expect(page.getByTestId('phone-setup-done')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('phone-setup-done-number')).toHaveText(display);
  return `+1${display.replace(/[^0-9]/g, '')}`;
}

/**
 * The guided phone number setup, then texting approval from its last screen: sends the business details and waits
 * for the (fake) carriers to approve. Ends on Settings → Texting & calls. `anyHour` picks "It's never too late", for
 * a test that texts whatever the time is. Returns the number in E.164.
 */
export async function setUpTexting(
  page: Page,
  workspaceId: string,
  opts: { anyHour?: boolean } = {},
): Promise<string> {
  const e164 = await getNumber(page, workspaceId, opts);
  await page.getByTestId('phone-setup-approval').click();
  // Texting approval is its own guided page: what's coming and what to have handy, then the questions.
  await page.getByTestId('texting-approval-start').click({ timeout: 90_000 });
  await expect(page.getByTestId('business-step')).toBeVisible({ timeout: 90_000 });
  // The registration is a wizard: one question at a time, and a step with a blocker on it will not
  // advance. So this walks it the way a business does, and a check that starts failing here is the wizard
  // refusing details a carrier would have refused later.
  const next = page.getByTestId('a2p-next');

  // 1. Who the carriers look up.
  await page.getByLabel('Your EIN').fill('12-3456789');
  await page.getByLabel('The date on your IRS letter').fill('2019-04-02');
  const legalName = await page.getByLabel('The name on your IRS letter').inputValue();
  await next.click();

  // 2. Where to find them. The stand-in website playwright.config.ts serves, because the wizard's
  //    pre-flight really opens this address before it lets anything be submitted (FETCH_TEST_ORIGINS). Its page for
  //    this business, which names it as a reviewer looks for.
  await page
    .getByLabel('Your website')
    .fill(`${KNOWLEDGE_SITE}/for/${encodeURIComponent(legalName)}`);
  await page.getByLabel('Street address').fill('4410 Westpark Dr');
  await page.getByLabel('City', { exact: true }).fill('Houston');
  await page.getByLabel('State', { exact: true }).fill('TX');
  await page.getByLabel('ZIP code').fill('77027');
  await next.click();

  // 3. Who to write to. The name and email come from the signed-in user.
  await page.getByLabel('Phone', { exact: true }).fill('(713) 555-0161');
  await next.click();

  // 4. What they text about: appointments and customer care is already chosen, and none of the topics the
  //    carriers treat differently.
  await page.getByTestId('a2p-sensitive-none').check();
  await next.click();

  // 5. Two texts they would really send. Taken from the wizard's own suggestions rather than typed: the
  //    wizard blocks a sample that does not name the business, and this helper is called for workspaces
  //    with a different name in every spec. Filling them this way also checks the suggestions are usable.
  await page.getByTestId('a2p-suggestion-0').click();
  await page.getByTestId('a2p-suggestion-1').click();
  await expect(page.locator('#a2p-sample-0')).not.toHaveValue('');
  await expect(page.locator('#a2p-sample-1')).not.toHaveValue('');
  await next.click();

  // 6. How customers agree: on the contact form every business is given, which is there (or made) when this question
  //    opens. A page of the stand-in site shows it in a frame, the way a business's contact page does once the form's
  //    code is pasted there, and the review really opens that page and looks inside the frame for the box.
  await page.getByTestId('optin-own_site').click();
  const formLink = page.getByTestId('optin-form-link');
  await expect(formLink).toBeVisible({ timeout: 60_000 });
  const formUrl = (await formLink.getAttribute('href'))!;
  await page
    .getByTestId('a2p-optin-url')
    .fill(`${KNOWLEDGE_SITE}/with-form?src=${encodeURIComponent(`${formUrl}?embed=1`)}`);
  await next.click();

  // 7. The privacy policy and terms. The fixture site has a policy written properly, so this takes the "I
  //    already have my own" branch — which is also the branch pre-flight has to fetch and read. It has no
  //    separate terms; its policy covers texting, which is what the terms check reads for.
  await page.getByTestId('policy-own').click();
  await page.getByLabel('Where your privacy policy is').fill(`${KNOWLEDGE_SITE}/privacy`);
  await page.getByTestId('terms-own').click();
  await page.getByLabel('Where your terms are').fill(`${KNOWLEDGE_SITE}/privacy`);
  await next.click();

  // The review opens the website, the policy, the terms and the page with the contact form before it will let the
  // registration go. Nothing is submitted until all four have been looked at.
  await expect(page.getByText('Your privacy policy covers texting')).toBeVisible({
    timeout: 30_000,
  });

  // Send goes only when every row is green (the owner's rule, 2026-11-05), and what no check can see is a tick.
  const ticks = page.getByTestId('registration-confirmations').getByRole('checkbox');
  for (const tick of await ticks.all()) await tick.check();
  await expect(page.getByTestId('registration-all-green')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('business-agree').check();
  await page.getByTestId('submit-registration').click();
  // The details go to the (fake) carriers and the guided page hands over to Settings. On a cold server that can take
  // a while, and they may approve before the review step has shown, so either will do; then the page turns into the
  // configured settings.
  await expect(
    page.getByTestId('review-step').or(page.getByTestId('texting-approved')).first(),
  ).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('texting-approved')).toBeVisible({ timeout: 60_000 });
  return e164;
}

/** The hour now in the business's time zone (workspaces default to Chicago). */
export function hourIn(timeZone = 'America/Chicago'): number {
  return Number(
    new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(
      new Date(),
    ),
  );
}
export const hh = (h: number): string => `${String(((h % 24) + 24) % 24).padStart(2, '0')}:00`;

/**
 * Quiet hours of the business's own, picked the way a person does in Settings → Texting & calls: Change on the Quiet
 * hours row, Hours I pick, when texts stop and when they start again, Save. The window shuts once it's kept.
 */
export async function setQuietHours(page: Page, stop: string, start: string): Promise<void> {
  await page.getByTestId('change-quiet').click();
  await page.getByTestId('quiet-custom').click();
  await page.getByTestId('quiet-start').selectOption(stop);
  await page.getByTestId('quiet-end').selectOption(start);
  await page.getByTestId('change-save').click();
  await expect(page.getByTestId('change-dialog')).toHaveCount(0, { timeout: 30_000 });
}
