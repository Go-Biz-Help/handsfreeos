import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, test } from '@playwright/test';
import {
  api,
  makeCalendar,
  openTimes,
  ownerWithSite,
  randomPhone,
  TURNSTILE_TEST_TOKEN,
  WORKER,
} from './booking-helpers';
import { linkFrom, waitForMail } from './helpers';

/**
 * HandsFreeOS video calls (docs/video-calls.md), end to end on a real LiveKit server: on for the business in
 * /admin, a customer books an online visit set to one, opens their own Join link and waits, the owner joins from the
 * appointment, and the customer goes straight in (the owner's 6a). They see each other, chat and raise a hand, the
 * customer points at the owner's shared screen (the owner's own view of it hidden while it has the call in it), End
 * for everyone ends it for both, and the appointment says who joined. The owner hears the customer come in. The
 * customer's browser blocks her microphone at first: she gets the steps, the owner sees "Mic blocked" on her, and
 * once it's allowed, Try again turns it on; muted by the owner, she's told, and turns it back on herself.
 *
 * It needs the worker on LiveKit: CI starts one before the browser tests ("Start a local LiveKit server" in
 * .github/workflows/ci.yml). On the worker's stand-in nothing connects, so it's skipped. Read from apps/worker/.env as
 * the worker does, since Playwright takes LIVEKIT_* out of the environment it hands the servers.
 */
function videoProvider(): string {
  if (process.env.VIDEO_PROVIDER) return process.env.VIDEO_PROVIDER;
  const file = resolve('../worker/.env');
  if (!existsSync(file)) return 'fake';
  return parseEnv(readFileSync(file, 'utf8')).VIDEO_PROVIDER ?? 'fake';
}

test.skip(
  videoProvider() !== 'livekit',
  'The worker isn’t on LiveKit. Run one locally as "Video calls: LiveKit" in docs/operations.md says.',
);

/** Keeps the name of each sound the call plays (`CALL_SOUND_EVENT` in call-sounds.ts) on the page. */
function heardSounds() {
  const w = window as unknown as { hfosSounds: string[] };
  w.hfosSounds = [];
  window.addEventListener('hfos:call-sound', (e) =>
    w.hfosSounds.push(String((e as CustomEvent).detail)),
  );
}
const soundsHeard = () => (window as unknown as { hfosSounds?: string[] }).hfosSounds ?? [];

/** A browser that blocks the microphone until the test says it's allowed (`hfosMicAllowed`), as Block would. */
function blockMicrophone() {
  const w = window as unknown as { hfosMicAllowed?: boolean };
  const devices = navigator.mediaDevices;
  const real = devices.getUserMedia.bind(devices);
  devices.getUserMedia = (wanted?: MediaStreamConstraints) =>
    wanted?.audio && !w.hfosMicAllowed
      ? Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
      : real(wanted);
}

// Chromium's own stand-in camera and microphone, allowed without asking.
test.use({
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
  permissions: ['camera', 'microphone'],
});

test('a customer and the owner meet in a booked HandsFreeOS video call', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const owner = await ownerWithSite(page, 'video-owner', 'Clear Line Coaching');
  const made = await page.request.post(`${WORKER}/test/staff/make-admin`, {
    data: { email: owner.email },
  });
  expect(((await made.json()) as { made: number }).made).toBe(1);

  // Every business starts with video calls on (20261027028400), and /admin says so.
  await page.goto(`/admin/businesses/${owner.workspaceId}`);
  const on = page.getByTestId('admin-video-calls-on');
  await on.click();
  await expect(on).toHaveAttribute('aria-selected', 'true');

  // The Online place makes a HandsFreeOS video call for each visit, and Settings says so.
  const cal = await makeCalendar(owner, 'Coaching call', {
    locations: { options: [{ kind: 'virtual', video: 'handsfree' }] },
  });
  await page.goto(`/app/w/${owner.workspaceId}/settings/calendars/${cal.id}/all`);
  await page.getByTestId('module-locations').click();
  await expect(page.getByLabel('Video link')).toHaveValue('handsfree');
  await expect(page.getByTestId('handsfree-place')).toContainText('nothing to set up');

  // A customer books the first open time, within the hour, so their link opens the call now.
  const [first] = await openTimes(owner.site, cal.slug);
  const email = `maya-${randomUUID().slice(0, 8)}@hfos.test`;
  const booked = await fetch(`${WORKER}/public/book/${owner.site}/${cal.slug}/bookings`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      clientId: randomUUID(),
      startsAt: first!.startsAt,
      name: 'Maya Brooks',
      phone: randomPhone(),
      email,
      turnstileToken: TURNSTILE_TEST_TOKEN,
    }),
  });
  expect(booked.status, await booked.clone().text()).toBe(200);
  const at = Date.parse(first!.startsAt);
  const { items } = await api<{ items: { id: string }[] }>(
    owner.token,
    'queries',
    'appointment.list',
    {
      workspaceId: owner.workspaceId,
      from: new Date(at - 60_000).toISOString(),
      to: new Date(at + 60_000).toISOString(),
      calendarIds: [cal.id],
    },
  );
  const appointmentId = items[0]!.id;

  // Their confirmation carries their own Join link, which opens the call itself: a camera check, then Join.
  const mail = await waitForMail(email, 'You’re booked: Coaching call');
  const join = linkFrom(mail.text || mail.html, /http:\/\/localhost:3000\/j\/[0-9A-Za-z]{18}/);
  // It says the AI takes notes, and so does the page before they join.
  expect(mail.text || mail.html).toContain('AI takes notes');
  const customerSide = await browser.newContext({ permissions: ['camera', 'microphone'] });
  // What each side's call plays (its join and knock sounds), as the call says them.
  for (const side of [page.context(), customerSide]) await side.addInitScript(heardSounds);
  // Maya's browser blocks her microphone, as if she'd pressed Block once.
  await customerSide.addInitScript(blockMicrophone);
  const customer = await customerSide.newPage();
  await customer.goto(join);
  await expect(customer.getByTestId('call-heading')).toHaveText('Coaching call');
  await expect(customer.getByTestId('prejoin-name')).toHaveValue('Maya Brooks');
  await expect(customer.getByTestId('prejoin-ai-notice')).toContainText(
    'No video or sound is kept',
  );
  // She's told what's blocking it and how to allow it in her browser, and can still join without it.
  await expect(customer.getByTestId('prejoin-media-problem-title')).toHaveText(
    'Your browser is blocking your microphone',
  );
  await expect(customer.getByTestId('prejoin-media-problem-steps')).toContainText('Microphone');
  await customer.getByTestId('prejoin-join').click();
  // Nobody from the team is there yet.
  await expect(customer.getByTestId('call-waiting')).toContainText('will be right with you');

  // The owner joins from the appointment, in a tab of its own.
  await page.goto(`/app/w/${owner.workspaceId}/calendar?appt=${appointmentId}`);
  const sheet = page.getByRole('dialog');
  const joinCall = sheet.getByTestId('sheet-join-call');
  await expect(joinCall).toBeVisible({ timeout: 30_000 });
  const [team] = await Promise.all([page.context().waitForEvent('page'), joinCall.click()]);
  await expect(team).toHaveURL(/\/call\/[0-9a-f-]{36}$/);
  await team.getByTestId('prejoin-join').click();
  await expect(team.getByTestId('call-room')).toBeVisible();

  // The customer goes straight in, and they see each other.
  for (const p of [team, customer])
    await expect(p.locator('[data-testid="call-tile"][data-video="on"]')).toHaveCount(2, {
      timeout: 30_000,
    });
  // The owner hears Maya come in. Maya came into a call the owner was already in, so she hears nothing.
  await expect.poll(() => team.evaluate(soundsHeard)).toEqual(['join']);
  expect(await customer.evaluate(soundsHeard)).toEqual([]);

  // Her microphone is still blocked: the owner sees so on her, and pressing it brings back the steps.
  const mayaTile = team.locator('[data-testid="call-tile"][data-name="Maya Brooks"]');
  await expect(mayaTile.getByTestId('call-tile-mic')).toHaveText('Mic blocked');
  const mic = customer.getByTestId('call-mic');
  await expect(customer.getByTestId('call-mic-alert')).toBeVisible();
  await mic.click();
  await expect(customer.getByTestId('call-media-help-title')).toHaveText(
    'Your browser is blocking your microphone',
  );
  // She allows it, and Try again turns it on: the steps go, and so does the owner's note.
  await customer.evaluate(() => {
    (window as unknown as { hfosMicAllowed?: boolean }).hfosMicAllowed = true;
  });
  await customer.getByTestId('call-media-help-retry').click();
  await expect(customer.getByTestId('call-media-help')).toHaveCount(0);
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  await expect(mayaTile.getByTestId('call-tile-mic')).toHaveCount(0);
  // The arrow beside it lists her microphones.
  await customer.getByTestId('call-mic-menu').click();
  await expect(customer.getByTestId('call-mic-option').first()).toBeVisible();
  await customer.keyboard.press('Escape');

  // The owner mutes her: she's told who did it, and turns it back on herself.
  await team.getByTestId('call-people-button').click();
  await team
    .locator('[data-testid="call-person"][data-name="Maya Brooks"]')
    .getByRole('button', { name: 'Mute' })
    .click();
  await expect(customer.getByText('Someone on the team muted you')).toBeVisible({
    timeout: 30_000,
  });
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  await mic.click();
  await expect(mic).toHaveAttribute('aria-pressed', 'true');

  // The owner can turn the AI's notes off for this call.
  const notes = team.getByTestId('call-ai-notes');
  await expect(notes).toContainText('AI notes on');
  await notes.click();
  await team.getByTestId('call-ai-notes-off').click();
  await team.getByTestId('call-ai-notes-off-confirm').click();
  await expect(notes).toContainText('AI notes off');

  // Chat reaches the other side, with its links to press. It's kept with the call, AI notes off or not.
  await team.getByTestId('call-chat-button').click();
  await expect(team.getByTestId('call-chat-empty')).toContainText('kept with it');
  await team
    .getByTestId('call-chat-input')
    .fill('Hi Maya, can you hear me? Here’s the quote: acme.com/q/7.');
  await team.keyboard.press('Enter');
  await customer.getByTestId('call-chat-button').click();
  await expect(customer.getByTestId('call-chat')).toContainText('Hi Maya, can you hear me?');
  const link = customer.getByTestId('call-chat').getByTestId('call-chat-link');
  await expect(link).toHaveText('acme.com/q/7');
  await expect(link).toHaveAttribute('href', 'https://acme.com/q/7');
  await expect(link).toHaveAttribute('target', '_blank');

  // A raised hand shows on the customer's tile for the owner.
  await customer.getByTestId('call-raise-hand').click();
  await expect(
    team.locator('[data-testid="call-tile"][data-name="Maya Brooks"]').getByTestId('call-hand'),
  ).toBeVisible();

  // The owner shares their whole screen, with the call on it. Their own tile says so rather than showing the call
  // inside itself over and over, and Maya sees the screen as usual. (Chromium's stand-in screen share is 16:9, so
  // the owner's screen is made 16:9 too.)
  await team.evaluate(() => {
    Object.defineProperty(window.screen, 'width', { get: () => 1920 });
    Object.defineProperty(window.screen, 'height', { get: () => 1080 });
  });
  await team.getByTestId('call-share').click();
  await expect(team.getByTestId('call-own-share-hidden')).toBeVisible({ timeout: 30_000 });
  const shared = customer.getByTestId('call-marks-picture');
  await expect(shared).toBeVisible({ timeout: 30_000 });
  await expect(customer.getByTestId('call-own-share-hidden')).toHaveCount(0);
  // The owner shows it anyway. Maya points at it, and the owner sees her pointer on it. Marks aren't kept.
  await team.getByTestId('call-own-share-show').click();
  await expect(team.getByTestId('call-own-share-hide')).toBeVisible();
  await expect(team.getByTestId('call-marks-picture')).toBeVisible();
  await customer.getByTestId('call-mark-point').click();
  const spot = (await shared.boundingBox())!;
  await customer.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await customer.mouse.move(spot.x + spot.width / 2 + 12, spot.y + spot.height / 2 + 8);
  await expect(
    team.locator('[data-testid="call-mark-pointer"][data-name="Maya Brooks"]'),
  ).toBeVisible();
  // Turning marks off for the screen takes Maya's tools away.
  await team.getByTestId('call-marks-toggle').click();
  await expect(customer.getByTestId('call-marks-off')).toBeVisible();
  await expect(customer.getByTestId('call-mark-tools')).toHaveCount(0);
  await expect(team.getByTestId('call-mark-pointer')).toHaveCount(0);

  // End for everyone ends it on both sides.
  await team.getByTestId('call-leave').click();
  await team.getByTestId('call-end-for-everyone').click();
  await team.getByTestId('call-end-confirm').click();
  await expect(team.getByTestId('call-ended')).toBeVisible();
  await expect(customer.getByTestId('call-ended')).toBeVisible();

  // The appointment says who joined, once LiveKit has told the worker they left.
  await page.bringToFront();
  const people = sheet.getByTestId('sheet-call-person');
  await expect(people).toHaveCount(2, { timeout: 30_000 });
  await expect(sheet.getByTestId('sheet-call-people')).toContainText('Maya Brooks');
  await expect(sheet.getByTestId('sheet-call-people')).not.toContainText('In the call now', {
    timeout: 30_000,
  });
});
