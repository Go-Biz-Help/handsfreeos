/**
 * What the Assistant can do of what the screens do, in one place (the owner, 2026-10-26 and 2026-10-27: everything a
 * person can do, the Assistant can do): the screens' commands it runs as they are, what it never does and why, what
 * it can't do yet, page by page in menu order, and which tool changes each setting. Browser-safe: the worker makes
 * tools from SCREEN_ACTIONS (screen-actions.ts), and packages/core/test/assistant-coverage.test.ts checks every
 * command a screen runs and every setting row against these lists. docs/operations.md, "Keeping the Assistant able to
 * do everything", says how to add to them.
 */
import { AUTOMATIONS, type AutomationDef } from '../automations/catalog';
import type { Permission } from '../permissions';
import { RECORD_KIND_STARTERS, RELATIONSHIP_STARTERS } from '../relationships/starters';

/** Every Automations row, with what each may say about itself (always on). */
const AUTOMATION_ROWS: readonly AutomationDef[] = AUTOMATIONS;

/** One screen command the Assistant runs as it is. */
export interface ScreenAction {
  /**
   * Said on its card, under what it does: what it costs, or what can't be taken back. Every risk-4 command has one.
   */
  readonly warning?: string;
  /**
   * Who it's offered to, when that isn't the command's own permission: one the kernel lets anyone run and that checks
   * who may inside (notifications, say), or one of the agency's, whose organization permission the
   * kernel checks (offered on workspace.update, which every agency owner and admin holds in each of its businesses).
   */
  readonly offeredTo?: Permission;
  /** Said to the model after the command's own description: how to call it the way its screen does. */
  readonly about?: string;
  /**
   * Parts of its input the worker fills, never the model (the address the business's pages are on, a staff credit's
   * reference): left out of the tool's input, so whatever the model says there is dropped.
   */
  readonly filled?: readonly string[];
  /**
   * A change either door takes (a migration's): the model may ask it of the whole agency (`wholeAgency`), as the
   * agency's own page does. The executor then leaves the business's id off, so the kernel checks the agency's own
   * permission; only the agency's owners and admins are let through.
   */
  readonly agencyDoor?: true;
  /**
   * An agency's change that names one of its client businesses (the one to remind, the one to save a setup from): the
   * model may name it (`businessId`, from get_agency_area), said in these words; left out, it is the business asked
   * in. The executor checks it is one of the agency's before putting it on, and the card names it.
   */
  readonly forBusiness?: string;
  /**
   * Choices of one part of its input the Assistant is never offered, and why (removing a left person's address with
   * its mail, for good): left out of the tool's input, so the model can't pick them, and refused by the executor if
   * asked anyway.
   */
  readonly notOffered?: {
    readonly field: string;
    readonly values: readonly string[];
    readonly why: string;
  };
}

/**
 * The setup wizards' saves take the whole answers document, as their screens send it. The worker puts the model's
 * answers over the ones saved so far, so a screen's own are all it gives.
 */
const SETUP_ANSWERS_ABOUT =
  'Pass only the answers this screen changes, under answers (the AI teammate’s under answers.ai): every other answer stays as it was saved, and the card shows what will change.';
/** Quick setup's answers are the AI teammate's own, so none sit under `ai`. */
const AI_SETUP_ANSWERS_ABOUT =
  'Pass only the answers this screen changes, under answers: every other answer stays as it was saved, and the card shows what will change.';

/** The screens' commands the Assistant runs through tools made from the command, by name. */
export const SCREEN_ACTIONS: Readonly<Record<string, ScreenAction>> = {
  // ---- Home ----
  'addon.dismiss_suggestion': {},
  'addon.mark_news_seen': {},
  'addon_alert.acknowledge': {},
  // Ideas from add-ons' AIs (the add-on teamwork plan, round 2): Home's card and each add-on's AI ideas page.
  'addon_idea.yes': {
    about:
      'ideaId from read_addon_idea_list. Runs what the idea’s yesWhat says, as the person, then marks it done; an idea with no yesWhat is only marked Got it. Say what it will do before asking.',
  },
  'addon_idea.not_now': { about: 'ideaId from read_addon_idea_list.' },
  'attention.cancel_auto': {},
  'attention.mark_done': {},
  'attention.restore': {},
  'lead.catch_up': {},
  'referral.create_lead': {},
  'onboarding.as_you_go': {},
  'onboarding.finish': {},
  'onboarding.send_link': {},
  'onboarding.set_view': {},
  'onboarding.skip': {},
  'notification.read': { offeredTo: 'assistant.use' },
  // ---- Inbox and a conversation ----
  'conversation.close_all': {},
  'conversation.move': {},
  // The Inbox's own folders, like Gmail's (2026-12-02): folderIds from read_inbox_summary's folders.
  'conversation.move_to_folder': {
    about:
      'folderId from read_inbox_summary’s folders, or null to move it back to the Inbox and out of its folder. Moved into a folder, it leaves the Inbox until the customer writes again; then it’s back in the Inbox and still in its folder. A customer with more than one conversation (lanes) is one row on the screen: move each one the person means.',
  },
  'mail_folder.create': {},
  'mail_folder.rename': { about: 'folderId from read_inbox_summary’s folders.' },
  'mail_folder.delete': {
    about:
      'folderId from read_inbox_summary’s folders. Its conversations go back to the Inbox; nothing in them is deleted.',
  },
  'conversation.open': {},
  'conversation.share': {},
  // "No thanks" on the draft the AI teammate left on someone's own mail (2026-11-22). Nothing was sent.
  'conversation.ai_draft_dismiss': {
    about:
      'Only on the asker’s own mail, when their address lets the AI teammate read it. The draft goes; a new one comes with the next mail.',
  },
  'video_link.create': {},
  'ai_teammate.answer_feedback': {},
  'ai_teammate.give_feedback': {},
  'ai_teammate.retry': {},
  // ---- Contacts and a customer's page ----
  'record.add_tag': {},
  'record.remove_tag': {},
  'custom_record.assign': {},
  'custom_record.unassign': {},
  'maintenance.set_schedule': {},
  'portal_access.give': {
    about:
      'A partner’s page in the portal is sent the same way, by their personId: the partner’s page under Settings → Partners calls it Send their page, or Send it again.',
  },
  'portal_access.revoke': {},
  'record_hold.place': {},
  'record_hold.lift': {
    warning: 'Once it’s lifted, the record’s files and history can be changed and deleted again.',
  },
  'funnel.add_person': {},
  'funnel.decide_suggestion': {},
  'funnel.pause_person': {},
  'funnel.remove_person': {},
  // In your hands (messaging/hands.ts): Take over on a customer's page, and Give back to the AI there and on
  // Contacts → In your hands.
  'person.take_over': {
    about:
      'As Take over on a customer’s page: the AI stops messaging them anywhere until someone gives them back. Messaging or calling them yourself does the same on its own.',
  },
  'person.hand_back': {
    about:
      'As Give back to the AI on a customer’s page or Contacts → In your hands: pass personIds from read_person_in_hands, or all (with mine for only the person’s own) for Give all back.',
  },
  // ---- Calendar and an appointment ----
  'appointment.make_meeting_link': {},
  // Still there, on the "How did it go?" push after a visit: nothing about the visit changes.
  'appointment.still_going': {
    about:
      'As Still there on the “How did it go?” notification does: for a visit of theirs that is running over, so the notification asks again in an hour. The appointmentId comes from todays_schedule or list_appointments. Done or Didn’t happen is marking the visit itself.',
  },
  'attendee.set_attendance': {},
  'call_suggestion.decide': {},
  'job.add_visit': {},
  'session.publish': {},
  'webinar.schedule': {},
  'video_call.admit': {},
  'video_call.end': {},
  'video_call.mute': {},
  'video_call.poll_close': {},
  'video_call.poll_open': {},
  'video_call.poll_skip': {},
  'video_call.remove': {},
  'video_call.set_ai': {},
  'video_call.set_attendee_video': {},
  'video_call.set_poll': {},
  'video_call.set_poll_ai': {},
  'video_call.slide': {},
  'video_call.stage': {},
  'video_call.turn_away': {},
  // ---- Money and plans ----
  'subscription.set_connection': {},
  // How they pay on a plan's page (the owner, 29 Nov 2026): a card each cycle, or an invoice sent each cycle.
  'subscription.set_collection': {
    about:
      'As Switch how they pay on a plan’s page (subscriptionId from list_plans). collection invoice: the card stops being charged and an invoice goes out on each bill date from its next one, or firstBillOn. collection card: it waits for them to put a card on it (ask_for_card on manage_customer_plan sends the link). Not while it is paused. On an invoiced plan, firstBillOn alone moves its next invoice.',
  },
  // Repeat bills a move brought in (the owner, 29 Nov 2026; recurring billing plan, part 3): Switch over on the
  // move's results, and the plan's page.
  'subscription.switch_over': {
    about:
      'As Switch over on a move’s Repeat bills list, for a plan a move brought in that isn’t started here (list_plans says "brought from"). collection card: it waits for their card, and ask_for_card on manage_customer_plan sends the link. collection invoice: an invoice goes out on each bill date from its next date there, or firstBillOn. Its schedule in the old system is then stopped from here where the sign-in allows; otherwise list_plans says where to stop it by hand.',
  },
  'subscription.mark_old_bill_stopped': {
    about:
      'As Done, it’s stopped there on a switched-over plan: only once the person says they stopped it in the old system themselves.',
  },
  // Orders (product sellers, 20261027034500): Money → Orders and an order's page.
  'order.create': {
    about:
      'Find the customer first, for personId. Each line is its name with any choice ("T-shirt (Adult 2XL)"), quantity and unitPriceCents; a line from the price list also passes its productId and the choiceIds it was ordered in.',
  },
  'order.update': {
    about:
      'Read the order with order.get first. lines replaces every line: pass each one to keep as it reads there, with the change.',
  },
  'order.set_status': {},
  'order.make_invoice': {},
  // ---- Workflows ----
  'workflow.create': {},
  'workflow.publish': {},
  'workflow.restore_version': {},
  'workflow.test': {},
  'workflow_proposal.apply': {},
  // ---- Documents to sign (20261027015200): sending waits for a Confirm card, like every change ----
  // Changing what's on a template is change_document_template, a piece at a time, and Place fields for me is
  // place_template_fields: both save it, so the whole definition is never the model's to copy back. New template is
  // make_document_template, which also uploads a PDF sent with the question (document_template.begin_upload,
  // file.confirm and document_template.set_source, for that PDF only: other uploads stay the person's own).
  'document_template.rename': {},
  'document_template.archive': {},
  'document_template.restore': {},
  'document_template.duplicate': {},
  'document.send': {
    about:
      'Read read_document_prefill first, for who each role suggests and what stops it going out; pass each signer by roleKey. Values are only the fields you fill in or change. edits replaces the template’s word changes for this customer whole: pass every one to keep as read_document_prefill lists it, plus theirs, each new one with an id of its own (like e_theirs1) and its line’s box from get_document_pages. To send again one that was voided, declined or ran out of time, as Send it again does, read read_document_prefill with its fromDocumentId, then pass that id as replacesDocumentId.',
  },
  'document.remind': {},
  'document.void': {},
  // ---- Forms and reviews ----
  'form.set_delivery': {},
  'form.use_design_everywhere': {},
  'review_connection.disconnect': {},
  'review_connection.sync_now': {},
  // Reviews → Ask for reviews, and Ask for a review in a customer's ⋯ menu (the reviews plan, part 2).
  'review_ask.save_settings': {
    about:
      'Read read_review_ask_get first and pass all four settings as it gives them, with only what was asked changed. on turns asking on or off. moments are what to ask after: appointment_completed (a job or appointment marked done), invoice_paid, order_done and lead_won (a deal won); at least one. delayMinutes is how long after, 15 to 10080 (the screen offers 60, 120, 240, 1440 and 4320). reminder is one reminder 3 days later to someone who hasn’t opened their link.',
  },
  'review_ask.send': {
    about:
      'Asks one customer for a review now, as Ask for a review on their page does: a text, or an email when they can’t get texts, with their own link to the business’s review page. Refused while one is waiting for them, or when one went in the last 3 days.',
  },
  // Hide from my website on a review on the business's own page (the reviews plan, part 4).
  'review.hide': {
    about:
      'Only a review written on the business’s own review page (from read_review_list, provider own); Google’s and Facebook’s stay there. reason is spam, rude, not_about_us, private_info or not_a_customer. Never to hide an honest bad review: that breaks the FTC’s rules, so say so instead. A rude one, or one with private details, still counts in the average.',
  },
  'review.show': {},
  // Answer drafts on Reviews (the reviews plan's extras): the AI drafts an answer to each new public review.
  'review.dismiss_draft': {
    about:
      'Throws away the answer drafted for a review (list_reviews’s draftedAnswer); nothing was posted. To post it, or a better one, use answer_review with the words instead.',
  },
  'review.set_answer_drafts': {
    about:
      'on true or false: whether each new Google review and each review left on the business’s own page gets an answer drafted in the business’s voice, waiting on Reviews for the person to post. Drafts already waiting stay. It costs a little AI use per review.',
  },
  // Reviews → On your website: layouts of reviews for the business's own site (the reviews plan, part 4).
  'review_widget.create': {
    about:
      'Makes a layout that starts with every public review, newest first, in the business’s look, with a Leave a review button. layout is grid, carousel, list, spotlight or badge (in one spot on a page), or floating (a badge in a corner of every page that opens the reviews) or popup (recent reviews popping up in a corner, one at a time). Nothing shows on a website until its code is pasted there and the site is listed (review_widget.update’s embedOrigins).',
  },
  'review_widget.update': {
    about:
      'Read read_review_widget_get first. Pass only the settings to change. sources are google, facebook and own (at least one). minStars 1 to 5 shows only reviews with at least that many stars (a Facebook recommendation passes); the average and count shown always stay every review’s. maxCount 1 to 50. pinned are review ids to show first, in order. keywords (up to 10, each under 40 letters) shows only reviews that mention one of them as a whole word, any case, like a team member’s first name or “fast”; [] for any; the average and count stay every review’s. corner is left or right, for floating and popup. Switching between floating or popup and the others needs the new code pasted on the site: say so. design is a form’s design (scheme, colors, font, textSize, corners, spacing, button), null for the business’s look; pass the whole design. embedOrigins are the sites allowed to show it, like acme.com. Live on the website at once.',
  },
  'review_widget.archive': {},
  // ---- Ideas ----
  'idea.edit': {
    offeredTo: 'assistant.use',
    about:
      'Read the idea with find_ideas first and pass all three as it gives them (title, its details as body, areaId), with only what was asked changed: details left out are cleared.',
  },
  'idea.set_comment_hidden': { offeredTo: 'assistant.use' },
  // ---- Agency area: the organization's own permission, checked by the kernel; offered as the agency's own tools are ----
  'ai_setup_template.delete': { offeredTo: 'workspace.update' },
  'ai_setup_template.rename': { offeredTo: 'workspace.update' },
  'ai_setup_template.save': {
    offeredTo: 'workspace.update',
    forBusiness:
      'The business whose setup answers are saved, as Save from a business picks it (from get_agency_area); left out, this one',
  },
  'knowledge_pack.create': { offeredTo: 'workspace.update' },
  'knowledge_pack.update': {
    offeredTo: 'workspace.update',
    about:
      'items replaces the pack’s whole list: read the pack with get_agency_area (its packId) first, and pass every item it has with only what was asked changed, added or taken out. archived true archives the pack, and false restores it.',
  },
  'onboarding.remind': {
    offeredTo: 'workspace.update',
    forBusiness:
      'The client business whose own owners get the reminder (from get_agency_area or read_onboarding_clients); left out, this one',
  },
  'organization.add_owner': {
    offeredTo: 'workspace.update',
    warning:
      'They become an owner of the whole agency and every business in it, and only they can step down.',
  },
  'workflow_template.create': { offeredTo: 'workspace.update' },
  'workflow_template.create_from_workflow': { offeredTo: 'workspace.update' },
  'workflow_template.publish': { offeredTo: 'workspace.update' },
  'workflow_template.rename': { offeredTo: 'workspace.update' },
  // Putting yourself on this business, from its Team page, as one of the agency's owners and admins who reach it.
  'workspace.join': { offeredTo: 'workspace.update' },
  // ---- Settings → Account and My calendar ----
  'calendar_connection.disconnect': {},
  'calendar_connection.sync_now': {},
  'meeting_connection.check_settings': {},
  'meeting_connection.disconnect': {},
  // Where your day starts, for drive times between visits (decision 179 in docs/outreach.md).
  'day_start.set': {},
  // The guided My calendar setup's Check it over (24 Nov 2026, the owner's picks M1 a to M4 a). Signing in to Google,
  // Outlook or Zoom afterwards is the person's own.
  'my_calendar_setup.save': {
    about:
      'answers is the whole setup, always the person’s own calendar, as read_guided_setup_get_draft with setup my_calendar gives it while they are part way through (or read_my_calendar_setup_get to start from what is set now): calendar (google, microsoft or none: which calendar they keep their days in; it is never connected here), hours (business: the business’s open hours, weekdays: 9 to 5, or own) with ownHours ({day 0 to 6, start, end} rows), lunch with lunchStart and lunchEnd (a break on every working day, for business or weekdays), timezone (null follows the business’s), timeOff to add (key, allDay, startDate and endDate, or start and end on one day, note), removeTimeOff (ids of saved time off), dayStart (business or own) with address (only asked when read_my_calendar_setup_get says drive), and zoom (offer Connect Zoom next). connect says which calendar the person signs in to next. A refusal names the answer that is wrong.',
    warning:
      'This sets your hours and time off now, so customers can only book inside them. It never connects Google, Outlook or Zoom: only you can sign in, from Settings → My calendar.',
  },
  'live_meeting_account.disconnect': { offeredTo: 'assistant.use' },
  // What the person asks the Assistant to do on its own (25 Nov 2026): a question on a schedule, or an alert, made by
  // schedule_question and set_alert. Theirs alone, listed on Settings → Account under Notifications (and the phone's
  // Notifications), where each pauses or goes.
  'assistant_routine.update': {
    about:
      'routineId from read_assistant_routine_list. paused true pauses it, false turns it on again; or change its question, cadence or email (a question), or its watch or once (an alert).',
  },
  // Anyone may delete their own, even after losing the Assistant; it's offered to those who have it.
  'assistant_routine.delete': {
    offeredTo: 'assistant.use',
    about: 'routineId from read_assistant_routine_list. Gone for good; pausing keeps it.',
  },
  // What the business spent (25 Nov 2026): add_expense files one on a card, with its receipt, and put_expense_receipt
  // puts one on an expense that has none (never in place of one, which erases it for good); this changes one.
  'expense.update': {
    about:
      'expenseId from read_expense_list. Only what changes: spentOn, amountCents (the whole amount paid, in cents), taxCents, vendor, category, paidWith or note.',
  },
  // ---- Settings → Workspace, Add-ons and Safety ----
  'look.find': {},
  'look.set': {
    about:
      'The brand kit. Give only what changes: color (#rrggbb, the main colour), moreColors (its colours beside the main one, up to 6: the whole list, [] for none), font (a Google font’s name, or null for HandsFreeOS’s own), headingFont (the font headings are in, or null for the same as font), corners (square, slight or round, or null for slight), removeMoreLogo or mainLogo (one of its more logos, by its path in settings.look.moreLogos: taken off, or made the main logo; adding a logo is the person’s own, from their computer), socials (every social link, as typed, like facebook.com/acme: the whole list, [] for none), license (the license number customers’ invoices, estimates and other pages show at the bottom, as typed, like "Lic. #123456"; null to take it off), email (how emails look, Settings → Email: band true for a strip of the colour across the top, logo left or center, footer true for the address, phone, website and social links at the bottom; null for the look they had before). To match their website, read it with read_website_brand_kit first and pass what it found, with matchedSite.',
  },
  // Your pictures (Settings → Workspace): renaming one, saying what it shows, taking it out of the library.
  'picture.update': {
    offeredTo: 'forms.manage',
    about:
      'pictureId from read_picture_list. name renames it; words says what it shows, read out to people who can’t see it.',
  },
  'picture.remove': {
    offeredTo: 'forms.manage',
    about:
      'pictureId from read_picture_list. Takes it out of the library; pages and emails already showing it keep it.',
  },
  'onboarding.set_enabled': {},
  'addon.save_my_settings': {},
  // Each add-on's AI ideas switch, in its settings (the add-on teamwork plan, round 2).
  'addon.set_ideas': {},
  'addon.vote': {},
  'addon.unvote': {},
  // Paid add-ons (20261027028500): turned off at the end of what's paid, or kept after all.
  'addon_billing.stop': {},
  'addon_billing.keep': {
    warning: 'This charges the default card for it each month until it’s turned off.',
  },
  // As its Disconnect and Switch back confirms say it: the key or sign-in can't be read back once it's wiped.
  'addon_connection.disconnect': {
    warning:
      'Its key or sign-in is wiped now, so using it again takes signing in or pasting the key again on the add-on’s Connections. What it already brought in stays.',
  },
  // Checking in, adding time and checking out are my_check_in's; asking for help is ask_for_help's (tools-safety.ts).
  // Sharing where the phone is (safety.where) stays the phone's: only the phone in their hand knows where it is
  // (NEVER_FOR_THE_ASSISTANT).
  'safety.resolve': {},
  'support_access.decline': {},
  'support_access.end': {},
  'support_access.grant': {
    warning:
      'HandsFreeOS support can then see the private records you see, read-only, for 24 hours.',
  },
  // ---- Settings → Billing & Usage ----
  'wallet.set_ai_limit': {},
  'wallet.set_ai_ideas_cap': {},
  'wallet.top_up': { warning: 'This charges the card on file now.' },
  'wallet.forget_card': { warning: 'Automatic top-up goes off with it.' },
  // ---- Settings → Texting & calls ----
  'telephony.enable': {},
  'telephony.disable': {
    warning:
      'This closes the business’s phone account for good. Turning it on again makes a new one.',
  },
  'phone_number.set_recording_notice': {},
  'call_rings.set': {
    about:
      'Only ever for the person asking, never someone else: each person picks where calls ring for them. The one exception is the founder working in a customer’s business as its owner: it changes that business owner’s picks, as their Where calls ring for you box does (get_settings my_account says whose). The cell must be confirmed first (My cell phone); if it isn’t, say so rather than trying.',
  },
  // The guided phone setup's last screen, and each Change on the number's card (22 Nov 2026).
  'phone_setup.save': {
    about:
      'Pass buy (e164 and numberType, a number the person picked from the numbers free now) for a business with no number yet, or phoneNumberId for one it has, never both. Then only the parts that change: ring (forwarding: every cell or desk phone that rings with HandsFreeOS, up to 3, each with e164, label and enabled; forwardedCallerId: customer or business, what those phones show), missed (ringSeconds 10 to 25; then: teammate, voicemail or nothing; teammateMode when then is teammate: no_answer, after_hours or always; voicemailGreeting when then is voicemail, null for the usual one), texting (on, or not_now for calls only) and quietHours (enabled, start, end). ring replaces the whole list of phones, so pass the ones that stay too.',
    warning:
      'With a number to buy, this buys it now and it is billed every month. What rings and what callers get change from the next call.',
  },
  'registration.request_review': {
    warning:
      'This opens a ticket asking HandsFreeOS to check the texting registration by hand, with what isn’t green. Nothing goes to the carriers until HandsFreeOS approves it.',
  },
  // A brand turned down over a new EIN (30 Nov 2026): Twilio's hand check of the IRS letter.
  'registration.appeal.request': {
    about:
      'Only when the carriers turned the texting brand down over its legal name or EIN, and the name and EIN sent match the IRS letter (read_registration_letter_get): then the EIN is too new for their records. When they don’t match, it’s a typo: fill_in_carrier_registration with the letter’s name and EIN and send it again from Before it goes, for free. letterId is the letter to send; left out, the latest added. Or the business can wait until its EIN is 90 days old and send it again for free.',
    warning:
      'This asks Twilio to check the IRS letter by hand. It’s a $10 texting fee, paid before HandsFreeOS sends it (already paid when a new EIN’s registration included it: read_registration_appeal_get says prepaid), and Twilio keeps it even if it says no. It takes 5 to 7 business days.',
  },
  // "Email your web person" (2026-11-12): the website's changes for texting approval, each in its own text file.
  'registration.email_web_person': {
    about:
      'to is the web person’s email, name their name if known. fixes is any of form (add the sign-up form), policy (the privacy policy and terms’ part about texts) and chat (the website chat’s code). formId is one of the business’s published forms from list_forms, or null for a form of their own (they get the box and its words); left out, the newest published form. A refusal saying the form or chat isn’t allowed on the website is fixed by adding the website to its sites first.',
    warning:
      'This emails the person named, from HandsFreeOS support in the business’s name, with each change in its own text file. You get a copy, and replies go to you and to a HandsFreeOS support ticket.',
  },
  // The contact form texting approval puts on the business's website (2026-11-22): made with the business, and again
  // here when it isn't there.
  'registration.ensure_contact_form': {
    about:
      'Run it when the business picks its contact form as how customers agree to texts, or asks for a contact form with the box to agree to texts. It gives back the form to put on their website: its link is /f/<siteSlug>/<slug>, and get_form has its code. website is the business’s website, so the form may show on it; left out, the one in Settings → Workspace is used.',
  },
  'number_import.start': {},
  'number_import.check_now': {},
  'number_import.cancel': {},
  'number_port.start': {},
  'number_port.save': {},
  'number_port.submit': {
    warning:
      'This sends the port to the carrier. A full port moves calls too, and takes two to four weeks.',
  },
  'number_port.cancel': {
    warning: 'The carrier may already have moved the number, and then it’s too late.',
  },
  'rcs_request.cancel': {},
  'rcs_sender.connect': {},
  // ---- Settings → Email ----
  'mailbox.disconnect': {},
  // Each person's own email signature (29 Nov 2026): Settings → Email, and the Account page for those who can't open
  // it. Theirs alone, so the Assistant sets only the asker's.
  'email_signature.save': {
    about:
      'Only the asker’s own signature, which goes on emails they write from their own address or their own mailbox (a team address has its own: do_email_team_signature_save). text is the plain text one, html the HTML one (as pasted from a signature maker; it’s cleaned of anything email can’t carry safely), both empty takes it off; give both as they should end up, so read_email_signature_get first to keep the one not being changed. auto true puts it on every email they write; left out keeps what it was.',
  },
  // A team address's own signature, or a shared mailbox's (29 Nov 2026): on the address in Settings → Email.
  'email_team_signature.save': {
    about:
      'The signature on a team address (read_email_setup_get’s state.addresses with reader team: emailAddressId is its id) or a shared mailbox (state.mailboxes with shared true: mailboxConnectionId is its id); exactly one of the two. It goes on every email anyone writes from it, in place of their own. text is the plain text one, html the HTML one (cleaned of anything email can’t carry safely); both empty takes it off. Give both as they should end up: the address’s signature there shows what it has now.',
  },
  // The guided email setup (22 Nov 2026): Settings → Email's Set it up, and Home's card. Its first question looks the
  // website name up, and its last screen carries the answers out.
  'email_setup.look_up': {
    about:
      'domain is the website name the person gave. It only looks up where that name’s mail goes today and where its records are looked after, and adds nothing. A moment later read_email_setup_get’s state.lookup has the answer.',
  },
  'email_setup.apply': {
    about:
      'Pass email whole: read_email_setup_get’s guided, with what changes. with is domain or free; domain is the website name, or freeLocal the name before @ on the free address; name is the name customers see; addresses are the new ones (local, the name before @; reader, me for only the person asking or team; aiReads, true to let the AI teammate read the person’s own); sender is the local of the address customers hear from, which the team must read; receive is true for mail to the website name to arrive in HandsFreeOS, false to keep it where it goes today; teamSignature (optional) is the signature for the team’s addresses (the ones it sets up, and the free one), text and html; signature (optional) is the asker’s own, for their own addresses; each saved with the rest (skipped true or null leaves it as it is). It only adds: an address already set up is changed with manage_email_settings.',
    warning:
      'This adds the website name and its addresses, which are made once its records are found; booking emails move to the address customers hear from then. Mail arrives here only after the mail record is changed where the website name is looked after.',
  },
  // email_setup.save (a part at a time) isn't here: no screen runs it since the phone's Home card moved to the guided
  // setup too. The command stays for phones that haven't updated; the Assistant sets email up with email_setup.apply.
  'email_domain.send_steps': {
    about: 'to is the email address the domain’s records and where to add them go to.',
  },
  'email_domain.receive': {},
  'email_domain.stop_receiving': {
    warning:
      'Mail sent to this domain stops arriving here. Point its MX record somewhere else first.',
  },
  // Giving a left person's address to the team or someone else; its own card says what that changes (email-1).
  'email_address.reassign': {
    about:
      'to is team (everyone who reads email here) or person, with userId from list_team. Removing it is the person’s own: Remove it, on Settings → Email.',
    notOffered: {
      field: 'to',
      values: ['remove'],
      why: 'Removing it deletes the address and every conversation on it for good, which stays the person’s (the owner, 2026-10-26): Remove it, under the address on Settings → Email.',
    },
  },
  // Remove address, in an address's Change box (2026-11-22): the mail it carried stays, so this one is offered; its
  // own card names the address and says where new mail to it goes.
  'email_address.remove': {
    about:
      'emailAddressId from get_settings (area email). Never the one customers hear from, nor the last free address; a person’s own address only that person removes.',
    warning:
      'The mail it already got stays where it is. New mail sent to it goes to the team’s Inbox.',
  },
  // "Let Ava read this mail", the switch under a person's own address (2026-11-22). Only that person turns it on.
  'email_address.set_ai_reads': {
    about:
      'emailAddressId from get_settings (area email): only the asker’s own address (mine true), never the team’s or someone else’s. aiReads true lets the AI teammate read new mail sent to it and draft answers only they see; false stops it and clears the drafts it left.',
    warning:
      'On, the AI teammate reads the mail that comes in to this address. It only drafts: nothing is sent until you send it, and nobody else sees the drafts.',
  },
  'email_sender_rule.remove': {},
  // ---- Settings → Website chat, Facebook & Instagram ----
  // Hiding every chat while the carriers review a registration whose customers agree on a form (2026-11-12).
  'chat_widget.hide_until_texting': {
    about:
      'hide true hides every website chat until texting is approved, when they come back on by themselves; false turns the ones it hid back on now.',
  },
  'chat_widget.rotate_key': {
    warning: 'Every chat snippet pasted before stops working until the new one is pasted in.',
  },
  // The guided website chat setup's Turn on website chat (23 Nov 2026, the owner's picks W1 a to W4 b).
  'chat_setup.save': {
    about:
      'answers is the whole setup, as read_guided_setup_get_draft with setup chat gives it while the person is part way through: sites (as typed, like acme.com; the www version is added), who (ai or team), whenAway (chat or away_form) with awayMessage, askName, askPhone and askEmail (never, when_needed, after_first_message or before_chat), smsConsent, greeting, launcherLabel, accentColor (#rrggbb), showLogo, position (right or left), desktopButton (label or icon), phone (same, lift or hidden) with mobileLift (pixels) and mobileButton (label or icon). widgetId is the chat to change (manage_website_chat lists them), or null to make the first one. A refusal names the answer that is wrong.',
    warning:
      'This makes or changes the website chat now. With who ai, it also turns on the AI teammate’s Website chat for this chat. Nothing shows on a site until its code is pasted there.',
  },
  // The guided Facebook & Instagram setup's Connect with Facebook and Save my answers (24 Nov 2026, the owner's picks
  // F1 a to F4 a). Signing in to Facebook afterwards is the person's own.
  'facebook_setup.save': {
    about:
      'answers is the whole setup, as read_guided_setup_get_draft with setup facebook gives it while the person is part way through: instagram (Instagram DMs come in too; Messenger always does), igProfessional, igLinked and igAccess (the person’s own ticks for the three Instagram steps; they change nothing), createLead (someone new becomes a customer and a lead, or a customer only), pipelineId and stageId (where those leads land; null is the first pipeline and its first open stage), adsChat (they run ads that start a chat; it changes nothing, Facebook decides what its screens ask) and leadAds (lead ads’ forms come in; only once a sign-in may read leads, as read_meta_account_list says with readsLeads). A refusal names the answer that is wrong.',
    warning:
      'This changes what happens when someone new messages the business’s Page or Instagram account, and with lead ads read, whether their forms come in. It never connects Facebook: only the person can sign in, from Settings → Facebook & Instagram.',
  },
  // Disconnecting is a click; connecting again is signing in to Facebook, which only the person can do.
  'meta_account.disconnect': {
    warning:
      'Only you can bring it back, with Connect Facebook in Settings → Facebook & Instagram.',
  },
  'meta_connection.disconnect': {
    warning:
      'Every Page and Instagram account it connected stops answering here. Only you can bring them back, with Connect Facebook in Settings → Facebook & Instagram.',
  },
  // ---- Settings → Calendars ----
  'booking_site.set_page': {},
  // New calendar's guided setup, Make this calendar (22 Nov 2026, the owner's picks C1 a to C4 b).
  'calendar_setup.save': {
    about:
      'answers is the whole setup, as read_guided_setup_get_draft with setup calendar gives it while the person is part way through: kind (appointment, visit, meeting, class, event, webinar, resource, collective or scratch), name, people (user ids from list_team) with assignment (first_available, round_robin, customer_choice or collective), what (services or length), services (rows of key, id from get_settings services or null for a new one, name, on, minutes, priceCents and userIds), minutes, seats, resource ({id or null, name}), hours (people or own) with ownHours, noticeMinutes, daysAhead, gapMinutes, dates ({date, time} in the business’s zone, for an event or webinar), places, address, meetingUrl, areas (anywhere or areas) with areaIds, travelMinutes, drive, confirm, reminders, byText, byEmail, changeHours (null: they can’t cancel or move online), ask (extra questions: id, label, required), tellStaff, pay (none, deposit or full) with deposit (business, percent or amount), depositPercent and depositCents, and open (open it for booking now). A refusal names the answer that is wrong.',
    warning:
      'This makes the calendar now, with any new services, and changes the services it names everywhere they’re used. With open on, customers can book it straight away.',
  },
  // A calendar's Booking link → Embed: the sites allowed to show it. get_calendar_settings gives the code to paste.
  'calendar.set_embed_sites': {
    about:
      'embedOrigins is the whole list: read get_calendar_settings sitesAllowedToShowIt first and pass every site to keep plus the new ones (an empty list stops it showing on any site).',
  },
  // A calendar's Design → Use on all my calendars: its saved design on every other calendar.
  'calendar.use_design_everywhere': {
    about:
      'It copies the saved design only: save the calendar first (do_calendar_save) if the design was just changed.',
  },
  // ---- Settings → Payments and Partners ----
  'payment_connection.set_access': {},
  'partner.payout_forget_card': {
    warning: 'What partners are owed waits until a card is back on.',
  },
  'founding.set_renewing': {},
  'founding.claim': { warning: 'The seat is this business’s from now on.' },
  // ---- Settings → Billing & Usage: the plan's cards and payments (20261027023600) ----
  'billing.set_default_card': {},
  'billing.remove_card': {
    warning: 'That card won’t be charged for the plan or the balance again.',
  },
  'billing.pay_now': { warning: 'This charges the plan’s cards now, the default first.' },
  'billing.change_pay_day': {
    warning:
      'A later date charges the default card now for the days it adds; an earlier one takes them off the next payment.',
    about:
      'Read billing.pay_day_quote for the day first, and say what it costs or saves on the card before asking.',
  },
  'billing.ask_more_time': {},
  // ---- Settings → AI teammate ----
  'ai_teammate.restore': {},
  'teammate_instruction.create': {},
  'teammate_instruction.update': {},
  'teammate_instruction.delete': {},
  'teammate_lesson.apply': {},
  'teammate_lesson.dismiss': {},
  'funnel.create': {},
  'funnel.save': {},
  'funnel.turn_on': {},
  'funnel.pause': {},
  'funnel.archive': {},
  // ---- AI quick setup and onboarding setup: a screen's answers at a time, from read_ai_setup_get or read_onboarding_setup_get ----
  'ai_setup.save': {
    about: `${AI_SETUP_ANSWERS_ABOUT} On What <name> learned from your website (the learned screen), the findings are the newest website scan’s suggestions, by id from list_knowledge_suggestions with latestScanOnly: as the screen saves them, every one goes in keepFindings (ticked) or dropFindings (unticked), and Keep all keeps them all.`,
  },
  'ai_setup.finish': {
    about: `${AI_SETUP_ANSWERS_ABOUT} baseRevision is state.teammate.revision as read_ai_setup_get gave it, or null with no teammate.`,
    filled: ['pageOrigin'],
  },
  'onboarding_setup.save': {
    about: SETUP_ANSWERS_ABOUT,
    warning:
      'Some screens act as they’re saved: Your business changes the business’s name, kind, address, time zone and website and starts reading the website; Your goal sends its invitations; Your page goes live or off; Your customers can switch on adding them as you go; Your booking page makes the booking page and turns it on; Payments and reviews saves or takes away the review link.',
  },
  'onboarding_setup.finish': {
    about: `${SETUP_ANSWERS_ABOUT} baseRevision is state.teammate.revision as read_onboarding_setup_get gave it, or null with no teammate.`,
    filled: ['pageOrigin'],
    warning: 'Handed to the owner, it emails them an invitation to check it and finish.',
  },
  // ---- Settings → Imports ----
  'import.cancel': {},
  // ---- Settings → Migrations: each step checks the agency's or the business's Migrations permission itself ----
  'migration.create': { offeredTo: 'migrations.manage', agencyDoor: true },
  'migration.scan': { offeredTo: 'migrations.manage', agencyDoor: true },
  'migration.select': { offeredTo: 'migrations.manage', agencyDoor: true },
  'migration.map_scopes': {
    offeredTo: 'migrations.manage',
    agencyDoor: true,
    warning: 'A sub-account set to land in a new business makes that business now.',
  },
  'migration.start': {
    offeredTo: 'migrations.manage',
    agencyDoor: true,
    warning:
      'It brings what was picked from the old system into the business now; no message, invoice or reminder goes out because of it. Taking it all back is Take it back, on the move’s own page (Settings → Migrations or Agency area → Migrations, then the move), which only a person presses.',
  },
  'migration.pause': { offeredTo: 'migrations.manage', agencyDoor: true },
  'migration.resume': { offeredTo: 'migrations.manage', agencyDoor: true },
  'migration.retry': { offeredTo: 'migrations.manage', agencyDoor: true },
  'migration.resolve_merge': { offeredTo: 'migrations.manage', agencyDoor: true },
  // ---- HandsFreeOS's own Admin area: staff only (the owner, 2026-10-27) ----
  'support.ticket.assign': {},
  'support.ticket.dismiss_draft': {},
  'support.ticket.reply': {},
  'support.ticket.request_draft': {},
  'support.ticket.set_priority': {},
  'support.ticket.set_status': {},
  'registration.review.approve': {
    warning:
      'This sends the business’s texting registration to the carriers exactly as it is, with their fees as usual, and tells the business on the ticket.',
  },
  'registration.review.send_back': {
    warning:
      'The business gets this note on the ticket by email, and nothing goes to the carriers.',
  },
  'registration.appeal.mark_sent': {
    about:
      'After filing the identity appeal with Twilio Support on the business’s subaccount, with the letter and the words from read_registration_appeal_for_staff (forTwilio). note is Twilio’s case number, for staff. Refused until its $10 is paid.',
    warning: 'This marks the hand check sent to Twilio and tells the business on the ticket.',
  },
  'registration.appeal.turn_down': {
    warning:
      'The business gets Twilio’s answer on the ticket by email, with the day its EIN is 90 days old.',
  },
  'support.canned_reply.save': {},
  'support.canned_reply.delete': {},
  'support.staff.save_profile': {
    about:
      'Leave signature out to keep the sign-off as it is now: read_platform_me shows your name to customers and sign-off as saved.',
  },
  'support.staff.invite': { warning: 'They can answer HandsFreeOS support once they accept.' },
  'support.staff.resend_invitation': {},
  'support.staff.revoke_invitation': {},
  'support.staff.set_role': { warning: 'This changes what they may do in support straight away.' },
  'support.staff.remove': { warning: 'They lose support access at once.' },
  'support_access.request': {},
  'idea.merge': {},
  'idea.set_hidden': {},
  'idea.set_status': {},
  'idea_area.save': {
    about:
      'Left out, an area’s description, sort and whether it’s archived stay as they are now (read_idea_areas lists every area, archived ones too).',
  },
  'whats_new.save': {},
  'whats_new.publish': {},
  'whats_new.unpublish': {},
  'whats_new.delete': {},
  'addon_grant.give': {},
  'addon_grant.take_back': {},
  'addon_pick.choose': {},
  // Admin → Add-on prices (20261027040200): what an add-on costs and who can add it, for every business.
  'addon_offer.save': {
    about:
      'Send every price, not only the one that changes: read_addon_offer_list gives each add-on’s monthlyCents, yearlyCents, trialDays, sale and badge as saved. Cents, so $47 is 4700. A sale’s endsOn is its last day as a date.',
    warning:
      'New sign-ups pay the new price; businesses already paying keep theirs. Made free, what everyone pays for it stops.',
  },
  'addon_offer.set_selling': {
    warning:
      'This changes who can add it, for every business at once. On sale, their owners and admins see it on the Add-ons page.',
  },
  'addon_offer.arrange': {
    about:
      'order is every add-on id, first to last, as read_addon_offer_list lists them; promoted ones stay at the top whatever their place.',
  },
  'addon_offer.promote': {},
  'addon_offer.set_ai': {
    warning:
      'On, its AI starts looking around every business where the add-on is on and its ideas are, spending up to each one’s money for ideas.',
  },
  'ai_provider.set_mode': {},
  'own_business.set': {},
  'phone_listener.set': {},
  'phone_model.set': {},
  'problem_report.set_handled': {},
  'learned_way.set_removed': { warning: 'Set aside, no computer tries it again.' },
  'video_calls.set': {},
  'founding.approve': {
    warning:
      'A free seat goes on their business at once. A paid one is held for them, and its claim link shows on this card once, after you confirm: copy it into an email to them.',
  },
  'founding.decline': {},
  'billing.answer_more_time': {
    warning:
      'A yes lifts their failed-payment page and pauses the retries until that day; a no tells them to pay now.',
  },
  // Staff change a business's plan from its page in Admin (20261027037800). Nothing is charged on the spot.
  'billing.staff_set_trial_end': {
    warning:
      'Their first payment moves with the trial’s end. Ended now, it’s charged within the hour. Their owners are emailed unless you say not to.',
  },
  'billing.staff_set_pay_day': {
    warning:
      'Nothing is charged or given back for the move. Their owners are emailed unless you say not to.',
  },
  'billing.staff_set_price': {
    warning:
      'It’s charged from their next payment on. Their owners are emailed unless you say not to.',
  },
  'billing.staff_set_special': {
    warning:
      'It’s charged instead of their price for those payments, then the price comes back. Their owners are emailed unless you say not to.',
  },
  'billing.staff_switch_billing': {
    warning:
      'Their spot moves to the other plan at once; the new price is charged from their next payment. Their owners are emailed unless you say not to.',
  },
  'founding.give': { warning: 'Their business is on the founding plan at once, with its credit.' },
  'founding.revoke': { warning: 'The seat is free for somebody else at once.' },
  'founding.restore': { warning: 'The seat goes back on their business at once.' },
  'founding.set_cap': { warning: 'This changes how many seats the offer has, for everyone.' },
  'founding.set_status': { warning: 'This changes who can see the offer, for everyone.' },
  // Admin → Money (20261027039800): what's left with a provider, as their billing page says. Changes nothing there.
  'platform.provider_balance.set': {
    about:
      'balanceCents is what their billing page says is left now, in cents (Twilio’s can be under zero). Admin → Money counts down from it by what we measure, until a newer one is typed or read.',
  },
  // Admin → Money → Platform bills (20261027040300): what HandsFreeOS pays to run. Changes nothing at the service.
  'platform.bill.set': {
    about:
      'amountCents is what their bill says, in cents; every is month, year or once; startsOn (YYYY-MM-DD) is the first day it counts, and the bill before ends the day before. Give service for one already listed (read_platform_bills), or leave it out and give name for a new one.',
  },
  'platform.bill.stop': {
    about:
      'endsOn (YYYY-MM-DD) is the last day it was paid for. What it cost before stays in the books.',
  },
  // Admin → Broadcasts (20261027039900): HandsFreeOS writing to the people who use it. Saving and a test send nothing
  // to anyone else; Send does, and can't be taken back once it starts.
  'platform.broadcast.save': {
    about:
      'Leave broadcastId out for a new draft. audience.workspaceIds only counts with businesses "picked" (ids from read_platform_broadcast_businesses). kind "notice" is for something everyone must know (an outage, a change to prices or terms), never an offer. notificationText is the short line under the notification title on the bell and phones (up to 120 characters, ideally about 100); left empty, the start of body is used, cut short.',
  },
  'platform.broadcast.test': {
    about: 'The test goes to the person asking alone: their own email, and their own bell.',
  },
  'platform.broadcast.send': {
    warning:
      'It goes to everyone it names, as it says: an email, a notification under the bell, or both. Once it starts, it can’t be taken back.',
    about:
      'Leave sendAt out to send now. Check how many people it names first (read_platform_broadcast_audience) and say so on the card.',
  },
  'platform.broadcast.cancel': {},
  'partner.set_payouts_open': {
    warning: 'Open, HandsFreeOS charges their card each month and pays their partners.',
  },
  'wallet.adjust': {
    warning: 'This changes their balance, and shows on their statement.',
    // One reference per card, as the screen makes one per dialog: a second credit is never taken for the first.
    filled: ['reference'],
  },
  'wallet.set_stage': { warning: 'This changes what happens when their balance runs out.' },
  'affiliates.save_settings': {
    warning:
      'This changes every affiliate’s share and code limit without one of their own, or whether affiliates are paid: the share for payments from now on, the limit at once, and paying from the next hour, with real money from HandsFreeOS’s Stripe balance.',
  },
  'affiliate.decide': { warning: 'They get an email saying what was decided.' },
  'affiliate.set_status': { warning: 'This changes whether their link credits new businesses.' },
  'affiliate.set_rate': { warning: 'This changes their share, for payments from now on.' },
  'affiliate.set_code': { warning: 'Their old link stops working at once.' },
  'affiliate.set_business': {},
  'affiliate.set_max_discount': {
    warning: 'This changes the most their codes take off, at once, on codes already made too.',
  },
  'affiliates.make_code': {
    warning: 'It works on the plan page at once, for anyone who has it.',
  },
  'affiliates.turn_code': {},
  // ---- Selling HandsFreeOS (/affiliate): anyone signed in ----
  'affiliate.apply': {
    offeredTo: 'assistant.use',
    warning:
      'It goes to HandsFreeOS to decide, and says you live in the US. You agree to the affiliate terms yourself, on Sell HandsFreeOS: press your name at the foot of the side menu.',
  },
  'affiliate.make_code': {
    offeredTo: 'assistant.use',
    warning:
      'It works on the plan page at once, for anyone who has it, and can’t be changed, only turned off.',
  },
  'affiliate.turn_code': { offeredTo: 'assistant.use' },
};

/**
 * What a screen runs that the Assistant never does, and why: the owner's own decisions (it never deletes anything for
 * good, empties the Deleted bin or deletes an add-on's data), and what only the person can do — sign in somewhere,
 * pay on a card's page, pick a file from their own computer, answer a call, or step into another business or view.
 * An add-on's are on its own server module's `notForTheAssistant`.
 */
export const NEVER_FOR_THE_ASSISTANT: Readonly<Record<string, string>> = {
  'account.delete': 'deleting the person’s own account, which only they do, on Account',
  'workspace.delete': 'deleting the whole business for good',
  'bin.empty': 'emptying the Deleted bin, which stays the person’s (the owner, 2026-10-26)',
  'file.delete':
    'deleting a file for good: it skips the Deleted bin and its stored copy is erased, which stays the person’s (the owner, 2026-10-26)',
  'form_response.delete':
    'deleting someone’s answers to a form for good: they skip the Deleted bin, which stays the person’s (the owner, 2026-10-26)',
  'expense.delete':
    'removing an expense for good: its receipt is erased and it can’t be brought back, which stays the person’s (the owner, 2026-10-26)',
  'addon.purge': 'deleting an add-on’s data for good (the owner, 2026-10-26)',
  'platform.broadcast.delete':
    'deleting a broadcast’s draft for good: it skips the Deleted bin, which stays the person’s (the owner, 2026-10-26)',
  'addon.start_fresh': 'deleting an add-on’s data for good (the owner, 2026-10-26)',
  'migration.rollback':
    'taking back a whole move from another CRM at once, which puts away what it brought (Delete this move finishes them off); the person presses Take it back on the move’s page (the owner, 2026-10-26)',
  'migration.delete':
    'deleting a move from another CRM, which finishes off the records it archived, for good',
  'guided_setup.save_draft':
    'a guided setup keeping its own answers as they are given, so the screen opens where the person left off; the Assistant sets things up with the setup’s own save (do_phone_setup_save)',
  'guided_setup.clear_draft':
    'a guided setup putting its kept answers away once it is finished or started over, which the screen does by itself',
  'calendar_connection.connect': 'signing in to Google or Outlook, which only the person can do',
  'mailbox.connect': 'signing in to Outlook or Gmail, which only the person can do',
  'meeting_connection.connect': 'signing in to Zoom, which only the person can do',
  'meta_connection.connect': 'signing in to Facebook, which only the person can do',
  'payment_connection.connect':
    'signing in to Stripe, Square or PayPal, which only the person can do',
  'review_connection.connect': 'signing in to Google or Facebook, which only the person can do',
  'migration.connect':
    'pasting a private token from the CRM the business is leaving, which goes straight to HandsFreeOS and never through the Assistant, so only the person can do it',
  'invitation.accept': 'accepting an invitation, which is the person’s own',
  'affiliate.accept_terms':
    'agreeing to the affiliate terms, which the person reads and agrees to themselves',
  'support.staff.accept': 'accepting a support invitation, which is the person’s own',
  'extension_sign_in.answer': 'letting the browser extension in, which is the person’s own',
  'live_meeting.claim': 'done from HandsFreeOS’s app inside Zoom',
  'form.begin_slides_upload':
    'uploading a live poll’s slides, a PDF from the person’s own computer; they add it on the poll',
  'document.sign_now':
    'handing the person’s own phone or computer to a customer who’s with them, to sign on it there',
  'user_phone.start_verification': 'confirming a cell by answering a call on it',
  'call.start': 'a call from the browser, on the person’s own microphone',
  'call.connect_me':
    'a call through the person’s own cell, which rings them first: Call on the Assistant’s call card starts it on the phone',
  'call.cancel_connect': 'hanging up a call through the person’s own cell, on its call sheet',
  'push_device.register': 'the phone signing itself up for notifications, which only the app does',
  'push_device.remove': 'the phone signing itself out of notifications, which only the app does',
  'web_push.subscribe':
    'the browser signing itself up for pop-ups, which only that browser can do once the person allows it',
  'web_push.unsubscribe': 'the browser signing itself out of pop-ups, which only that browser does',
  'safety.where':
    'the phone saying where it is during a check-in with Share where I am on, which only the phone in the person’s hand knows',
  'founding.buy': 'paying on Stripe’s page, which only the person can do',
  'founding.start_checkout': 'paying on Stripe’s page, which only the person can do',
  'rcs_request.submit': 'paying on Stripe’s page, which only the person can do',
  'rcs_request.pay_renewal': 'paying on Stripe’s page, which only the person can do',
  'texting_fee.pay': 'paying on Stripe’s page, which only the person can do',
  'file.begin_upload': 'a file from the person’s own computer or phone',
  'knowledge_document.begin_upload': 'a file from the person’s own computer or phone',
  'knowledge_document.add': 'a file from the person’s own computer or phone',
  // import.create and import.start run in import_contacts, for a list sent with the question (25 Nov 2026).
  'look.begin_upload': 'a picture from the person’s own computer or phone',
  'look.use_upload': 'a picture from the person’s own computer or phone',
  'picture.begin_upload': 'a picture from the person’s own computer or phone',
  'picture.use_upload': 'a picture from the person’s own computer or phone',
  'number_port.begin_upload': 'a file from the person’s own computer or phone',
  'number_port.attach_document': 'a file from the person’s own computer or phone',
  'organization.create': 'a new business is set up on its own pages, where it pays',
  'practice.start':
    'starting a practice business from Admin → Try onboarding, whose sign-up the person then goes through themselves, as a new customer would',
  'practice.pay':
    'the stand-in checkout in a practice business, which the person goes through as a new customer would on Stripe’s page',
  'practice.end': 'deleting a practice business for good, as Delete business does',
  'platform.view_as.start':
    'looking at a business as support changes this screen, which only the person starts',
  'platform.view_as.end':
    'looking at a business as support changes this screen, which only the person ends',
  'teammate_view.start': 'looking as a teammate changes this screen, which only the person starts',
  'teammate_view.end': 'looking as a teammate changes this screen, which only the person ends',
  'assistant_thread.archive': 'the panel’s own list of chats',
  'assistant_thread.rename': 'the panel’s own list of chats',
  'notification.seen': 'the bell counting what the person has looked at, as they look',
  'whats_new.mark_seen': 'What’s new noting it was read, as it’s read',
  'template.used': 'the composer counting which templates get used',
  'workflow_proposal.mark_applied': 'the workflow editor saying it applied a proposal itself',
};

/** A page's actions the Assistant can't do yet, and why: what the daily routine works through, in menu order. */
export interface NotYet {
  /** The page, as the side menu and its tabs name it. */
  readonly page: string;
  readonly actions: readonly string[];
  readonly why: string;
}

export const ASSISTANT_NOT_YET: readonly NotYet[] = [
  {
    page: 'Settings → Texting & calls',
    actions: ['registration.submit'],
    why: 'Sending the texting registration goes with the ticks on Before it goes that only the business gives, after the checks that step runs on those exact details. The Assistant fills in the answers (fill_in_carrier_registration) and asks HandsFreeOS to check it by hand when it won’t go green (do_registration_request_review); the person sends it from Before it goes.',
  },
];

// ---------- settings: every row on the Settings pages (settings/catalog.ts) ----------

/** One way the Assistant changes a setting: the tool, the input it sets, and for a list of choices the one this is. */
export interface SettingWay {
  readonly tool: string;
  /** The tool's input that sets it, as a path: `turnOn`, `settings.links.review`. */
  readonly field: string;
  /** The choice it is, when the input is a list of them: `missedCall`. */
  readonly value?: string;
}

/** Which tool changes each setting row, by its key in the settings catalogue. */
export const SETTING_TOOLS: Readonly<Record<string, readonly SettingWay[]>> = {
  // ---- Account ----
  'account.profile': [{ tool: 'update_my_account', field: 'fullName' }],
  'account.about_you': [{ tool: 'update_my_account', field: 'aboutYou' }],
  'account.appearance': [{ tool: 'update_my_account', field: 'appearance' }],
  'account.menu': [{ tool: 'arrange_my_menu', field: 'places' }],
  'account.call_rings': [
    { tool: 'do_call_rings_set', field: 'computer' },
    { tool: 'do_call_rings_set', field: 'app' },
    { tool: 'do_call_rings_set', field: 'cell' },
  ],
  'account.notifications': [
    { tool: 'update_my_alerts', field: 'turnOn' },
    { tool: 'update_my_alerts', field: 'turnOff' },
  ],
  'notifications.customer_waiting': [
    { tool: 'update_my_alerts', field: 'turnOn', value: 'customerWaiting' },
  ],
  'notifications.missed_call': [{ tool: 'update_my_alerts', field: 'turnOn', value: 'missedCall' }],
  'notifications.urgent': [
    { tool: 'update_my_alerts', field: 'turnOn', value: 'urgent' },
    { tool: 'update_my_account', field: 'emailWhenCustomerWaiting' },
  ],
  'notifications.approvals': [{ tool: 'update_my_alerts', field: 'turnOn', value: 'approval' }],
  'notifications.appointments': [
    { tool: 'update_my_alerts', field: 'turnOn', value: 'booking' },
    { tool: 'update_my_account', field: 'emailWhenBooked' },
  ],
  'notifications.assigned': [
    { tool: 'update_my_alerts', field: 'turnOn', value: 'assigned' },
    { tool: 'update_my_account', field: 'emailWhenGivenATask' },
  ],
  'notifications.qualifying': [{ tool: 'update_my_alerts', field: 'turnOn', value: 'qualifying' }],
  'notifications.documents': [{ tool: 'update_my_alerts', field: 'turnOn', value: 'documents' }],
  'notifications.stock': [{ tool: 'update_my_alerts', field: 'turnOn', value: 'stock' }],
  'notifications.tasks': [{ tool: 'update_my_alerts', field: 'turnOn', value: 'tasks' }],
  'notifications.assistant': [{ tool: 'update_my_alerts', field: 'turnOn', value: 'assistant' }],
  'notifications.payments': [
    { tool: 'update_my_alerts', field: 'turnOn', value: 'payment' },
    { tool: 'update_my_account', field: 'emailWhenPaid' },
  ],
  'notifications.balance': [{ tool: 'update_my_alerts', field: 'turnOn', value: 'wallet' }],
  'notifications.jobs': [{ tool: 'update_my_alerts', field: 'turnOn', value: 'jobs' }],
  'notifications.connections': [
    { tool: 'update_my_alerts', field: 'turnOn', value: 'connections' },
  ],
  'notifications.addons': [
    { tool: 'update_my_alerts', field: 'turnOn', value: 'addons' },
    { tool: 'update_my_account', field: 'emailWhenAddonNeedsYou' },
  ],
  'notifications.news': [{ tool: 'update_my_alerts', field: 'turnOn', value: 'news' }],
  'notifications.support_tickets': [
    { tool: 'update_my_support_alerts', field: 'turnOn', value: 'supportTickets' },
  ],
  'notifications.morning_summary': [{ tool: 'update_my_account', field: 'morningEmail' }],
  'notifications.end_of_day': [{ tool: 'update_my_account', field: 'eveningEmail' }],
  'notifications.ai_handoff': [{ tool: 'update_my_account', field: 'emailWhenAiHandsOver' }],
  'notifications.agency_digest': [{ tool: 'update_my_alerts', field: 'agencyDigestEmail' }],
  // ---- My calendar ----
  'my_calendar.weekly_hours': [
    { tool: 'update_my_hours', field: 'weekly' },
    { tool: 'update_my_hours', field: 'timeZone' },
  ],
  'my_calendar.time_off': [{ tool: 'update_my_hours', field: 'action', value: 'add_time_off' }],
  'my_calendar.connection': [
    { tool: 'do_calendar_connection_disconnect', field: 'connectionId' },
    { tool: 'do_calendar_connection_sync_now', field: 'connectionId' },
  ],
  'my_calendar.video': [{ tool: 'do_meeting_connection_disconnect', field: 'connectionId' }],
  'my_calendar.day_start': [{ tool: 'do_day_start_set', field: 'address' }],
  // ---- Workspace ----
  'workspace.name': [{ tool: 'update_business', field: 'name' }],
  'workspace.time_zone': [{ tool: 'update_business', field: 'timezone' }],
  'workspace.industry': [{ tool: 'update_business', field: 'industry' }],
  'workspace.website': [{ tool: 'update_business', field: 'website' }],
  'workspace.review_link': [{ tool: 'update_business', field: 'reviewLink' }],
  'workspace.hours': [{ tool: 'update_business', field: 'openHours' }],
  // A logo from the person's own computer is theirs to add (look.begin_upload is on the Never list).
  'workspace.look': [
    { tool: 'do_look_set', field: 'color' },
    { tool: 'do_look_set', field: 'removeLogo' },
    { tool: 'do_look_set', field: 'font' },
    { tool: 'do_look_set', field: 'corners' },
    { tool: 'do_look_set', field: 'matchedSite' },
    { tool: 'do_look_set', field: 'socials' },
    { tool: 'do_look_set', field: 'license' },
    // The bigger kit (Design Studio's part 8). One more logo from the person's own computer is theirs to add.
    { tool: 'do_look_set', field: 'moreColors' },
    { tool: 'do_look_set', field: 'headingFont' },
    { tool: 'do_look_set', field: 'removeMoreLogo' },
    { tool: 'do_look_set', field: 'mainLogo' },
  ],
  // Uploading one is the person's own (picture.begin_upload is on the Never list).
  'workspace.pictures': [
    { tool: 'do_picture_update', field: 'words' },
    { tool: 'do_picture_remove', field: 'pictureId' },
  ],
  'workspace.your_page': [{ tool: 'do_booking_site_set_page', field: 'on' }],
  'workspace.getting_started': [{ tool: 'do_onboarding_set_enabled', field: 'enabled' }],
  'workspace.branded_domain': [
    { tool: 'manage_web_address', field: 'action', value: 'add' },
    { tool: 'manage_web_address', field: 'action', value: 'remove' },
  ],
  // ---- Permissions ----
  'permissions.who_can': [{ tool: 'manage_permissions', field: 'action', value: 'set_role' }],
  'permissions.defaults': [{ tool: 'manage_permissions', field: 'action', value: 'reset_role' }],
  'permissions.people': [
    { tool: 'manage_permissions', field: 'action', value: 'set_person' },
    { tool: 'manage_permissions', field: 'action', value: 'reset_person' },
  ],
  // ---- Automations: each row's switch by its id, wherever the switch lives; an always-on row is on the Never list ----
  ...Object.fromEntries(
    AUTOMATION_ROWS.filter((a) => !a.locked).map((a) => [
      `automation.${a.id}`,
      [
        { tool: 'update_automations', field: 'turnOn', value: a.id },
        { tool: 'update_automations', field: 'turnOff', value: a.id },
      ],
    ]),
  ),
  'adjust.urgent_after': [
    { tool: 'update_action_center_settings', field: 'hotLeadUrgentAfterMinutes' },
  ],
  'adjust.big_job': [{ tool: 'update_action_center_settings', field: 'bigJobDollars' }],
  'adjust.typical_value': [
    { tool: 'update_action_center_settings', field: 'typicalJobValueDollars' },
  ],
  'adjust.reply_c': [{ tool: 'update_action_center_settings', field: 'replyCToConfirm' }],
  'adjust.maintenance_plan': [{ tool: 'update_automations', field: 'maintenancePlanMessage' }],
  'adjust.ignore_balances': [
    { tool: 'update_action_center_settings', field: 'ignoreBalancesUnderDollars' },
  ],
  'adjust.stage_meanings': [{ tool: 'update_automations', field: 'stageMeanings' }],
  // The screen sets it by open stage once there are any; every stage's own number is goneQuietByStage.
  'adjust.gone_quiet': [
    { tool: 'update_action_center_settings', field: 'goneQuietAfterDays' },
    { tool: 'update_action_center_settings', field: 'goneQuietByStage' },
  ],
  'adjust.gone_cold': [{ tool: 'update_automations', field: 'reengageAfterDays' }],
  'adjust.voicemail_box': [{ tool: 'update_automations', field: 'whenVoicemailAnswers' }],
  'adjust.how_you_tag': [{ tool: 'update_automations', field: 'howYouTag' }],
  'adjust.calling_hours': [
    { tool: 'update_automations', field: 'callLeadsFrom' },
    { tool: 'update_automations', field: 'callLeadsUntil' },
    { tool: 'update_automations', field: 'callLeadsAtWeekends' },
  ],
  'adjust.call_tries': [{ tool: 'update_automations', field: 'callTries' }],
  'adjust.ok_to_call': [{ tool: 'update_automations', field: 'askForOkToCall' }],
  'adjust.business_landlines': [{ tool: 'update_automations', field: 'callBusinessLandlines' }],
  // ---- Safety ----
  'safety.check_ins': [
    { tool: 'update_safety_settings', field: 'askAfterMinutes' },
    { tool: 'update_safety_settings', field: 'alertAfterMinutes' },
    { tool: 'update_safety_settings', field: 'safetyUserId' },
  ],
  // The person's own, on a card (the owner's rule for safety): nobody changes anyone else's.
  'phone.my_safety': [
    { tool: 'manage_my_safety_contacts', field: 'action', value: 'add_teammate' },
    { tool: 'manage_my_safety_contacts', field: 'action', value: 'add_outside' },
    { tool: 'manage_my_safety_contacts', field: 'action', value: 'remove' },
  ],
  // ---- Billing & Usage: the card itself is typed on the payment provider's page, which only the person does ----
  'usage.balance': [{ tool: 'do_wallet_top_up', field: 'amountCents' }],
  'usage.auto_top_up': [
    { tool: 'update_auto_topup', field: 'on' },
    { tool: 'update_auto_topup', field: 'belowDollars' },
    { tool: 'update_auto_topup', field: 'addDollars' },
  ],
  'usage.ai_limit': [{ tool: 'do_wallet_set_ai_limit', field: 'aiDailyLimitCents' }],
  'usage.ai_ideas_cap': [{ tool: 'do_wallet_set_ai_ideas_cap', field: 'aiIdeasDailyCapCents' }],
  // Buying a seat is on Stripe's page (founding.buy is on the Never list); renewing is the business's switch.
  'usage.founding': [{ tool: 'do_founding_set_renewing', field: 'renewing' }],
  // One card list for the plan and the balance (20261027023600): a new card is typed on Stripe's page, which only the
  // person does; which one is the default, and taking one off, are the Assistant's to do too.
  'usage.card': [
    { tool: 'do_billing_set_default_card', field: 'cardId' },
    { tool: 'do_billing_remove_card', field: 'cardId' },
  ],
  'usage.pay_day': [{ tool: 'do_billing_change_pay_day', field: 'day' }],
  // ---- Texting & calls: the calls rows change the default number, as the screen does ----
  'texting.inbox_visibility': [{ tool: 'set_inbox_visibility', field: 'eachPersonSeesTheirOwn' }],
  'texting.number': [
    { tool: 'manage_phone_number', field: 'action', value: 'get' },
    { tool: 'manage_phone_number', field: 'action', value: 'give_up' },
    { tool: 'manage_numbers', field: 'action', value: 'rename' },
    { tool: 'manage_numbers', field: 'action', value: 'make_default' },
    { tool: 'manage_numbers', field: 'action', value: 'choose_who_it_rings' },
    { tool: 'do_number_port_start', field: 'e164' },
    { tool: 'do_number_import_start', field: 'e164' },
  ],
  // The campaign fee is paid on Stripe's page (texting_fee.pay is on the Never list).
  'texting.registration': [{ tool: 'fill_in_carrier_registration', field: 'legalName' }],
  // Asking for a sender is paid on Stripe's page (rcs_request.submit is on the Never list); HandsFreeOS makes it.
  'texting.rcs': [
    { tool: 'do_rcs_sender_connect', field: 'senderId' },
    { tool: 'manage_rcs', field: 'action', value: 'check_now' },
    { tool: 'manage_rcs', field: 'action', value: 'disconnect' },
  ],
  'texting.rcs_send': [
    { tool: 'manage_rcs', field: 'action', value: 'pause' },
    { tool: 'manage_rcs', field: 'action', value: 'turn_on' },
  ],
  'texting.rcs_line': [
    { tool: 'manage_rcs', field: 'action', value: 'start_on_number' },
    { tool: 'manage_rcs', field: 'phoneNumberId' },
  ],
  'texting.quiet_hours': [
    { tool: 'update_texting_settings', field: 'quietHoursEnabled' },
    { tool: 'update_texting_settings', field: 'quietHoursStart' },
    { tool: 'update_texting_settings', field: 'quietHoursEnd' },
  ],
  'texting.remind_waiting': [{ tool: 'update_texting_settings', field: 'remindTeamAfterMinutes' }],
  'texting.calls': [{ tool: 'update_texting_settings', field: 'ringPhones' }],
  'texting.ring_for': [{ tool: 'update_texting_settings', field: 'ringSeconds' }],
  'texting.caller_id': [{ tool: 'update_texting_settings', field: 'showCustomerNumber' }],
  'texting.recording': [
    { tool: 'do_phone_number_set_recording_notice', field: 'announceRecording' },
  ],
  'texting.voicemail': [
    { tool: 'update_texting_settings', field: 'voicemailEnabled' },
    { tool: 'update_texting_settings', field: 'voicemailGreeting' },
  ],
  // ---- Email: connecting a mailbox is signing in to Microsoft, which only the person does (mailbox.connect) ----
  'email.sending_address': [
    { tool: 'manage_email_settings', field: 'action', value: 'add_address' },
    { tool: 'manage_email_settings', field: 'action', value: 'change_address' },
    { tool: 'manage_email_settings', field: 'displayName' },
    { tool: 'manage_email_settings', field: 'isDefault' },
    { tool: 'manage_email_settings', field: 'ownerUserId' },
    { tool: 'manage_email_settings', field: 'defaultToId' },
    { tool: 'do_email_address_reassign', field: 'to' },
    { tool: 'do_email_address_remove', field: 'emailAddressId' },
    { tool: 'do_email_address_set_ai_reads', field: 'aiReads' },
    { tool: 'do_email_team_signature_save', field: 'emailAddressId' },
    { tool: 'do_email_team_signature_save', field: 'text' },
    { tool: 'do_email_team_signature_save', field: 'html' },
  ],
  'email.own_domain': [
    { tool: 'manage_email_settings', field: 'action', value: 'add_domain' },
    { tool: 'manage_email_settings', field: 'action', value: 'check_domain' },
    { tool: 'manage_email_settings', field: 'action', value: 'remove_domain' },
    { tool: 'manage_email_settings', field: 'emailDomainId' },
    { tool: 'do_email_domain_receive', field: 'emailDomainId' },
    { tool: 'do_email_domain_stop_receiving', field: 'emailDomainId' },
  ],
  'email.mailboxes': [
    { tool: 'do_mailbox_disconnect', field: 'connectionId' },
    { tool: 'do_email_team_signature_save', field: 'mailboxConnectionId' },
  ],
  'email.blocked': [
    { tool: 'manage_email_settings', field: 'action', value: 'unblock' },
    { tool: 'block_email_address', field: 'address' },
  ],
  'email.unknown_senders': [
    { tool: 'sort_unmatched_email', field: 'action', value: 'file_under_customer' },
    { tool: 'sort_unmatched_email', field: 'action', value: 'dismiss' },
  ],
  'email.sender_rules': [{ tool: 'do_email_sender_rule_remove', field: 'address' }],
  // How your emails look (design tools, part 5): kept in the brand kit, so look.set changes it.
  'email.look': [{ tool: 'do_look_set', field: 'email' }],
  'email.signature': [
    { tool: 'do_email_signature_save', field: 'text' },
    { tool: 'do_email_signature_save', field: 'html' },
    { tool: 'do_email_signature_save', field: 'auto' },
  ],
  // Settings → Website chat, and each chat in Forms → Website chats, changed as its screen does.
  'website_chat.who_answers': [{ tool: 'manage_website_chat', field: 'answeredByAi' }],
  'website_chat.daily_limit': [{ tool: 'manage_website_chat', field: 'dailyCap' }],
  'website_chat.sites': [
    { tool: 'manage_website_chat', field: 'action', value: 'create' },
    { tool: 'manage_website_chat', field: 'websites', value: 'https://lonestarhvac.com' },
  ],
  'website_chat.install': [{ tool: 'do_chat_widget_rotate_key', field: 'widgetId' }],
  'website_chat.look': [
    { tool: 'manage_website_chat', field: 'name' },
    { tool: 'manage_website_chat', field: 'greeting' },
    { tool: 'manage_website_chat', field: 'buttonLabel' },
    { tool: 'manage_website_chat', field: 'color', value: '#2d69d8' },
    { tool: 'manage_website_chat', field: 'textColor', value: 'automatic' },
    { tool: 'manage_website_chat', field: 'topBarColor', value: '#191d25' },
    // Design tools, part 4: Match my website, the font and corners, a face in the top bar, the greeting bubble.
    { tool: 'manage_website_chat', field: 'matchWebsite', value: 'lonestarhvac.com' },
    { tool: 'manage_website_chat', field: 'font', value: 'Poppins' },
    { tool: 'manage_website_chat', field: 'corners', value: 'brand_kit' },
    { tool: 'manage_website_chat', field: 'facePicture' },
    { tool: 'manage_website_chat', field: 'greetingBubble' },
    { tool: 'manage_website_chat', field: 'bubbleAfterSeconds' },
  ],
  'website_chat.logo': [{ tool: 'manage_website_chat', field: 'showLogo' }],
  'website_chat.placement': [
    { tool: 'manage_website_chat', field: 'position', value: 'left' },
    { tool: 'manage_website_chat', field: 'phonePosition', value: 'same_as_computer' },
    { tool: 'manage_website_chat', field: 'computerLift' },
    { tool: 'manage_website_chat', field: 'phoneLift' },
    { tool: 'manage_website_chat', field: 'computerButton', value: 'icon' },
    { tool: 'manage_website_chat', field: 'phoneButton', value: 'hidden' },
  ],
  'website_chat.away': [
    { tool: 'manage_website_chat', field: 'whenNobodyAnswers', value: 'chat' },
    { tool: 'manage_website_chat', field: 'awayMessage' },
    { tool: 'manage_website_chat', field: 'askFor.name', value: 'when_needed' },
    { tool: 'manage_website_chat', field: 'askFor.phone', value: 'after_first_message' },
    { tool: 'manage_website_chat', field: 'askFor.email', value: 'never' },
  ],
  'website_chat.text_box': [{ tool: 'manage_website_chat', field: 'askForSmsConsent' }],
  // ---- Facebook & Instagram ----
  'facebook_instagram.accounts': [{ tool: 'do_meta_account_disconnect', field: 'accountId' }],
  'facebook_instagram.sign_in': [{ tool: 'do_meta_connection_disconnect', field: 'connectionId' }],
  // ---- Lead intake ----
  'lead_intake.channels': [
    ...['text', 'call', 'email', 'messenger', 'instagram', 'facebook_lead_ad', 'indeed'].map(
      (value) => ({ tool: 'manage_lead_intake', field: 'channel', value }),
    ),
    { tool: 'manage_lead_intake', field: 'active' },
    { tool: 'manage_lead_intake', field: 'createLead' },
    { tool: 'manage_lead_intake', field: 'pipelineId' },
    { tool: 'manage_lead_intake', field: 'stageId' },
    { tool: 'manage_lead_intake', field: 'name' },
    { tool: 'manage_lead_intake', field: 'dailyCap' },
  ],
  'lead_intake.sources': [
    ...['create', 'change', 'new_key', 'pause', 'turn_on', 'retire'].map((value) => ({
      tool: 'manage_lead_form',
      field: 'action',
      value,
    })),
    { tool: 'manage_lead_form', field: 'websites' },
    { tool: 'manage_lead_form', field: 'thankYouPage' },
  ],
  // ---- Tags ----
  'tags.list': [
    ...['create', 'change', 'delete'].map((value) => ({
      tool: 'manage_tag',
      field: 'action',
      value,
    })),
    { tool: 'manage_tag', field: 'name' },
    { tool: 'manage_tag', field: 'color' },
  ],
  'tags.ai_tagging': [
    ...['start', 'stop'].map((value) => ({ tool: 'ai_tag_customers', field: 'action', value })),
    { tool: 'ai_tag_customers', field: 'instructions' },
    { tool: 'ai_tag_customers', field: 'tagIds' },
    { tool: 'ai_tag_customers', field: 'onlyTagId' },
    { tool: 'ai_tag_customers', field: 'fixDetails' },
  ],
  // ---- Relationships ----
  'relationships.record_kinds': [
    ...['create', 'change', 'archive', 'restore'].map((value) => ({
      tool: 'manage_record_kind',
      field: 'action',
      value,
    })),
    ...RECORD_KIND_STARTERS.map((s) => ({
      tool: 'manage_record_kind',
      field: 'starter',
      value: s.key,
    })),
    ...[
      'name',
      'plural',
      'nameLabel',
      'icon',
      'fields',
      'linkTo',
      'linkLabel',
      'linkCardinality',
    ].map((field) => ({ tool: 'manage_record_kind', field })),
  ],
  'relationships.types': [
    ...['create', 'change', 'archive', 'restore'].map((value) => ({
      tool: 'manage_relationship_type',
      field: 'action',
      value,
    })),
    ...RELATIONSHIP_STARTERS.map((s) => ({
      tool: 'manage_relationship_type',
      field: 'starter',
      value: s.key,
    })),
    ...['a', 'b', 'cardinality', 'sameBothWays', 'aLabel', 'bLabel'].map((field) => ({
      tool: 'manage_relationship_type',
      field,
    })),
  ],
  // ---- Calendars ----
  'calendars.services': [
    ...['create', 'change', 'archive'].map((value) => ({
      tool: 'manage_service',
      field: 'action',
      value,
    })),
    ...[
      'name',
      'durationsMinutes',
      'priceDollars',
      'bufferBeforeMinutes',
      'bufferAfterMinutes',
      'repeatMonths',
      'staffUserIds',
      'resources',
      'hours',
    ].map((field) => ({ tool: 'manage_service', field })),
  ],
  'calendars.resources': [
    ...['create', 'change', 'archive'].map((value) => ({
      tool: 'manage_resource',
      field: 'action',
      value,
    })),
    ...['room', 'equipment', 'vehicle', 'property', 'chair', 'other'].map((value) => ({
      tool: 'manage_resource',
      field: 'kind',
      value,
    })),
    ...['name', 'quantity', 'location', 'hours'].map((field) => ({
      tool: 'manage_resource',
      field,
    })),
  ],
  // An area drawn on the map is drawn there (a handover in the settings map); the rest is here.
  'calendars.territories': [
    ...['create', 'change', 'delete'].map((value) => ({
      tool: 'manage_territory',
      field: 'action',
      value,
    })),
    ...['name', 'postalCodes', 'milesFrom', 'userIds'].map((field) => ({
      tool: 'manage_territory',
      field,
    })),
  ],
  'calendars.booking_site': ['slug', 'name', 'intro', 'enabled'].map((field) => ({
    tool: 'update_booking_site',
    field,
  })),
  // ---- Payments ----
  // Connecting Stripe, Square or PayPal is signing in to them (payment_connection.connect is NEVER, with a handover);
  // what is already connected is here.
  'payments.accounts': [
    ...['rename', 'make_default', 'disconnect'].map((value) => ({
      tool: 'manage_payment_account',
      field: 'action',
      value,
    })),
    { tool: 'manage_payment_account', field: 'label' },
    { tool: 'manage_payment_account', field: 'keepPlansBilling' },
    { tool: 'do_payment_connection_set_access', field: 'usedBy' },
    { tool: 'do_payment_connection_set_access', field: 'userIds' },
  ],
  'payments.ways_to_pay': [
    { tool: 'update_money_settings', field: 'offerBankTransfer' },
    { tool: 'update_money_settings', field: 'offerVenmo' },
    { tool: 'update_money_settings', field: 'offerPayLater' },
  ],
  'payments.venmo': [{ tool: 'update_money_settings', field: 'offerVenmo' }],
  'payments.pay_later': [{ tool: 'update_money_settings', field: 'offerPayLater' }],
  'payments.bank_transfer': [
    { tool: 'update_money_settings', field: 'offerBankTransfer' },
    { tool: 'update_numbering_and_ways_to_pay', field: 'offerBankTransfer' },
  ],
  'payments.tax': ['taxRatePercent', 'taxName', 'newItemsTaxable'].map((field) => ({
    tool: 'update_money_settings',
    field,
  })),
  'payments.tax_rate': [{ tool: 'update_money_settings', field: 'taxRatePercent' }],
  'payments.tax_name': [{ tool: 'update_money_settings', field: 'taxName' }],
  'payments.taxable': [{ tool: 'update_money_settings', field: 'newItemsTaxable' }],
  'payments.numbering': [
    'invoicePrefix',
    'invoiceNextNumber',
    'estimatePrefix',
    'estimateNextNumber',
  ].map((field) => ({ tool: 'update_numbering_and_ways_to_pay', field })),
  'payments.address': [{ tool: 'update_money_settings', field: 'businessAddress' }],
  'payments.terms': ['terms', 'estimateGoodForDays', 'invoiceNote', 'estimateNote'].map(
    (field) => ({ tool: 'update_money_settings', field }),
  ),
  'payments.due': ['due_on_receipt', 'net_7', 'net_14', 'net_30'].map((value) => ({
    tool: 'update_money_settings',
    field: 'terms',
    value,
  })),
  'payments.estimate_valid': [{ tool: 'update_money_settings', field: 'estimateGoodForDays' }],
  'payments.deposits': [
    ...['none', 'percent', 'amount'].map((value) => ({
      tool: 'update_money_settings',
      field: 'depositKind',
      value,
    })),
    { tool: 'update_money_settings', field: 'depositPercent' },
    { tool: 'update_money_settings', field: 'depositDollars' },
  ],
  'payments.reminders': [
    'remindBeforeDueDays',
    'remindOnDueDay',
    'remindAfterDueDays',
    'nudgeEstimateAfterDays',
  ].map((field) => ({ tool: 'update_money_settings', field })),
  // ---- Partners ----
  'partners.pay': ['sharePercent', 'smallestPayout', 'calendarId'].map((field) => ({
    tool: 'update_partner_settings',
    field,
  })),
  'partners.terms': [{ tool: 'update_partner_settings', field: 'terms' }],
  // ---- Add-ons' own settings pages: what the add-on's schema holds, merged into what is set now ----
  'addon.realestate.page.settings': [
    { tool: 'update_addon_settings', field: 'addonId' },
    { tool: 'update_addon_settings', field: 'settings' },
  ],
};

/** Setting rows the Assistant never changes, and why. */
export const SETTINGS_NEVER: Readonly<Record<string, string>> = {
  'account.password': 'signing in is the person’s own',
  'account.google_sign_in': 'signing in is the person’s own',
  'account.passkeys': 'signing in is the person’s own',
  'account.my_cell': 'confirming a cell by answering a call on it',
  'account.delete_account': 'deleting the person’s own account, which only they do',
  'workspace.delete': 'deleting the whole business for good, which only its owner does',
  'phone.lock': 'a setting of the phone in their hand, set on it',
  'phone.businesses': 'a setting of the phone in their hand, set on it',
  'phone.documents_mobile_data': 'a setting of the phone in their hand, set on it',
  'phone.changes': 'a setting of the phone in their hand, set on it',
  'phone.keyboard':
    'a keyboard turned on in the phone’s own settings, on that phone; the Assistant explains the steps (places map)',
  'phone.widgets':
    'widgets added on the phone’s own home screen, and a switch kept on that phone; the Assistant explains them (places map)',
  'safety.preview': 'nothing of its own to change: it shows what the check-in times set',
  'usage.prices':
    'HandsFreeOS’s own prices, to read (get_settings, area usage): nothing here is the business’s to change',
  'usage.statement':
    'what was charged and added, to read (get_settings, area usage): nothing to change',
  'texting.stop_help':
    'always on: every text answers STOP, START and HELP by itself, and an opted-out customer stays opted out until they text START',
  'website_chat.try':
    'a preview page the person opens to chat with their own chat box; test chats create and send nothing, so there is nothing to set',
  'tags.ai_changes':
    'what the AI changed lately and why, to read (ai_tagging_status): nothing to set, and a tag it put on comes off with tag_customers',
  'partners.payouts':
    'the card partner payouts are charged to is typed on the payment provider’s own page, which only the person can do (do_partner_payout_forget_card takes it off); what each partner is owed and the next payout are read with get_settings (area partners), a month’s statement with read_partner_payout_get, and one partner’s commissions and payouts with read_partner_get',
  'payments.card':
    'always on, with nothing to switch: every customer can pay by card, Apple Pay or Google Pay, and nothing is ever added for paying that way',
  'payments.paypal':
    'on whenever a PayPal account is connected, with nothing to switch; connecting PayPal is signing in to it, which only the person can do (a handover)',
  'payments.cash':
    'never offered to customers, so nothing to set; a cash or cheque payment is recorded by hand on its invoice (record_payment)',
  'facebook_instagram.lead_ads':
    'what each Page’s lead ads send in, to read (get_settings, area facebook_instagram); letting leads in is connecting Facebook again or Meta’s own Leads Access, which only the person can do, and whether they open a lead is Lead intake’s (manage_lead_intake)',
  ...Object.fromEntries(
    AUTOMATION_ROWS.filter((a) => a.locked).map((a) => [
      `automation.${a.id}`,
      'always on, so a person always sees what waits on them: it has no switch',
    ]),
  ),
};

/**
 * The Settings pages (and add-ons' settings) whose rows aren't checked yet, in menu order: the daily routine takes
 * the first, says which tool changes each of its rows (adding what's missing), and takes it off.
 */
export const SETTINGS_NOT_YET: readonly string[] = [];
