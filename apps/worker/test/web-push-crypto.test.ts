/**
 * Computer pop-ups' sealing and signing (push/web.ts), checked against the standards' own examples: RFC 8291's worked
 * example byte for byte, and a VAPID token any ES256 verifier accepts.
 */
import { createECDH, createPublicKey, verify } from 'node:crypto';
import { isWebPushEndpoint } from '@hfos/core';
import { describe, expect, it } from 'vitest';
import { encryptPayload, makeVapidKeys, vapidAuthorization, webPushTopic } from '../src/push/web';

const un = (s: string) => Buffer.from(s.replace(/\s+/g, ''), 'base64url');

describe('computer pop-ups: sealing and signing', () => {
  it('seals a push exactly as RFC 8291’s worked example does', () => {
    const body = encryptPayload(
      Buffer.from('When I grow up, I want to be a watermelon'),
      un(
        'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcx aOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      ),
      un('BTBZMqHH6r4Tts7J_aSIgg'),
      {
        asPrivate: un('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'),
        salt: un('DGv6ra1nlYgDCS1FRnbzlw'),
      },
    );
    expect(body.toString('base64url')).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
        'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
        'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('signs a VAPID token for the push service’s origin that verifies with the public key', () => {
    const keys = makeVapidKeys();
    const now = Date.UTC(2026, 10, 29, 12);
    const header = vapidAuthorization(
      'https://fcm.googleapis.com/fcm/send/abc:def',
      keys,
      'https://app.handsfreeos.com',
      now,
    );
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
    expect(m).not.toBeNull();
    const [, h, c, sig, k] = m!;
    expect(k).toBe(keys.publicKey);
    expect(JSON.parse(Buffer.from(h!, 'base64url').toString())).toEqual({
      typ: 'JWT',
      alg: 'ES256',
    });
    expect(JSON.parse(Buffer.from(c!, 'base64url').toString())).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: now / 1000 + 12 * 3600,
      sub: 'https://app.handsfreeos.com',
    });
    const pub = Buffer.from(keys.publicKey, 'base64url');
    const key = createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: pub.subarray(1, 33).toString('base64url'),
        y: pub.subarray(33).toString('base64url'),
      },
      format: 'jwk',
    });
    expect(
      verify(
        'sha256',
        Buffer.from(`${h}.${c}`),
        { key, dsaEncoding: 'ieee-p1363' },
        Buffer.from(sig!, 'base64url'),
      ),
    ).toBe(true);
  });

  it('makes a key pair whose public half matches its private one', () => {
    const keys = makeVapidKeys();
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(Buffer.from(keys.privateKey, 'base64url'));
    expect(ecdh.getPublicKey().toString('base64url')).toBe(keys.publicKey);
  });

  it('sends only to the push services, and gives each conversation a short topic', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/QOx',
      'https://wns2-par02p.notify.windows.com/w/?token=abc',
    ])
      expect(isWebPushEndpoint(ok), ok).toBe(true);
    for (const bad of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com:8443/x',
      'https://evil.example.com/fcm.googleapis.com',
      'https://fcm.googleapis.com.evil.example/x',
      'https://user:pw@fcm.googleapis.com/x',
      'https://169.254.169.254/latest',
      'not a url',
    ])
      expect(isWebPushEndpoint(bad), bad).toBe(false);
    expect(webPushTopic('conversation-123')).toMatch(/^[A-Za-z0-9_-]{32}$/);
  });
});
