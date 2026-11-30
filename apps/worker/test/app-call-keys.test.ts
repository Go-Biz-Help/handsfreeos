/**
 * The keys the phone app rings with (30 Nov 2026): Apple's VoIP certificate and key, and Firebase's service account,
 * read from the worker's secrets. One set but wrong is left out and said in the startup log; the worker still starts.
 */
import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { readAppCallKeys } from '../src/env';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 1024 });
const PKCS8 = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const CERT = '-----BEGIN CERTIFICATE-----\nMIIBfakeCertificateBody\n-----END CERTIFICATE-----';
const FCM = JSON.stringify({
  type: 'service_account',
  project_id: 'handsfreeos',
  private_key: PKCS8,
  client_email: 'firebase-adminsdk@handsfreeos.iam.gserviceaccount.com',
});

describe('the phone app’s push keys', () => {
  it('takes openssl’s files as they come: Bag Attributes, and a PKCS#8 key put as Twilio wants it', () => {
    const keys = readAppCallKeys({
      TWILIO_VOIP_CERT: `Bag Attributes\n    friendlyName: VoIP Services: com.gobizhelp.handsfreeos\n${CERT}\n`,
      TWILIO_VOIP_KEY: PKCS8,
      TWILIO_FCM_KEY: `  ${FCM}\n`,
    });
    expect(keys.problems).toEqual([]);
    expect(keys.voipCert).toBe(CERT);
    expect(keys.voipKey).toMatch(
      /^-----BEGIN RSA PRIVATE KEY-----[\s\S]+-----END RSA PRIVATE KEY-----$/,
    );
    expect(JSON.parse(keys.fcm!)).toMatchObject({ project_id: 'handsfreeos' });
  });

  it('puts back a key pasted on one line with \\n in it', () => {
    const keys = readAppCallKeys({
      TWILIO_VOIP_CERT: CERT.replace(/\n/g, '\\n'),
      TWILIO_VOIP_KEY: PKCS8.trim().replace(/\n/g, '\\n'),
    });
    expect(keys.problems).toEqual([]);
    expect(keys.voipCert).toBe(CERT);
    expect(keys.voipKey).toBeTruthy();
  });

  it('leaves out what is wrong or half there, and says what to do', () => {
    expect(readAppCallKeys({})).toEqual({ voipCert: null, voipKey: null, fcm: null, problems: [] });
    const half = readAppCallKeys({ TWILIO_VOIP_CERT: CERT });
    expect(half).toMatchObject({ voipCert: null, voipKey: null });
    expect(half.problems).toEqual([
      'TWILIO_VOIP_KEY is missing: iPhones need both the certificate and its key',
    ]);
    const wrong = readAppCallKeys({
      TWILIO_VOIP_CERT: 'not a certificate',
      TWILIO_VOIP_KEY: 'not a key',
      TWILIO_FCM_KEY: '{"type":"authorized_user"}',
    });
    expect(wrong).toMatchObject({ voipCert: null, voipKey: null, fcm: null });
    expect(wrong.problems.join(' ')).toContain('make cert.pem again');
    expect(wrong.problems.join(' ')).toContain('make key.pem again');
    expect(wrong.problems.join(' ')).toContain('Generate new private key');
  });
});
