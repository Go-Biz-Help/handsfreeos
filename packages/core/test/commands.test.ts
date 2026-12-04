import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { asWorker } from '@hfos/db/client';
import { auditLogs, events, invitations, outbox, workspaceMemberships } from '@hfos/db/schema';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { HfosError } from '../src/errors';
import { executeCommand, executeQuery } from '../src/kernel/execute';
import type { CommandDef, HumanActor, QueryDef, RequestMeta } from '../src/kernel/types';
import {
  ADDON_SERVER_MODULES,
  AUDIT_CATEGORIES,
  auditCategory,
  auditList,
  hashInvitationToken,
  invitationAccept,
  invitationPreview,
  invitationResend,
  invitationRevoke,
  me,
  membershipChangeRole,
  membershipInvite,
  membershipRemove,
  organizationCreate,
  registry,
  userAboutGet,
  userAboutSet,
  userUpdateProfile,
  workspaceCreate,
  workspaceGet,
  workspaceInvitations,
  workspaceJoin,
  workspaceMembers,
  workspaceUpdate,
} from '../src/server';

const db = () => testDbs().api.db;
const actor = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = (correlationId = randomUUID()): RequestMeta => ({
  correlationId,
  channel: 'test',
  ip: '127.0.0.1',
  userAgent: 'vitest',
});

const run = <I extends z.ZodType, O extends z.ZodType>(
  cmd: CommandDef<I, O>,
  input: unknown,
  u: TestUser,
  m = meta(),
) => executeCommand(db(), cmd, input, actor(u), m);
const ask = <I extends z.ZodType, O extends z.ZodType>(
  q: QueryDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeQuery(db(), q, input, actor(u), meta());

async function expectHfos(
  fn: () => Promise<unknown>,
  code: HfosError['code'],
  rule?: string,
): Promise<HfosError> {
  try {
    await fn();
  } catch (e) {
    expect(e).toBeInstanceOf(HfosError);
    const err = e as HfosError;
    expect(err.code).toBe(code);
    if (rule) expect(err.rule).toBe(rule);
    return err;
  }
  throw new Error(`expected ${code}, but the call succeeded`);
}

/** What the worker will do in step 9: mint the link token and record that the email went out. */
async function mintToken(
  invitationId: string,
  workspaceId: string,
  organizationId: string,
): Promise<string> {
  const token = `tok_${randomUUID().replace(/-/g, '')}`;
  await asWorker(testDbs().worker.db, { workspaceId, organizationId }, (tx) =>
    tx
      .update(invitations)
      .set({ tokenHash: hashInvitationToken(token), sentAt: new Date() })
      .where(eq(invitations.id, invitationId)),
  );
  return token;
}

let owner: TestUser, admin: TestUser, member: TestUser, outsider: TestUser;
let orgId: string, wsId: string;

beforeAll(async () => {
  [owner, admin, member, outsider] = await Promise.all([
    createTestUser('owner'),
    createTestUser('admin'),
    createTestUser('member'),
    createTestUser('outsider'),
  ]);
});
afterAll(closeTestDbs);

describe('registry', () => {
  // Core's own, pinned so every change to them is deliberate. Each add-on's are pinned by its own test.
  it('lists every command and query once, with dotted names', () => {
    expect(registry.commands.filter((c) => !c.addon).map((c) => c.name)).toEqual([
      'organization.create',
      'workspace.create',
      'workspace.join',
      'workspace.update',
      'workspace.delete',
      'membership.invite',
      'invitation.resend',
      'invitation.revoke',
      'invitation.accept',
      'membership.change_role',
      'membership.remove',
      'permission.set_role',
      'permission.set_member',
      'permission.reset',
      'organization.add_owner',
      'user.update_profile',
      'account.delete',
      'assistant.consent',
      'account.note_deleted',
      'pipeline.create',
      'pipeline.update',
      'pipeline.archive',
      'stage.create',
      'stage.update',
      'stage.reorder',
      'stage.delete',
      'company.create',
      'company.update',
      'company.archive',
      'company.restore',
      'person.create',
      'person.update',
      'person.archive',
      'person.restore',
      'person.merge',
      'tag.create',
      'tag.update',
      'tag.delete',
      'record.set_tags',
      'record.add_tag',
      'record.remove_tag',
      'record.assign',
      'record.unassign',
      'lead.create',
      'lead.update',
      'lead.move_stage',
      'lead.set_next_action',
      'lead.archive',
      'lead.restore',
      'task.create',
      'task.update',
      'task.complete',
      'task.reopen',
      'task.delete',
      'activity.log',
      'activity.update',
      'activity.delete',
      'file.begin_upload',
      'file.confirm',
      'file.delete',
      'file.lock',
      'file.store',
      'file.save_text',
      'import.create',
      'import.start',
      'import.cancel',
      'phone_number.buy',
      'phone_number.release',
      'phone_number.set_routing',
      'phone_number.set_caller_id',
      'phone_number.set_recording_notice',
      // M17: several numbers, moving one in, who sees which threads, and a business's own domain.
      'phone_number.set_default',
      'phone_number.set_label',
      'phone_number.set_members',
      'phone.update_settings',
      'phone_setup.save',
      'guided_setup.save_draft',
      'guided_setup.clear_draft',
      'phone_number.activate',
      'phone_number.fail',
      'phone_number.mark_released',
      'registration.submit',
      'registration.save_draft',
      'registration.update_status',
      // 2026-11-05: all green, or checked by HandsFreeOS first.
      'registration.record_check',
      'registration.record_policy',
      'registration.site_check_start',
      'registration.site_check_save_pages',
      'registration.save_site_screenshot',
      'registration.request_review',
      'registration.review.approve',
      'registration.review.send_back',
      'registration.send_reviewed',
      // 2026-11-12: email the business's web person the website changes.
      'registration.email_web_person',
      // 2026-11-22: the contact form every business has, for its texting approval.
      'registration.ensure_contact_form',
      // 2026-11-30: the IRS letter, and appealing a brand turned down over a new EIN.
      'registration.record_letter',
      'registration.appeal.request',
      'registration.appeal.mark_sent',
      'registration.appeal.turn_down',
      'conversation.open',
      'conversation.mark_read',
      'conversation.mark_unread',
      'conversation.assign',
      'conversation.snooze',
      'conversation.archive',
      'conversation.close',
      'conversation.close_all',
      'conversation.reopen',
      'conversation.restore',
      'conversation.link_person',
      'message.send',
      'message.retry',
      'message.cancel_scheduled',
      'message.release_scheduled',
      'message.receive',
      'message.update_status',
      'message.attach_media',
      'video_link.create',
      'video_link.start_upload',
      'video_link.receive_upload',
      'file_link.create',
      'lead.save_file_answer',
      'file.finish_copy',
      'person.set_sms_consent',
      'message.record_opt_out',
      'call.start',
      'call.record',
      'call.update_status',
      'call.attach_recording',
      'call.attach_transcript',
      'call.connect_me',
      'call.cancel_connect',
      'user_phone.start_verification',
      'user_phone.record_call',
      'user_phone.verify',
      'call_rings.set',
      'user_about.set',
      'email_domain.add',
      'email_domain.verify',
      'email_domain.remove',
      'email_domain.record',
      'email_domain.receive',
      'email_domain.stop_receiving',
      'email_domain.record_receiving',
      'email_domain.record_inbound',
      'email_address.create',
      'email_address.reassign',
      'email_address.remove',
      // "Let Ava read this mail": the switch on a person's own address, theirs alone to flip.
      'email_address.set_ai_reads',
      'email_address.update',
      // Each person's own email signature (29 Nov 2026).
      'email_signature.save',
      'email_team_signature.save',
      // The business email step: onboarding's "Your business email", and Home's card.
      'email_setup.save',
      'email_domain.send_steps',
      'email_setup.look_up',
      'email_setup.record_lookup',
      'email_setup.apply',
      'mailbox.connect',
      'mailbox.disconnect',
      'mailbox.resync',
      'mailbox.activate',
      'mailbox.fail',
      'email.claim_unmatched',
      'email.dismiss_unmatched',
      'email_suppression.add',
      'email_suppression.release',
      'conversation.move',
      'email_sender_rule.remove',
      'conversation.share',
      // The Inbox's folders, "Like Gmail" (20261027039300): the team's, and a conversation moved into one.
      'mail_folder.create',
      'mail_folder.rename',
      'mail_folder.delete',
      'conversation.move_to_folder',
      // The AI teammate's draft on someone's own mail: kept by the worker, put away by its person.
      'conversation.ai_draft_save',
      'conversation.ai_draft_dismiss',
      'email.receive',
      'email_suppression.record',
      'assistant_thread.rename',
      'assistant_thread.archive',
      'assistant_routine.create',
      'assistant_routine.update',
      'assistant_routine.delete',
      'assistant_routine.record_run',
      'assistant_routine.record_alert',
      'calendar.create',
      'calendar.save',
      'calendar.restore_revision',
      'calendar.set_status',
      'calendar.set_slug',
      'calendar.set_embed_sites',
      'calendar.use_design_everywhere',
      'calendar_setup.save',
      'service.create',
      'service.update',
      'service.archive',
      'resource.create',
      'resource.update',
      'resource.archive',
      'territory.create',
      'territory.update',
      'territory.delete',
      'booking_site.update',
      'booking_site.set_page',
      'schedule.set',
      'time_off.add',
      'time_off.remove',
      'day_start.set',
      'appointment.create',
      'appointment.update',
      'appointment.set_meeting_link',
      'appointment.make_meeting_link',
      'appointment.attach_transcript',
      'appointment.reschedule',
      'appointment.reassign',
      'appointment.cancel',
      'appointment.set_status',
      'appointment.still_going',
      'appointment.add_attendee',
      'appointment.remove_attendee',
      'session.publish',
      'series.create',
      'series.cancel',
      'waitlist.add',
      'waitlist.remove',
      'appointment.book_online',
      'attendee.reschedule_online',
      'attendee.cancel_online',
      'booking.confirm_deposit',
      'booking.release_hold',
      'waitlist.join_online',
      'calendar_connection.connect',
      'calendar_connection.disconnect',
      'calendar_connection.sync_now',
      'calendar_connection.activate',
      'calendar_connection.fail',
      'meeting_connection.connect',
      'meeting_connection.disconnect',
      'meeting_connection.activate',
      'meeting_connection.fail',
      'meeting_connection.check_settings',
      'meeting_connection.record_settings',
      'meeting_connection.revoke',
      'live_meeting.claim',
      'live_meeting.auto_claim',
      'live_meeting.started',
      'live_meeting.ended',
      'live_meeting_account.link',
      'live_meeting_account.disconnect',
      'live_meeting_account.revoke',
      'video_call.open',
      'video_call.enter',
      'video_call.knock',
      'video_call.joined',
      'video_call.left',
      'video_call.finished',
      'video_call.join',
      'video_call.start',
      'video_call.admit',
      'video_call.turn_away',
      'video_call.remove',
      'video_call.mute',
      'video_call.end',
      'video_call.set_attendee_video',
      'video_call.stage',
      'video_call.starting_told',
      'video_call.set_ai',
      'video_call.heard',
      'video_call.keep_words',
      'video_call.coach',
      'video_call.listener',
      'video_call.data',
      'webinar.register',
      'webinar.schedule',
      'video_call.set_poll',
      'video_call.slide',
      'video_call.set_poll_ai',
      'video_call.poll_open',
      'video_call.poll_skip',
      'video_call.poll_close',
      'video_call.poll_answer',
      'video_call.polls_finish',
      'video_call.score_leads',
      'video_call.lead_reasons',
      'video_call.lead_outcome',
      'video_call.chat',
      'call_suggestion.record',
      'call_suggestion.decide',
      'attendee.record_reminder',
      'waitlist.promote',
      'waitlist.offer',
      'waitlist.expire',
      'waitlist.claim_online',
      'workflow.create',
      'workflow.save_draft',
      'workflow.rename',
      'workflow.publish',
      'workflow.pause',
      'workflow.resume',
      'workflow.archive',
      'workflow.restore_version',
      'workflow.test',
      'workflow.enrol',
      'workflow.remove_contact',
      'workflow.stop_run',
      'workflow.decide_approval',
      'workflow.retry_step',
      'workflow.skip_step',
      'workflow_proposal.apply',
      'workflow_proposal.create',
      'workflow_proposal.mark_applied',
      'workflow_template.create_from_workflow',
      'workflow_template.publish',
      'workflow_template.push',
      'workflow_template.save_draft',
      'workflow_template.install',
      'workflow_template.apply_update',
      'workflow_template.create',
      'workflow_template.rename',
      'knowledge_pack.create',
      'knowledge_pack.update',
      'knowledge_pack.push',
      'knowledge.profile_update',
      'knowledge_item.create',
      'knowledge_item.update',
      'knowledge_item.publish',
      'knowledge_item.archive',
      'offer.create',
      'offer.update',
      'offer.archive',
      'main_offer.save_draft',
      'main_offer.discard_draft',
      'main_offer.score_save',
      'main_offer.publish',
      'main_offer.save_direction',
      'main_offer.save_names',
      'main_offer.save_list',
      'main_offer.try_save',
      'main_offer.try_apply',
      'partners.save_settings',
      'partner.add',
      'partner.update',
      'partner.referral_set',
      'partner.referral_note',
      'partner.commission_note',
      'partner.commission_take_back',
      'partner.commission_give_back',
      'partner.commission_dispute_note',
      'portal.partner_accept_terms',
      'partner.payout_forget_card',
      'partner.set_payouts_open',
      'partner.payout_record_card',
      'partner.payout_record_account',
      'partner.payout_build',
      'partner.payout_record_charge',
      'partner.payout_record_transfer',
      'partner.payout_give_back',
      'knowledge_item.import_faqs',
      'knowledge_document.begin_upload',
      'knowledge_document.add',
      'knowledge_document.save_text',
      'knowledge_source.set',
      'knowledge_scan.start',
      'knowledge_suggestion.accept',
      'knowledge_suggestion.reject',
      'knowledge_suggestion.propose',
      'knowledge_item.record_use',
      'lead.record_answers',
      'conversation.hand_off',
      'conversation.take_over',
      'conversation.hand_to_ai',
      'conversation.pick_up',
      'person.take_over',
      'person.note_by_hand',
      'person.hand_back',
      'ai_teammate.create',
      'ai_teammate.save_config',
      'ai_teammate.restore',
      'ai_teammate.set_status',
      'ai_teammate.decide_draft',
      'ai_teammate.send_draft',
      'ai_teammate.retry',
      'ai_setup.save',
      'ai_setup.finish',
      'ai_setup.note_found',
      'ai_setup_template.save',
      'ai_setup_template.rename',
      'ai_setup_template.delete',
      'appointment.book_for_customer',
      'attendee.reschedule_for_customer',
      'attendee.cancel_for_customer',
      'series.book_for_customer',
      'waitlist.join_for_customer',
      'appointment.add_for_customer',
      'job.set_status',
      'job.add_visit',
      'invoice.create_for_customer',
      'estimate.create_for_customer',
      'estimate.answer_for_customer',
      'subscription.start_for_customer',
      'chat.send_code_for_customer',
      'chat.check_code_for_customer',
      'call.send_code_for_customer',
      'call.check_code_for_customer',
      // A client's portal (Real Estate round two): signing in, files and messages.
      'portal_access.give',
      'portal_access.revoke',
      'portal_code.send',
      'portal_code.check',
      'portal_session.seen',
      'portal_session.end',
      'portal.upload_begin',
      'portal.upload_confirm',
      'file.share_to_portal',
      'portal.message_send',
      'portal.mark_read',
      'portal_message.mark_sent',
      'intake_source.create',
      'intake_source.update',
      'intake_source.rotate_key',
      'intake_source.archive',
      'intake.submit',
      'indeed_applicant.receive',
      'chat_widget.create',
      'chat_widget.update',
      'chat_setup.save',
      'facebook_setup.save',
      'my_calendar_setup.save',
      'chat_widget.pause',
      'chat_widget.resume',
      'chat_widget.hide_until_texting',
      'chat_widget.rotate_key',
      'chat_widget.record_seen',
      'chat_visitor.start',
      'chat_visitor.resume',
      'chat_visitor.rotate_token',
      'chat_visitor.record_seen',
      'chat.receive',
      'chat.identify',
      'chat.mark_sent',
      'chat.mark_read',
      'chat.block_visitor',
      'chat.unblock_visitor',
      'attention.snooze',
      'attention.unsnooze',
      'attention.dismiss',
      'attention.mark_done',
      'attention.restore',
      'attention.assign',
      'attention.let_handle',
      'attention.cancel_auto',
      'attention.save_settings',
      'attention.record_auto',
      'automations.save_settings',
      'referral.create_lead',
      'teammate_lesson.apply',
      'teammate_lesson.dismiss',
      'ai_teammate.give_feedback',
      'ai_teammate.answer_feedback',
      'teammate_instruction.create',
      'teammate_instruction.update',
      'teammate_instruction.delete',
      'funnel.create',
      'funnel.save',
      'funnel.turn_on',
      'funnel.pause',
      'funnel.archive',
      'funnel.add_person',
      'funnel.remove_person',
      'funnel.pause_person',
      'funnel.move_person',
      'funnel.note_progress',
      'funnel.suggest',
      'funnel.decide_suggestion',
      'campaign.create',
      'campaign.update_draft',
      'campaign.update_email',
      'campaign.update_call',
      'campaign.remove_recipient',
      'campaign.approve',
      'campaign.pause',
      'campaign.resume',
      'campaign.cancel',
      'campaign.set_pace',
      'campaign.set_keep_adding',
      'email_unsubscribe.record',
      'person.set_call_consent',
      'ai_call.ask_errand',
      'contact_ai.start_sweep',
      'contact_ai.cancel_sweep',
      'maintenance.set_schedule',
      'lead.catch_up',
      // A lead waiting for won or lost after its demo (decision 106).
      'lead.wait_for_outcome',
      'attendee.confirm',
      'attendee.confirm_online',
      // One person's attendance on a session (funnels).
      'attendee.set_attendance',
      'attendee.confirm_by_call',
      'product.create',
      'product.update',
      'product.archive',
      'plan.create',
      'plan.update',
      'plan.archive',
      'payment_connection.connect',
      'payment_connection.set_label',
      'payment_connection.set_default',
      'payment_connection.set_access',
      'payment_connection.disconnect',
      'payment_connection.activate',
      'payment_connection.fail',
      'payment_connection.revoked',
      'estimate.create',
      'estimate.update',
      'estimate.send',
      'estimate.mark_accepted',
      'estimate.convert',
      'estimate.void',
      'estimate.accept_online',
      'estimate.decline_online',
      'estimate.record_view',
      'estimate.expire',
      'invoice.create',
      'invoice.update',
      'invoice.send',
      'invoice.void',
      'invoice.record_cash_payment',
      'invoice.record_payment',
      'invoice.record_view',
      'invoice.mark_overdue',
      'order.create',
      'order.update',
      'order.set_status',
      'order.make_invoice',
      'payment.refund',
      'payment.record_refund',
      'payment.record_dashboard_refund',
      'payment.record_dispute',
      'subscription.start',
      'subscription.pause',
      'subscription.resume',
      'subscription.request_card',
      'subscription.record_card',
      'subscription.set_connection',
      'subscription.set_collection',
      'subscription.cancel',
      'subscription.record_cycle',
      'subscription.bill_cycle',
      'subscription.switch_over',
      'subscription.record_old_bill',
      'subscription.mark_old_bill_stopped',
      // M16: what a business pays HandsFreeOS, and how far along the rollout it is.
      'wallet.set_auto_topup',
      'wallet.set_ai_limit',
      'wallet.set_ai_ideas_cap',
      'wallet.request_card',
      'wallet.forget_card',
      'wallet.top_up',
      'wallet.record_card',
      'wallet.start_recharge',
      'wallet.record_recharge',
      'wallet.note_crossing',
      'wallet.suspend',
      'wallet.resume',
      'wallet.adjust',
      'wallet.set_stage',
      'founding.give',
      'founding.approve',
      'founding.decline',
      'founding.waitlist',
      'founding.claim',
      'founding.start_checkout',
      'founding.buy',
      'founding.record_checkout_opened',
      'founding.record_checkout_paid',
      'founding.record_checkout_closed',
      'founding.set_renewing',
      'founding.pay_renewal',
      'founding.record_renewal',
      'founding.record_refund',
      'founding.revoke',
      'founding.restore',
      'founding.set_cap',
      'founding.set_status',
      'billing.record_card',
      'billing.set_default_card',
      'billing.remove_card',
      'billing.pay_now',
      'billing.change_pay_day',
      'billing.record_pay_day',
      'billing.ask_more_time',
      'billing.answer_more_time',
      'billing.staff_set_trial_end',
      'billing.staff_set_pay_day',
      'billing.staff_set_price',
      'billing.staff_set_special',
      'billing.staff_switch_billing',
      'affiliate.apply',
      'affiliate.accept_terms',
      'affiliates.save_settings',
      'affiliate.decide',
      'affiliate.set_status',
      'affiliate.set_rate',
      'affiliate.set_code',
      'affiliate.set_business',
      'affiliate.make_code',
      'affiliate.turn_code',
      'affiliates.make_code',
      'affiliates.turn_code',
      'affiliate.set_max_discount',
      'phone_model.set',
      'phone_listener.set',
      'own_business.set',
      'video_calls.set',
      'ai_provider.set_mode',
      'problem_report.send',
      'problem_report.set_handled',
      'learned_way.set_removed',
      'money.save_settings',
      'push_device.register',
      'push_device.remove',
      'web_push.subscribe',
      'web_push.unsubscribe',
      'notification.seen',
      'notification.read',
      'extension_sign_in.answer',
      'migration.connect',
      'migration_connection.rename',
      'migration_connection.disconnect',
      'migration.create',
      'migration.scan',
      'migration.map_scopes',
      'migration.select',
      'migration.start',
      'migration.pause',
      'migration.resume',
      'migration.retry',
      'migration.extend_transition',
      'migration.finalize',
      'migration.rollback',
      'migration.delete',
      'migration.resolve_merge',
      'migration.task_done',
      // M13: the support desk, and the people who run it.
      'support.request.create',
      'support.ticket.reply',
      'support.ticket.set_status',
      'support.ticket.set_priority',
      'support.ticket.assign',
      'support.ticket.snooze',
      'support.ticket.link_business',
      'support.ticket.merge',
      'support.ticket.request_draft',
      'support.ticket.dismiss_draft',
      'support.canned_reply.save',
      'support.canned_reply.delete',
      'support.staff.invite',
      'support.staff.resend_invitation',
      'support.staff.revoke_invitation',
      'support.staff.accept',
      'support.staff.set_role',
      'support.staff.remove',
      'support.staff.save_profile',
      'platform.view_as.start',
      'platform.view_as.end',
      'teammate_view.start',
      'teammate_view.end',
      // Milestone 15: forms, surveys and quizzes.
      'form.create',
      'form.save_draft',
      'form.restore_version',
      'form.publish',
      'form.set_status',
      'form.rename',
      'form.set_slug',
      'form.set_delivery',
      'form.use_design_everywhere',
      'form.duplicate',
      'form.archive',
      'form.restore',
      'form.begin_slides_upload',
      // Documents to sign (docs/documents.md).
      'document_template.create',
      'document_template.begin_upload',
      'document_template.set_source',
      'document_template.save',
      'document_template.rename',
      'document_template.archive',
      'document_template.restore',
      'document_template.duplicate',
      'document.send',
      'document.remind',
      'document.void',
      'document.sign_now',
      'document.link_sent',
      'document.open',
      'document.code_sent',
      'document.code_check',
      'document.sign',
      'document.decline',
      'document.expire',
      'document.finish',
      'document.copies_sent',
      'template.create',
      'template.update',
      'template.archive',
      'template.used',
      'review_connection.connect',
      'review_connection.activate',
      'review_connection.fail',
      'review_connection.disconnect',
      'review_connection.sync_now',
      'review.reply',
      'review.submit_own',
      'review.hide',
      'review.show',
      'review.save_draft',
      'review.dismiss_draft',
      'review.set_answer_drafts',
      'review.arrived',
      'review_ask.save_settings',
      'review_ask.send',
      'review_ask.arm',
      'review_ask.record',
      'review_ask.note',
      'review_widget.create',
      'review_widget.update',
      'review_widget.archive',
      'form_response.start',
      'form_response.save',
      'form_response.save_contact',
      'form_response.mark_stopped',
      'form_link.create',
      'form_response.submit',
      'form_response.record',
      'form_response.delete',
      'form_response.upload_begin',
      'form_response.upload_confirm',
      'number_port.start',
      'number_port.save',
      'number_port.begin_upload',
      'number_port.attach_document',
      'number_port.submit',
      'number_port.cancel',
      'number_port.record_state',
      'number_port.complete',
      'number_import.start',
      'number_import.cancel',
      'number_import.check_now',
      'number_import.record_check',
      'number_import.complete',
      'number_import.fail',
      'twilio_connection.save',
      'twilio_connection.disconnect',
      'twilio_connection.fail',
      'telephony.enable',
      'telephony.disable',
      'telephony.account_changed',
      'inbox.set_visibility',
      'branded_domain.add',
      'branded_domain.verify',
      'branded_domain.remove',
      'branded_domain.record',
      'custom_field.create',
      'custom_field.update',
      'custom_field.archive',
      'record.set_fields',
      'custom_record_type.create',
      'custom_record_type.update',
      'custom_record_type.archive',
      'custom_record_type.restore',
      'custom_record.create',
      'custom_record.update',
      'custom_record.archive',
      'custom_record.restore',
      'custom_record.assign',
      'custom_record.unassign',
      // Round six: legal holds, and check-ins with their ladder.
      'record_hold.place',
      'record_hold.lift',
      'person.delete',
      'conversation.delete',
      'appointment.delete',
      'lead.delete',
      'company.delete',
      'custom_record.delete',
      'invoice.delete',
      'bin.restore',
      'bin.empty',
      'safety.check_in',
      'safety.where',
      'safety.extend',
      'safety.check_out',
      'safety.help',
      'safety.resolve',
      'safety_contact.save',
      'safety_contact.remove',
      'safety.escalate',
      'safety_contact.record',
      'safety.resolve_by_link',
      'safety.settings_save',
      'support_access.request',
      'support_access.grant',
      'support_access.decline',
      'support_access.end',
      'practice.start',
      'practice.pay',
      'practice.end',
      'platform.provider_balance.set',
      'platform.bill.set',
      'platform.bill.stop',
      'platform.broadcast.save',
      'platform.broadcast.send',
      'platform.broadcast.cancel',
      'platform.broadcast.test',
      'platform.broadcast.delete',
      'addon_alert.acknowledge',
      'addon_idea.keep',
      'addon_idea.yes',
      'addon_idea.not_now',
      'addon.set_ideas',
      'relationship_type.create',
      'relationship_type.update',
      'relationship_type.archive',
      'relationship_type.restore',
      'relationship.create',
      'relationship.update',
      'relationship.delete',
      // Ideas, the roadmap and What's new: the people's, then the team's.
      'idea.share',
      'idea.edit',
      'idea.vote',
      'idea.unvote',
      'idea.follow',
      'idea.comment',
      'idea.set_comment_hidden',
      'whats_new.mark_seen',
      'idea.set_status',
      'idea.merge',
      'idea.set_hidden',
      'idea_area.save',
      'whats_new.save',
      'whats_new.publish',
      'whats_new.unpublish',
      'whats_new.delete',
      'expense.create',
      'expense.update',
      'expense.delete',
      'expense.begin_receipt_upload',
      'rcs_sender.connect',
      'rcs_sender.update',
      'rcs_sender.refresh',
      'rcs_sender.disconnect',
      'rcs_sender.record_state',
      // Asking for an RCS sender and paying for it (0104).
      'rcs_request.submit',
      'rcs_request.cancel',
      'rcs_request.pay_renewal',
      'rcs_request.record_opened',
      'rcs_request.record_closed',
      'rcs_request.record_paid',
      'rcs_request.record_renewal',
      'rcs_request.record_renewal_page',
      // What registering for texting costs, passed on (0105).
      'texting_fee.pay',
      'texting_fee.record_page',
      'texting_fee.record_outcome',
      'texting_fee.charge_month',
      'meta_connection.connect',
      'meta_connection.activate',
      'meta_connection.disconnect',
      'meta_account.connect',
      'meta_account.disconnect',
      'meta_account.fail',
      'meta_account.recover',
      'meta_message.receive',
      'meta_message.receipt',
      'meta_message.edit',
      'ad.resolve',
      // Facebook lead ads (funnels).
      'meta_lead.receive',
      'meta_account.leads_access',
      // Add-ons (0108).
      'addon.install',
      'addon.enable',
      'addon.disable',
      'addon.uninstall',
      'addon.purge',
      'addon.start_fresh',
      'addon.save_settings',
      'addon.save_my_settings',
      'addon.dismiss_suggestion',
      'addon.vote',
      'addon.unvote',
      'addon.mark_news_seen',
      'addon_pick.choose',
      'addon_billing.stop',
      'addon_billing.keep',
      'addon_billing.record_charge',
      'addon_billing.turn_off',
      'addon_grant.give',
      'addon_grant.take_back',
      'addon_offer.save',
      'addon_offer.set_selling',
      'addon_offer.arrange',
      'addon_offer.promote',
      'addon_offer.set_ai',
      'addon_connection.save',
      'addon_connection.disconnect',
      'addon_connection.health',
      'addon_connection.webhook',
      'addon_connection.begin_sign_in',
      'addon_connection.end_sign_in',
      'addon_connection.tokens',
      'addon_connection.platform',
      'addon_sealed.viewed',
      'onboarding.save_answers',
      'onboarding.skip',
      'onboarding.as_you_go',
      'onboarding.set_view',
      'onboarding.finish',
      'onboarding.send_link',
      'onboarding.set_enabled',
      'onboarding.remind',
      'onboarding_setup.save',
      'onboarding_setup.finish',
      'look.begin_upload',
      'look.use_upload',
      'look.set',
      'look.find',
      'look.note_website',
      'look.note_upload',
      'picture.begin_upload',
      'picture.use_upload',
      'picture.update',
      'picture.remove',
      'picture.note_made',
      'picture.store',
    ]);
    expect(registry.queries.filter((q) => !q.addon).map((q) => q.name)).toEqual([
      'migration.list',
      'migration.get',
      'migration.review_queue',
      'migration.rollback_preview',
      'migration.report',
      // A client's portal (Real Estate round two): who's in it, and what a client reads.
      'portal_access.get',
      'portal.home',
      'portal.documents',
      'portal.files',
      'portal.messages',
      'video_call.get',
      'video_call.knock_status',
      'video_call.polls',
      'video_call.poll_now',
      'video_call.leads',
      'video_call.chat',
      // M13: reading the support desk and the admin side.
      'support.ticket.list',
      'support.ticket.get',
      'support.queue.summary',
      'support.canned_reply.list',
      'support.staff.list',
      'platform.me',
      'practice.list',
      'platform.business.list',
      'platform.business.get',
      'platform.business.glance',
      'platform.health.summary',
      'platform.ai_provider.get',
      'platform.view_as.current',
      'platform.rates',
      'platform.wallet.get',
      'platform.money',
      'platform.money_log',
      'platform.provider_balances',
      'platform.bills',
      'platform.broadcasts',
      'platform.broadcast',
      'platform.broadcast_audience',
      'platform.broadcast_businesses',
      'announcement.get',
      'platform.problem_report.list',
      'platform.problem_report.get',
      'platform.problem_report.groups',
      'platform.learned_way.list',
      'platform.assistant_ledger',
      'teammate_view.current',
      'teammate_view.lens',
      'founding.counts',
      'platform.founding',
      'founding.mine',
      'platform.founding.business',
      'founding.claim_preview',
      'founding.checkout_status',
      'founding.code_preview',
      'founding.trials',
      'billing.status',
      'billing.get',
      'billing.pay_day_quote',
      'platform.billing.business',
      'affiliate.mine',
      'platform.affiliates',
      'platform.affiliate',
      'platform.affiliate_of_business',
      'account.me',
      'account.deletion_check',
      'push_device.list',
      'web_push.key',
      'web_push.list',
      'notification.list',
      'extension_sign_in.pending',
      'user_phone.get',
      'call_rings.get',
      'user_about.get',
      'workspace.get',
      'workspace.members',
      'permission.settings',
      'workspace.invitations',
      'invitation.preview',
      'audit.list',
      'pipeline.list',
      'company.list',
      'company.get',
      'person.list',
      'person.get',
      'person.in_hands',
      'tag.list',
      'lead.board',
      'lead.list',
      'lead.get',
      'task.list',
      'timeline.list',
      'activity.get',
      'file.list',
      'file.fingerprints',
      'import.get',
      'import.list',
      'crm.find_matches',
      'crm.summary',
      'crm.metrics',
      'intake.list',
      'phone.setup_status',
      'number_port.list',
      'guided_setup.get_draft',
      'my_calendar_setup.get',
      'registration.get_draft',
      'registration.get_policies',
      'registration.last_check',
      'registration.review.get',
      'registration.review.for_staff',
      'registration.letter.get',
      'registration.appeal.get',
      'registration.appeal.for_staff',
      'number_import.list',
      'twilio_connection.list',
      'branded_domain.get',
      'call.log',
      'inbox.list',
      'inbox.summary',
      'conversation.get',
      'conversation.thread',
      'message.get',
      'meta_account.list',
      'meta_account.test_messages',
      'attribution.list',
      'email.setup_status',
      'email_setup.get',
      'email_suppression.list',
      'email.unmatched_list',
      'email_sender_rule.list',
      'email.compose_options',
      'email_signature.get',
      'assistant_thread.list',
      'assistant_thread.get',
      'assistant_routine.list',
      'expense.list',
      'money.in_and_out',
      'picture.list',
      'calendar.list',
      'calendar.get',
      'calendar.availability',
      'appointment.list',
      'appointment.get',
      'waitlist.list',
      'schedule.team',
      'day_start.get',
      'service.list',
      'resource.list',
      'territory.list',
      'booking_site.get',
      'calendar_connection.list',
      'meeting_connection.list',
      'live_meeting_account.mine',
      'appointment.transcripts',
      'call_suggestion.list',
      'workflow.list',
      'workflow.get',
      'workflow.version_get',
      'workflow.catalogs',
      'workflow.run_list',
      'workflow.run_get',
      'workflow.stats',
      'workflow.approval_list',
      'workflow.proposal_get',
      'workflow_template.list',
      'workflow_template.get',
      'knowledge.profile',
      'knowledge_item.list',
      'offer.list',
      'main_offer.get',
      'main_offer.versions',
      'main_offer.tries',
      'partners.settings',
      'partner.list',
      'partner.get',
      'partner.of_person',
      'portal.partner',
      'partner.payouts',
      'partner.payout_get',
      'platform.partner_payouts.get',
      'knowledge_item.get',
      'knowledge.search',
      'knowledge_scan.get',
      'knowledge_suggestion.list',
      'knowledge_pack.list',
      'ai_teammate.get',
      'ai_teammate.draft_list',
      'ai_teammate.activity',
      'ai_teammate.feedback',
      'ai_teammate.review',
      'teammate_instruction.list',
      'funnel.list',
      'funnel.get',
      'funnel.of_person',
      'funnel.people',
      'funnel.suggestions',
      'ai_setup.get',
      'ai_setup_template.list',
      'chat_widget.list',
      'chat_widget.get',
      'attention.list',
      'attention.summary',
      'attention.for_record',
      'attention.preview_handle',
      'attention.settings',
      'maintenance.for_person',
      'product.list',
      'plan.list',
      'payment_connection.list',
      'estimate.list',
      'estimate.get',
      'invoice.list',
      'invoice.get',
      'payment.list',
      'subscription.list',
      'subscription.get',
      'money.summary',
      'money.for_record',
      'money.settings',
      'order.list',
      'order.get',
      'wallet.get',
      'usage.statement',
      'usage.prices',
      // Milestone 15.
      'form.list',
      'form.get',
      'form.version_get',
      'form.catalogs',
      'form.response_list',
      'form.response_get',
      'form.results',
      'form.response_export',
      'document_template.list',
      'document_template.get',
      'document.list',
      'document.get',
      'document.prefill',
      'campaign.list',
      'campaign.get',
      'campaign.preview_audience',
      'contact_ai.status',
      'contact_ai.reviews',
      'contact_ai.preview',
      'template.list',
      'review.list',
      'review_ask.get',
      'review_widget.list',
      'review_widget.get',
      'custom_field.list',
      'custom_record_type.list',
      'relationship_type.list',
      'custom_record.list',
      'custom_record.get',
      'relationship.list',
      'support_access.list',
      'record_hold.list',
      'bin.preview',
      'bin.list',
      'safety.mine',
      'safety.alert',
      'safety.settings',
      'idea.list',
      'idea.get',
      'idea.similar',
      'idea.roadmap',
      'idea.areas',
      'whats_new.list',
      'whats_new.unseen',
      'idea.triage',
      'idea.team_view',
      'addon.list',
      'addon.impact',
      'addon.settings',
      'addon_billing.list',
      'addon_connection.list',
      'addon.suggestion',
      'addon.roadmap',
      'addon.news',
      'addon_pick.overview',
      'addon_offer.list',
      'addon_idea.list',
      'onboarding.status',
      'onboarding.clients',
      'platform.onboarding.counts',
      'onboarding_setup.get',
      'search.everything',
      'search.kind',
      'keyboard.search',
      'keyboard.business',
    ]);
    expect(registry.command('membership.invite')?.risk).toBe(2);
  });

  it('lists each add-on’s operations after core’s, exactly as its module has them', () => {
    const named = (ops: readonly { readonly name: string }[]) => ops.map((op) => op.name);
    expect(named(registry.commands.filter((c) => c.addon))).toEqual(
      ADDON_SERVER_MODULES.flatMap((m) => named(m.commands ?? [])),
    );
    expect(named(registry.queries.filter((q) => q.addon))).toEqual(
      ADDON_SERVER_MODULES.flatMap((m) => named(m.queries ?? [])),
    );
  });
});

describe('organization.create', () => {
  it('bootstraps org + workspace with the caller as Owner and writes event, outbox and audit rows in one correlation', async () => {
    const corr = randomUUID();
    const { output, eventIds } = await run(
      organizationCreate,
      {
        businessName: 'Lone Star HVAC & Roofing',
        organizationName: 'Go Biz Help',
        timezone: 'America/Chicago',
      },
      owner,
      meta(corr),
    );
    orgId = output.organizationId;
    wsId = output.workspaceId;
    expect(eventIds).toHaveLength(2);
    const evs = await testDbs()
      .admin.db.select()
      .from(events)
      .where(eq(events.correlationId, corr));
    expect(evs.map((e) => e.eventType).sort()).toEqual([
      'organization.created',
      'workspace.created',
    ]);
    expect(evs.every((e) => e.actorType === 'human' && e.actorId === owner.id)).toBe(true);
    const ob = await testDbs()
      .admin.db.select()
      .from(outbox)
      .where(eq(outbox.eventId, eventIds[0]!));
    expect(ob[0]?.status).toBe('pending');
    const audits = await testDbs()
      .admin.db.select()
      .from(auditLogs)
      .where(eq(auditLogs.correlationId, corr));
    expect(audits).toHaveLength(2);
    expect(audits[0]).toMatchObject({
      action: 'organization.create',
      channel: 'test',
      actorId: owner.id,
    });
  });

  it('validates input and reports field paths', async () => {
    const err = await expectHfos(
      () => run(organizationCreate, { businessName: '', timezone: 'Mars/Olympus' }, owner),
      'validation',
    );
    const paths = (err.details as { path: string }[]).map((d) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['businessName', 'timezone']));
  });
});

/** Who is on a workspace, by the admin client so no policy hides a row. */
const membersOf = async (workspaceId: string) =>
  (
    await testDbs()
      .admin.db.select({
        userId: workspaceMemberships.userId,
        role: workspaceMemberships.role,
      })
      .from(workspaceMemberships)
      .where(eq(workspaceMemberships.workspaceId, workspaceId))
  ).map((m) => ({ userId: m.userId, role: m.role as string }));

describe('workspace.create / workspace.join / workspace.update', () => {
  it('org owners can add a workspace; outsiders and non-org members get 404', async () => {
    const { output } = await run(
      workspaceCreate,
      { organizationId: orgId, name: 'Bayou Plumbing Co.' },
      owner,
    );
    expect(output.slug).toMatch(/^bayou-plumbing-co-[a-f0-9]{6}$/);
    // Set up for a client: nobody is on it, so the organization's owners and admins hear about it
    // until the client's own people are invited.
    expect(await membersOf(output.workspaceId)).toEqual([]);
    await expectHfos(
      () => run(workspaceCreate, { organizationId: orgId, name: 'Nope' }, outsider),
      'not_found',
    );
  });

  it('puts the creator on a business they say they run, and lets them join one later', async () => {
    const { output } = await run(
      workspaceCreate,
      { organizationId: orgId, name: 'Run By Me', joinAsOwner: true },
      owner,
    );
    expect(await membersOf(output.workspaceId)).toEqual([{ userId: owner.id, role: 'owner' }]);

    // The other answer, changed afterwards: set up for a client, then taken on.
    const { output: later } = await run(
      workspaceCreate,
      { organizationId: orgId, name: 'Taken On Later' },
      owner,
    );
    expect(await membersOf(later.workspaceId)).toEqual([]);
    const joined = await run(workspaceJoin, { workspaceId: later.workspaceId }, owner);
    expect(joined.output).toMatchObject({ workspaceId: later.workspaceId, role: 'owner' });
    expect(await membersOf(later.workspaceId)).toEqual([{ userId: owner.id, role: 'owner' }]);
    // Twice is the same once: joining again neither duplicates the row nor fails.
    await run(workspaceJoin, { workspaceId: later.workspaceId }, owner);
    expect(await membersOf(later.workspaceId)).toEqual([{ userId: owner.id, role: 'owner' }]);
    // Somebody outside the organization can't put themselves on it.
    await expectHfos(
      () => run(workspaceJoin, { workspaceId: later.workspaceId }, outsider),
      'not_found',
    );
  });

  it('records before/after for changed fields only', async () => {
    const corr = randomUUID();
    const { output } = await run(
      workspaceUpdate,
      { workspaceId: wsId, timezone: 'America/Denver', name: 'Lone Star HVAC & Roofing' },
      owner,
      meta(corr),
    );
    expect(output.updated).toEqual(['timezone']);
    const [audit] = await testDbs()
      .admin.db.select()
      .from(auditLogs)
      .where(eq(auditLogs.correlationId, corr));
    expect(audit?.before).toEqual({ timezone: 'America/Chicago' });
    expect(audit?.after).toEqual({ timezone: 'America/Denver' });
    await run(workspaceUpdate, { workspaceId: wsId, timezone: 'America/Chicago' }, owner);
  });

  it('stores an older zone name as its current one, and refuses abbreviations and offsets', async () => {
    const stored = async () =>
      (await ask(workspaceGet, { workspaceId: wsId }, owner)).workspace.timezone;
    const { output } = await run(
      workspaceUpdate,
      { workspaceId: wsId, timezone: 'US/Mountain' },
      owner,
    );
    expect(output.updated).toEqual(['timezone']);
    expect(await stored()).toBe('America/Denver');
    // Chicago's older name is the zone it already has: nothing changes.
    await run(workspaceUpdate, { workspaceId: wsId, timezone: 'America/Chicago' }, owner);
    expect(
      (await run(workspaceUpdate, { workspaceId: wsId, timezone: 'US/Central' }, owner)).output
        .updated,
    ).toEqual([]);
    for (const timezone of ['CST', 'GMT+5', 'Etc/GMT+6']) {
      const err = await expectHfos(
        () => run(workspaceUpdate, { workspaceId: wsId, timezone }, owner),
        'validation',
      );
      expect((err.details as { path: string }[]).map((d) => d.path)).toEqual(['timezone']);
    }
    expect(await stored()).toBe('America/Chicago');
  });
});

describe('invitations', () => {
  let adminInviteId: string;
  let memberInviteId: string;

  it('owner invites an admin and a member; duplicates are conflicts', async () => {
    const a = await run(
      membershipInvite,
      { workspaceId: wsId, email: admin.email.toUpperCase(), role: 'admin' },
      owner,
    );
    adminInviteId = a.output.invitationId;
    expect(a.output.email).toBe(admin.email);
    const m = await run(
      membershipInvite,
      { workspaceId: wsId, email: member.email, role: 'member' },
      owner,
    );
    memberInviteId = m.output.invitationId;
    await expectHfos(
      () => run(membershipInvite, { workspaceId: wsId, email: member.email }, owner),
      'conflict',
      'invitation_pending',
    );
    await expectHfos(
      () => run(membershipInvite, { workspaceId: wsId, email: 'not-an-email' }, owner),
      'validation',
    );
    await expectHfos(
      () => run(membershipInvite, { workspaceId: wsId, email: 'x@y.zz' }, outsider),
      'not_found',
    );
  });

  it('the pending list shows the inviter; the audit payload never carries a token', async () => {
    const { invitations: list } = await ask(workspaceInvitations, { workspaceId: wsId }, owner);
    expect(list.map((i) => i.email).sort()).toEqual([admin.email, member.email].sort());
    expect(list[0]?.invitedBy?.fullName).toBe(owner.fullName);
    const audits = await testDbs()
      .admin.db.select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, adminInviteId));
    expect(JSON.stringify(audits[0]?.after)).not.toMatch(/token/);
  });

  it('accept: wrong account 403, then the invitee joins once, and a replay is 409', async () => {
    const token = await mintToken(adminInviteId, wsId, orgId);
    const preview = await ask(invitationPreview, { token }, outsider);
    expect(preview).toMatchObject({
      status: 'pending',
      workspaceName: 'Lone Star HVAC & Roofing',
      role: 'admin',
      emailMatches: false,
    });
    await expectHfos(
      () => run(invitationAccept, { token }, outsider),
      'rule_violation',
      'invitation_email_mismatch',
    );
    const corr = randomUUID();
    const { output } = await run(invitationAccept, { token }, admin, meta(corr));
    expect(output).toMatchObject({ workspaceId: wsId, organizationId: orgId, role: 'admin' });
    const evs = await testDbs()
      .admin.db.select()
      .from(events)
      .where(eq(events.correlationId, corr));
    expect(evs.map((e) => e.eventType).sort()).toEqual([
      'invitation.accepted',
      'membership.created',
    ]);
    await expectHfos(
      () => run(invitationAccept, { token }, admin),
      'rule_violation',
      'invitation_used',
    );
    await expectHfos(
      () => run(invitationAccept, { token: 'definitely-not-a-real-token' }, admin),
      'not_found',
    );
  });

  it('admins invite at or below their rank; members cannot invite at all', async () => {
    await expectHfos(
      () =>
        run(membershipInvite, { workspaceId: wsId, email: 'boss@hfos.test', role: 'owner' }, admin),
      'forbidden',
      'cannot_grant_role',
    );
    const token = await mintToken(memberInviteId, wsId, orgId);
    await run(invitationAccept, { token }, member);
    await expectHfos(
      () => run(membershipInvite, { workspaceId: wsId, email: 'friend@hfos.test' }, member),
      'forbidden',
    );
  });

  it('resend emits a request for the worker; revoke ends the invitation; revoking again is 404', async () => {
    const { output } = await run(
      membershipInvite,
      { workspaceId: wsId, email: `later-${randomUUID().slice(0, 6)}@hfos.test` },
      admin,
    );
    const corr = randomUUID();
    await run(
      invitationResend,
      { workspaceId: wsId, invitationId: output.invitationId },
      admin,
      meta(corr),
    );
    const [ev] = await testDbs()
      .admin.db.select()
      .from(events)
      .where(eq(events.correlationId, corr));
    expect(ev?.eventType).toBe('invitation.resend_requested');
    await run(invitationRevoke, { workspaceId: wsId, invitationId: output.invitationId }, admin);
    await expectHfos(
      () => run(invitationRevoke, { workspaceId: wsId, invitationId: output.invitationId }, admin),
      'not_found',
    );
    await expectHfos(
      () => run(invitationResend, { workspaceId: wsId, invitationId: output.invitationId }, admin),
      'not_found',
    );
  });
});

describe('membership changes', () => {
  it('owner promotes a member; admin cannot touch an owner; nobody edits their own role', async () => {
    const { output } = await run(
      membershipChangeRole,
      { workspaceId: wsId, userId: member.id, role: 'admin' },
      owner,
    );
    expect(output).toEqual({ userId: member.id, previousRole: 'member', role: 'admin' });
    await expectHfos(
      () =>
        run(membershipChangeRole, { workspaceId: wsId, userId: owner.id, role: 'member' }, admin),
      'forbidden',
      'cannot_grant_role',
    );
    await expectHfos(
      () =>
        run(membershipChangeRole, { workspaceId: wsId, userId: owner.id, role: 'admin' }, owner),
      'forbidden',
      'own_role',
    );
    await expectHfos(
      () =>
        run(membershipChangeRole, { workspaceId: wsId, userId: outsider.id, role: 'admin' }, owner),
      'not_found',
    );
    await run(
      membershipChangeRole,
      { workspaceId: wsId, userId: member.id, role: 'member' },
      owner,
    );
  });

  it('the members query lists direct members and hides org staff from client members', async () => {
    const asOwner = await ask(workspaceMembers, { workspaceId: wsId }, owner);
    expect(asOwner.members.map((m) => m.role).sort()).toEqual(['admin', 'member', 'owner']);
    expect(asOwner.organizationAdmins).toEqual([]);
    const asMember = await ask(workspaceMembers, { workspaceId: wsId }, member);
    expect(asMember.members).toHaveLength(3);
    await expectHfos(() => ask(workspaceMembers, { workspaceId: wsId }, outsider), 'not_found');
  });

  it('a member may leave; an admin may remove a member but not an owner; the last owner cannot leave', async () => {
    const left = await run(membershipRemove, { workspaceId: wsId, userId: member.id }, member);
    expect(left.output).toEqual({ userId: member.id, left: true });
    await expectHfos(
      () => run(membershipRemove, { workspaceId: wsId, userId: owner.id }, admin),
      'forbidden',
      'cannot_remove_role',
    );
    await expectHfos(
      () => run(membershipRemove, { workspaceId: wsId, userId: owner.id }, owner),
      'rule_violation',
      'last_owner',
    );
    const { output } = await run(
      membershipInvite,
      { workspaceId: wsId, email: member.email },
      admin,
    );
    const token = await mintToken(output.invitationId, wsId, orgId);
    await run(invitationAccept, { token }, member);
    const removed = await run(membershipRemove, { workspaceId: wsId, userId: member.id }, admin);
    expect(removed.output).toEqual({ userId: member.id, left: false });
  });
});

describe('account and reads', () => {
  it('profile updates are account-level events visible to the user', async () => {
    const corr = randomUUID();
    const { output } = await run(
      userUpdateProfile,
      { fullName: 'Chris Martinez', settings: { theme: 'dark' } },
      owner,
      meta(corr),
    );
    expect(output.updated.sort()).toEqual(['fullName', 'settings']);
    const [ev] = await testDbs()
      .admin.db.select()
      .from(events)
      .where(eq(events.correlationId, corr));
    expect(ev).toMatchObject({
      eventType: 'user.profile_updated',
      organizationId: null,
      workspaceId: null,
      actorId: owner.id,
    });
    const profile = await ask(me, {}, owner);
    expect(profile.user.fullName).toBe('Chris Martinez');
    expect(profile.user.settings).toMatchObject({ theme: 'dark' });
    expect(profile.organizations.map((o) => o.role)).toEqual(['owner']);
    expect(profile.workspaces.find((w) => w.id === wsId)?.role).toBe('owner');
    await expectHfos(() => run(userUpdateProfile, {}, owner), 'validation');
  });

  it('About you is the person’s own words: saved whole, read by them alone, and its event never says what it holds', async () => {
    expect(await ask(userAboutGet, {}, admin)).toEqual({ about: '', updatedAt: null });
    const corr = randomUUID();
    const mine = 'I grew up in Greenville. Married with two boys.';
    const set = await run(userAboutSet, { about: `  ${mine}  ` }, admin, meta(corr));
    expect(set.output).toEqual({ filled: true, changed: true });
    const got = await ask(userAboutGet, {}, admin);
    expect(got.about).toBe(mine);
    expect(got.updatedAt).not.toBeNull();
    // Nobody else's read has it: each person's is their own.
    expect((await ask(userAboutGet, {}, owner)).about).toBe('');
    // That it changed is on the record, and none of its words are.
    const [ev] = await testDbs()
      .admin.db.select()
      .from(events)
      .where(eq(events.correlationId, corr));
    expect(ev).toMatchObject({
      eventType: 'user.about_updated',
      organizationId: null,
      workspaceId: null,
      actorId: admin.id,
      entityId: admin.id,
    });
    expect(ev!.payload).toMatchObject({ filled: true });
    const [audit] = await testDbs()
      .admin.db.select()
      .from(auditLogs)
      .where(eq(auditLogs.correlationId, corr));
    expect(audit).toMatchObject({ action: 'user_about.set', before: null, after: null });
    expect(JSON.stringify([ev, audit])).not.toContain('Greenville');
    // The same words again change nothing, and say nothing.
    const again = randomUUID();
    expect((await run(userAboutSet, { about: mine }, admin, meta(again))).output).toEqual({
      filled: true,
      changed: false,
    });
    expect(
      await testDbs().admin.db.select().from(events).where(eq(events.correlationId, again)),
    ).toHaveLength(0);
    // Too long is refused, saying how long it may be.
    const long = await expectHfos(
      () => run(userAboutSet, { about: 'x'.repeat(2001) }, admin),
      'validation',
    );
    expect(JSON.stringify(long.details)).toContain('Keep it under 2,000 characters.');
    // Empty clears it.
    expect((await run(userAboutSet, { about: '   ' }, admin)).output).toEqual({
      filled: false,
      changed: true,
    });
    expect(await ask(userAboutGet, {}, admin)).toEqual({ about: '', updatedAt: null });
  });

  it('workspace.get and audit.list respect permissions and paginate', async () => {
    const got = await ask(workspaceGet, { workspaceId: wsId }, admin);
    expect(got.workspace).toMatchObject({
      id: wsId,
      role: 'admin',
      organizationName: 'Go Biz Help',
    });
    expect(got.counts.members).toBe(2);
    const page1 = await ask(auditList, { workspaceId: wsId, limit: 3 }, owner);
    expect(page1.entries).toHaveLength(3);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = await ask(
      auditList,
      { workspaceId: wsId, limit: 50, cursor: page1.nextCursor! },
      owner,
    );
    // Entries sharing the last one's moment carry on to the next page rather than being skipped.
    expect(page2.entries.every((e) => e.createdAt <= page1.entries[2]!.createdAt)).toBe(true);
    const onPage1 = new Set(page1.entries.map((e) => e.id));
    expect(page2.entries.some((e) => onPage1.has(e.id))).toBe(false);
    const onlyInvites = await ask(auditList, { workspaceId: wsId, action: 'invitation.' }, owner);
    expect(onlyInvites.entries.every((e) => e.action.startsWith('invitation.'))).toBe(true);
    await expectHfos(() => ask(auditList, { workspaceId: wsId }, outsider), 'not_found');
  });

  it('audit.list filters by where a change was made from', async () => {
    const corr = randomUUID();
    await run(workspaceUpdate, { workspaceId: wsId, timezone: 'America/Denver' }, owner, {
      ...meta(corr),
      channel: 'assistant',
    });
    await run(workspaceUpdate, { workspaceId: wsId, timezone: 'America/Chicago' }, owner);
    const viaAssistant = await ask(auditList, { workspaceId: wsId, channel: 'assistant' }, owner);
    expect(viaAssistant.entries.map((e) => [e.correlationId, e.channel])).toEqual([
      [corr, 'assistant'],
    ]);
    const viaTests = await ask(auditList, { workspaceId: wsId, channel: 'test' }, owner);
    expect(viaTests.entries.length).toBeGreaterThan(0);
    expect(viaTests.entries.every((e) => e.channel === 'test')).toBe(true);
    await expectHfos(
      () => ask(auditList, { workspaceId: wsId, channel: 'fax' }, owner),
      'validation',
    );
  });

  it('audit.list filters by who did it and by Filter by activity’s kinds, as the log sorts them', async () => {
    const since = new Date(Date.now() - 1000).toISOString();
    await run(workspaceUpdate, { workspaceId: wsId, timezone: 'America/Denver' }, owner);
    await run(workspaceUpdate, { workspaceId: wsId, timezone: 'America/Chicago' }, owner);
    const people = await ask(auditList, { workspaceId: wsId, actorType: 'human' }, owner);
    expect(people.entries.length).toBeGreaterThan(0);
    expect(people.entries.every((e) => e.actor.type === 'human')).toBe(true);
    // Each kind holds exactly what auditCategory puts in it, and the kinds before it never take its rows.
    const workspace = await ask(auditList, { workspaceId: wsId, category: 'workspace' }, owner);
    expect(workspace.entries.map((e) => e.action)).toContain('workspace.update');
    expect(workspace.entries.every((e) => auditCategory(e.action) === 'workspace')).toBe(true);
    const members = await ask(
      auditList,
      { workspaceId: wsId, category: 'members', limit: 200 },
      owner,
    );
    expect(members.entries.every((e) => auditCategory(e.action) === 'members')).toBe(true);
    const other = await ask(auditList, { workspaceId: wsId, category: 'other', limit: 200 }, owner);
    expect(other.entries.every((e) => auditCategory(e.action) === 'other')).toBe(true);
    // Together, the kinds are every row once (over the last moments, so every row of them is on one page).
    const all = await ask(auditList, { workspaceId: wsId, since, limit: 200 }, owner);
    expect(all.entries.length).toBeGreaterThan(1);
    const sorted = await Promise.all(
      AUDIT_CATEGORIES.map((category) =>
        ask(auditList, { workspaceId: wsId, since, category, limit: 200 }, owner),
      ),
    );
    expect(sorted.flatMap((p) => p.entries.map((e) => e.id)).sort()).toEqual(
      all.entries.map((e) => e.id).sort(),
    );
    await expectHfos(
      () => ask(auditList, { workspaceId: wsId, category: 'billing' }, owner),
      'validation',
    );
  });
});
