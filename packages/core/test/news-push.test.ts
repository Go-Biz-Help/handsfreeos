/**
 * HandsFreeOS news on people's phones (the owner, 4 Dec 2026): a news broadcast buzzes only the phones of people who
 * said yes, since Apple allows a promotional push only to people who opted in. The switch, its row in Settings →
 * Notifications, the phone's one-time ask, and the push itself. Needs no database; the database's own reading of the
 * switch is checked against `pushSwitchOn` in push-devices.test.ts.
 */
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  NEWS_ASK,
  NEWS_ASKED_KEY,
  newsAskDue,
  NOTIFICATION_ROWS,
  notificationStates,
} from '../src/account/notification-rows';
import {
  isPersonalPush,
  OFF_UNTIL_TURNED_ON,
  PUSH_CATEGORIES,
  PUSH_DATA_VERSION,
  PushData,
  pushSwitchesOf,
  pushSwitchOn,
} from '../src/push';

describe('HandsFreeOS news on the phone', () => {
  it('is off until the person turns it on', () => {
    expect(OFF_UNTIL_TURNED_ON).toEqual(['payment', 'news']);
    expect(pushSwitchOn({}, 'news')).toBe(false);
    expect(pushSwitchesOf({}).news).toBe(false);
    expect(pushSwitchOn({ push: { news: true } }, 'news')).toBe(true);
    expect(pushSwitchOn({ push: { news: 'yes' } }, 'news')).toBe(false);
    // Every other switch but payments is still on until turned off.
    expect(pushSwitchOn({}, 'booking')).toBe(true);
  });

  it('has its own row in Settings → Notifications, push only, for everyone', () => {
    const row = NOTIFICATION_ROWS.find((r) => r.push === 'news');
    expect(row).toMatchObject({
      key: 'notifications.news',
      title: 'HandsFreeOS news',
      email: null,
    });
    expect(row?.staffOnly).toBeUndefined();
    expect(row?.description).toMatch(/Off until you turn it on/);
    const state = notificationStates({}).find((s) => s.title === 'HandsFreeOS news');
    expect(state).toMatchObject({ phone: false, email: null });
  });

  it('is asked once, until they answer, unless it’s on already', () => {
    expect(newsAskDue({})).toBe(true);
    expect(newsAskDue(null)).toBe(true);
    // A save from Settings → Notifications fills news in as off: that isn't an answer.
    expect(newsAskDue({ push: pushSwitchesOf({}) })).toBe(true);
    expect(newsAskDue({ [NEWS_ASKED_KEY]: true, push: { news: false } })).toBe(false);
    expect(newsAskDue({ push: { news: true } })).toBe(false);
    expect(NEWS_ASKED_KEY).toBe('newsAsked');
    expect(NEWS_ASK.body).toMatch(/Settings → Notifications/);
  });

  it('is a push about no business that opens the message, under its own switch', () => {
    expect(PUSH_CATEGORIES.news).toEqual({ switch: 'news', buttons: ['open'] });
    expect(PUSH_CATEGORIES.announcement.switch).toBe('safety');
    expect(isPersonalPush('news')).toBe(true);
    const id = randomUUID();
    const data = {
      v: PUSH_DATA_VERSION,
      notificationId: id,
      category: 'news',
      workspaceId: null,
      business: '',
      path: `/app/announcements/${id}`,
      sentAt: new Date().toISOString(),
      refs: {},
      commandIds: {},
    };
    expect(PushData.safeParse(data).success).toBe(true);
    // It opens the message, never a business or the support desk.
    expect(PushData.safeParse({ ...data, path: `/app/w/${id}/inbox` }).success).toBe(false);
    expect(PushData.safeParse({ ...data, workspaceId: id }).success).toBe(false);
  });
});
