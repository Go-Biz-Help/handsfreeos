import { z } from 'zod';
import { uuid } from './common';

/** An Expo push token, as 0058's check has it: ExponentPushToken[…] or ExpoPushToken[…]. */
export const expoPushToken = z
  .string()
  .trim()
  .regex(/^Expo(nent)?PushToken\[[^\]\s]{1,200}\]$/, 'Not an Expo push token.');

export const pushPlatform = z.enum(['ios', 'android']);

export const PushDeviceRegisterInput = z.object({
  platform: pushPlatform,
  token: expoPushToken,
  /** The app build ("1.4.2"). */
  appVersion: z.string().trim().min(1).max(40),
  /** What the person calls the phone ("Dale's iPhone"). */
  deviceName: z.string().trim().min(1).max(120).nullable().optional(),
});
export const PushDeviceRegisterOutput = z.object({
  deviceId: uuid,
  /** True the first time this person registers this phone; false when it was refreshed or turned back on. */
  created: z.boolean(),
});

export const PushDeviceRemoveInput = z
  .object({
    /** This phone's own token (signing out, or turning notifications off here). */
    token: expoPushToken.optional(),
    /** One of the person's devices from their list (turning another phone off). */
    deviceId: uuid.optional(),
    reason: z.enum(['signed_out', 'turned_off']).default('signed_out'),
  })
  .refine((v) => (v.token === undefined) !== (v.deviceId === undefined), {
    path: ['token'],
    error: 'Name the phone by its token or by its id.',
  });
export const PushDeviceRemoveOutput = z.object({
  /** The device turned off, or null when there was nothing on to turn off. */
  deviceId: uuid.nullable(),
  changed: z.boolean(),
});

/** The phones a person gets notifications on (M10): each live install of the app they're signed in on. */
export const PushDeviceListInput = z.object({});
export const PushDeviceListOutput = z.object({
  devices: z.array(
    z.object({
      id: uuid,
      platform: pushPlatform,
      deviceName: z.string().nullable(),
      appVersion: z.string(),
      lastSeenAt: z.iso.datetime(),
    }),
  ),
});

// ---------- computer pop-ups (20261027038400) ----------

/**
 * The push services a browser's sign-up can point at: Google's (Chrome, Edge on Android, Brave, Opera, Samsung),
 * Mozilla's (Firefox), Apple's (Safari) and Microsoft's (Edge on Windows). The worker sends only to these, so a
 * sign-up can't make it call anywhere else.
 */
export const WEB_PUSH_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
] as const;
const WEB_PUSH_HOST_ENDS = ['.notify.windows.com', '.push.services.mozilla.com', '.push.apple.com'];

/** A browser's push address HandsFreeOS sends to: https, on one of the push services above, nothing else. */
export function isWebPushEndpoint(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return (
    (WEB_PUSH_HOSTS as readonly string[]).includes(host) ||
    WEB_PUSH_HOST_ENDS.some((end) => host.endsWith(end))
  );
}

const base64url = (min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(new RegExp(`^[A-Za-z0-9_-]{${min},${max}}={0,2}$`), 'Not a browser push key.');

export const webPushEndpoint = z
  .string()
  .trim()
  .max(1000)
  .refine(isWebPushEndpoint, 'Not a browser push address HandsFreeOS sends to.');

/** Pop-ups on in this browser: what its push service gave it (PushSubscription.toJSON()). */
export const WebPushSubscribeInput = z.object({
  endpoint: webPushEndpoint,
  keys: z.object({ p256dh: base64url(80, 100), auth: base64url(16, 32) }),
  /** "Chrome on Mac". */
  deviceName: z.string().trim().min(1).max(120).nullable().optional(),
});
export const WebPushSubscribeOutput = z.object({
  subscriptionId: uuid,
  /** True the first time this person turns pop-ups on in this browser; false when it was refreshed or turned back on. */
  created: z.boolean(),
});

export const WebPushUnsubscribeInput = z.object({
  /** This browser's push address. */
  endpoint: z.string().trim().min(1).max(1000),
  reason: z.enum(['signed_out', 'turned_off']).default('turned_off'),
});
export const WebPushUnsubscribeOutput = z.object({
  /** The browser turned off, or null when there was nothing on to turn off. */
  subscriptionId: uuid.nullable(),
  changed: z.boolean(),
});

/** HandsFreeOS's public key for signing pushes, which a browser signs up with; null until the worker has made it. */
/** The computers a person gets pop-ups on: each browser where they turned them on, newest first. */
export const WebPushListInput = z.object({});
export const WebPushListOutput = z.object({
  computers: z.array(
    z.object({
      id: uuid,
      deviceName: z.string().nullable(),
      lastSeenAt: z.iso.datetime(),
    }),
  ),
});

export const WebPushKeyInput = z.object({});
export const WebPushKeyOutput = z.object({ publicKey: z.string().nullable() });

// ---------- notifications under the bell (20261027012600) ----------

/** One push kept under a person's bell: its words, its business and the screen it opens, as the push. */
export const BellNotification = z.object({
  id: uuid,
  /**
   * The business it's about; null for one about none (a new support ticket, a sign-in to the extension), which the
   * bell lists in every business.
   */
  workspaceId: uuid.nullable(),
  /** The push's category (PUSH_CATEGORIES). */
  category: z.string(),
  title: z.string(),
  /** The business's name, after the channel for a customer's message ("Text · Lone Star HVAC & Roofing"). */
  subtitle: z.string().nullable(),
  body: z.string(),
  /** Where pressing it goes: the web path its push opens. */
  path: z.string(),
  /** The add-on alert it was about (its push's `refs.alertId`): the bell counts the two as one while it's open. */
  alertId: uuid.nullable(),
  sentAt: z.iso.datetime(),
  /** When the bell was opened with it in the list; null while it's new. */
  seenAt: z.iso.datetime().nullable(),
  /** When it was pressed, in the bell or as the push itself; null while it's unread. */
  readAt: z.iso.datetime().nullable(),
});
export type BellNotification = z.infer<typeof BellNotification>;

export const NotificationListInput = z.object({
  /** The business on screen: the bell lists its notifications, never another business's. */
  workspaceId: uuid,
  limit: z.number().int().min(1).max(100).default(30),
  cursor: z.string().max(400).optional(),
});
export const NotificationListOutput = z.object({
  /** Newest first: the business's, and the person's own about no business. */
  notifications: z.array(BellNotification),
  /** How many of those aren't seen yet: what the bell counts. */
  unseen: z.number().int().min(0),
  nextCursor: z.string().nullable(),
});

export const NotificationSeenInput = z.object({
  /** The business whose bell was opened: only what it lists is seen. */
  workspaceId: uuid,
  /**
   * The newest one the bell showed (its `sentAt`): anything that came in after it stays new. Left out, every one
   * kept so far.
   */
  upTo: z.iso.datetime().optional(),
});
export const NotificationSeenOutput = z.object({
  /** How many were new until now. */
  seen: z.number().int().min(0),
});

export const NotificationReadInput = z
  .object({
    /** Ones pressed in the bell. */
    ids: z.array(uuid).max(100).optional(),
    /** Pushes pressed on the phone (their `notificationId`): the notifications they're kept as. */
    pushIds: z.array(uuid).max(100).optional(),
  })
  .refine((v) => (v.ids?.length ?? 0) + (v.pushIds?.length ?? 0) > 0, {
    path: ['ids'],
    error: 'Name the notifications that were opened.',
  });
export const NotificationReadOutput = z.object({
  /** How many were unread until now. */
  read: z.number().int().min(0),
});
