/**
 * What didn't come across, in words, and what "Try again" can do about it.
 *
 * A record the import could not bring is kept with its reason (`app.migration_errors`) and the old system's
 * copy of it stays staged, so trying again reads nothing from the old system: it brings the record from that
 * copy, the way the first go would have, and the source identity keeps anything from arriving twice.
 *
 * Until 2026-12-03 "Try again" requeued failed batches and nothing else. The records it counted (a lead whose
 * customer was waiting on a "same person?" answer, a file the old system was slow to hand over) were never
 * looked at again, so pressing it changed nothing, and the screen after the move said nothing about them.
 */

/**
 * Refusals that were ours, not the old system's: the shape didn't fit, or the database said no. The same copy
 * can come across after a fix ships, so trying again tries these as well as the ones marked retryable. The
 * rest (a customer with no name, a bill in pounds) are the old system's data, and another go reads the same.
 */
export const MIGRATION_OUR_REFUSALS: readonly string[] = [
  'shape_not_understood',
  'normalize_failed',
  'import_refused',
];

/** Whether "Try again" goes back to a record that failed with this code, given how it was marked. */
export const migrationTryable = (code: string, retryable: boolean): boolean =>
  retryable || MIGRATION_OUR_REFUSALS.includes(code);

/** A file that broke on every try (slow, or the old system errored): worth another go later. */
export const FILE_FAILED = 'file_failed';
/** A file the old system no longer has, or whose link ran out: another go asks for the same dead link. */
export const FILE_MISSING = 'file_missing';

const NO_CUSTOMER =
  'belong to a customer who didn’t come across. When a customer is waiting on a “same person?” answer, answering brings these too.';

/** Why some records didn't come across, after their count: "45 {words}". Plain words, no ids. */
const WORDS: Readonly<Record<string, string>> = {
  person_without_name:
    'had no name, email address or phone number in the old system, so there was nothing to bring.',
  company_without_name: 'had no name in the old system, so there was nothing to bring.',
  note_without_customer: NO_CUSTOMER,
  task_without_customer: NO_CUSTOMER,
  lead_without_customer: NO_CUSTOMER,
  invoice_without_customer: NO_CUSTOMER,
  estimate_without_customer: NO_CUSTOMER,
  subscription_without_customer: NO_CUSTOMER,
  answers_without_customer: NO_CUSTOMER,
  message_without_conversation: 'belong to a conversation the old system didn’t hand over.',
  appointment_without_calendar: 'are on a calendar that didn’t come across.',
  lead_without_pipeline: 'are in a pipeline that didn’t come across.',
  lead_without_stage: 'are in a pipeline stage that didn’t come across.',
  answers_without_form: 'are answers to a form that didn’t come across.',
  answers_without_version: 'are answers to a form that didn’t come across.',
  invoice_not_in_dollars: 'are in another currency. HandsFreeOS holds US dollars today.',
  estimate_not_in_dollars: 'are in another currency. HandsFreeOS holds US dollars today.',
  template_has_no_words: 'had a name and no words, so there was nothing to save.',
  shape_not_understood: 'didn’t fit here the way the old system had them.',
  normalize_failed: 'didn’t fit here the way the old system had them.',
  import_refused: 'didn’t fit here the way the old system had them.',
  [FILE_FAILED]: 'that the old system was too slow to hand over, or failed to.',
  [FILE_MISSING]: 'that the old system no longer has, or whose links had run out.',
};

/** The reason for a group of records that didn't come across, worded to follow its count. */
export function migrationProblemWords(code: string): string {
  return WORDS[code] ?? 'couldn’t come across.';
}
