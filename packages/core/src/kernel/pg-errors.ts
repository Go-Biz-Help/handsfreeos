import { withAddonNames } from '../addons/catalog';
import { HfosError } from '../errors';
import { missingPermissionMessage } from '../permissions';

interface PgLike {
  code?: string;
  detail?: string;
  message?: string;
  constraint_name?: string;
}

function unwrap(e: unknown): PgLike {
  let err: unknown = e;
  while (err instanceof Error && err.cause instanceof Error) err = err.cause;
  return (err ?? {}) as PgLike;
}

const RULES: Record<string, { status: number; message: string }> = {
  // Milestone 2 rules raised by the CRM triggers (detail = rule id).
  stage_has_leads: {
    status: 409,
    message:
      'This stage still has leads in it, so it can’t change between open, won and lost. Move its leads to another stage on the Pipeline first.',
  },
  last_stage_of_kind: {
    status: 409,
    message:
      'A pipeline needs at least one open, one won and one lost stage. Add another stage of that kind in Settings → Pipelines first.',
  },
  pipeline_has_open_leads: {
    status: 409,
    message:
      'This pipeline still has open leads. Move them to another pipeline, or mark them won or lost, first.',
  },
  lost_reason_required: { status: 400, message: 'Add a reason to mark this lead lost.' },
  stage_pipeline_mismatch: {
    status: 400,
    message: 'That stage is in a different pipeline. Pick one of this pipeline’s stages.',
  },
  stage_not_found: {
    status: 404,
    message:
      'That stage isn’t there anymore. It may have been deleted. Refresh and pick another stage.',
  },
  company_workspace_mismatch: {
    status: 400,
    message: 'That company isn’t in this business. Pick one of this business’s companies.',
  },
  record_workspace_mismatch: {
    status: 400,
    message: 'Something you picked belongs to another business. Refresh and pick again.',
  },
  archive_forbidden: {
    status: 403,
    message: missingPermissionMessage('records.archive', 'member'),
  },
  // Two records for the same customer merged into one (person.merge). It takes the archive permission.
  person_merge_forbidden: {
    status: 403,
    message:
      'Merging customers takes the “Archive and restore” permission. An owner of this business can turn it on for you in Settings → Permissions.',
  },
  person_merge_self: {
    status: 400,
    message: 'That’s the same customer twice. Pick a different customer to merge with.',
  },
  person_missing: {
    status: 404,
    message:
      'One of those customers isn’t there anymore. It may have been deleted or merged. Refresh and try again.',
  },
  person_already_merged: {
    status: 409,
    message:
      'That customer was already merged into another one. Open the customer it was merged into instead.',
  },
  person_merge_into_archived: {
    status: 409,
    message:
      'The customer you’re keeping is archived. Restore them from the menu on their page, then merge.',
  },
  person_merge_mark: { status: 403, message: 'Only a merge marks a customer merged.' },
  person_merged: {
    status: 409,
    message: 'This customer was merged into another one and can’t be brought back.',
  },
  // 0104: being on a customer shows a member its bills and threads, so who is on one is the managers' call.
  customer_team_managers_only: {
    status: 403,
    message: missingPermissionMessage('records.assign', 'member'),
  },
  // 0105: an account kept to other people on the team.
  payment_account_not_yours: {
    status: 403,
    message: 'That payment account is kept for other people on the team. Pick one of yours.',
  },
  system_activity_immutable: {
    status: 403,
    message: 'HandsFreeOS wrote this timeline entry, so it can’t be changed. Add a note instead.',
  },
  file_confirm_forbidden: { status: 403, message: 'Only the uploader can confirm a file.' },
  file_delete_forbidden: {
    status: 403,
    message:
      'Only the person who added this file can delete it, or someone with the “Delete files” permission. An owner of this business can turn it on for you in Settings → Permissions.',
  },
  file_status_transition: { status: 409, message: 'This file was already confirmed.' },
  file_not_uploaded: {
    status: 409,
    message: 'The file hasn’t finished uploading. Wait for it to finish, then try again.',
  },
  import_not_ready: {
    status: 409,
    message:
      'This import isn’t ready to start. Upload the spreadsheet first, or refresh if it has already started.',
  },
  last_owner: {
    status: 409,
    message:
      'A business or agency needs at least one owner. Make someone else an owner on the Members page first.',
  },
  invitation_expired: {
    status: 410,
    message: 'This invitation has expired. Ask whoever invited you to send a new one.',
  },
  invitation_used: {
    status: 409,
    message:
      'This invitation was already accepted, and each link works once. If you’re not in the business yet, ask for a new one.',
  },
  invitation_revoked: {
    status: 410,
    message: 'This invitation was cancelled. Ask whoever invited you to send a new one.',
  },
  invitation_email_mismatch: {
    status: 403,
    message:
      'This invitation was sent to a different email address. Sign in with that address and open the link again.',
  },
  invitation_not_found: {
    status: 404,
    message: 'That invitation link doesn’t work. Ask whoever invited you to send a new one.',
  },
  // Milestone 3 rules raised by the messaging triggers.
  phone_number_provider_fields: {
    status: 403,
    message: 'Only HandsFreeOS changes a number’s carrier details.',
  },
  phone_number_status_transition: {
    status: 409,
    message:
      'That number is already being released, or it’s gone. Refresh Settings → Texting & calls to see where it stands.',
  },
  registration_provider_fields: {
    status: 403,
    message: 'Only HandsFreeOS records the carrier’s answer.',
  },
  registration_in_review: {
    status: 409,
    message: 'The carriers are reviewing this registration. Changes wait until they answer.',
  },
  registration_status_transition: {
    status: 409,
    message: 'A registration can only be saved or sent.',
  },
  // M17's port guards. Their absence here is what made a whole round of debugging guesswork: an untagged
  // 42501 becomes a bare `HfosError.forbidden()`, so a guard that fires and a policy that refuses are
  // indistinguishable in the failure. These are the twins of the three above, and say the same kind of thing.
  number_port_provider_fields: {
    status: 403,
    message: 'Only HandsFreeOS records what the carrier said about a port.',
  },
  number_port_with_carrier: {
    status: 409,
    message:
      'This port is already with the carrier, so it can’t be changed. Call it off to start again.',
  },
  number_port_status_transition: {
    status: 409,
    message: 'A port can only be saved, sent or called off.',
  },
  number_port_not_yours: {
    status: 403,
    message: missingPermissionMessage('channels.manage', 'member'),
  },
  number_already_moving: {
    status: 409,
    message:
      'That number is already with another business, and only one can be moving it at a time. If the number is yours, use Get help at the bottom of the menu and we’ll look into it.',
  },
  number_already_yours: {
    status: 409,
    message: 'You already have this number, so there is nothing to move.',
  },
  no_number_port: {
    status: 404,
    message:
      'That number transfer isn’t there anymore. Refresh Settings → Texting & calls and try again.',
  },
  // 20261010000900: a number coming over from Twilio or HighLevel. What arrived is the worker's to say.
  number_import_provider_fields: {
    status: 403,
    message: 'Only HandsFreeOS records where a number is and whether it has arrived.',
  },
  number_import_status_transition: {
    status: 409,
    message: 'A number on its way here can only be called off before it arrives.',
  },
  message_status_transition: {
    status: 409,
    message:
      'Only a message that didn’t go out can be sent again. This one went out, or it’s already being tried again. Refresh the conversation to see where it stands.',
  },
  conversation_mismatch: {
    status: 400,
    message: 'That message belongs to a different conversation.',
  },
  // Email (0012): the address and domain guards.
  email_local_part_reserved: {
    status: 400,
    message:
      'That name is kept for HandsFreeOS itself, for its support desk or its own mail. Pick another.',
  },
  // M19: handsfreeos.com, receiving mail, and HandsFreeOS's own business.
  email_domain_ours: {
    status: 400,
    message:
      'That domain is HandsFreeOS’s own. Use a domain your business owns, like lonestarhvac.com.',
  },
  email_domain_provider_fields: {
    status: 403,
    message:
      'HandsFreeOS says when a domain’s mail starts arriving, once it finds the MX record. Turn receiving on or off in Settings → Email instead.',
  },
  // M19: a person's own address and mailbox.
  email_address_private: {
    status: 403,
    message:
      'That address is one person’s own, so only they can send from it. Pick a team address instead.',
  },
  email_address_owner_is_theirs: {
    status: 409,
    message:
      'That address is one person’s own, and its mail is theirs. Only they can hand it back to the team or remove it, in Settings → Email. Once they’ve left the business, an owner decides.',
  },
  email_address_ai_reads_is_theirs: {
    status: 409,
    message:
      'That address is one person’s own, so only they can let the AI teammate read its mail: the switch under the address in Settings → Email.',
  },
  email_address_ai_reads_team: {
    status: 409,
    message:
      'That address is the team’s, and this switch is for an address only one person reads. Whether the AI teammate answers the team’s email is in AI teammate, the Channels section.',
  },
  email_address_owner_left: {
    status: 409,
    message:
      'That address belonged to someone who has left, and their mail on it is still sealed. An owner of this business picks what becomes of both, under the address in Settings → Email.',
  },
  email_address_backup_stays: {
    status: 409,
    message:
      'That is your free HandsFreeOS address. It stays as the backup, so your emails still go out if your own website name ever stops working.',
  },
  email_default_required: {
    status: 409,
    message:
      'Customers hear from that address, and there always has to be one address they hear from. Click Change on another address in Settings → Email and make that the one first.',
  },
  email_address_owner_not_here: {
    status: 400,
    message:
      'That person isn’t on this business’s team. Invite them in Settings → Team first, then give them the address.',
  },
  private_thread_is_theirs: {
    status: 403,
    message: 'That mail is one person’s own. Only they can open it or share it with the team.',
  },
  email_address_reassign_owner: {
    status: 403,
    message:
      'Only an owner of the business decides what becomes of someone’s own address. Ask an owner to do it.',
  },
  email_address_not_owned: {
    status: 409,
    message: 'That address is the team’s already, so there’s nothing to decide.',
  },
  email_address_owner_still_here: {
    status: 409,
    message:
      'The person whose address this is still works here, so it stays theirs. Once they’ve left, an owner can decide what becomes of it.',
  },
  no_email_address: {
    status: 404,
    message:
      'That address isn’t there anymore. It may have been removed. Refresh Settings → Email and try again.',
  },
  no_workspace: {
    status: 404,
    message:
      'That business isn’t there anymore. It may have been deleted. Refresh the list and pick another.',
  },
  wallet_stage_off_is_gone: {
    status: 400,
    message:
      'Silent isn’t a stage any more. Move the business to Paid by the agency, Warned or Stopped at zero.',
  },
  platform_holds_our_domain: {
    status: 409,
    message:
      'This business still uses handsfreeos.com for its email. Remove handsfreeos.com under Use your own domain in its Settings → Email first.',
  },
  email_domain_unverified: {
    status: 409,
    message:
      'That domain isn’t verified yet, so you can’t send from it. Finish verifying it in Settings → Email, then try again.',
  },
  email_address_in_use: {
    status: 409,
    message: 'This address has sent mail, so it keeps its name. Add a new address instead.',
  },
  email_domain_in_use: {
    status: 409,
    message:
      'The default address is on this domain, so the domain can’t be removed. Make another address the default in Settings → Email first.',
  },
  mailbox_status_transition: { status: 409, message: 'People can only disconnect a mailbox.' },
  // Milestone 5: calendars, appointments and calendar connections (0015-0017).
  booking_slug_reserved: { status: 400, message: 'That link name is reserved. Pick another.' },
  timezone_invalid: { status: 400, message: 'Pick a time zone from the list.' },
  waitlist_status_transition: {
    status: 409,
    message: 'Only HandsFreeOS offers a waitlist spot or lets one expire.',
  },
  calendar_connection_status_transition: {
    status: 409,
    message: 'People can only disconnect a calendar.',
  },
  // Milestone 7: the AI teammate and website chat (0031-0033).
  teammate_counts_protected: {
    status: 403,
    message: 'Training progress is counted by HandsFreeOS.',
  },
  teammate_status_transition: {
    status: 409,
    message:
      'A new AI teammate starts off or in training. Set it up that way, then switch it to automatic once it’s ready.',
  },
  teammate_decision_forbidden: {
    status: 403,
    message: missingPermissionMessage('inbox.use', 'member'),
  },
  teammate_decision_invalid: { status: 400, message: 'A draft is approved or rejected.' },
  teammate_not_found: {
    status: 404,
    message:
      'That AI teammate isn’t there anymore. It may have been removed. Refresh and try again.',
  },
  revision_immutable: { status: 403, message: 'Earlier versions can’t be changed.' },
  chat_conversation_mismatch: {
    status: 400,
    message: 'That chat belongs to a different visitor.',
  },
  // The trigger behind `platform.claimable_hosts`. `branded_domain.add` says this first and in the same
  // words; this is for anything that reaches the table by another road.
  branded_domain_is_ours: {
    status: 403,
    message: 'That is one of our own addresses. Use a domain your business owns.',
  },
  // HandsFreeOS video calls (docs/video-calls.md): support's switch, and who changes what in a call.
  video_calls_switch_is_ours: {
    status: 403,
    message:
      'Only HandsFreeOS support turns video calls on or off for a business. Ask support if you’d like them.',
  },
  video_call_state_transition: {
    status: 409,
    message:
      'That call changed while you were looking at it. Refresh the page to see who’s in it now.',
  },
  // Relationships (0101): what the database says when a pair or a type breaks its rules.
  relationship_end_full: {
    status: 409,
    message:
      'That record already has as many of these as it can have. Remove the one it has first, or allow more in Settings → Relationships.',
  },
  relationship_end_mismatch: {
    status: 400,
    message:
      'That record is the wrong kind for this relationship. Pick one of the kind it links to.',
  },
  relationship_to_itself: {
    status: 400,
    message: 'A record can’t be related to itself. Pick a different record.',
  },
  relationship_type_archived: {
    status: 409,
    message: 'That relationship type is archived. Restore it in Settings → Relationships first.',
  },
  relationship_cardinality_conflict: {
    status: 409,
    message:
      'Some records already have more than one of these. Remove the extra relationships before saying “one”.',
  },
  too_many_record_types: {
    status: 409,
    message:
      'That is as many kinds of records as a business can keep (30). Archive one you no longer use in Settings → Relationships first.',
  },
  too_many_relationship_types: {
    status: 409,
    message:
      'That is as many relationship types as a business can keep (50). Archive one you no longer use in Settings → Relationships first.',
  },
  too_many_custom_fields: {
    status: 409,
    message:
      'That is as many fields as a record can carry (200). Archive one you no longer use in Settings → Fields first.',
  },
  unknown_custom_field: {
    status: 400,
    message:
      'That field isn’t on this kind of record anymore. It may have been archived. Refresh and try again.',
  },
  // Ideas, the roadmap and What's new (0102): the board's guards and limits.
  too_many_ideas: { status: 429, message: 'That is ten ideas today. Share the next one tomorrow.' },
  too_many_idea_comments: {
    status: 429,
    message: 'That is a lot of comments in an hour. Give it a little while.',
  },
  idea_roadmap_is_ours: {
    status: 403,
    message: 'Only the HandsFreeOS team moves an idea along the roadmap.',
  },
  idea_protected: { status: 403, message: 'Only the HandsFreeOS team changes that about an idea.' },
  idea_comment_protected: { status: 403, message: 'A comment can be taken down, not changed.' },
  idea_merge_itself: {
    status: 400,
    message: 'An idea can’t be merged into itself. Pick a different idea to merge it into.',
  },
  idea_not_found: {
    status: 404,
    message: 'That idea isn’t on the board anymore. Refresh and try again.',
  },
  idea_already_merged: { status: 409, message: 'That idea was already merged.' },
  idea_merge_target_gone: {
    status: 409,
    message: 'Merge it into an idea that is still on the board.',
  },
  not_authenticated: { status: 401, message: 'Sign in to continue.' },
  profile_missing: {
    status: 500,
    message: 'Your account’s profile is missing. Sign out and sign back in to set it up again.',
  },
  // Add-ons (0108): the rules the database holds whoever writes.
  addon_inactive: {
    status: 403,
    message:
      'That add-on is turned off for this business. Someone who manages add-ons can turn it back on in Add-ons, at the bottom of the side menu.',
  },
  addon_needs_person: { status: 401, message: 'Sign in to change add-ons.' },
  addon_needs_manage: { status: 403, message: missingPermissionMessage('addons.manage', 'member') },
  addon_purge_owner_only: {
    status: 403,
    message:
      'Only an owner of this business can permanently delete an add-on’s data. Ask one of them.',
  },
  addon_not_installed: {
    status: 409,
    message:
      'That add-on isn’t installed here. Install it first from Add-ons, at the bottom of the side menu.',
  },
  addon_bad_move: {
    status: 409,
    message:
      'That add-on is partway through another change, so it can’t do that yet. Refresh Add-ons (at the bottom of the side menu) to see where it is, then try again.',
  },
  addon_installation_is_ours: {
    status: 403,
    message: 'Add-ons are installed and removed through their own commands.',
  },
  addon_settings_forbidden: {
    status: 403,
    message:
      'You don’t have permission to change this add-on’s settings. An owner of this business can give it to you in Settings → Permissions.',
  },
  addon_bad_permission: { status: 403, message: 'That isn’t a permission of this add-on.' },
  addon_override_forbidden: {
    status: 403,
    message: 'Only HandsFreeOS staff who manage add-ons can do that.',
  },
  addon_meter_not_its_own: { status: 400, message: 'A meter belongs to its own add-on.' },
  // Admin → Add-on prices (20261027040200).
  addon_offer_forbidden: {
    status: 403,
    message:
      'Only HandsFreeOS staff who manage add-ons can change what an add-on costs or whether it’s on sale. Ask a staff admin to give you that in Admin → Support people.',
  },
  addon_period_unknown: {
    status: 400,
    message: 'Pick monthly or yearly.',
  },
  // Add-on prices (20261027028500).
  addon_billing_not_yours: {
    status: 403,
    message:
      'Only someone who manages money in this business can add or keep a paid add-on. Ask an owner to give you that in Settings → Permissions, or to do it for you.',
  },
  addon_needs_card: {
    status: 409,
    message:
      'Add a card in Settings → Billing & Usage first. Your default card pays for add-ons, and nothing is charged during a free trial.',
  },
  addon_billing_not_paying: {
    status: 409,
    message:
      'Nothing is being paid for that add-on now, so there’s no paid time to run out. Turn it off now instead.',
  },
  addon_billing_owing: {
    status: 409,
    message:
      'Its last payment didn’t go through, so there’s no paid month left to run out. Turn it off now, or add a card in Settings → Billing & Usage to keep it.',
  },
  addon_billing_not_stopping: {
    status: 409,
    message:
      'That add-on isn’t set to turn off, so there’s nothing to keep. Refresh Add-ons to see where it stands.',
  },
  addon_billing_is_ours: {
    status: 403,
    message: 'Only HandsFreeOS turns off an add-on that isn’t paid for.',
  },
  addon_grant_past: {
    status: 400,
    message:
      'A free add-on’s end date has to be after today. Pick a later date, or leave it empty to give it until you take it back.',
  },
  managed_by_addon: {
    status: 403,
    message: 'An add-on looks after this, so it can’t be changed by hand.',
  },
  managed_record_forbidden: {
    status: 403,
    message:
      'You don’t have permission to change these records. An owner of this business can give it to you in Settings → Permissions.',
  },
  record_purged: {
    status: 409,
    message: 'This record’s add-on data was deleted, so it can’t be changed.',
  },
  // 0109: voting on what's next.
  addon_pick_is_ours: {
    status: 403,
    message: 'Only the HandsFreeOS team chooses what comes next.',
  },
  addon_week_unknown: { status: 404, message: 'There is no such week.' },
  addon_week_decided: { status: 409, message: 'That week already has its pick.' },
  addon_not_tied: { status: 409, message: 'Choose one of the add-ons that tied.' },
  addon_already_picked: { status: 409, message: 'That add-on is already coming soon.' },
  // Real Estate round six: records on hold.
  record_on_hold: {
    status: 409,
    message:
      'This record is under a legal hold, so its files and history can’t be changed or deleted. You can still add new ones. An owner or admin lifts the hold from the record’s page.',
  },
  record_hold_fixed: {
    status: 409,
    message:
      'A legal hold can only be lifted, with a reason. Place a new one if something else needs holding.',
  },
  addon_data_held: {
    status: 409,
    message:
      'This add-on keeps records your business holds, so its data can’t be deleted yet. Add-ons, at the bottom of the side menu, says how long, and an owner or admin can lift a legal hold from the record’s page.',
  },
  workspace_data_held: {
    status: 409,
    message:
      'A record in this business is under a legal hold, so the business can’t be deleted. An owner or admin lifts the hold from the record’s page first.',
  },
  // Real Estate step 3: a signed file is kept.
  file_locked: {
    status: 409,
    message:
      'This file is signed and kept, so it can’t be deleted or changed. Add the newer version as another file instead.',
  },
  file_not_ready: {
    status: 409,
    message:
      'This file hasn’t finished uploading, so it can’t be locked yet. Try again in a minute.',
  },
  file_hash_is_ours: { status: 403, message: 'Only HandsFreeOS records a file’s fingerprint.' },
  file_lock_is_later: {
    status: 400,
    message: 'A file is locked after it’s added. Add it first, then lock it.',
  },
  // Real Estate step 4: records kept to the people on them, and support let in.
  private_kind_is_addons: {
    status: 403,
    message: 'Only an add-on’s kinds of records are kept to the people on them.',
  },
  private_kind_fixed: {
    status: 409,
    message: 'Whether a kind of record is kept to the people on it never changes.',
  },
  record_team_not_yours: {
    status: 403,
    message:
      'Only its main person, or an owner or admin, changes who’s on it. Ask them to add or remove people.',
  },
  record_team_outsider: {
    status: 400,
    message:
      'Only someone who works in this business can be on it. Invite them first in Settings → Team.',
  },
  task_assignee_not_on_record: {
    status: 409,
    message:
      'That person isn’t on this record, so they can’t be given its task. Put them on it first.',
  },
  appointment_staff_not_on_record: {
    status: 409,
    message:
      'That person isn’t on this record, so they can’t work its appointment. Put them on the record first, or pick someone who is.',
  },
  support_access_needs_look: {
    status: 403,
    message: 'Open this business from its page in /admin first, then ask from there.',
  },
  addon_alert_not_yours: {
    status: 404,
    message:
      'That alert isn’t there any more, or it isn’t one you can see. Refresh Home to see what’s left.',
  },
  addon_alert_no_ack: {
    status: 409,
    message:
      'That alert doesn’t need acknowledging, or it’s already dealt with. Refresh Home to see where it stands.',
  },
  support_access_not_yours: {
    status: 403,
    message:
      'Only an owner or admin, or the main person on a private record, lets HandsFreeOS support in. Ask one of them.',
  },
  support_access_not_waiting: {
    status: 409,
    message: 'That request was already answered. Refresh to see where it stands.',
  },
  // Real Estate steps 6 and 8: what its own tables hold every writer to.
  realestate_not_a_deal: {
    status: 400,
    message: 'That record isn’t a deal. Pick one of the business’s deals.',
  },
  realestate_role_not_on_deal: {
    status: 409,
    message: 'Only someone on the deal has a part in it. Put them on the deal first.',
  },
  realestate_duty_person_not_on_deal: {
    status: 409,
    message: 'Only someone on the deal can answer for its duties. Put them on the deal first.',
  },
  realestate_document_not_on_deal: {
    status: 400,
    message: 'A deal’s document is one of that deal’s own files. Add the file to the deal first.',
  },
  realestate_term_fixed: {
    status: 409,
    message:
      'What was entered stays as it was. Enter a correction instead, and it replaces the old value.',
  },
  // 20261021000100: an add-on's connections.
  addon_connection_not_found: {
    status: 404,
    message:
      'That connection isn’t here anymore, or you can’t manage it. Refresh the page to see what’s connected.',
  },
  addon_connection_platform_is_ours: {
    status: 403,
    message:
      'HandsFreeOS’s own account is turned on and off by HandsFreeOS. Connect your own account instead, and it’s used in its place.',
  },
  realestate_term_settled: {
    status: 409,
    message:
      'That entry was already confirmed, replaced or set aside. Refresh to see the dates as they are now.',
  },
  // 20261027000400: the Deleted bin.
  delete_forbidden: {
    status: 403,
    message: missingPermissionMessage('records.delete', 'member'),
  },
  bin_record_gone: {
    status: 404,
    message:
      'That isn’t here any more. Someone may have deleted it already. Refresh to see what’s left.',
  },
  bin_item_gone: {
    status: 404,
    message: 'That isn’t in the Deleted bin any more. Refresh to see what’s left.',
  },
  bin_kind: {
    status: 400,
    message:
      'Only customers, conversations, bookings, leads, companies and records can be deleted for good.',
  },
  bin_not_emptying: {
    status: 409,
    message: 'That isn’t being emptied from the Deleted bin. Refresh to see where it stands.',
  },
  // 20261027012000: funnels.
  funnels_full: {
    status: 409,
    message:
      'This business has 20 funnels, the most it keeps. Archive one it no longer uses under AI teammate → Funnels, then make this one.',
  },
  // 20261027027400: practice businesses (Admin → Try onboarding).
  practice_forbidden: {
    status: 403,
    message:
      'Only HandsFreeOS admins can practise onboarding. Ask a support admin to give you the Support admin role in Admin → Support people.',
  },
  practice_too_many: {
    status: 409,
    message:
      'You have 5 practice businesses going, the most at once. End one in Admin → Try onboarding, then start this one.',
  },
  practice_only: {
    status: 409,
    message:
      'That only works in a practice business. Real businesses pay and end through Settings → Billing & Usage.',
  },
  practice_mark_is_ours: {
    status: 403,
    message:
      'Only Admin → Try onboarding makes a practice business, and nothing changes one after.',
  },
  practice_hours: {
    status: 400,
    message: 'A practice business lasts between 1 hour and 7 days. Pick a time in that range.',
  },
};

/**
 * Refusals the database words itself, because the words name what it found: the customer, the signed file, the
 * booking's date (the Deleted bin, 20261027000400 and 20261027000800). Its message is passed on with the rule, and
 * with an add-on's name where it names one by its id.
 */
const WORDED_IN_DATABASE: Record<string, number> = {
  bin_person_merged: 409,
  bin_plan_running: 409,
  bin_signed_file: 409,
  bin_record_kept: 409,
  bin_still_sending: 409,
  bin_call_live: 409,
  bin_upcoming_booking: 409,
  bin_item_emptying: 409,
  bin_record_addon: 409,
  bin_record_private: 409,
  bin_addon_uses: 409,
  // 20261027015200: a document still out for signing on them.
  bin_document_out: 409,
  bin_restore_parent: 409,
  person_in_bin: 409,
  // A fourth new business in a day, with when another can be added (20261027033100).
  too_many_new_businesses: 429,
};

/** True when a statement hit a unique index (the named one, if given), so a handler can raise its own rule. */
export function isUniqueViolation(e: unknown, constraint?: string): boolean {
  const pg = unwrap(e);
  return pg.code === '23505' && (!constraint || pg.constraint_name === constraint);
}

/** Maps a database error to the HfosError a client should see; unknown errors pass through untouched. */
export function translateDbError(e: unknown): unknown {
  if (e instanceof HfosError) return e;
  const pg = unwrap(e);
  if (!pg.code) return e;
  const worded = pg.detail ? WORDED_IN_DATABASE[pg.detail] : undefined;
  if (worded && pg.message)
    return new HfosError(
      'rule_violation',
      worded,
      withAddonNames(pg.message),
      undefined,
      pg.detail,
    );
  const rule = pg.detail && RULES[pg.detail] ? pg.detail : undefined;
  if (rule) {
    const r = RULES[rule]!;
    // Rule violations keep their own code so clients can branch on `rule`; only sign-in and existence differ.
    return new HfosError(
      r.status === 401 ? 'unauthenticated' : r.status === 404 ? 'not_found' : 'rule_violation',
      r.status,
      r.message,
      undefined,
      rule,
    );
  }
  switch (pg.code) {
    case '42501':
      return HfosError.forbidden();
    case '23505':
      return HfosError.conflict(
        'That already exists. Give it a different name or details, or use the one that’s already there.',
        pg.constraint_name,
      );
    case '23P01':
      // An exclusion constraint; the only one (appointment_staff_no_overlap) means that person was just
      // booked at that time by someone else.
      return HfosError.conflict('That time was just taken. Pick another time.', 'slot_taken');
    case '23514':
      return HfosError.validation(
        undefined,
        pg.message ?? 'That change isn’t allowed. Check what you entered and try again.',
      );
    case '28000':
      return HfosError.unauthenticated();
    default:
      return e;
  }
}
