/**
 * Pushes to browsers: computer pop-ups (the owner, 29 Nov 2026; 20261027038400).
 *
 * A browser that turned pop-ups on gave HandsFreeOS an address at its push service (Google's, Mozilla's, Apple's or
 * Microsoft's) and two keys. A push to it is the standard Web Push one, written here with node's own crypto rather
 * than a library:
 * - **Sealed for that browser alone** (RFC 8291, `aes128gcm`): only the browser can read what the pop-up says, not
 *   the push service. `encryptPayload` matches the RFC's worked example byte for byte (the test holds it).
 * - **Signed as HandsFreeOS** (VAPID, RFC 8292): a short ES256 token for the push service's origin, with HandsFreeOS's
 *   own key. The key is made once, the first time a worker starts (`ensureWebPushKey`); its private half is sealed
 *   with the worker's key (crypto.ts) before it reaches the database, and browsers sign up with the public half.
 * - **Only to a push service**: an address on any other host is never called (core's `isWebPushEndpoint`), so a
 *   sign-up can't point the worker anywhere else.
 *
 * The push service answers at once: 201 is taken, 404 or 410 is a browser that's gone (turned off by the send job),
 * anything else is logged. A request that doesn't come back in time may have gone, so it isn't sent again.
 */
import {
  createCipheriv,
  createECDH,
  createHash,
  createHmac,
  createPrivateKey,
  randomBytes,
  sign,
} from 'node:crypto';
import { isWebPushEndpoint } from '@hfos/core';
import { asWorker, rows, sql, type Db } from '@hfos/db/client';
import type { Logger } from 'pino';
import type { Sealer } from '../crypto';
import { errorMessage } from '../outbox';

/** One browser to send to: its push service's address and its keys (base64url). */
export interface WebPushTarget {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

export interface WebPushOptions {
  /** Seconds the push service keeps trying a computer that's asleep or offline. */
  readonly ttl: number;
  readonly urgency: 'very-low' | 'low' | 'normal' | 'high';
  /** Replaces an earlier push with the same topic still waiting at the push service. */
  readonly topic?: string | null;
}

export type WebPushResult =
  | { readonly status: 'ok' }
  /** The browser is gone (404/410): turned off, and never sent to again. */
  | { readonly status: 'gone'; readonly code: number }
  /** Refused (`code`), or no answer (`code` null, and it may have gone). */
  | { readonly status: 'error'; readonly code: number | null; readonly message: string };

export interface WebPushSender {
  readonly name: 'web' | 'fake';
  send(target: WebPushTarget, payload: string, opts: WebPushOptions): Promise<WebPushResult>;
}

/** HandsFreeOS's key for signing pushes: the P-256 public point (65 bytes) and private scalar (32), base64url. */
export interface VapidKeys {
  readonly publicKey: string;
  readonly privateKey: string;
}

const b64 = (b: Buffer): string => b.toString('base64url');
const unb64 = (s: string): Buffer => Buffer.from(s.replace(/=+$/, ''), 'base64url');

export function makeVapidKeys(): VapidKeys {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return { publicKey: b64(ecdh.getPublicKey()), privateKey: b64(ecdh.getPrivateKey()) };
}

let kept: VapidKeys | null = null;

/**
 * The key, made and kept the first time any worker starts; every later start reads it. Two workers starting at once
 * agree on whichever was kept first. Null (and logged) when it can't be read: pop-ups wait, nothing else does.
 */
export async function ensureWebPushKey(
  db: Db,
  sealer: Sealer,
  log?: Logger,
): Promise<VapidKeys | null> {
  if (kept) return kept;
  try {
    const made = makeVapidKeys();
    const [row] = await asWorker(db, {}, (tx) =>
      rows<{ public_key: string; private_key_sealed: string }>(
        tx,
        sql`select public_key, private_key_sealed
            from private.keep_web_push_key(${made.publicKey}, ${sealer.seal(made.privateKey)})`,
      ),
    );
    if (!row) return null;
    kept = { publicKey: row.public_key, privateKey: sealer.open(row.private_key_sealed) };
    return kept;
  } catch (e) {
    log?.error({ err: errorMessage(e) }, 'could not read or make the key for computer pop-ups');
    return null;
  }
}

/** Tests: forget the key read, as a new start would. */
export function forgetWebPushKey(): void {
  kept = null;
}

const hmac = (key: Buffer, data: Buffer): Buffer => createHmac('sha256', key).update(data).digest();

/** One record is all a pop-up needs: 4096 bytes, far more than a push may carry. */
const RECORD_SIZE = 4096;

/**
 * RFC 8291's `aes128gcm` content coding: the body a browser can open with its private key and auth secret. The
 * sender's key pair and the salt are fresh each time; the test passes the RFC's own to check the result.
 */
export function encryptPayload(
  plaintext: Buffer,
  uaPublic: Buffer,
  authSecret: Buffer,
  fixed?: { readonly asPrivate: Buffer; readonly salt: Buffer },
): Buffer {
  const ecdh = createECDH('prime256v1');
  if (fixed) ecdh.setPrivateKey(fixed.asPrivate);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const salt = fixed?.salt ?? randomBytes(16);
  const ecdhSecret = ecdh.computeSecret(uaPublic);
  // The browser's auth secret mixed in, then the content key and nonce (RFC 8291 §3.4, RFC 8188 §2.2).
  const prkKey = hmac(authSecret, ecdhSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = hmac(prkKey, Buffer.concat([keyInfo, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  // The last (and only) record ends with the 0x02 delimiter and no padding.
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const sealed = Buffer.concat([
    cipher.update(Buffer.concat([plaintext, Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, sealed]);
}

/** A P-256 private key node can sign with, from the raw scalar and public point. */
function signingKey(keys: VapidKeys) {
  const pub = unb64(keys.publicKey);
  return createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: keys.privateKey.replace(/=+$/, ''),
      x: b64(pub.subarray(1, 33)),
      y: b64(pub.subarray(33, 65)),
    },
    format: 'jwk',
  });
}

/**
 * The VAPID `Authorization` header (RFC 8292): a token for the push service's origin, good for 12 hours, saying who
 * sends (`subject`: HandsFreeOS's web address), signed with HandsFreeOS's key, and the public key beside it.
 */
export function vapidAuthorization(
  endpoint: string,
  keys: VapidKeys,
  subject: string,
  now: number = Date.now(),
): string {
  const header = b64(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64(
    Buffer.from(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(now / 1000) + 12 * 3600,
        sub: subject,
      }),
    ),
  );
  const unsigned = `${header}.${claims}`;
  const signature = sign('sha256', Buffer.from(unsigned), {
    key: signingKey(keys),
    dsaEncoding: 'ieee-p1363',
  });
  return `vapid t=${unsigned}.${b64(signature)}, k=${keys.publicKey.replace(/=+$/, '')}`;
}

/** A push service's Topic: base64url, at most 32 characters, from any id. */
export const webPushTopic = (id: string): string =>
  createHash('sha256').update(id).digest('base64url').slice(0, 32);

export interface WebPushSenderOptions {
  /** The key, read when the first pop-up goes (ensureWebPushKey). */
  readonly keys: () => Promise<VapidKeys | null>;
  /** Who sends, for the push services: HandsFreeOS's web address (https) or a mailto:. */
  readonly subject: string;
  readonly timeoutMs?: number;
  readonly fetch?: typeof fetch;
}

/** The real sender: one HTTPS request per browser, to its push service. */
export function createWebPush(opts: WebPushSenderOptions): WebPushSender {
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const doFetch = opts.fetch ?? fetch;
  return {
    name: 'web',
    async send(target, payload, o) {
      if (!isWebPushEndpoint(target.endpoint))
        return { status: 'error', code: null, message: 'not a push service HandsFreeOS sends to' };
      const keys = await opts.keys();
      if (!keys) return { status: 'error', code: null, message: 'the key for pop-ups isn’t ready' };
      const body = encryptPayload(Buffer.from(payload), unb64(target.p256dh), unb64(target.auth));
      let res: Response;
      try {
        res = await doFetch(target.endpoint, {
          method: 'POST',
          headers: {
            Authorization: vapidAuthorization(target.endpoint, keys, opts.subject),
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/octet-stream',
            TTL: String(Math.max(0, Math.round(o.ttl))),
            Urgency: o.urgency,
            ...(o.topic ? { Topic: o.topic } : {}),
          },
          body: new Uint8Array(body),
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (e) {
        return { status: 'error', code: null, message: errorMessage(e) };
      }
      if (res.status >= 200 && res.status < 300) return { status: 'ok' };
      if (res.status === 404 || res.status === 410) return { status: 'gone', code: res.status };
      const said = (await res.text().catch(() => '')).slice(0, 300);
      return { status: 'error', code: res.status, message: said || res.statusText };
    },
  };
}

export interface FakeWebPushSent {
  readonly target: WebPushTarget;
  /** What the pop-up says, as the browser would read it once opened. */
  readonly popup: Record<string, unknown>;
  readonly opts: WebPushOptions;
  readonly at: number;
}

export interface FakeWebPush extends WebPushSender {
  readonly sent: FakeWebPushSent[];
  clear(): void;
}

/**
 * The stand-in (locally and in tests): keeps every pop-up it was handed, in order. An address with `gone` in it is a
 * browser its push service no longer knows (410); one with `refused` is refused (400).
 */
export function createFakeWebPush(): FakeWebPush {
  const sent: FakeWebPushSent[] = [];
  return {
    name: 'fake',
    sent,
    clear() {
      sent.length = 0;
    },
    async send(target, payload, opts) {
      if (!isWebPushEndpoint(target.endpoint))
        return { status: 'error', code: null, message: 'not a push service HandsFreeOS sends to' };
      sent.push({
        target,
        popup: JSON.parse(payload) as Record<string, unknown>,
        opts,
        at: Date.now(),
      });
      if (target.endpoint.includes('gone')) return { status: 'gone', code: 410 };
      if (target.endpoint.includes('refused'))
        return { status: 'error', code: 400, message: 'the stand-in refused it' };
      return { status: 'ok' };
    },
  };
}
