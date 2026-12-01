import { afterEach, describe, expect, it, vi } from 'vitest';
import { TWILIO_STOP_REPLY } from '@hfos/core';
import {
  ProviderError,
  type ProviderAccount,
  type RegistrationKind,
  type RegistrationRequest,
} from '../src/telephony/provider';
import { carrierIndustry, createTwilioTelephony } from '../src/telephony/twilio';

/**
 * The Twilio provider against a recorded fetch: which host, path, credentials and form fields each call uses.
 * Ids here are made up and never hex, so secret scanners leave them alone.
 */
interface Seen {
  method: string;
  url: string;
  path: string;
  auth: string;
  body: URLSearchParams;
  /** The body as sent: the Content API takes JSON, not a form. */
  raw: string;
}
type Route = [RegExp, (seen: Seen) => { status?: number; json?: unknown }];

function mockTwilio(routes: Route[]): Seen[] {
  const seen: Seen[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init: RequestInit = {}) => {
      const headers = (init.headers ?? {}) as Record<string, string>;
      const url = String(input);
      const s: Seen = {
        method: init.method ?? 'GET',
        url,
        path: new URL(url).pathname,
        auth: Buffer.from(
          (headers['authorization'] ?? '').replace('Basic ', ''),
          'base64',
        ).toString(),
        body: new URLSearchParams(init.body ? String(init.body) : ''),
        raw: init.body ? String(init.body) : '',
      };
      seen.push(s);
      const route = routes.find(([pattern]) =>
        pattern.test(`${s.method} ${new URL(url).host}${s.path}`),
      );
      const out = route
        ? route[1](s)
        : { status: 404, json: { code: 20404, message: 'not mocked' } };
      const status = out.status ?? 200;
      return new Response(status === 204 ? null : JSON.stringify(out.json ?? {}), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return seen;
}
afterEach(() => vi.unstubAllGlobals());

const MASTER = { accountSid: 'ACmastertest', authToken: 'master-token' };
const account: ProviderAccount = {
  id: '00000000-0000-4000-8000-000000000001',
  sid: 'ACsubtest',
  authToken: 'sub-token',
  messagingServiceSid: 'MGservicetest',
  apiKeySid: null,
  apiKeySecret: null,
  twimlAppSid: null,
};
const business = {
  legalName: 'Lone Star HVAC LLC',
  businessType: 'llc',
  ein: '12-3456789',
  website: 'https://lonestarhvac.example',
  address: {
    line1: '4410 Westpark Dr',
    city: 'Houston',
    state: 'TX',
    postalCode: '77027',
    country: 'US',
  },
  contact: {
    firstName: 'Dale',
    lastName: 'Ramsey',
    email: 'dale@example.com',
    phone: '+17135550161',
  },
  useCase: 'customer_care',
  messageSamples: [
    'Hi Mike, this is Lone Star HVAC. Marco is on the way. Reply STOP to opt out.',
    'Hi Mike, your estimate for the new AC unit is ready. Reply with questions or STOP to opt out.',
  ],
  optInDescription:
    'Customers give us their cell number when they book a visit and agree to texts about it.',
  monthlyVolume: 'under_1000',
};
/** What the carriers are told a customer-care business texts: the 10DLC Description and toll-free UseCaseSummary. */
const CARE_USE_CASE =
  'Lone Star HVAC LLC sends automated and one-to-one texts to people who contacted it or booked with it: replies to new inquiries, a text back after a missed call, appointment confirmations and reminders, technician arrival notices, follow-ups on estimates, review requests and answers to customer questions. Every message includes opt-out instructions, and replying STOP stops them.';
const request = (
  kind: RegistrationKind,
  previous: RegistrationRequest['previous'] = {},
  submission: Record<string, unknown> = business,
): RegistrationRequest => ({
  kind,
  submission,
  phoneNumberSid: 'PNnumbertest',
  phoneNumberE164: '+18335551234',
  previous,
  messagingServiceSid: 'MGservicetest',
  notifyEmail: 'dale@example.com',
  replaces: null,
});
const urls = {
  smsUrl: 'https://hooks.example.com/webhooks/twilio/messaging/inbound',
  smsStatusUrl: 'https://hooks.example.com/webhooks/twilio/messaging/status',
  voiceUrl: 'https://hooks.example.com/webhooks/twilio/voice/inbound',
  voiceStatusUrl: 'https://hooks.example.com/webhooks/twilio/voice/status',
  voiceOutboundUrl: 'https://hooks.example.com/webhooks/twilio/voice/outbound',
};

describe('numbers and texts', () => {
  it('searches with the master account and reads capabilities in either casing', async () => {
    const seen = mockTwilio([
      [
        /^GET api\.twilio\.com\/2010-04-01\/Accounts\/ACmastertest\/AvailablePhoneNumbers\/US\/Local\.json$/,
        () => ({
          json: {
            available_phone_numbers: [
              {
                phone_number: '+17135551234',
                locality: 'Houston',
                region: 'TX',
                capabilities: { SMS: true, MMS: true, voice: true },
              },
            ],
          },
        }),
      ],
    ]);
    const found = await createTwilioTelephony(MASTER).searchNumbers({
      numberType: 'local',
      areaCode: '713',
      limit: 5,
    });
    expect(found).toEqual([
      {
        e164: '+17135551234',
        locality: 'Houston',
        region: 'TX',
        capabilities: { sms: true, mms: true, voice: true },
      },
    ]);
    expect(seen[0]!.auth).toBe('ACmastertest:master-token');
    const q = new URL(seen[0]!.url).searchParams;
    expect(Object.fromEntries(q)).toMatchObject({
      AreaCode: '713',
      SmsEnabled: 'true',
      MmsEnabled: 'true',
      VoiceEnabled: 'true',
      PageSize: '5',
    });
  });

  it('narrows one search by city, state and a digit pattern together', async () => {
    const seen = mockTwilio([
      [
        /^GET api\.twilio\.com\/2010-04-01\/Accounts\/ACmastertest\/AvailablePhoneNumbers\/US\/Local\.json$/,
        () => ({
          json: {
            available_phone_numbers: [
              {
                phone_number: '+12569914540',
                locality: 'Huntsville',
                region: 'AL',
                capabilities: { SMS: true, MMS: true, voice: true },
              },
            ],
          },
        }),
      ],
    ]);
    const found = await createTwilioTelephony(MASTER).searchNumbers({
      numberType: 'local',
      areaCode: '256',
      contains: '454',
      city: 'Huntsville',
      state: 'AL',
      limit: 5,
    });
    expect(found[0]!.locality).toBe('Huntsville');
    expect(Object.fromEntries(new URL(seen[0]!.url).searchParams)).toMatchObject({
      AreaCode: '256',
      Contains: '454',
      InLocality: 'Huntsville',
      InRegion: 'AL',
    });
  });

  it('leaves the city off a toll-free search, which has no geography', async () => {
    const seen = mockTwilio([
      [
        /^GET api\.twilio\.com\/2010-04-01\/Accounts\/ACmastertest\/AvailablePhoneNumbers\/US\/TollFree\.json$/,
        () => ({ json: { available_phone_numbers: [] } }),
      ],
    ]);
    await createTwilioTelephony(MASTER).searchNumbers({
      numberType: 'toll_free',
      contains: '454',
      city: 'Huntsville',
      state: 'AL',
      limit: 5,
    });
    const q = new URL(seen[0]!.url).searchParams;
    expect(q.get('Contains')).toBe('454');
    expect(q.get('InLocality')).toBeNull();
    expect(q.get('InRegion')).toBeNull();
  });

  it('measures a radius from a number in the city, because Twilio has no city to coordinates lookup', async () => {
    let nth = 0;
    const seen = mockTwilio([
      [
        /^GET api\.twilio\.com\/2010-04-01\/Accounts\/ACmastertest\/AvailablePhoneNumbers\/US\/Local\.json$/,
        () => ({
          json: {
            available_phone_numbers:
              nth++ === 0
                ? [
                    {
                      phone_number: '+12569914540',
                      locality: 'Huntsville',
                      region: 'AL',
                      latitude: 34.7304,
                      longitude: -86.5861,
                      capabilities: { SMS: true, MMS: true, voice: true },
                    },
                  ]
                : [
                    {
                      phone_number: '+12567720188',
                      locality: 'Madison',
                      region: 'AL',
                      latitude: 34.6993,
                      longitude: -86.7483,
                      capabilities: { SMS: true, MMS: true, voice: true },
                    },
                  ],
          },
        }),
      ],
    ]);
    const found = await createTwilioTelephony(MASTER).searchNumbers({
      numberType: 'local',
      city: 'Huntsville',
      state: 'AL',
      contains: '454',
      withinMiles: 25,
      limit: 5,
    });
    // The town next door answers, which is the whole point of a distance.
    expect(found).toEqual([
      {
        e164: '+12567720188',
        locality: 'Madison',
        region: 'AL',
        capabilities: { sms: true, mms: true, voice: true },
      },
    ]);
    const landmark = new URL(seen[0]!.url).searchParams;
    expect(landmark.get('InLocality')).toBe('Huntsville');
    expect(landmark.get('PageSize')).toBe('1');
    const around = new URL(seen[1]!.url).searchParams;
    expect(around.get('NearLatLong')).toBe('34.7304,-86.5861');
    expect(around.get('Distance')).toBe('25');
    expect(around.get('Contains')).toBe('454');
    // The city is the landmark, not a second filter: keeping it would exclude every town around it.
    expect(around.get('InLocality')).toBeNull();
  });

  it('answers nothing when the city has no number to measure from', async () => {
    mockTwilio([
      [
        /^GET api\.twilio\.com\/2010-04-01\/Accounts\/ACmastertest\/AvailablePhoneNumbers\/US\/Local\.json$/,
        () => ({ json: { available_phone_numbers: [] } }),
      ],
    ]);
    const found = await createTwilioTelephony(MASTER).searchNumbers({
      numberType: 'local',
      city: 'Nowhere',
      state: 'AL',
      withinMiles: 25,
      limit: 5,
    });
    expect(found).toEqual([]);
  });

  it('buys with the subaccount and points the number at the worker', async () => {
    const seen = mockTwilio([
      [
        /^POST api\.twilio\.com\/2010-04-01\/Accounts\/ACsubtest\/IncomingPhoneNumbers\.json$/,
        () => ({
          status: 201,
          json: { sid: 'PNboughttest', capabilities: { sms: true, mms: true, voice: true } },
        }),
      ],
    ]);
    const bought = await createTwilioTelephony(MASTER).buyNumber(account, {
      e164: '+18335551234',
      urls,
    });
    expect(bought).toEqual({
      sid: 'PNboughttest',
      capabilities: { sms: true, mms: true, voice: true },
    });
    expect(seen[0]!.auth).toBe('ACsubtest:sub-token');
    expect(Object.fromEntries(seen[0]!.body)).toMatchObject({
      PhoneNumber: '+18335551234',
      SmsUrl: urls.smsUrl,
      VoiceUrl: urls.voiceUrl,
      StatusCallback: urls.voiceStatusUrl,
    });
  });

  it('creates the messaging service with smart encoding, so curly quotes don’t cost extra', async () => {
    const seen = mockTwilio([
      [
        /^POST messaging\.twilio\.com\/v1\/Services$/,
        () => ({ status: 201, json: { sid: 'MGnewtest' } }),
      ],
    ]);
    const sid = await createTwilioTelephony(MASTER).createMessagingService(account, {
      friendlyName: 'Lone Star HVAC',
      inboundUrl: urls.smsUrl,
      statusCallbackUrl: urls.smsStatusUrl,
    });
    expect(sid).toBe('MGnewtest');
    expect(seen[0]!.auth).toBe('ACsubtest:sub-token');
    expect(Object.fromEntries(seen[0]!.body)).toMatchObject({
      FriendlyName: 'Lone Star HVAC',
      InboundRequestUrl: urls.smsUrl,
      StatusCallback: urls.smsStatusUrl,
      UseInboundWebhookOnNumber: 'false',
      SmartEncoding: 'true',
    });
  });

  it('sends through the messaging service with one MediaUrl per photo', async () => {
    const seen = mockTwilio([
      [
        /^POST api\.twilio\.com\/2010-04-01\/Accounts\/ACsubtest\/Messages\.json$/,
        () => ({ status: 201, json: { sid: 'SMsenttest', status: 'accepted' } }),
      ],
    ]);
    const sent = await createTwilioTelephony(MASTER).sendMessage(account, {
      from: '+18335551234',
      messagingServiceSid: 'MGservicetest',
      to: '+17135550142',
      body: 'Here is the photo.',
      mediaUrls: ['https://files.example.com/a.png', 'https://files.example.com/b.png'],
      statusCallbackUrl: urls.smsStatusUrl,
    });
    expect(sent).toEqual({ sid: 'SMsenttest', status: 'accepted' });
    const body = seen[0]!.body;
    expect(body.getAll('MediaUrl')).toEqual([
      'https://files.example.com/a.png',
      'https://files.example.com/b.png',
    ]);
    expect(body.get('MessagingServiceSid')).toBe('MGservicetest');
    expect(body.has('From')).toBe(false);
    expect(body.get('StatusCallback')).toBe(urls.smsStatusUrl);
  });

  it('keeps permanent refusals apart from ones worth retrying', async () => {
    const seen = mockTwilio([
      [
        /^POST .*\/IncomingPhoneNumbers\.json$/,
        () => ({ status: 400, json: { code: 21422, message: 'PhoneNumber is not available' } }),
      ],
      [
        /^POST .*\/Messages\.json$/,
        () => ({ status: 429, json: { code: 20429, message: 'Too many requests' } }),
      ],
      [
        /^POST messaging\.twilio\.com\/v1\/Services\/MGservicetest\/PhoneNumbers$/,
        () => ({ status: 409, json: { code: 21710 } }),
      ],
      [
        /^DELETE .*\/IncomingPhoneNumbers\/PNgonetest\.json$/,
        () => ({ status: 404, json: { code: 20404 } }),
      ],
      [/^DELETE .*\/Media\/MEphototest\.json$/, () => ({ status: 204 })],
    ]);
    const t = createTwilioTelephony(MASTER);
    const refused = t.buyNumber(account, { e164: '+18335550000', urls });
    await expect(refused).rejects.toBeInstanceOf(ProviderError);
    await expect(t.buyNumber(account, { e164: '+18335550000', urls })).rejects.toMatchObject({
      code: '21422',
      permanent: true,
    });
    await expect(
      t.sendMessage(account, {
        from: '+18335551234',
        messagingServiceSid: 'MGservicetest',
        to: '+17135550142',
        body: 'hi',
        mediaUrls: [],
        statusCallbackUrl: urls.smsStatusUrl,
      }),
    ).rejects.toMatchObject({ permanent: false, httpStatus: 429 });
    await expect(
      t.addNumberToService(account, 'MGservicetest', 'PNnumbertest'),
    ).resolves.toBeUndefined();
    await expect(t.releaseNumber(account, 'PNgonetest')).resolves.toBeUndefined();
    await expect(
      t.deleteMedia(
        account,
        'https://api.twilio.com/2010-04-01/Accounts/ACsubtest/Messages/MMphototest/Media/MEphototest',
      ),
    ).resolves.toBeUndefined();
    expect(seen.at(-1)!.path).toMatch(/\/Media\/MEphototest\.json$/);
  });

  it('says whose sign-in Twilio refused, and reads a subaccount’s current token with the master account', async () => {
    const seen = mockTwilio([
      [
        /^POST .*\/Accounts\/ACsubtest\/Messages\.json$/,
        () => ({ status: 401, json: { code: 20003, message: 'Authenticate' } }),
      ],
      [
        /^GET api\.twilio\.com\/2010-04-01\/Accounts\/ACsubtest\.json$/,
        () => ({ json: { sid: 'ACsubtest', status: 'active', auth_token: 'rotated-token' } }),
      ],
    ]);
    const t = createTwilioTelephony(MASTER);
    await expect(
      t.sendMessage(account, {
        from: '+18335551234',
        messagingServiceSid: 'MGservicetest',
        to: '+17135550142',
        body: 'hi',
        mediaUrls: [],
        statusCallbackUrl: urls.smsStatusUrl,
      }),
    ).rejects.toMatchObject({ permanent: false, httpStatus: 401, accountSid: 'ACsubtest' });
    expect(await t.subaccountToken('ACsubtest')).toBe('rotated-token');
    // A subaccount that isn't under ours is a 404 to the master account.
    expect(await t.subaccountToken('ACnobodytest')).toBeNull();
    expect(seen.slice(1).map((x) => x.auth)).toEqual([
      'ACmastertest:master-token',
      'ACmastertest:master-token',
    ]);
  });
});

describe('toll-free verification', () => {
  it('sends the business registration fields and reads the verdict', async () => {
    const seen = mockTwilio([
      [
        /^POST messaging\.twilio\.com\/v1\/Tollfree\/Verifications$/,
        () => ({ status: 201, json: { sid: 'HHverifytest', status: 'PENDING_REVIEW' } }),
      ],
      [
        /^GET messaging\.twilio\.com\/v1\/Tollfree\/Verifications\/HHverifytest$/,
        () => ({
          json: {
            sid: 'HHverifytest',
            status: 'TWILIO_REJECTED',
            rejection_reason: 'Opt-in is unclear.',
          },
        }),
      ],
    ]);
    const t = createTwilioTelephony(MASTER);
    expect(await t.submitRegistration(account, request('toll_free_verification'))).toEqual({
      providerSid: 'HHverifytest',
      providerStatus: 'PENDING_REVIEW',
      status: 'in_review',
      rejectionReason: null,
    });
    const body = seen[0]!.body;
    expect(seen[0]!.auth).toBe('ACsubtest:sub-token');
    expect(Object.fromEntries(body)).toMatchObject({
      TollfreePhoneNumberSid: 'PNnumbertest',
      BusinessType: 'PRIVATE_PROFIT',
      BusinessRegistrationNumber: '123456789',
      BusinessRegistrationAuthority: 'EIN',
      BusinessRegistrationCountry: 'US',
      MessageVolume: '1,000',
      OptInType: 'VERBAL',
    });
    expect(body.getAll('UseCaseCategories')).toEqual(['CUSTOMER_CARE', 'ACCOUNT_NOTIFICATIONS']);
    // The use case names the automated texts and STOP; how customers agree goes alongside it.
    expect(body.get('UseCaseSummary')).toBe(CARE_USE_CASE);
    expect(body.get('AdditionalInformation')).toBe(business.optInDescription);
    expect(
      await t.fetchRegistration(account, {
        kind: 'toll_free_verification',
        providerSid: 'HHverifytest',
      }),
    ).toEqual({
      providerSid: 'HHverifytest',
      providerStatus: 'TWILIO_REJECTED',
      status: 'rejected',
      rejectionReason: 'Opt-in is unclear.',
    });
  });

  it('tells the carriers a business with occasional promotions sends the same, plus offers', async () => {
    const seen = mockTwilio([
      [
        /^POST messaging\.twilio\.com\/v1\/Tollfree\/Verifications$/,
        () => ({ status: 201, json: { sid: 'HHmixedtest', status: 'PENDING_REVIEW' } }),
      ],
    ]);
    const t = createTwilioTelephony(MASTER);
    await t.submitRegistration(
      account,
      request('toll_free_verification', {}, { ...business, useCase: 'mixed' }),
    );
    expect(seen[0]!.body.get('UseCaseSummary')).toBe(
      CARE_USE_CASE.replace(
        'answers to customer questions.',
        'answers to customer questions, and occasional seasonal offers.',
      ),
    );
    expect(seen[0]!.body.getAll('UseCaseCategories')).toContain('MARKETING');
  });
});

describe('local numbers (10DLC)', () => {
  const bundleRoutes = (evaluation: unknown): Route[] => {
    let endUsers = 0;
    return [
      [
        /^POST trusthub\.twilio\.com\/v1\/CustomerProfiles$/,
        () => ({ status: 201, json: { sid: 'BUclienttest' } }),
      ],
      [
        /^POST trusthub\.twilio\.com\/v1\/EndUsers$/,
        () => ({ status: 201, json: { sid: ++endUsers === 1 ? 'ITinfotest' : 'ITreptest' } }),
      ],
      [/\/EntityAssignments$/, () => ({ status: 201, json: { sid: 'BVassigntest' } })],
      [
        /^POST api\.twilio\.com\/2010-04-01\/Accounts\/ACsubtest\/Addresses\.json$/,
        () => ({ status: 201, json: { sid: 'ADaddresstest' } }),
      ],
      [
        /^POST trusthub\.twilio\.com\/v1\/SupportingDocuments$/,
        () => ({ status: 201, json: { sid: 'RDdoctest' } }),
      ],
      [/\/Evaluations$/, () => ({ status: 201, json: evaluation })],
      [
        /^POST trusthub\.twilio\.com\/v1\/CustomerProfiles\/BUclienttest$/,
        () => ({ json: { sid: 'BUclienttest', status: 'pending-review' } }),
      ],
    ];
  };

  it('builds the client profile in its subaccount and links it under the HandsFreeOS profile', async () => {
    const seen = mockTwilio(bundleRoutes({ status: 'compliant', results: [] }));
    const t = createTwilioTelephony({ ...MASTER, primaryProfileSid: 'BUprimarytest' });
    expect(await t.submitRegistration(account, request('a2p_customer_profile'))).toMatchObject({
      providerSid: 'BUclienttest',
      providerStatus: 'pending-review',
      status: 'in_review',
    });
    expect(seen.map((x) => `${x.method} ${x.path}`)).toEqual([
      'POST /v1/CustomerProfiles',
      'POST /v1/EndUsers',
      'POST /v1/CustomerProfiles/BUclienttest/EntityAssignments',
      'POST /v1/EndUsers',
      'POST /v1/CustomerProfiles/BUclienttest/EntityAssignments',
      'POST /2010-04-01/Accounts/ACsubtest/Addresses.json',
      'POST /v1/SupportingDocuments',
      'POST /v1/CustomerProfiles/BUclienttest/EntityAssignments',
      'POST /v1/CustomerProfiles/BUclienttest/EntityAssignments',
      'POST /v1/CustomerProfiles/BUclienttest/Evaluations',
      'POST /v1/CustomerProfiles/BUclienttest',
    ]);
    expect(seen.every((x) => x.auth === 'ACsubtest:sub-token')).toBe(true);
    expect(seen[0]!.body.get('PolicySid')).toBe('RNdfbf3fae0e1107f8aded0e7cead80bf5');
    expect(JSON.parse(seen[1]!.body.get('Attributes')!)).toMatchObject({
      business_name: 'Lone Star HVAC LLC',
      business_identity: 'direct_customer',
      business_type: 'Limited Liability Corporation',
      business_registration_identifier: 'EIN',
      business_registration_number: '123456789',
    });
    expect(JSON.parse(seen[3]!.body.get('Attributes')!)).toMatchObject({
      first_name: 'Dale',
      last_name: 'Ramsey',
      phone_number: '+17135550161',
    });
    expect(JSON.parse(seen[6]!.body.get('Attributes')!)).toEqual({ address_sids: 'ADaddresstest' });
    expect(seen[8]!.body.get('ObjectSid')).toBe('BUprimarytest');
    expect(seen[10]!.body.get('Status')).toBe('pending-review');
  });

  it('says what is missing, and refuses before HandsFreeOS has its own profile or for sole proprietors', async () => {
    mockTwilio(
      bundleRoutes({
        status: 'noncompliant',
        results: [
          {
            passed: false,
            friendly_name: 'Business information',
            fields: [
              { passed: false, friendly_name: 'Website', failure_reason: 'The website must load.' },
            ],
          },
        ],
      }),
    );
    const withPrimary = createTwilioTelephony({ ...MASTER, primaryProfileSid: 'BUprimarytest' });
    await expect(
      withPrimary.submitRegistration(account, request('a2p_customer_profile')),
    ).rejects.toMatchObject({
      code: 'bundle_noncompliant',
      permanent: true,
      message: expect.stringContaining('The website must load.'),
    });
    await expect(
      createTwilioTelephony(MASTER).submitRegistration(account, request('a2p_customer_profile')),
    ).rejects.toMatchObject({ code: 'isv_profile_missing', permanent: true });
    await expect(
      withPrimary.submitRegistration(
        account,
        request(
          'a2p_customer_profile',
          {},
          { ...business, businessType: 'sole_proprietor', ein: null },
        ),
      ),
    ).rejects.toMatchObject({ code: 'a2p_sole_proprietor', permanent: true });
  });

  it('registers Low volume as a Low-Volume Standard brand and a LOW_VOLUME campaign, Standard as vetted', async () => {
    const seen = mockTwilio([
      [
        /^POST messaging\.twilio\.com\/v1\/a2p\/BrandRegistrations$/,
        () => ({ status: 201, json: { sid: 'BNbrandtest', status: 'PENDING' } }),
      ],
      [
        /^POST messaging\.twilio\.com\/v1\/Services\/MGservicetest\/Compliance\/Usa2p$/,
        () => ({ status: 201, json: { sid: 'QEcampaigntest', campaign_status: 'PENDING' } }),
      ],
    ]);
    const t = createTwilioTelephony({ ...MASTER, primaryProfileSid: 'BUprimarytest' });
    const brandFor = async (submission: Record<string, unknown>) => {
      await t.submitRegistration(
        account,
        request(
          'a2p_brand',
          { a2p_customer_profile: 'BUclienttest', a2p_trust_product: 'BUproducttest' },
          submission,
        ),
      );
      return seen.at(-1)!.body.get('SkipAutomaticSecVet');
    };
    const useCaseFor = async (submission: Record<string, unknown>) => {
      await t.submitRegistration(
        account,
        request('a2p_campaign', { a2p_brand: 'BNbrandtest' }, submission),
      );
      return seen.at(-1)!.body.get('UsAppToPersonUsecase');
    };

    // Low volume: no vetting, and Twilio's Low Volume Mixed campaign ($1.50 a month), whatever it texts about.
    const low = { ...business, textingPlan: 'low_volume', monthlyVolume: '1000_10000' };
    expect(await brandFor(low)).toBe('true');
    expect(await useCaseFor(low)).toBe('LOW_VOLUME');
    expect(await useCaseFor({ ...low, useCase: 'mixed' })).toBe('LOW_VOLUME');
    // Standard: vetted, and the use case it texts about ($10 a month), even at a small volume.
    const standard = { ...business, textingPlan: 'standard', monthlyVolume: 'under_1000' };
    expect(await brandFor(standard)).toBe('false');
    expect(await useCaseFor(standard)).toBe('CUSTOMER_CARE');
    expect(await useCaseFor({ ...standard, useCase: 'mixed' })).toBe('MIXED');
    // Sent before the choice (no plan): the brand by its volume, and a Standard campaign, as its month is charged.
    expect(await brandFor({ ...business, monthlyVolume: '1000_10000' })).toBe('false');
    expect(await useCaseFor(business)).toBe('CUSTOMER_CARE');
  });

  it('registers the trust product, brand and campaign on top of the earlier steps', async () => {
    const seen = mockTwilio([
      [
        /^POST trusthub\.twilio\.com\/v1\/TrustProducts$/,
        () => ({ status: 201, json: { sid: 'BUproducttest' } }),
      ],
      [
        /^POST trusthub\.twilio\.com\/v1\/EndUsers$/,
        () => ({ status: 201, json: { sid: 'ITa2ptest' } }),
      ],
      [/\/EntityAssignments$/, () => ({ status: 201, json: { sid: 'BVassigntest' } })],
      [/\/Evaluations$/, () => ({ status: 201, json: { status: 'compliant' } })],
      [
        /^POST trusthub\.twilio\.com\/v1\/TrustProducts\/BUproducttest$/,
        () => ({ json: { sid: 'BUproducttest', status: 'pending-review' } }),
      ],
      [
        /^POST messaging\.twilio\.com\/v1\/a2p\/BrandRegistrations$/,
        () => ({ status: 201, json: { sid: 'BNbrandtest', status: 'PENDING' } }),
      ],
      [
        /^POST messaging\.twilio\.com\/v1\/Services\/MGservicetest\/Compliance\/Usa2p$/,
        () => ({ status: 201, json: { sid: 'QEcampaigntest', campaign_status: 'PENDING' } }),
      ],
      [
        /^GET trusthub\.twilio\.com\/v1\/TrustProducts\/BUproducttest$/,
        () => ({ json: { sid: 'BUproducttest', status: 'twilio-approved' } }),
      ],
      [
        /^GET messaging\.twilio\.com\/v1\/a2p\/BrandRegistrations\/BNbrandtest$/,
        () => ({
          json: { sid: 'BNbrandtest', status: 'FAILED', failure_reason: 'The EIN does not match.' },
        }),
      ],
      [
        /^GET messaging\.twilio\.com\/v1\/Services\/MGservicetest\/Compliance\/Usa2p\/QEcampaigntest$/,
        () => ({ json: { sid: 'QEcampaigntest', campaign_status: 'VERIFIED' } }),
      ],
      [
        /^GET messaging\.twilio\.com\/v1\/Services\/MGservicetest\/Compliance\/Usa2p\/QEsuspendedtest$/,
        () => ({ json: { sid: 'QEsuspendedtest', campaign_status: 'SUSPENDED' } }),
      ],
    ]);
    const t = createTwilioTelephony({ ...MASTER, primaryProfileSid: 'BUprimarytest' });

    const product = await t.submitRegistration(
      account,
      request('a2p_trust_product', { a2p_customer_profile: 'BUclienttest' }),
    );
    expect(product).toMatchObject({ providerSid: 'BUproducttest', status: 'in_review' });
    expect(seen[0]!.body.get('PolicySid')).toBe('RNb0d4771c2c98518d916a3d4cd70a8f8b');
    expect(JSON.parse(seen[1]!.body.get('Attributes')!)).toEqual({ company_type: 'private' });
    expect(
      seen.filter((x) => x.path.endsWith('/EntityAssignments')).map((x) => x.body.get('ObjectSid')),
    ).toEqual(['ITa2ptest', 'BUclienttest']);

    const brand = await t.submitRegistration(
      account,
      request('a2p_brand', {
        a2p_customer_profile: 'BUclienttest',
        a2p_trust_product: 'BUproducttest',
      }),
    );
    expect(brand).toMatchObject({ providerSid: 'BNbrandtest', status: 'in_review' });
    expect(Object.fromEntries(seen.at(-1)!.body)).toEqual({
      CustomerProfileBundleSid: 'BUclienttest',
      A2PProfileBundleSid: 'BUproducttest',
      BrandType: 'STANDARD',
      SkipAutomaticSecVet: 'true',
    });

    const campaign = await t.submitRegistration(
      account,
      request('a2p_campaign', { a2p_brand: 'BNbrandtest' }),
    );
    expect(campaign).toMatchObject({ providerSid: 'QEcampaigntest', status: 'in_review' });
    const body = seen.at(-1)!.body;
    expect(body.getAll('MessageSamples')).toEqual(business.messageSamples);
    expect(Object.fromEntries(body)).toMatchObject({
      BrandRegistrationSid: 'BNbrandtest',
      UsAppToPersonUsecase: 'CUSTOMER_CARE',
      HasEmbeddedLinks: 'false',
      HasEmbeddedPhone: 'false',
      MessageFlow: business.optInDescription,
    });
    expect(body.get('Description')).toBe(CARE_USE_CASE);

    await expect(
      t.submitRegistration(
        account,
        request(
          'a2p_campaign',
          { a2p_brand: 'BNbrandtest' },
          { ...business, messageSamples: [business.messageSamples[0]] },
        ),
      ),
    ).rejects.toMatchObject({ code: 'a2p_samples', permanent: true });

    expect(
      await t.fetchRegistration(account, {
        kind: 'a2p_trust_product',
        providerSid: 'BUproducttest',
      }),
    ).toMatchObject({
      status: 'approved',
    });
    expect(
      await t.fetchRegistration(account, { kind: 'a2p_brand', providerSid: 'BNbrandtest' }),
    ).toEqual({
      providerSid: 'BNbrandtest',
      providerStatus: 'FAILED',
      status: 'rejected',
      rejectionReason: 'The EIN does not match.',
    });
    expect(
      await t.fetchRegistration(account, { kind: 'a2p_campaign', providerSid: 'QEcampaigntest' }),
    ).toMatchObject({
      providerStatus: 'VERIFIED',
      status: 'approved',
    });
    // A campaign the carriers suspended, even after approving it, reads as turned down: its texts fail (30033).
    expect(
      await t.fetchRegistration(account, { kind: 'a2p_campaign', providerSid: 'QEsuspendedtest' }),
    ).toMatchObject({
      providerStatus: 'SUSPENDED',
      status: 'rejected',
    });
  });
});

describe('sending a turned-down registration again', () => {
  const inAWeek = () => new Date(Date.now() + 7 * 86_400_000).toISOString();

  it('edits a rejected toll-free verification while Twilio takes edits', async () => {
    const seen = mockTwilio([
      [
        /^GET messaging\.twilio\.com\/v1\/Tollfree\/Verifications\/HHverifytest$/,
        () => ({
          json: {
            sid: 'HHverifytest',
            status: 'TWILIO_REJECTED',
            rejection_reason: 'Opt-in is unclear.',
            edit_allowed: true,
            edit_expiration: inAWeek(),
          },
        }),
      ],
      [
        /^POST messaging\.twilio\.com\/v1\/Tollfree\/Verifications\/HHverifytest$/,
        () => ({
          json: {
            sid: 'HHverifytest',
            status: 'TWILIO_REJECTED',
            rejection_reason: 'Opt-in is unclear.',
          },
        }),
      ],
    ]);
    const state = await createTwilioTelephony(MASTER).submitRegistration(account, {
      ...request('toll_free_verification'),
      replaces: 'HHverifytest',
    });
    // The answer may still show the old decision: the edit itself is under review.
    expect(state).toEqual({
      providerSid: 'HHverifytest',
      providerStatus: 'TWILIO_REJECTED',
      status: 'in_review',
      rejectionReason: null,
    });
    expect(seen.map((x) => `${x.method} ${x.path}`)).toEqual([
      'GET /v1/Tollfree/Verifications/HHverifytest',
      'POST /v1/Tollfree/Verifications/HHverifytest',
    ]);
    const body = Object.fromEntries(seen[1]!.body);
    expect(body).toMatchObject({
      BusinessName: 'Lone Star HVAC LLC',
      BusinessRegistrationNumber: '123456789',
      EditReason: expect.any(String),
    });
    expect(body).not.toHaveProperty('TollfreePhoneNumberSid');
    expect(body).not.toHaveProperty('ExternalReferenceId');
    expect(seen.every((x) => x.auth === 'ACsubtest:sub-token')).toBe(true);
  });

  it('replaces it with a new request once the edit window closed, and leaves one back in review alone', async () => {
    let status = 'TWILIO_REJECTED';
    const seen = mockTwilio([
      [
        /^GET messaging\.twilio\.com\/v1\/Tollfree\/Verifications\/HHverifytest$/,
        () => ({
          json: {
            sid: 'HHverifytest',
            status,
            edit_allowed: false,
            edit_expiration: new Date(Date.now() - 86_400_000).toISOString(),
          },
        }),
      ],
      [
        /^DELETE messaging\.twilio\.com\/v1\/Tollfree\/Verifications\/HHverifytest$/,
        () => ({ status: 204 }),
      ],
      [
        /^POST messaging\.twilio\.com\/v1\/Tollfree\/Verifications$/,
        () => ({ status: 201, json: { sid: 'HHnewtest', status: 'PENDING_REVIEW' } }),
      ],
    ]);
    const t = createTwilioTelephony(MASTER);
    const again = { ...request('toll_free_verification'), replaces: 'HHverifytest' };
    expect(await t.submitRegistration(account, again)).toMatchObject({
      providerSid: 'HHnewtest',
      status: 'in_review',
    });
    expect(seen.map((x) => `${x.method} ${x.path}`)).toEqual([
      'GET /v1/Tollfree/Verifications/HHverifytest',
      'DELETE /v1/Tollfree/Verifications/HHverifytest',
      'POST /v1/Tollfree/Verifications',
    ]);
    expect(seen[2]!.body.get('TollfreePhoneNumberSid')).toBe('PNnumbertest');
    // Sent twice: the first is already back in review, so there is nothing to change.
    status = 'IN_REVIEW';
    seen.length = 0;
    expect(await t.submitRegistration(account, again)).toMatchObject({
      providerSid: 'HHverifytest',
      status: 'in_review',
    });
    expect(seen.map((x) => x.method)).toEqual(['GET']);
  });

  it('replaces a failed campaign, resubmits a failed brand, and only looks at Trust Hub bundles still in review', async () => {
    const seen = mockTwilio([
      [
        /^DELETE messaging\.twilio\.com\/v1\/Services\/MGservicetest\/Compliance\/Usa2p\/QEoldtest$/,
        () => ({ status: 204 }),
      ],
      [
        /^POST messaging\.twilio\.com\/v1\/Services\/MGservicetest\/Compliance\/Usa2p$/,
        () => ({ status: 201, json: { sid: 'QEnewtest', campaign_status: 'PENDING' } }),
      ],
      [
        /^POST messaging\.twilio\.com\/v1\/a2p\/BrandRegistrations\/BNbrandtest$/,
        () => ({ json: { sid: 'BNbrandtest', status: 'IN_REVIEW' } }),
      ],
      [
        /^GET trusthub\.twilio\.com\/v1\/CustomerProfiles\/BUclienttest$/,
        () => ({ json: { sid: 'BUclienttest', status: 'pending-review' } }),
      ],
      [
        /^GET trusthub\.twilio\.com\/v1\/TrustProducts\/BUproducttest$/,
        () => ({ json: { sid: 'BUproducttest', status: 'in-review' } }),
      ],
    ]);
    const t = createTwilioTelephony({ ...MASTER, primaryProfileSid: 'BUprimarytest' });
    // One example text is refused before the old campaign goes.
    await expect(
      t.submitRegistration(account, {
        ...request(
          'a2p_campaign',
          { a2p_brand: 'BNbrandtest' },
          { ...business, messageSamples: [business.messageSamples[0]] },
        ),
        replaces: 'QEoldtest',
      }),
    ).rejects.toMatchObject({ code: 'a2p_samples' });
    expect(seen).toHaveLength(0);
    expect(
      await t.submitRegistration(account, {
        ...request('a2p_campaign', { a2p_brand: 'BNbrandtest' }),
        replaces: 'QEoldtest',
      }),
    ).toMatchObject({ providerSid: 'QEnewtest', status: 'in_review' });
    expect(
      await t.submitRegistration(account, { ...request('a2p_brand'), replaces: 'BNbrandtest' }),
    ).toMatchObject({ providerSid: 'BNbrandtest', status: 'in_review' });
    expect(
      await t.submitRegistration(account, {
        ...request('a2p_customer_profile'),
        replaces: 'BUclienttest',
      }),
    ).toMatchObject({ providerSid: 'BUclienttest', status: 'in_review' });
    expect(
      await t.submitRegistration(account, {
        ...request('a2p_trust_product'),
        replaces: 'BUproducttest',
      }),
    ).toMatchObject({ providerSid: 'BUproducttest', status: 'in_review' });
    expect(seen.map((x) => `${x.method} ${x.path}`)).toEqual([
      'DELETE /v1/Services/MGservicetest/Compliance/Usa2p/QEoldtest',
      'POST /v1/Services/MGservicetest/Compliance/Usa2p',
      'POST /v1/a2p/BrandRegistrations/BNbrandtest',
      'GET /v1/CustomerProfiles/BUclienttest',
      'GET /v1/TrustProducts/BUproducttest',
    ]);
    // The brand resubmission names only the brand.
    expect(seen[2]!.body.toString()).toBe('');
  });

  it('sends a turned-down profile again with the legal name and EIN as sent now, then its trust product', async () => {
    const hub = 'trusthub\\.twilio\\.com\\/v1';
    const types: Record<string, string> = {
      ITreptest: 'authorized_representative_1',
      ITinfotest: 'customer_profile_business_information',
    };
    const seen = mockTwilio([
      [
        new RegExp(`^GET ${hub}\\/CustomerProfiles\\/BUclienttest$`),
        () => ({ json: { sid: 'BUclienttest', status: 'twilio-rejected' } }),
      ],
      [
        new RegExp(`^GET ${hub}\\/CustomerProfiles\\/BUclienttest\\/EntityAssignments$`),
        () => ({
          json: {
            results: [
              { object_sid: 'ITreptest' },
              { object_sid: 'RDaddresstest' },
              { object_sid: 'ITinfotest' },
              { object_sid: 'BUprimarytest' },
            ],
          },
        }),
      ],
      [
        new RegExp(`^GET ${hub}\\/EndUsers\\/IT\\w+$`),
        (x) => {
          const sid = x.path.split('/').pop()!;
          return { json: { sid, type: types[sid] } };
        },
      ],
      [
        new RegExp(`^POST ${hub}\\/EndUsers\\/ITinfotest$`),
        () => ({ json: { sid: 'ITinfotest' } }),
      ],
      [
        new RegExp(`^POST ${hub}\\/(CustomerProfiles|TrustProducts)\\/BU\\w+\\/Evaluations$`),
        () => ({ status: 201, json: { status: 'compliant' } }),
      ],
      [
        new RegExp(`^POST ${hub}\\/(CustomerProfiles|TrustProducts)\\/BU\\w+$`),
        (x) => ({ json: { sid: x.path.split('/').pop(), status: 'pending-review' } }),
      ],
      [
        new RegExp(`^GET ${hub}\\/TrustProducts\\/BUproducttest$`),
        () => ({ json: { sid: 'BUproducttest', status: 'twilio-rejected' } }),
      ],
    ]);
    const t = createTwilioTelephony({ ...MASTER, primaryProfileSid: 'BUprimarytest' });
    const fixed = { ...business, legalName: 'Lone Star HVAC, LLC', ein: '12-3456780' };
    expect(
      await t.submitRegistration(account, {
        ...request('a2p_customer_profile', {}, fixed),
        replaces: 'BUclienttest',
      }),
    ).toMatchObject({ providerSid: 'BUclienttest', status: 'in_review' });
    expect(
      await t.submitRegistration(account, {
        ...request('a2p_trust_product', { a2p_customer_profile: 'BUclienttest' }, fixed),
        replaces: 'BUproducttest',
      }),
    ).toMatchObject({ providerSid: 'BUproducttest', status: 'in_review' });
    expect(seen.map((x) => `${x.method} ${x.path}`)).toEqual([
      'GET /v1/CustomerProfiles/BUclienttest',
      'GET /v1/CustomerProfiles/BUclienttest/EntityAssignments',
      'GET /v1/EndUsers/ITreptest',
      'GET /v1/EndUsers/ITinfotest',
      'POST /v1/EndUsers/ITinfotest',
      'POST /v1/CustomerProfiles/BUclienttest/Evaluations',
      'POST /v1/CustomerProfiles/BUclienttest',
      'GET /v1/TrustProducts/BUproducttest',
      'POST /v1/TrustProducts/BUproducttest/Evaluations',
      'POST /v1/TrustProducts/BUproducttest',
    ]);
    const info = JSON.parse(seen[4]!.body.get('Attributes') ?? '{}') as Record<string, string>;
    expect(info).toMatchObject({
      business_name: 'Lone Star HVAC, LLC',
      business_registration_number: '123456780',
      business_registration_identifier: 'EIN',
    });
    expect(seen[6]!.body.get('Status')).toBe('pending-review');
  });
});

describe('browser calls and voicemail recordings', () => {
  it('makes the subaccount key and TwiML app, fetches recordings as MP3, and deletes the provider copies', async () => {
    const sub = /^(POST|GET|DELETE) api\.twilio\.com\/2010-04-01\/Accounts\/ACsubtest\//;
    const seen = mockTwilio([
      [
        new RegExp(`${sub.source}Keys\\.json$`),
        () => ({ status: 201, json: { sid: 'SKkeytest', secret: 'key-secret-test' } }),
      ],
      [
        new RegExp(`${sub.source}Applications\\.json$`),
        () => ({ status: 201, json: { sid: 'APapptest' } }),
      ],
      [new RegExp(`${sub.source}Recordings/REtest\\.mp3$`), () => ({ json: { audio: true } })],
      [new RegExp(`${sub.source}Recordings/REtest\\.json$`), () => ({ status: 204 })],
      [
        new RegExp(`${sub.source}Transcriptions/TRtest\\.json$`),
        () => ({ status: 404, json: { code: 20404 } }),
      ],
    ]);
    const t = createTwilioTelephony(MASTER);
    expect(await t.createApiKey(account, 'HandsFreeOS calls 1234')).toEqual({
      sid: 'SKkeytest',
      secret: 'key-secret-test',
    });
    expect(
      await t.createTwimlApp(account, {
        friendlyName: 'HandsFreeOS calls 1234',
        voiceUrl: urls.voiceOutboundUrl,
        statusCallbackUrl: urls.voiceStatusUrl,
      }),
    ).toBe('APapptest');
    expect((await t.fetchRecording(account, 'REtest')).data.length).toBeGreaterThan(0);
    await t.deleteRecording(account, 'REtest');
    // Already gone at the provider is what we wanted.
    await t.deleteTranscription(account, 'TRtest');
    expect(seen.map((x) => `${x.method} ${x.path.split('/').pop()}`)).toEqual([
      'POST Keys.json',
      'POST Applications.json',
      'GET REtest.mp3',
      'DELETE REtest.json',
      'DELETE TRtest.json',
    ]);
    expect(seen.every((x) => x.auth === 'ACsubtest:sub-token')).toBe(true);
    expect(Object.fromEntries(seen[1]!.body)).toEqual({
      FriendlyName: 'HandsFreeOS calls 1234',
      VoiceUrl: urls.voiceOutboundUrl,
      VoiceMethod: 'POST',
      StatusCallback: urls.voiceStatusUrl,
      StatusCallbackMethod: 'POST',
    });
  });

  it('asks the subaccount whether it still has its calling key: a 404 is a deleted key', async () => {
    const keys = /^GET api\.twilio\.com\/2010-04-01\/Accounts\/ACsubtest\/Keys\//;
    const seen = mockTwilio([
      [new RegExp(`${keys.source}SKkeytest\\.json$`), () => ({ json: { sid: 'SKkeytest' } })],
      [
        new RegExp(`${keys.source}SKgonetest\\.json$`),
        () => ({ status: 404, json: { code: 20404 } }),
      ],
      [
        new RegExp(`${keys.source}SKdowntest\\.json$`),
        () => ({ status: 503, json: { code: 20503 } }),
      ],
    ]);
    const t = createTwilioTelephony(MASTER);
    expect(await t.hasApiKey(account, 'SKkeytest')).toBe(true);
    expect(await t.hasApiKey(account, 'SKgonetest')).toBe(false);
    // Twilio being down says nothing about the key.
    await expect(t.hasApiKey(account, 'SKdowntest')).rejects.toBeInstanceOf(ProviderError);
    expect(seen).toHaveLength(3);
    expect(seen.every((x) => x.auth === 'ACsubtest:sub-token')).toBe(true);
  });
});

describe('calls through a cell and their words', () => {
  it('places the call from the subaccount, with its answer and status addresses and a short ring', async () => {
    const seen = mockTwilio([
      [
        /^POST api\.twilio\.com\/2010-04-01\/Accounts\/ACsubtest\/Calls\.json$/,
        () => ({ status: 201, json: { sid: 'CAplacedtest' } }),
      ],
    ]);
    const t = createTwilioTelephony(MASTER);
    expect(
      await t.placeCall(account, {
        from: '+18335550100',
        to: '+15125550142',
        answerUrl: 'https://hooks.worker.test/webhooks/twilio/voice/bridge?callId=abc',
        statusCallbackUrl: 'https://hooks.worker.test/webhooks/twilio/voice/status',
        timeoutSeconds: 25,
      }),
    ).toEqual({ sid: 'CAplacedtest' });
    expect(seen[0]!.auth).toBe('ACsubtest:sub-token');
    expect(seen[0]!.body.getAll('StatusCallbackEvent')).toEqual([
      'initiated',
      'ringing',
      'answered',
      'completed',
    ]);
    const fields = Object.fromEntries(seen[0]!.body);
    delete fields['StatusCallbackEvent'];
    expect(fields).toEqual({
      To: '+15125550142',
      From: '+18335550100',
      Url: 'https://hooks.worker.test/webhooks/twilio/voice/bridge?callId=abc',
      Method: 'POST',
      StatusCallback: 'https://hooks.worker.test/webhooks/twilio/voice/status',
      StatusCallbackMethod: 'POST',
      Timeout: '25',
    });
  });

  it('transcribes in the subaccount’s own Conversational Intelligence service, made once, and reads the words in order', async () => {
    let services: { sid: string; unique_name: string }[] = [];
    let sentencesAsked = 0;
    const seen = mockTwilio([
      [/^GET intelligence\.twilio\.com\/v2\/Services$/, () => ({ json: { services } })],
      [
        /^POST intelligence\.twilio\.com\/v2\/Services$/,
        () => {
          services = [{ sid: 'GAservicetest', unique_name: 'hfos-call-transcripts' }];
          return { status: 201, json: { sid: 'GAservicetest' } };
        },
      ],
      [
        /^POST intelligence\.twilio\.com\/v2\/Transcripts$/,
        () => ({ status: 201, json: { sid: 'GTwordstest' } }),
      ],
      [
        /^GET intelligence\.twilio\.com\/v2\/Transcripts\/GTwordstest$/,
        () => ({ json: { status: sentencesAsked === 0 ? 'queued' : 'completed' } }),
      ],
      [
        /^GET intelligence\.twilio\.com\/v2\/Transcripts\/GTwordstest\/Sentences$/,
        (s) => {
          sentencesAsked++;
          return s.url.includes('Page=1')
            ? {
                json: {
                  sentences: [
                    { media_channel: 2, sentence_index: 1, transcript: 'Yes, go ahead.' },
                  ],
                  meta: { next_page_url: null },
                },
              }
            : {
                json: {
                  sentences: [
                    { media_channel: 1, sentence_index: 2, transcript: 'Thursday at one.' },
                    { media_channel: 1, sentence_index: 0, transcript: 'Hi, this is the office.' },
                    { media_channel: 2, sentence_index: 3, transcript: '  ' },
                  ],
                  meta: {
                    next_page_url:
                      'https://intelligence.twilio.com/v2/Transcripts/GTwordstest/Sentences?PageSize=1000&Page=1',
                  },
                },
              };
        },
      ],
      [/^DELETE intelligence\.twilio\.com\/v2\/Transcripts\/GTwordstest$/, () => ({ status: 204 })],
    ]);
    const t = createTwilioTelephony(MASTER);
    expect(await t.transcribeRecording(account, 'RErecordingtest')).toEqual({
      transcriptionSid: 'GTwordstest',
    });
    // Asked again (another call), the service is found by its name rather than made twice.
    await t.transcribeRecording(account, 'RErecordingtest2');
    const made = seen.filter((x) => x.method === 'POST' && x.path === '/v2/Services');
    expect(made).toHaveLength(1);
    expect(Object.fromEntries(made[0]!.body)).toEqual({
      UniqueName: 'hfos-call-transcripts',
      FriendlyName: 'HandsFreeOS call transcripts',
      AutoTranscribe: 'false',
      DataLogging: 'false',
      LanguageCode: 'en-US',
    });
    const asked = seen.find((x) => x.method === 'POST' && x.path === '/v2/Transcripts')!;
    expect(Object.fromEntries(asked.body)).toEqual({
      ServiceSid: 'GAservicetest',
      Channel: JSON.stringify({ media_properties: { source_sid: 'RErecordingtest' } }),
      CustomerKey: 'RErecordingtest',
    });

    expect(await t.fetchTranscription(account, 'GTwordstest')).toEqual({ status: 'pending' });
    sentencesAsked = 1;
    expect(await t.fetchTranscription(account, 'GTwordstest')).toEqual({
      status: 'completed',
      sentences: [
        { channel: 1, text: 'Hi, this is the office.' },
        { channel: 2, text: 'Yes, go ahead.' },
        { channel: 1, text: 'Thursday at one.' },
      ],
    });
    // A GT transcript lives in Conversational Intelligence, not the old voicemail transcriptions.
    await t.deleteTranscription(account, 'GTwordstest');
    expect(seen.at(-1)).toMatchObject({ method: 'DELETE', path: '/v2/Transcripts/GTwordstest' });
    expect(seen.every((x) => x.auth === 'ACsubtest:sub-token')).toBe(true);
  });

  it('reads a refusal from Conversational Intelligence as one', async () => {
    mockTwilio([
      [
        /^GET intelligence\.twilio\.com\/v2\/Services$/,
        () => ({ status: 403, json: { code: 20403, message: 'Forbidden' } }),
      ],
    ]);
    const t = createTwilioTelephony(MASTER);
    const err = await t.transcribeRecording(account, 'RErecordingtest').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({ httpStatus: 403, permanent: false });
  });
});

describe('RCS (0103)', () => {
  const texting = {
    from: '+18335551234',
    messagingServiceSid: 'MGservicetest',
    to: '+17135550142',
    body: 'Marco is on the way.',
    mediaUrls: [] as string[],
    statusCallbackUrl: urls.smsStatusUrl,
  };

  it('sends RCS first through the service, with the thread’s number as the fallback', async () => {
    const seen = mockTwilio([
      [
        /^POST api\.twilio\.com\/2010-04-01\/Accounts\/ACsubtest\/Messages\.json$/,
        () => ({ status: 201, json: { sid: 'SMrcstest', status: 'accepted' } }),
      ],
    ]);
    const t = createTwilioTelephony(MASTER);
    await t.sendMessage(account, { ...texting, rcsFirst: true });
    expect(Object.fromEntries(seen[0]!.body)).toEqual({
      To: '+17135550142',
      MessagingServiceSid: 'MGservicetest',
      FallbackFrom: '+18335551234',
      Body: 'Marco is on the way.',
      StatusCallback: urls.smsStatusUrl,
    });
    // A rich text is its template: no body or media beside it.
    await t.sendMessage(account, { ...texting, rcsFirst: true, contentSid: 'HXcontenttest' });
    expect(Object.fromEntries(seen[1]!.body)).toEqual({
      To: '+17135550142',
      MessagingServiceSid: 'MGservicetest',
      FallbackFrom: '+18335551234',
      ContentSid: 'HXcontenttest',
      StatusCallback: urls.smsStatusUrl,
    });
    // Without RCS nothing changes: no fallback sender is named.
    await t.sendMessage(account, texting);
    expect(seen[2]!.body.has('FallbackFrom')).toBe(false);
  });

  it('reads the senders in the business’s account, and where each stands', async () => {
    const seen = mockTwilio([
      [
        /^GET messaging\.twilio\.com\/v2\/Channels\/Senders$/,
        () => ({
          json: {
            senders: [
              {
                sid: 'XEonlinetest',
                status: 'ONLINE',
                sender_id: 'rcs:lonestar_hvac_agent',
                profile: { name: 'Lone Star HVAC' },
              },
              {
                sid: 'XEreviewtest',
                status: 'TWILIO_REVIEW',
                sender_id: 'rcs:lonestar_promo_agent',
                profile: { name: null },
              },
              {
                sid: 'XEofflinetest',
                status: 'OFFLINE',
                sender_id: 'rcs:old_agent',
                offline_reasons: [{ message: 'Suspended by the carrier.' }],
              },
            ],
            meta: { next_page_url: null },
          },
        }),
      ],
    ]);
    const found = await createTwilioTelephony(MASTER).listRcsSenders(account);
    expect(new URL(seen[0]!.url).searchParams.get('Channel')).toBe('rcs');
    expect(seen[0]!.auth).toBe('ACsubtest:sub-token');
    expect(found).toEqual([
      {
        sid: 'XEonlinetest',
        senderId: 'lonestar_hvac_agent',
        displayName: 'Lone Star HVAC',
        providerStatus: 'ONLINE',
        state: 'online',
        reason: null,
      },
      {
        sid: 'XEreviewtest',
        senderId: 'lonestar_promo_agent',
        displayName: null,
        providerStatus: 'TWILIO_REVIEW',
        state: 'in_review',
        reason: null,
      },
      {
        sid: 'XEofflinetest',
        senderId: 'old_agent',
        displayName: null,
        providerStatus: 'OFFLINE',
        state: 'offline',
        reason: 'Suspended by the carrier.',
      },
    ]);
  });

  it('puts a sender in the service’s pool once, and takes it out again', async () => {
    let pool: { sid: string }[] = [];
    const seen = mockTwilio([
      [
        /^GET messaging\.twilio\.com\/v1\/Services\/MGservicetest\/ChannelSenders$/,
        () => ({ json: { senders: pool, meta: {} } }),
      ],
      [
        /^POST messaging\.twilio\.com\/v1\/Services\/MGservicetest\/ChannelSenders$/,
        (x) => {
          pool = [{ sid: x.body.get('Sid')! }];
          return { status: 201, json: { sid: x.body.get('Sid') } };
        },
      ],
      [
        /^DELETE messaging\.twilio\.com\/v1\/Services\/MGservicetest\/ChannelSenders\/XEsendertest$/,
        () => ({ status: 204 }),
      ],
    ]);
    const t = createTwilioTelephony(MASTER);
    await t.addRcsSenderToService(account, 'MGservicetest', 'XEsendertest');
    await t.addRcsSenderToService(account, 'MGservicetest', 'XEsendertest');
    expect(seen.filter((x) => x.method === 'POST')).toHaveLength(1);
    await t.removeRcsSenderFromService(account, 'MGservicetest', 'XEsendertest');
    expect(seen.at(-1)).toMatchObject({ method: 'DELETE' });
  });

  it('makes a rich text’s template as JSON, and deletes it when it is done', async () => {
    const seen = mockTwilio([
      [
        /^POST content\.twilio\.com\/v1\/Content$/,
        () => ({ status: 201, json: { sid: 'HXnewtest' } }),
      ],
      [/^DELETE content\.twilio\.com\/v1\/Content\/HXnewtest$/, () => ({ status: 204 })],
    ]);
    const t = createTwilioTelephony(MASTER);
    const types = {
      'twilio/card': {
        body: 'Tomorrow at 2?',
        actions: [{ type: 'QUICK_REPLY', title: 'Yes', id: 'x.r1' }],
      },
      'twilio/text': { body: 'Tomorrow at 2?\n\nReply 1 for Yes.' },
    };
    expect(await t.createContent(account, { friendlyName: 'hfos_test', types })).toEqual({
      sid: 'HXnewtest',
    });
    expect(JSON.parse(seen[0]!.raw)).toEqual({ friendly_name: 'hfos_test', language: 'en', types });
    await t.deleteContent(account, 'HXnewtest');
    expect(seen.at(-1)).toMatchObject({ method: 'DELETE', path: '/v1/Content/HXnewtest' });
  });
});

describe('bringing a number that is already in Twilio (20261010000900)', () => {
  it('asks the carrier lookup who hosts a number, with the master account', async () => {
    const seen = mockTwilio([
      [
        /^GET lookups\.twilio\.com\/v2\/PhoneNumbers\//,
        () => ({
          json: {
            valid: true,
            line_type_intelligence: { carrier_name: 'Twilio - SMS/MMS-SVR', type: 'nonFixedVoip' },
          },
        }),
      ],
    ]);
    const found = await createTwilioTelephony(MASTER).lookupNumber('+12565550123');
    expect(found).toEqual({ carrierName: 'Twilio - SMS/MMS-SVR', lineType: 'nonFixedVoip' });
    expect(seen[0]!.auth).toBe('ACmastertest:master-token');
    expect(new URL(seen[0]!.url).searchParams.get('Fields')).toBe('line_type_intelligence');
    expect(seen[0]!.path).toBe('/v2/PhoneNumbers/%2B12565550123');
  });

  it('checks a lead’s line on the business’s own subaccount, asking only what it’s told to (AI calls, part 5)', async () => {
    const seen = mockTwilio([
      [
        /^GET lookups\.twilio\.com\/v2\/PhoneNumbers\//,
        (req) => ({
          json: new URL(req.url).searchParams.get('Fields')?.includes('caller_name')
            ? { caller_name: { caller_name: 'LONE STAR HVAC', caller_type: 'BUSINESS' } }
            : { line_type_intelligence: { type: 'landline' } },
        }),
      ],
    ]);
    const t = createTwilioTelephony(MASTER);
    expect(
      await t.checkLine(account, '+17135550100', { lineType: true, callerName: false }),
    ).toEqual({ lineType: 'landline', callerType: null });
    expect(
      await t.checkLine(account, '+17135550100', { lineType: false, callerName: true }),
    ).toEqual({ lineType: null, callerType: 'BUSINESS' });
    expect(seen.map((r) => new URL(r.url).searchParams.get('Fields'))).toEqual([
      'line_type_intelligence',
      'caller_name',
    ]);
    expect(seen[0]!.auth).toBe(`${account.sid}:${account.authToken}`);
  });

  it('signs in to a business’s own account as the API key it gave, and says whose subaccount it is', async () => {
    const seen = mockTwilio([
      [
        /^GET api\.twilio\.com\/2010-04-01\/Accounts\/ACtheirstest\.json$/,
        () => ({
          json: {
            sid: 'ACtheirstest',
            friendly_name: 'Plumbing',
            status: 'active',
            owner_account_sid: 'ACtheirstest',
          },
        }),
      ],
    ]);
    const a = await createTwilioTelephony(MASTER).inspectAccount({
      accountSid: 'ACtheirstest',
      username: 'SKtheirkeytest',
      secret: 'their-key-secret',
    });
    expect(seen[0]!.auth).toBe('SKtheirkeytest:their-key-secret');
    // A top-level account names itself as its owner; that is not a parent.
    expect(a).toEqual({
      sid: 'ACtheirstest',
      friendlyName: 'Plumbing',
      status: 'active',
      ownerAccountSid: null,
    });
  });

  it('refuses wrong credentials as a retryable 401, never as a permanent answer about the number', async () => {
    mockTwilio([
      [
        /^GET api\.twilio\.com\/2010-04-01\/Accounts\//,
        () => ({ status: 401, json: { code: 20003, message: 'Authenticate' } }),
      ],
    ]);
    const err = await createTwilioTelephony(MASTER)
      .inspectAccount({ accountSid: 'ACtheirstest', username: 'ACtheirstest', secret: 'nope' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as ProviderError).httpStatus).toBe(401);
  });

  it('lists the numbers in the account and each subaccount, following Twilio’s pages', async () => {
    const number = (sid: string, accountSid: string, e164: string, smsUrl: string | null) => ({
      sid,
      account_sid: accountSid,
      phone_number: e164,
      friendly_name: e164,
      capabilities: { voice: true, sms: true, mms: true },
      sms_url: smsUrl,
      voice_url: null,
    });
    const seen = mockTwilio([
      [
        /^GET api\.twilio\.com\/2010-04-01\/Accounts\.json$/,
        () => ({
          json: {
            accounts: [
              { sid: 'ACtheirstest', friendly_name: 'Agency' },
              { sid: 'ACclientonetest', friendly_name: 'Client one' },
            ],
            next_page_uri: null,
          },
        }),
      ],
      [
        /^GET api\.twilio\.com\/2010-04-01\/Accounts\/ACtheirstest\/IncomingPhoneNumbers\.json$/,
        (s) =>
          s.url.includes('Page=1')
            ? {
                json: {
                  incoming_phone_numbers: [
                    number('PNsecondpagetest', 'ACtheirstest', '+17135550102', null),
                  ],
                  next_page_uri: null,
                },
              }
            : {
                json: {
                  incoming_phone_numbers: [
                    number('PNfirstpagetest', 'ACtheirstest', '+17135550101', null),
                  ],
                  next_page_uri:
                    '/2010-04-01/Accounts/ACtheirstest/IncomingPhoneNumbers.json?PageSize=1000&Page=1&PageToken=PAabc',
                },
              },
      ],
      [
        /^GET api\.twilio\.com\/2010-04-01\/Accounts\/ACclientonetest\/IncomingPhoneNumbers\.json$/,
        () => ({
          json: {
            incoming_phone_numbers: [
              number(
                'PNclientonetest',
                'ACclientonetest',
                '+12565550103',
                'https://services.leadconnectorhq.com/phone-system/twilio/inbound-sms',
              ),
            ],
            next_page_uri: null,
          },
        }),
      ],
    ]);
    const found = await createTwilioTelephony(MASTER).listAccountNumbers(
      { accountSid: 'ACtheirstest', username: 'ACtheirstest', secret: 'their-token' },
      { limit: 50 },
    );
    expect(found.map((n) => [n.sid, n.accountSid, n.accountName])).toEqual([
      ['PNfirstpagetest', 'ACtheirstest', 'Agency'],
      ['PNsecondpagetest', 'ACtheirstest', 'Agency'],
      ['PNclientonetest', 'ACclientonetest', 'Client one'],
    ]);
    expect(found[2]!.smsUrl).toMatch(/leadconnectorhq/);
    // Read-only, every one of them.
    expect(seen.every((x) => x.method === 'GET')).toBe(true);
    expect(seen.every((x) => x.auth === 'ACtheirstest:their-token')).toBe(true);
  });

  it('lists every number in a business’s own subaccount, following Twilio’s pages', async () => {
    const number = (sid: string, e164: string, smsUrl: string | null) => ({
      sid,
      account_sid: 'ACsubtest',
      phone_number: e164,
      friendly_name: e164,
      capabilities: { voice: true, sms: true, mms: false },
      sms_url: smsUrl,
      voice_url: null,
    });
    const seen = mockTwilio([
      [
        /^GET api\.twilio\.com\/2010-04-01\/Accounts\/ACsubtest\/IncomingPhoneNumbers\.json$/,
        (s) =>
          s.url.includes('Page=1')
            ? {
                json: {
                  incoming_phone_numbers: [
                    number(
                      'PNmovedintest',
                      '+12565550199',
                      'https://services.leadconnectorhq.com/phone-system/twilio/inbound-sms',
                    ),
                  ],
                  next_page_uri: null,
                },
              }
            : {
                json: {
                  incoming_phone_numbers: [number('PNboughttest', '+18335550101', null)],
                  next_page_uri:
                    '/2010-04-01/Accounts/ACsubtest/IncomingPhoneNumbers.json?PageSize=1000&Page=1&PageToken=PAabc',
                },
              },
      ],
    ]);
    const found = await createTwilioTelephony(MASTER).listOwnedNumbers(account, { limit: 50 });
    expect(found.map((n) => [n.sid, n.e164])).toEqual([
      ['PNboughttest', '+18335550101'],
      ['PNmovedintest', '+12565550199'],
    ]);
    expect(found[1]!.smsUrl).toMatch(/leadconnectorhq/);
    expect(found[0]!.capabilities).toEqual({ voice: true, sms: true, mms: false });
    // Read-only, signed in as the subaccount itself.
    expect(seen.every((x) => x.method === 'GET')).toBe(true);
    expect(seen.every((x) => x.auth === 'ACsubtest:sub-token')).toBe(true);
  });

  it('points a number at our webhooks and clears the apps and fallbacks its old owner left on it', async () => {
    const seen = mockTwilio([
      [
        /^POST api\.twilio\.com\/2010-04-01\/Accounts\/ACsubtest\/IncomingPhoneNumbers\//,
        () => ({ json: {} }),
      ],
    ]);
    await createTwilioTelephony(MASTER).configureNumber(account, 'PNlandedtest', {
      smsUrl: 'https://hooks.test/sms',
      smsStatusUrl: 'https://hooks.test/sms-status',
      voiceUrl: 'https://hooks.test/voice',
      voiceStatusUrl: 'https://hooks.test/voice-status',
      voiceOutboundUrl: 'https://hooks.test/outbound',
    });
    const body = seen[0]!.body;
    expect(body.get('SmsUrl')).toBe('https://hooks.test/sms');
    expect(body.get('VoiceUrl')).toBe('https://hooks.test/voice');
    expect(body.get('StatusCallback')).toBe('https://hooks.test/voice-status');
    for (const cleared of [
      'SmsApplicationSid',
      'VoiceApplicationSid',
      'SmsFallbackUrl',
      'VoiceFallbackUrl',
    ])
      expect(body.get(cleared)).toBe('');
  });
});

describe('what the wizard settled goes to the carriers', () => {
  const wizard = {
    ...business,
    optInPath: 'own_site',
    optInUrl: 'https://lonestarhvac.com/contact',
    privacyPageUrl: 'https://lonestarhvac.com/privacy',
    termsPageUrl: 'https://app.handsfreeos.test/legal/lone-star/terms',
    displayName: 'Lone Star HVAC',
    forNumber: '+15125550100',
    sensitiveTopics: ['alcohol'],
    industry: 'marketing_agency',
  };

  it('tells toll-free review the box is on a web form, where it is, and where the policies are', async () => {
    const seen = mockTwilio([
      [
        /^POST messaging\.twilio\.com\/v1\/Tollfree\/Verifications$/,
        () => ({ status: 201, json: { sid: 'HHwizardtest', status: 'PENDING_REVIEW' } }),
      ],
    ]);
    await createTwilioTelephony(MASTER).submitRegistration(
      account,
      request('toll_free_verification', {}, wizard),
    );
    const body = seen[0]!.body;
    expect(Object.fromEntries(body)).toMatchObject({
      OptInType: 'WEB_FORM',
      PrivacyPolicyUrl: 'https://lonestarhvac.com/privacy',
      TermsAndConditionsUrl: 'https://app.handsfreeos.test/legal/lone-star/terms',
      AgeGatedContent: 'true',
    });
    expect(body.getAll('OptInImageUrls')).toEqual(['https://lonestarhvac.com/contact']);
    expect(body.get('HelpMessageSample')).toMatch(/^Lone Star HVAC: .*\(512\) 555-0100/);
  });

  it('says in-person agreement is verbal, and shows the proof', async () => {
    const seen = mockTwilio([
      [
        /^POST messaging\.twilio\.com\/v1\/Tollfree\/Verifications$/,
        () => ({ status: 201, json: { sid: 'HHpersontest', status: 'PENDING_REVIEW' } }),
      ],
    ]);
    await createTwilioTelephony(MASTER).submitRegistration(
      account,
      request(
        'toll_free_verification',
        {},
        {
          ...wizard,
          optInPath: 'in_person',
          optInUrl: null,
          optInProofUrl: 'https://drive.test/sheet',
        },
      ),
    );
    expect(seen[0]!.body.get('OptInType')).toBe('VERBAL');
    expect(seen[0]!.body.getAll('OptInImageUrls')).toEqual(['https://drive.test/sheet']);
  });

  it('declares the STOP reply customers really get, our HELP, the links and the flags on a campaign', async () => {
    const seen = mockTwilio([
      [
        /^POST messaging\.twilio\.com\/v1\/Services\/MGservicetest\/Compliance\/Usa2p$/,
        () => ({ status: 201, json: { sid: 'QEwizardtest', campaign_status: 'PENDING' } }),
      ],
    ]);
    await createTwilioTelephony(MASTER).submitRegistration(
      account,
      request('a2p_campaign', { a2p_brand: 'BNbrandtest' }, wizard),
    );
    const body = Object.fromEntries(seen[0]!.body);
    expect(body).toMatchObject({
      OptOutMessage: TWILIO_STOP_REPLY,
      PrivacyPolicyUrl: 'https://lonestarhvac.com/privacy',
      TermsAndConditionsUrl: 'https://app.handsfreeos.test/legal/lone-star/terms',
      AgeGated: 'true',
      DirectLending: 'false',
    });
    expect(body['HelpMessage']).toMatch(
      /^Lone Star HVAC: for help, call or text us at \(512\) 555-0100/,
    );
    // The description names how people agree, beside who sends what.
    expect(body['Description']).toContain(
      "Recipients agree by ticking an unticked, optional box on the business's website form (https://lonestarhvac.com/contact).",
    );
  });

  it('names a business with a DBA both ways: in the description, and in toll-free’s own field', async () => {
    const dba = { ...wizard, legalName: 'Go Biz Help LLC', displayName: 'HandsFreeOS' };
    const seen = mockTwilio([
      [
        /^POST messaging\.twilio\.com\/v1\/Tollfree\/Verifications$/,
        () => ({ status: 201, json: { sid: 'HHdbatest', status: 'PENDING_REVIEW' } }),
      ],
      [
        /^POST messaging\.twilio\.com\/v1\/Services\/MGservicetest\/Compliance\/Usa2p$/,
        () => ({ status: 201, json: { sid: 'QEdbatest', campaign_status: 'PENDING' } }),
      ],
    ]);
    const twilio = createTwilioTelephony(MASTER);
    await twilio.submitRegistration(account, request('toll_free_verification', {}, dba));
    await twilio.submitRegistration(
      account,
      request('a2p_campaign', { a2p_brand: 'BNbrandtest' }, dba),
    );
    const tollFree = Object.fromEntries(seen[0]!.body);
    expect(tollFree).toMatchObject({
      BusinessName: 'Go Biz Help LLC',
      DoingBusinessAs: 'HandsFreeOS',
    });
    expect(tollFree['UseCaseSummary']).toMatch(
      /^Go Biz Help LLC \(doing business as HandsFreeOS\) sends /,
    );
    expect(seen[1]!.body.get('Description')).toMatch(
      /^Go Biz Help LLC \(doing business as HandsFreeOS\) sends /,
    );
    expect(seen[1]!.body.get('HelpMessage')).toMatch(/^HandsFreeOS: /);
  });

  it('leaves the DBA out when the name customers know is the legal name without its LLC', async () => {
    const seen = mockTwilio([
      [
        /^POST messaging\.twilio\.com\/v1\/Tollfree\/Verifications$/,
        () => ({ status: 201, json: { sid: 'HHsametest', status: 'PENDING_REVIEW' } }),
      ],
    ]);
    await createTwilioTelephony(MASTER).submitRegistration(
      account,
      request('toll_free_verification', {}, wizard),
    );
    expect(seen[0]!.body.has('DoingBusinessAs')).toBe(false);
    expect(seen[0]!.body.get('UseCaseSummary')).toMatch(/^Lone Star HVAC LLC sends /);
  });

  it('names the carrier industry from the kind of business', () => {
    expect(carrierIndustry('hvac')).toBe('CONSTRUCTION');
    expect(carrierIndustry('marketing_agency')).toBe('MEDIA');
    expect(carrierIndustry('dental')).toBe('HEALTHCARE');
    expect(carrierIndustry('church')).toBe('RELIGION');
    expect(carrierIndustry(null)).toBe('CONSTRUCTION');
    expect(carrierIndustry('not_a_kind')).toBe('CONSUMER');
  });
});

describe('a text’s photos and files', () => {
  it('are fetched from Twilio with the account’s token', async () => {
    const seen = mockTwilio([[/^GET api\.twilio\.com\//, () => ({ json: {} })]]);
    await createTwilioTelephony({ accountSid: 'ACmaster', authToken: 't' }).fetchMedia(
      account,
      'https://api.twilio.com/2010-04-01/Accounts/ACsubtest/Messages/MMx/Media/MEx',
    );
    expect(seen[0]!.auth).toBe(`${account.sid}:${account.authToken}`);
  });

  it.each([
    'https://attacker.example/m',
    'http://api.twilio.com/2010-04-01/Accounts/ACsubtest/Messages/MMx/Media/MEx',
    'https://api.twilio.com.attacker.example/m',
    'https://user:pass@api.twilio.com/m',
    'https://169.254.169.254/latest/meta-data',
    'not a url',
  ])('never send the token anywhere but Twilio: %s', async (url) => {
    const seen = mockTwilio([]);
    const twilio = createTwilioTelephony({ accountSid: 'ACmaster', authToken: 't' });
    await expect(twilio.fetchMedia(account, url)).rejects.toBeInstanceOf(ProviderError);
    await expect(twilio.deleteMedia(account, url)).rejects.toBeInstanceOf(ProviderError);
    expect(seen).toHaveLength(0);
  });
});

describe('how long Twilio has to answer', () => {
  const text = {
    from: '+18335551234',
    messagingServiceSid: 'MGservicetest',
    to: '+17135550142',
    body: 'Hi',
    mediaUrls: [],
    statusCallbackUrl: urls.smsStatusUrl,
  };

  /** Each call's own limit, as `fetch` was handed it. */
  function limits(): (AbortSignal | null | undefined)[] {
    const seen: (AbortSignal | null | undefined)[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: string | URL, init: RequestInit = {}) => {
        seen.push(init.signal);
        return new Response(JSON.stringify({ sid: 'SMtest', status: 'queued' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    return seen;
  }

  it('is limited on every call: a text, a file coming down and a recording', async () => {
    const seen = limits();
    const t = createTwilioTelephony({ accountSid: 'ACmaster', authToken: 't' });
    await t.sendMessage(account, text);
    await t.fetchMedia(
      account,
      'https://api.twilio.com/2010-04-01/Accounts/ACsubtest/Messages/MMx/Media/MEx',
    );
    await t.fetchRecording(account, 'REtest');
    expect(seen).toHaveLength(3);
    for (const signal of seen) expect(signal).toBeInstanceOf(AbortSignal);
  });

  it('hands on a call that ran out as it would any failure to reach Twilio', async () => {
    // What `fetch` throws when its limit runs out. Not a ProviderError, so a text's send tries again, and on its
    // last try says the carrier didn't answer.
    const ranOut = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw ranOut;
      }),
    );
    const t = createTwilioTelephony({ accountSid: 'ACmaster', authToken: 't' });
    const sent = t.sendMessage(account, text);
    await expect(sent).rejects.toBe(ranOut);
    await expect(sent).rejects.not.toBeInstanceOf(ProviderError);
  });
});
