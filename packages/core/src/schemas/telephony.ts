import { z } from 'zod';
import { normalizePhone } from '../crm/phone';
import { SENSITIVE_TOPIC_IDS, SENSITIVE_TOPICS } from '../messaging/a2p';
import {
  POLICY_MAX_BLOCKS,
  POLICY_MAX_CHANGES,
  POLICY_MAX_CHARS,
} from '../messaging/policy-update';
import { CONFIRMATION_IDS } from '../messaging/preflight';
import {
  IRS_LETTER_MAX_BYTES,
  IRS_LETTER_TYPES,
  IrsLetterReadingSchema,
} from '../messaging/irs-letter';
import { WEBSITE_FIX_IDS } from '../messaging/website-fixes';
import { isoDateTime, uuid } from './common';
import { RcsSenderOut } from './rcs-sender';
import { RcsRequestOut } from './rcs-request';
import { TextingFeesOut } from './texting-fee';

/** A number already in E.164 (provider webhooks, numbers picked from search results). */
export const e164Phone = z
  .string()
  .trim()
  .regex(/^\+[1-9][0-9]{6,14}$/, 'Use the full number, like +17135550100.');

/** A phone typed by a person, required, stored as E.164 (US default). */
export const phoneRequired = z
  .string()
  .trim()
  .min(1, 'Enter a phone number.')
  .max(40)
  .transform((value, ctx) => {
    const e164 = normalizePhone(value);
    if (!e164) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid phone number.' });
      return z.NEVER;
    }
    return e164;
  });

export const phoneNumberType = z.enum(['local', 'toll_free']);
export const phoneNumberStatus = z.enum([
  'provisioning',
  /** On its way to us from another carrier: claimed and visible, not yet able to send (M17). */
  'porting',
  'active',
  'failed',
  'releasing',
  'released',
]);
export const registrationKind = z.enum([
  'toll_free_verification',
  'a2p_customer_profile',
  'a2p_trust_product',
  'a2p_brand',
  'a2p_campaign',
]);
export const registrationStatus = z.enum([
  'draft',
  'submitted',
  'in_review',
  'approved',
  'rejected',
  'failed',
]);
/** What people submit: toll-free verification, or the 10DLC chain (profile, trust product, brand, campaign). */
export const registrationFamily = z.enum(['toll_free_verification', 'a2p_10dlc']);
export type RegistrationFamily = z.infer<typeof registrationFamily>;

const clock = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, 'Use HH:MM.');
export const QuietHoursSetting = z.object({ enabled: z.boolean(), start: clock, end: clock });
/**
 * Whether the business wants to text customers from its number. `not_now` is calls only: nothing asks it to register
 * with the carriers until it turns texting on (Settings → Texting & calls).
 */
export const textingWanted = z.enum(['on', 'not_now']);
export type TextingWanted = z.infer<typeof textingWanted>;
/** When the AI teammate picks up a call: the same three as its own Phone setting (ai-team/config.ts). */
export const phoneAnswerMode = z.enum(['no_answer', 'after_hours', 'always']);
export const TelephonySettings = z.object({
  quietHours: QuietHoursSetting,
  /** Minutes a customer waits before the one reminder email; 0 turns reminders off. */
  unansweredReminderMinutes: z.number().int().min(0).max(240),
  texting: textingWanted,
  /**
   * "Your AI teammate answers" picked before the business had one: it starts answering calls this way the moment it
   * is set up (insertTeammate). Null when nobody asked, or once it has one, whose own Phone setting says.
   */
  teammateAnswers: phoneAnswerMode.nullable(),
});
export type TelephonySettings = z.infer<typeof TelephonySettings>;
export const DEFAULT_TELEPHONY_SETTINGS: TelephonySettings = {
  quietHours: { enabled: true, start: '20:00', end: '08:00' },
  unansweredReminderMinutes: 10,
  texting: 'on',
  teammateAnswers: null,
};
/** A business's stored texting settings with the defaults filled in, however much of them is saved. */
export function storedTelephonySettings(raw: unknown): TelephonySettings {
  const parsed = TelephonySettings.partial().safeParse(raw ?? {});
  const stored = parsed.success ? parsed.data : {};
  return {
    quietHours: stored.quietHours ?? DEFAULT_TELEPHONY_SETTINGS.quietHours,
    unansweredReminderMinutes:
      stored.unansweredReminderMinutes ?? DEFAULT_TELEPHONY_SETTINGS.unansweredReminderMinutes,
    texting: stored.texting ?? DEFAULT_TELEPHONY_SETTINGS.texting,
    teammateAnswers: stored.teammateAnswers ?? DEFAULT_TELEPHONY_SETTINGS.teammateAnswers,
  };
}

export const ForwardingPhoneInput = z.object({
  e164: phoneRequired,
  label: z.string().trim().min(1, 'Name this phone.').max(40),
  enabled: z.boolean().default(true),
});
/**
 * What a forwarding phone shows when a customer's call rings it: the customer's number (as always), or the
 * business number, so a phone that silences unknown callers (iOS's call screening) still rings once the business
 * number is a contact. Either way the phone hears who is calling before pressing 1.
 */
export const forwardedCallerId = z.enum(['customer', 'business']);
export type ForwardedCallerId = z.infer<typeof forwardedCallerId>;

export const PhoneRoutingInput = z.object({
  forwarding: z
    .array(ForwardingPhoneInput)
    .max(3, 'Up to three phones can ring with the browsers.'),
  ringSeconds: z.number().int().min(10).max(25),
  voicemailEnabled: z.boolean(),
  voicemailGreeting: z.string().trim().max(500).nullable(),
  /** Left out, the number keeps what it shows now (phone_number.set_caller_id changes it on its own). */
  forwardedCallerId: forwardedCallerId.optional(),
  /** Left out, the number keeps what it does now (phone_number.set_recording_notice changes it on its own). */
  announceRecording: z.boolean().optional(),
});
export const PhoneRoutingOut = z.object({
  forwarding: z.array(z.object({ e164: z.string(), label: z.string(), enabled: z.boolean() })),
  ringSeconds: z.number().int(),
  voicemailEnabled: z.boolean(),
  voicemailGreeting: z.string().nullable(),
  forwardedCallerId: forwardedCallerId,
  /** Whether customers hear that the call is recorded. Every answered call is recorded either way. */
  announceRecording: z.boolean(),
  /** Whether someone has said what should ring: until then Settings asks, and only HandsFreeOS on a computer rings. */
  ringChosen: z.boolean(),
});

export const PhoneNumberBuyInput = z.object({
  workspaceId: uuid,
  e164: e164Phone,
  numberType: phoneNumberType,
});
export const PhoneNumberBuyOutput = z.object({ phoneNumberId: uuid });
export const PhoneNumberReleaseInput = z.object({
  workspaceId: uuid,
  phoneNumberId: uuid,
  confirmE164: phoneRequired,
});
export const PhoneNumberReleaseOutput = z.object({ phoneNumberId: uuid });
export const PhoneNumberSetRoutingInput = z.object({
  workspaceId: uuid,
  phoneNumberId: uuid,
  routing: PhoneRoutingInput,
});
export const PhoneNumberSetRoutingOutput = z.object({ phoneNumberId: uuid });
export const PhoneNumberSetCallerIdInput = z.object({
  workspaceId: uuid,
  phoneNumberId: uuid,
  forwardedCallerId: forwardedCallerId,
});
export const PhoneNumberSetCallerIdOutput = z.object({
  phoneNumberId: uuid,
  forwardedCallerId: forwardedCallerId,
});
export const PhoneNumberSetRecordingNoticeInput = z.object({
  workspaceId: uuid,
  phoneNumberId: uuid,
  announceRecording: z.boolean(),
});
export const PhoneNumberSetRecordingNoticeOutput = z.object({
  phoneNumberId: uuid,
  announceRecording: z.boolean(),
});
export const PhoneNumberSetDefaultInput = z.object({ workspaceId: uuid, phoneNumberId: uuid });
export const PhoneNumberSetDefaultOutput = z.object({ phoneNumberId: uuid });
export const PhoneNumberSetLabelInput = z.object({
  workspaceId: uuid,
  phoneNumberId: uuid,
  /** What the team calls it — "Front desk", "Dispatch". Null clears it back to just the number. */
  label: z.string().trim().min(1).max(40).nullable(),
});
export const PhoneNumberSetLabelOutput = z.object({ phoneNumberId: uuid });

export const PhoneNumberSetMembersInput = z.object({
  workspaceId: uuid,
  phoneNumberId: uuid,
  /**
   * Everybody this number should ring, replacing whoever is on it now — the set form, because the screen is
   * a list of checkboxes and "here is the list" cannot race with itself the way add-and-remove can.
   * **Empty means everybody with the inbox**, which is how a number works before anyone touches this.
   */
  userIds: z.array(uuid).max(100),
});
export const PhoneNumberSetMembersOutput = z.object({
  phoneNumberId: uuid,
  userIds: z.array(uuid),
  /** True when nobody is chosen, so the screen can say "everyone" rather than showing an empty list. */
  ringsEveryone: z.boolean(),
});

export const PhoneUpdateSettingsInput = z.object({
  workspaceId: uuid,
  quietHours: QuietHoursSetting.optional(),
  unansweredReminderMinutes: z.number().int().min(0).max(240).optional(),
  /** Turn texting on (the business is then asked to get approved by the carriers), or back to calls only. */
  texting: textingWanted.optional(),
});
export const PhoneUpdateSettingsOutput = z.object({ settings: TelephonySettings });

/** What a caller gets when the phones ring out: the AI teammate, the voicemail, or a short "try again later". */
export const phoneMissedThen = z.enum(['teammate', 'voicemail', 'nothing']);
export type PhoneMissedThen = z.infer<typeof phoneMissedThen>;
/**
 * The guided phone number setup's answers, carried out together (its last screen, Get my number), or one of its
 * parts changed later (Change on Settings → Texting & calls). Either a number to buy now, or the one to change.
 */
export const PhoneSetupSaveInput = z
  .object({
    workspaceId: uuid,
    /** The number picked from the search results, bought as this runs. */
    buy: z.object({ e164: e164Phone, numberType: phoneNumberType }).optional(),
    /** A number the business already has, whose settings change. */
    phoneNumberId: uuid.optional(),
    /** What rings beside HandsFreeOS itself, and what those phones show. */
    ring: z
      .object({
        forwarding: z
          .array(ForwardingPhoneInput)
          .max(3, 'Up to three phones can ring with the browsers.'),
        forwardedCallerId: forwardedCallerId,
      })
      .optional(),
    /** How long the phones ring, and what a caller gets after that. */
    missed: z
      .object({
        ringSeconds: z.number().int().min(10).max(25),
        then: phoneMissedThen,
        /** With `teammate`: when it picks up. Left out, when nobody picks up. */
        teammateMode: phoneAnswerMode.optional(),
        /** The voicemail greeting; null or left out keeps the one there is (or the usual one). */
        voicemailGreeting: z.string().trim().max(500).nullable().optional(),
      })
      .optional(),
    texting: textingWanted.optional(),
    quietHours: QuietHoursSetting.optional(),
  })
  .refine((v) => !v.buy !== !v.phoneNumberId, {
    message: 'Say which number: one to buy, or one the business already has.',
    path: ['phoneNumberId'],
  });
export const PhoneSetupSaveOutput = z.object({
  phoneNumberId: uuid,
  /** True when this bought the number: it is being set up, and calls ring within seconds. */
  bought: z.boolean(),
  /**
   * What became of "the AI teammate answers": `on` (it answers calls now, or will the moment it is turned on),
   * `waiting` (there is no teammate yet, so callers get the voicemail until there is), `off`, or `unchanged`.
   */
  teammate: z.enum(['on', 'waiting', 'off', 'unchanged']),
  settings: TelephonySettings,
});

// ---------- worker-only (system actor) ----------
export const PhoneNumberActivateInput = z.object({
  workspaceId: uuid,
  phoneNumberId: uuid,
  providerSid: z.string().trim().min(2).max(64),
  accountId: uuid,
  capabilities: z.record(z.string(), z.boolean()).default({}),
});
export const PhoneNumberFailInput = z.object({
  workspaceId: uuid,
  phoneNumberId: uuid,
  error: z.string().trim().min(1).max(500),
});
export const PhoneNumberMarkReleasedInput = z.object({ workspaceId: uuid, phoneNumberId: uuid });
export const PhoneNumberSystemOutput = z.object({ phoneNumberId: uuid, status: phoneNumberStatus });

// ---------- carrier registration ----------
/** Mirrors core's `OptInPath`. Kept as a schema value so a submission carries the answer to the carrier. */
export const optInPathValue = z.enum(['hosted', 'own_site', 'in_person']);

export const businessType = z.enum([
  'llc',
  'corporation',
  'sole_proprietor',
  'partnership',
  'non_profit',
]);
export const BusinessProfile = z
  .object({
    legalName: z.string().trim().min(2, 'Enter the legal business name.').max(120),
    businessType,
    ein: z
      .string()
      .trim()
      .regex(/^[0-9]{2}-?[0-9]{7}$/, 'Use the 9-digit EIN, like 12-3456789.')
      .nullable()
      .optional(),
    website: z.url({ error: 'Enter the full website address, like https://example.com.' }).max(200),
    address: z.object({
      line1: z.string().trim().min(3, 'Enter the street address.').max(200),
      city: z.string().trim().min(2).max(100),
      state: z.string().trim().length(2, 'Use the two-letter state.').toUpperCase(),
      postalCode: z
        .string()
        .trim()
        .regex(/^[0-9]{5}(-[0-9]{4})?$/, 'Use a 5-digit ZIP code.'),
      country: z.literal('US').default('US'),
    }),
    contact: z.object({
      firstName: z.string().trim().min(1).max(60),
      lastName: z.string().trim().min(1).max(60),
      email: z.email({ error: 'Enter a valid email address.' }).max(254),
      phone: phoneRequired,
    }),
    useCase: z.enum(['customer_care', 'mixed', 'marketing']),
    messageSamples: z
      .array(z.string().trim().min(20, 'Write a full example text.').max(320))
      .min(1)
      .max(5),
    optInDescription: z
      .string()
      .trim()
      .min(40, 'Explain how customers agree to get texts.')
      .max(2000, 'Keep how customers agree under 2,000 characters.'),
    monthlyVolume: z.enum(['under_1000', '1000_10000', '10000_100000', 'over_100000']),
    /**
     * A local number's plan (core's TEXTING_PLANS): Low volume ($1.50 a month, about 6,000 texts a day) or Standard
     * ($10 a month and the carriers' $41.50 check, limits by score). Optional because older clients and
     * registrations sent before 30 Nov 2026 don't say; `registration.submit` stores the one it sent
     * (core's `textingPlanFor`). Toll-free numbers have no plan.
     */
    textingPlan: z.enum(['low_volume', 'standard']).optional(),
    /**
     * How the business collects consent, as the wizard settled it. Optional because registrations
     * submitted before the wizard existed have no answer, and a stored submission is never rewritten.
     */
    optInPath: optInPathValue.optional(),
    /**
     * The privacy policy a reviewer will open: the one HandsFreeOS hosts for this business, or the
     * business's own when it already has one that mentions texting.
     */
    policyUrl: z.url().max(200).nullable().optional(),
    /** The business's own terms, when it has some; otherwise the ones HandsFreeOS hosts. Like `policyUrl`. */
    termsUrl: z.url().max(200).nullable().optional(),
    /**
     * How customers reach the business, as the privacy policy and terms say under "Contact us". Asked for beside
     * them, because `contact` is the person the carriers write to and may be nobody's to publish. Older
     * submissions have none, and their pages use `contact.email` and the number the registration is for.
     */
    policyContact: z
      .object({
        email: z
          .email({ error: 'Enter a valid email address for customers to reach you at.' })
          .max(254)
          .optional(),
        phone: phoneRequired.optional(),
      })
      .optional(),
    /**
     * The addresses the reviewer is given, whoever hosts them: the privacy policy and the terms (ours at
     * `/legal/<site>/…`, or the business's own). Sent to the carriers beside the campaign.
     */
    privacyPageUrl: z.url().max(300).nullable().optional(),
    termsPageUrl: z.url().max(300).nullable().optional(),
    /** The page carrying the tick box: the business's own for `own_site`, our form for `hosted`. */
    optInUrl: z
      .url({ error: 'Enter the full address of the page your contact form is on.' })
      .max(300)
      .nullable()
      .optional(),
    /** A link anyone can open showing what customers see or hear before they agree (`in_person`). */
    optInProofUrl: z
      .url({ error: 'Enter the full link, starting with https://.' })
      .max(500)
      .nullable()
      .optional(),
    /** The name customers know the business by, which its replies to HELP carry. */
    displayName: z.string().trim().max(120).optional(),
    /** Topics the carriers treat differently (core's SENSITIVE_TOPICS); `[]` when none apply. */
    sensitiveTopics: z.array(z.enum(SENSITIVE_TOPIC_IDS)).max(20).optional(),
    /**
     * Every other way customers agree, beside `optInPath`, each with where a reviewer sees it (Twilio 30896: "list
     * every method along with proofs"). The description names each one, and the checks open each link.
     */
    otherWays: z
      .array(
        z.object({
          path: optInPathValue,
          url: z.url({ error: 'Enter the full link, starting with https://.' }).max(500),
        }),
      )
      .max(3)
      .optional(),
    /** What the business said is true that no machine can test (core's confirmationsFor), kept with what was sent. */
    confirmed: z.array(z.enum(CONFIRMATION_IDS)).max(10).optional(),
    /**
     * The date on the business's IRS letter, as typed (`YYYY-MM-DD`). This or `irsLetterId` is needed before it sends
     * (the owner, 30 Nov 2026): a new EIN gets two choices, and the checks say so (core's irs-letter.ts). Optional here
     * because registrations sent before then have neither.
     */
    einIssuedOn: z
      .string()
      .regex(
        /^\d{4}-\d{2}-\d{2}$/,
        'Put the date on your IRS letter as a full date, like 2026-09-14.',
      )
      .nullable()
      .optional(),
    /** The IRS letter the AI read (`registration.letter.get`), when the business added one. */
    irsLetterId: uuid.nullable().optional(),
    /**
     * The business ticked that its EIN is more than 90 days old, not knowing the date (the owner, 1 Dec 2026): it
     * stands in for `einIssuedOn`. A letter's own date still wins.
     */
    einOld: z.boolean().optional(),
  })
  .refine((b) => b.businessType === 'sole_proprietor' || !!b.ein, {
    path: ['ein'],
    error: 'Enter the EIN.',
  })
  .refine((b) => b.optInPath !== 'own_site' || !!b.optInUrl, {
    path: ['optInUrl'],
    error:
      'Enter the address of the page your contact form is on, like https://yoursite.com/contact.',
  })
  .refine((b) => b.optInPath !== 'in_person' || !!b.optInProofUrl, {
    path: ['optInProofUrl'],
    error:
      'Add a link to a photo of your sign-up sheet, or of the words you say on the phone, that anyone can open.',
  })
  .refine(
    (b) =>
      !(b.sensitiveTopics ?? []).some(
        (t) => SENSITIVE_TOPICS.find((x) => x.id === t)?.kind === 'refused',
      ),
    {
      path: ['sensitiveTopics'],
      error:
        'The carriers don’t approve texting about one of the topics you picked on a registration like this. Untick it if your texts won’t be about it.',
    },
  );
export type BusinessProfile = z.infer<typeof BusinessProfile>;

export const RegistrationSubmitInput = z
  .object({
    workspaceId: uuid,
    kind: registrationFamily,
    business: BusinessProfile,
  })
  // Carriers refuse a 10DLC campaign with fewer than two example texts.
  .refine((v) => v.kind !== 'a2p_10dlc' || v.business.messageSamples.length >= 2, {
    path: ['business', 'messageSamples'],
    error: 'Local numbers need at least two example texts.',
  });
export const RegistrationSubmitOutput = z.object({
  registrationIds: z.array(uuid),
  /**
   * What sending it costs, when anything (0105): the 10DLC steps wait until it is paid. Read
   * `phone.setup_status` (`textingFees.due`) for the payment page. Null when nothing is owed.
   */
  fee: z.object({ id: uuid, amountCents: z.int() }).nullable(),
});

/**
 * The registration wizard's answers as the business types them, saved as it goes. Loose on purpose: a half-typed
 * form is not a registration, and `registration.submit` checks the real thing.
 */
const draftAnswers = z
  .record(z.string(), z.unknown())
  .refine((v) => JSON.stringify(v).length <= 30_000, {
    error: 'These answers are too long to save. Shorten the longest one and try again.',
  });
export const RegistrationSaveDraftInput = z.object({ workspaceId: uuid, answers: draftAnswers });
export const RegistrationSaveDraftOutput = z.object({ savedAt: isoDateTime });
export const RegistrationGetDraftInput = z.object({ workspaceId: uuid });
export const RegistrationGetDraftOutput = z.object({
  /** Null when nothing is saved: the wizard starts from the last registration sent, or from nothing. */
  answers: z.record(z.string(), z.unknown()).nullable(),
  savedAt: isoDateTime.nullable(),
});

// ---------- all green, or checked by HandsFreeOS (2026-11-05) ----------

/** One line of what stood between a registration and all green, as the business saw it. */
const notGreenList = z.array(z.string().trim().min(1).max(2000)).max(60);

/** Worker: what the review step's checks found for exactly these details (core's notGreen), kept for the send. */
export const RegistrationRecordCheckInput = z.object({
  workspaceId: uuid,
  /** registrationFingerprint of the details checked: a send of anything else needs checking again. */
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  notGreen: notGreenList,
  /** The rows as shown (core's PreflightCheck), for the ticket when HandsFreeOS checks it. */
  checks: z.array(z.record(z.string(), z.unknown())).max(20),
});
export const RegistrationRecordCheckOutput = z.object({ allGreen: z.boolean() });

export const RegistrationLastCheckInput = z.object({ workspaceId: uuid });
export const RegistrationLastCheckOutput = z.object({
  check: z
    .object({
      checkedAt: z.string(),
      allGreen: z.boolean(),
      /** What stood between those details and all green, as Before it goes listed it. */
      notGreen: z.array(z.string()),
      /** Its rows as shown (core's PreflightCheck). */
      checks: z.array(z.record(z.string(), z.unknown())),
      /** The registration was sent to the carriers after this check: it's history. */
      sentSince: z.boolean(),
    })
    .nullable(),
});

export const registrationReviewStatus = z.enum(['waiting', 'approved', 'sent_back', 'withdrawn']);

export const RegistrationRequestReviewInput = z.object({
  workspaceId: uuid,
  kind: registrationFamily,
  business: BusinessProfile,
  /** What wasn't green when they asked, from the review step (core's notGreen). */
  notGreen: notGreenList,
  /** Anything the business wants HandsFreeOS to know: why a row is wrong, say. */
  note: z.string().trim().max(2000).optional(),
});
export const RegistrationRequestReviewOutput = z.object({
  reviewId: uuid,
  ticketNumber: z.int(),
});

/** A business's latest ask for HandsFreeOS to check its registration, as the wizard and Texting page show it. */
export const RegistrationReviewOut = z.object({
  reviewId: uuid,
  status: registrationReviewStatus,
  kind: registrationFamily,
  requestedAt: isoDateTime,
  decidedAt: isoDateTime.nullable(),
  /** What HandsFreeOS wrote back, when it sent it back or approved it with a note. */
  decisionNote: z.string().nullable(),
  ticketNumber: z.int().nullable(),
  /** Sent to the carriers after approval (the registrations it made), or not yet. */
  sentAt: isoDateTime.nullable(),
});
export const RegistrationReviewGetInput = z.object({ workspaceId: uuid });
export const RegistrationReviewGetOutput = z.object({ review: RegistrationReviewOut.nullable() });

/** Staff: the review a ticket is about, with everything the business would have sent. */
/** The check a ticket is about: by its id, or by the support ticket it opened (null when the ticket isn't one). */
export const RegistrationReviewForStaffInput = z
  .object({ reviewId: uuid.optional(), ticketId: uuid.optional() })
  .refine((v) => !!v.reviewId !== !!v.ticketId, {
    path: ['reviewId'],
    error: 'Give the check or its ticket, not both.',
  });
export const RegistrationReviewForStaffOutput = z.object({
  review: RegistrationReviewOut.extend({
    workspaceId: uuid,
    businessName: z.string(),
    note: z.string().nullable(),
    notGreen: z.array(z.string()),
    submission: z.record(z.string(), z.unknown()),
  }).nullable(),
});

export const RegistrationReviewDecideInput = z.object({
  reviewId: uuid,
  /** Said to the business on the ticket. Required to send it back: they need to know what to change. */
  note: z.string().trim().max(4000).optional(),
});
export const RegistrationReviewSendBackInput = RegistrationReviewDecideInput.extend({
  note: z.string().trim().min(1, 'Say what they need to change.').max(4000),
});
export const RegistrationReviewDecideOutput = z.object({
  reviewId: uuid,
  status: registrationReviewStatus,
});

// ---------- the IRS letter, and a brand's appeal (30 Nov 2026) ----------

export const IrsLetterOut = z.object({
  letterId: uuid,
  name: z.string(),
  uploadedAt: isoDateTime,
  reading: IrsLetterReadingSchema,
});

export const RegistrationRecordLetterInput = z.object({
  workspaceId: uuid,
  letterId: uuid,
  objectPath: z.string().min(1).max(1000),
  name: z.string().trim().min(1).max(255),
  mimeType: z.enum(IRS_LETTER_TYPES),
  sizeBytes: z.int().min(1).max(IRS_LETTER_MAX_BYTES),
  reading: IrsLetterReadingSchema,
  /** Who added it: the person the worker read it for. */
  uploadedBy: uuid,
});
export const RegistrationRecordLetterOutput = IrsLetterOut;

export const RegistrationLetterGetInput = z.object({ workspaceId: uuid });
export const RegistrationLetterGetOutput = z.object({
  /** The latest IRS letter the business added, or null when it has added none. */
  letter: IrsLetterOut.nullable(),
});

const appealStatus = z.enum(['waiting', 'sent', 'approved', 'turned_down', 'withdrawn']);

/** A business's latest appeal of its brand, as its Texting page and the Assistant show it. */
export const RegistrationAppealOut = z.object({
  appealId: uuid,
  status: appealStatus,
  /** Opened on its own, because the IRS letter was already there when the brand was turned down. */
  automatic: z.boolean(),
  requestedAt: isoDateTime,
  /** When HandsFreeOS sent it to Twilio. */
  sentAt: isoDateTime.nullable(),
  decidedAt: isoDateTime.nullable(),
  /** What HandsFreeOS wrote when Twilio said no. */
  note: z.string().nullable(),
  ticketNumber: z.int().nullable(),
  /** Its $10, while it waits to be paid: Settings → Texting & calls shows where to pay. */
  feeDue: z.boolean(),
});
export const RegistrationAppealGetInput = z.object({ workspaceId: uuid });
export const RegistrationAppealGetOutput = z.object({
  appeal: RegistrationAppealOut.nullable(),
  /** Twilio's hand check is paid already (with a new EIN's registration), so asking for it costs nothing more. */
  prepaid: z.boolean(),
});

export const RegistrationAppealRequestInput = z.object({
  workspaceId: uuid,
  /** The IRS letter to send Twilio; left out, the latest the business added. */
  letterId: uuid.optional(),
});
export const RegistrationAppealRequestOutput = z.object({
  appealId: uuid,
  ticketNumber: z.int(),
  /** Its $10 to pay, when it has one. */
  fee: z.object({ id: uuid, amountCents: z.int() }).nullable(),
});

export const RegistrationAppealForStaffInput = z
  .object({ appealId: uuid.optional(), ticketId: uuid.optional() })
  .refine((v) => !!v.appealId !== !!v.ticketId, {
    path: ['appealId'],
    error: 'Give the appeal or its ticket, not both.',
  });
export const RegistrationAppealForStaffOutput = z.object({
  appeal: RegistrationAppealOut.omit({ feeDue: true })
    .extend({
      workspaceId: uuid,
      businessName: z.string(),
      legalName: z.string(),
      ein: z.string().nullable(),
      brandSid: z.string().nullable(),
      accountSid: z.string().nullable(),
      rejectionReason: z.string().nullable(),
      letterId: uuid,
      letterName: z.string(),
      reading: IrsLetterReadingSchema,
      /** The $10: pending, paid, waived, failed or cancelled; null when there is none. */
      feeStatus: z.string().nullable(),
      /** What to paste into the Twilio support ticket. */
      forTwilio: z.string(),
    })
    .nullable(),
});

export const RegistrationAppealDecideInput = z.object({
  appealId: uuid,
  /** Sent: Twilio's case number, for staff. Turned down: Twilio's answer, said to the business. */
  note: z.string().trim().max(4000).optional(),
});
export const RegistrationAppealTurnDownInput = RegistrationAppealDecideInput.extend({
  note: z.string().trim().min(1, 'Say what Twilio answered: it goes to the business.').max(4000),
});
export const RegistrationAppealDecideOutput = z.object({ appealId: uuid, status: appealStatus });

// ---------- the website's fixes, emailed to whoever looks after it (2026-11-12) ----------

/**
 * "Email your web person": what the business's website needs before the carriers approve its texting, each fix in its
 * own text file (core's website-fixes.ts), sent to whoever looks after the site. Replies go to whoever sent it.
 */
export const RegistrationEmailWebPersonInput = z.object({
  workspaceId: uuid,
  to: z.email({ error: 'Enter their email address, like dana@example.com.' }).max(254),
  /** Their name, for "Hi Dana". */
  name: z.string().trim().max(80).optional(),
  fixes: z
    .array(z.enum(WEBSITE_FIX_IDS))
    .min(1, 'Tick at least one change to send.')
    .max(WEBSITE_FIX_IDS.length),
  /** The form to put on their site: one of the business's published forms, or null for a form of their own. */
  formId: uuid.nullable().optional(),
  /** Anything the sender wants to add, said in the email under the list of files. */
  note: z.string().trim().max(1000, 'Keep the note under 1,000 characters.').optional(),
});
export const RegistrationEmailWebPersonOutput = z.object({
  sentTo: z.string(),
  /** The files it carries, by name. */
  files: z.array(z.string()),
});

/**
 * The contact form texting approval hands a business (the owner, 2026-11-22): made when the business is, and again
 * when approval starts if it isn't there. It carries our box to agree to texts, so it's ready to go on their website.
 */
export const RegistrationEnsureContactFormInput = z.object({
  workspaceId: uuid,
  /** The business's website, so the form may show on it. Left out, the one in Settings → Workspace is used. */
  website: z.string().trim().max(300).optional(),
});
export const RegistrationEnsureContactFormOutput = z.object({
  formId: uuid,
  name: z.string(),
  /** Its public link is `/f/<siteSlug>/<slug>`. */
  slug: z.string(),
  siteSlug: z.string(),
  /** The sites it may be framed on. */
  embedOrigins: z.array(z.string()),
  /** It was made just now; false when the business already had one. */
  created: z.boolean(),
});

// ---------- the business's own policy and terms, kept whole (the owner, 2026-11-22) ----------

/** One block of a policy handed back whole (core's UpdatedPolicyBlock). */
const policyBlockOut = z.object({
  kind: z.enum(['heading', 'paragraph', 'item']),
  text: z.string().max(POLICY_MAX_CHARS),
  level: z.number().int().min(1).max(6).optional(),
  gap: z.boolean(),
  /** `added` for the part about texts, `changed` for a line of the business's own that had to change. */
  mark: z.enum(['added', 'changed']).nullable(),
});
/** A line of the business's own that changed (core's PolicyChange). */
const policyChangeOut = z.object({
  action: z.enum(['remove', 'replace']),
  before: z.string().max(POLICY_MAX_CHARS),
  after: z.string().max(POLICY_MAX_CHARS).nullable(),
  why: z.string().max(1000),
});

/**
 * Worker: a business's own privacy policy or terms as it was just handed back, whole, with the part about texts in
 * place. Kept so coming back shows it without reading the page again, and so "Email your web person" can send it.
 */
export const RegistrationRecordPolicyInput = z.object({
  workspaceId: uuid,
  kind: z.enum(['privacy', 'terms']),
  /** The page it's on, as the registration names it. Null when it was pasted with no address given. */
  sourceUrl: z.string().trim().min(1).max(2000).nullable(),
  /** Its words were pasted in, because the page couldn't be read. */
  pasted: z.boolean(),
  // The business's blocks, and the section's own few.
  blocks: z
    .array(policyBlockOut)
    .min(1)
    .max(POLICY_MAX_BLOCKS + 50),
  changes: z.array(policyChangeOut).max(POLICY_MAX_CHANGES),
});
export const RegistrationRecordPolicyOutput = z.object({ madeAt: isoDateTime });

/** A policy or terms as it was last handed back. */
const keptPolicy = z.object({
  sourceUrl: z.string().nullable(),
  pasted: z.boolean(),
  blocks: z.array(policyBlockOut),
  changes: z.array(policyChangeOut),
  madeAt: isoDateTime,
});
export const RegistrationGetPoliciesInput = z.object({ workspaceId: uuid });
export const RegistrationGetPoliciesOutput = z.object({
  /** Null when the business's own privacy policy hasn't been handed back yet. */
  privacy: keptPolicy.nullable(),
  terms: keptPolicy.nullable(),
});

/** Worker: send what HandsFreeOS approved, exactly as the business left it. */
export const RegistrationSendReviewedInput = z.object({ workspaceId: uuid, reviewId: uuid });
export const RegistrationSendReviewedOutput = z.object({
  registrationIds: z.array(uuid),
  /** False when there was nothing to send: already sent, or the carriers already have it. */
  sent: z.boolean(),
});

export const RegistrationUpdateStatusInput = z.object({
  workspaceId: uuid,
  registrationId: uuid,
  status: registrationStatus.exclude(['draft']),
  providerSid: z.string().trim().max(64).nullable().optional(),
  providerStatus: z.string().trim().max(64).nullable().optional(),
  rejectionReason: z.string().trim().max(2000).nullable().optional(),
  nextPollAt: isoDateTime.nullable().optional(),
  /** The submitted_at of the details the worker just sent the carrier (the version the carrier now has). */
  carrierSubmittedAt: isoDateTime.nullable().optional(),
});
export const RegistrationUpdateStatusOutput = z.object({
  registrationId: uuid,
  status: registrationStatus,
  changed: z.boolean(),
});

// ---------- setup status ----------
export const phoneNextStep = z.enum([
  'buy_number',
  'provisioning',
  /** Waiting on the losing carrier. Like `provisioning`, but measured in weeks rather than seconds. */
  'porting',
  'releasing',
  'submit_registration',
  'awaiting_approval',
  'rejected',
  'ready',
]);
export type PhoneNextStep = z.infer<typeof phoneNextStep>;
export const PhoneNumberOut = z.object({
  id: uuid,
  e164: z.string(),
  display: z.string(),
  numberType: phoneNumberType,
  status: phoneNumberStatus,
  label: z.string().nullable(),
  /** The one new conversations go out from. Exactly one live number per business has it (M17). */
  isDefault: z.boolean(),
  /** Whose browsers this number rings. **Empty means everyone with the inbox**, not nobody. */
  memberUserIds: z.array(uuid),
  routing: PhoneRoutingOut,
  purchasedAt: isoDateTime.nullable(),
  lastError: z.string().nullable(),
});
export const RegistrationOut = z.object({
  id: uuid,
  kind: registrationKind,
  status: registrationStatus,
  providerStatus: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  submittedAt: isoDateTime.nullable(),
  approvedAt: isoDateTime.nullable(),
  submission: z.record(z.string(), z.unknown()),
});
export const QuietState = z.object({
  quiet: z.boolean(),
  localTime: z.string(),
  endsAt: z.string().nullable(),
});
export const PhoneSetupStatusInput = z.object({ workspaceId: uuid });
export const PhoneSetupStatusOutput = z.object({
  /**
   * The number the setup wizard is about — the default, or the newest one still being set up. Kept as it
   * was so nothing reading it had to change when a business could have several (M17).
   */
  number: PhoneNumberOut.nullable(),
  /** Every number that is not released, default first. Additive: `number` is still the one above. */
  numbers: z.array(PhoneNumberOut),
  accountStatus: z.string().nullable(),
  registrations: z.array(RegistrationOut),
  messagingReady: z.boolean(),
  voiceReady: z.boolean(),
  nextStep: phoneNextStep,
  /**
   * Where the 10DLC registration stands on its own, whatever the numbers are doing: `submit_registration`,
   * `awaiting_approval`, `rejected` or `ready`. A business can send it before it has a number (while its own is
   * being moved here), and `nextStep` stays about the number until there is one, so this is what says how the
   * registration is going in the meantime.
   */
  localRegistrationStep: phoneNextStep,
  settings: TelephonySettings,
  timezone: z.string(),
  quiet: QuietState,
  canManage: z.boolean(),
  /**
   * The business's AI teammate as calls see it, for "If nobody picks up": its name, whether it is on, and whether
   * and when it answers calls. Null when the business has none yet.
   */
  teammate: z
    .object({
      id: uuid,
      name: z.string(),
      on: z.boolean(),
      answersCalls: z.boolean(),
      answer: phoneAnswerMode,
      /** Whether this person may change that (ai_team.manage). */
      canManage: z.boolean(),
    })
    .nullable(),
  /**
   * Everyone the business's calls can ring (they use the inbox), each with where calls ring for them
   * (call_rings.set, 30 Nov 2026), for the number's What rings: you first, then by name. A number with people of its
   * own (`memberUserIds`) rings only those.
   */
  team: z.array(
    z.object({
      userId: uuid,
      name: z.string(),
      computer: z.boolean(),
      /** The HandsFreeOS app on their phones (1.0.1 and later). */
      app: z.boolean(),
      cell: z.boolean(),
      /** Whether they picked at all; someone who hasn't rings on a computer only. */
      picked: z.boolean(),
    }),
  ),
  /** The business's RCS sender (0103), or null when it has none connected. */
  rcsSender: RcsSenderOut.nullable(),
  /**
   * The business asking HandsFreeOS for an RCS sender and paying for it (0104), or null when it hasn't. Only
   * people who manage the business's channels see it; for everybody else it is null.
   */
  rcsRequest: RcsRequestOut.nullable(),
  /**
   * What registering for texting costs the business (0105): fees waiting to be paid, and the campaign's month.
   * Null for people who can't manage the channels.
   */
  textingFees: TextingFeesOut.nullable(),
});

/**
 * Phone & texting on or off for a business: its own Twilio subaccount. On makes it now, so the Account SID is
 * there to give HighLevel or Twilio before any number is; off closes it for good, and only when nothing is in it.
 */
export const TelephonyEnableInput = z.object({ workspaceId: uuid });
export const TelephonyDisableInput = z.object({ workspaceId: uuid });
export const TelephonySwitchOutput = z.object({
  /** What was asked for. The worker does it within seconds; `telephony.account_changed` says when. */
  requested: z.enum(['on', 'off']),
});

/** Worker only: the subaccount was made, closed, or could not be closed. */
export const TelephonyAccountChangedInput = z.object({
  workspaceId: uuid,
  status: z.enum(['active', 'closed']),
  accountSid: z.string().trim().max(64).nullable(),
  /** Why it was left on, in words for the business. Null when it did what was asked. */
  problem: z.string().trim().max(2000).nullable(),
});
