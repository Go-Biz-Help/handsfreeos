import type { CommandDef } from '../kernel/types';
import { formCommands } from './form';
import { documentCommands } from './document';
import { documentTemplateCommands } from './document-template';
import { reviewCommands } from './review';
import { reviewAskCommands } from './review-ask';
import { reviewWidgetCommands } from './review-widget';
import { templateCommands } from './template';
import { formResponseCommands } from './form-response';
import { supportStaffCommands } from './support-staff';
import { teammateViewCommands } from './teammate-view';
import { supportTicketCommands } from './support';
import { ideaCommands } from './ideas';
import { expenseCommands } from './expense';
export * from './expense';
import { activityDelete, activityLog, activityUpdate } from './activity';
import { assistantThreadArchive, assistantThreadRename } from './assistant';
import {
  assistantRoutineCreate,
  assistantRoutineDelete,
  assistantRoutineRecordAlert,
  assistantRoutineRecordRun,
  assistantRoutineUpdate,
} from './assistant-routine';
import {
  appointmentAddAttendee,
  appointmentCancel,
  appointmentCreate,
  appointmentReassign,
  appointmentRemoveAttendee,
  appointmentReschedule,
  appointmentSetStatus,
  appointmentStillGoing,
  appointmentUpdate,
  appointmentSetMeetingLink,
  appointmentMakeMeetingLink,
  appointmentAttachTranscript,
  seriesCancel,
  seriesCreate,
  sessionPublish,
  waitlistAdd,
  waitlistRemove,
} from './appointment';
import {
  appointmentBookOnline,
  attendeeCancelOnline,
  attendeeRescheduleOnline,
} from './appointment-online';
import { bookingConfirmDeposit, bookingReleaseHold } from './booking-deposit';
import { waitlistJoinOnline } from './waitlist-online';
import { attendeeRecordReminder } from './reminder';
import {
  waitlistClaimOnline,
  waitlistExpire,
  waitlistOffer,
  waitlistPromote,
} from './waitlist-offer';
import {
  calendarCreate,
  calendarRestoreRevision,
  calendarSave,
  calendarSetEmbedSites,
  calendarSetSlug,
  calendarSetStatus,
  calendarUseDesignEverywhere,
} from './calendar';
import { calendarSetupSave } from './calendar-setup';
import {
  bookingSiteSetPage,
  bookingSiteUpdate,
  resourceArchive,
  resourceCreate,
  resourceUpdate,
  serviceArchive,
  serviceCreate,
  serviceUpdate,
  territoryCreate,
  territoryDelete,
  territoryUpdate,
} from './calendar-catalog';
import { dayStartSet, scheduleSet, timeOffAdd, timeOffRemove } from './calendar-hours';
import { calendarConnectionCommands } from './calendar-connection';
import { meetingConnectionCommands } from './meeting-connection';
import { liveMeetingCommands } from './live-meeting';
import { videoCallCommands } from './video-call';
import { webinarCommands } from './webinar';
import { webinarScheduleCommands } from './webinar-schedule';
import { videoCallPollCommands } from './video-call-poll';
import { videoCallLeadCommands } from './video-call-leads';
import { videoCallChatCommands } from './video-call-chat';
import { callSuggestionCommands } from './call-suggestion';
import { companyArchive } from './company.archive';
import {
  conversationAssign,
  conversationArchive,
  conversationClose,
  conversationCloseAll,
  conversationLinkPerson,
  conversationMarkRead,
  conversationMarkUnread,
  conversationOpen,
  conversationReopen,
  conversationRestore,
  conversationSnooze,
} from './conversation';
import {
  messageAttachMedia,
  messageCancelScheduled,
  messageReceive,
  messageReleaseScheduled,
  messageRetry,
  messageSend,
  messageRecordOptOut,
  messageUpdateStatus,
  personSetSmsConsent,
} from './message';
import { videoLinkCreate, videoLinkReceiveUpload, videoLinkStartUpload } from './video-link';
import { fileFinishCopy, fileLinkCreate, leadSaveFileAnswer } from './file-answer';
import {
  phoneNumberActivate,
  phoneNumberBuy,
  phoneNumberFail,
  phoneNumberMarkReleased,
  phoneNumberRelease,
  phoneNumberSetCallerId,
  phoneNumberSetRecordingNotice,
  phoneNumberSetDefault,
  phoneNumberSetLabel,
  phoneNumberSetMembers,
  phoneNumberSetRouting,
  phoneSetupSave,
  phoneUpdateSettings,
} from './phone';
import { guidedSetupClearDraft, guidedSetupSaveDraft } from './guided-setup';
import {
  registrationSaveSiteScreenshot,
  registrationSiteCheckSavePages,
  registrationSiteCheckStart,
} from './site-check';
import {
  registrationEmailWebPerson,
  registrationEnsureContactForm,
  registrationRecordCheck,
  registrationRecordPolicy,
  registrationRequestReview,
  registrationReviewApprove,
  registrationReviewSendBack,
  registrationSaveDraft,
  registrationSendReviewed,
  registrationSubmit,
  registrationUpdateStatus,
} from './registration';
import {
  registrationAppealMarkSent,
  registrationAppealRequest,
  registrationAppealTurnDown,
  registrationRecordLetter,
} from './registration-appeal';
import { brandedDomainCommands } from './branded-domain';
import { customFieldCommands } from './custom-field';
import { customRecordCommands } from './custom-record';
import { customRecordTeamCommands } from './custom-record-team';
import { recordHoldCommands } from './record-hold';
import { binCommands } from './bin';
import { safetyCommands } from './safety';
import { supportAccessCommands } from './support-access';
import { practiceCommands } from './practice';
import { adminMoneyCommands } from './admin-money';
import { adminBroadcastCommands } from './admin-broadcasts';
import { addonAlertCommands } from './addon-alert';
export { addonAlertAcknowledge } from './addon-alert';
import { addonIdeaCommands } from './addon-idea';
export {
  addonIdeaKeep,
  addonIdeaNotNow,
  addonIdeaYes,
  addonSetIdeas,
  ideaActionCommand,
} from './addon-idea';
export {
  supportAccessDecline,
  supportAccessEnd,
  supportAccessGrant,
  supportAccessRequest,
} from './support-access';
export { customRecordAssign, customRecordUnassign } from './custom-record-team';
export { recordHoldLift, recordHoldPlace } from './record-hold';
export {
  appointmentDelete,
  binEmpty,
  binRestore,
  companyDelete,
  conversationDelete,
  customRecordDelete,
  invoiceDelete,
  leadDelete,
  personDelete,
} from './bin';
export {
  safetyCheckIn,
  safetyCheckOut,
  safetyContactRecord,
  safetyContactSave,
  safetyEscalate,
  safetyExtend,
  safetyHelp,
  safetyResolveByLink,
  safetyWhere,
} from './safety';
import { relationshipCommands } from './relationship';
import { inboxVisibilityCommands } from './inbox-visibility';
import { portCommands } from './port';
import { numberImportCommands } from './number-import';
import { twilioConnectionCommands } from './twilio-connection';
import { telephonyAccountCommands } from './telephony-account';
import { rcsCommands } from './rcs';
import { rcsRequestCommands } from './rcs-request';
import { textingFeeCommands } from './texting-fee';
import {
  emailAddressCreate,
  emailAddressReassign,
  emailAddressRemove,
  emailAddressSetAiReads,
  emailAddressUpdate,
  emailClaimUnmatched,
  emailDismissUnmatched,
  emailDomainAdd,
  emailDomainReceive,
  emailDomainRecord,
  emailDomainRecordInbound,
  emailDomainRecordReceiving,
  emailDomainRemove,
  emailDomainStopReceiving,
  emailDomainVerify,
  emailSuppressionAdd,
  emailSuppressionRelease,
  mailboxActivate,
  mailboxConnect,
  mailboxDisconnect,
  mailboxFail,
  mailboxResync,
} from './email';
import { emailReceive, emailSuppressionRecord } from './email-inbound';
import { emailSignatureSave, emailTeamSignatureSave } from './email-signature';
import {
  emailDomainSendSteps,
  emailSetupApply,
  emailSetupLookUp,
  emailSetupRecordLookup,
  emailSetupSave,
} from './email-setup';
import {
  callAttachRecording,
  callAttachTranscript,
  callCancelConnect,
  callConnectMe,
  callRecord,
  callStart,
  callUpdateStatus,
} from './call';
import { userAboutSet } from './user-about';
import { userPhoneRecordCall, userPhoneStartVerification, userPhoneVerify } from './user-phone';
import { callRingsSet } from './call-rings';
import { accountDelete, accountNoteDeleted, assistantConsent } from './account';
import { companyCreate } from './company.create';
import { companyRestore } from './company.restore';
import { companyUpdate } from './company.update';
import { fileBeginUpload, fileConfirm, fileDelete, fileLock, fileStore } from './file';
import { fileSaveText } from './file-text';
import { importCancel, importCreate, importStart } from './import';
import { invitationAccept } from './invitation.accept';
import { invitationResend } from './invitation.resend';
import { invitationRevoke } from './invitation.revoke';
import { leadArchive, leadRestore } from './lead.archive';
import { leadCreate } from './lead.create';
import { leadCatchUp } from './lead.catch_up';
import { leadMoveStage } from './lead.move_stage';
import { leadWaitForOutcome } from './lead.wait_for_outcome';
import { leadSetNextAction } from './lead.set_next_action';
import { leadUpdate } from './lead.update';
import { membershipChangeRole } from './membership.change_role';
import { permissionReset, permissionSetMember, permissionSetRole } from './permission';
import { membershipInvite } from './membership.invite';
import { membershipRemove } from './membership.remove';
import { organizationAddOwner } from './organization.add_owner';
import { organizationCreate } from './organization.create';
import { personArchive } from './person.archive';
import { personCreate } from './person.create';
import { personMerge } from './person.merge';
import { personRestore } from './person.restore';
import { personUpdate } from './person.update';
import { pipelineArchive } from './pipeline.archive';
import { pipelineCreate } from './pipeline.create';
import { pipelineUpdate } from './pipeline.update';
import { recordAssign, recordUnassign } from './record.assign';
import { recordAddTag, recordRemoveTag, recordSetTags } from './record.set_tags';
import { stageCreate } from './stage.create';
import { stageDelete } from './stage.delete';
import { stageReorder } from './stage.reorder';
import { stageUpdate } from './stage.update';
import { tagCreate } from './tag.create';
import { tagDelete } from './tag.delete';
import { tagUpdate } from './tag.update';
import { taskComplete, taskCreate, taskDelete, taskReopen, taskUpdate } from './task';
import { userUpdateProfile } from './user.update_profile';
import { workspaceCreate } from './workspace.create';
import { workspaceDelete } from './workspace.delete';
import { workspaceJoin } from './workspace.join';
import { workspaceUpdate } from './workspace.update';
import {
  workflowArchive,
  workflowCreate,
  workflowPause,
  workflowProposalApply,
  workflowProposalCreate,
  workflowProposalMarkApplied,
  workflowPublish,
  workflowRename,
  workflowRestoreVersion,
  workflowResume,
  workflowSaveDraft,
  workflowTest,
} from './workflow';
import {
  workflowDecideApproval,
  workflowEnrol,
  workflowRemoveContact,
  workflowRetryStep,
  workflowSkipStep,
  workflowStopRun,
} from './workflow-run';
import {
  knowledgePackCreate,
  knowledgePackPush,
  knowledgePackUpdate,
  workflowTemplateApplyUpdate,
  workflowTemplateCreate,
  workflowTemplateCreateFromWorkflow,
  workflowTemplateInstall,
  workflowTemplatePublish,
  workflowTemplatePush,
  workflowTemplateRename,
  workflowTemplateSaveDraft,
} from './workflow-template';
import {
  knowledgeDocumentAdd,
  knowledgeDocumentBeginUpload,
  knowledgeDocumentSaveText,
  knowledgeItemArchive,
  knowledgeItemCreate,
  knowledgeItemImportFaqs,
  knowledgeItemPublish,
  knowledgeItemRecordUse,
  knowledgeItemUpdate,
  knowledgeProfileUpdate,
  knowledgeScanStart,
  knowledgeSourceSet,
  knowledgeSuggestionAccept,
  knowledgeSuggestionPropose,
  knowledgeSuggestionReject,
} from './knowledge';
import { offerArchive, offerCreate, offerUpdate } from './offer';
import {
  mainOfferDiscardDraft,
  mainOfferPublish,
  mainOfferSaveDirection,
  mainOfferSaveDraft,
  mainOfferSaveList,
  mainOfferSaveNames,
  mainOfferScoreSave,
  mainOfferTryApply,
  mainOfferTrySave,
} from './main-offer';
import {
  partnerAdd,
  partnerCommissionNote,
  partnerCommissionTakeBack,
  partnerCommissionGiveBack,
  partnerCommissionDisputeNote,
  portalPartnerAcceptTerms,
  partnerReferralNote,
  partnerReferralSet,
  partnersSaveSettings,
  partnerUpdate,
} from './partners';
import { chatCheckCodeForCustomer, chatSendCodeForCustomer } from './chat-verify';
import { callCheckCodeForCustomer, callSendCodeForCustomer } from './call-verify';
import {
  portalAccessGive,
  portalAccessRevoke,
  portalCheckCode,
  portalSendCode,
  portalSessionEnd,
  portalSessionSeen,
} from './portal-access';
import { portalFileCommands } from './portal-files';
import { portalMessageCommands } from './portal-messages';
import { jobAddVisit, jobSetStatus } from './job';
import {
  aiTeammateCreate,
  aiTeammateDecideDraft,
  aiTeammateRestore,
  aiTeammateRetry,
  aiTeammateSaveConfig,
  aiTeammateSendDraft,
  aiTeammateSetStatus,
} from './ai-team';
import { aiSetupFinish, aiSetupNoteFound, aiSetupSave } from './ai-setup';
import { onboardingSetupFinish, onboardingSetupSave } from './onboarding-setup';
import {
  lookBeginUpload,
  lookFind,
  lookNoteUpload,
  lookNoteWebsite,
  lookSet,
  lookUseUpload,
} from './look';
import {
  pictureBeginUpload,
  pictureNoteMade,
  pictureRemove,
  pictureStore,
  pictureUpdate,
  pictureUseUpload,
} from './picture';
import {
  aiSetupTemplateDelete,
  aiSetupTemplateRename,
  aiSetupTemplateSave,
} from './ai-setup-template';
import {
  appointmentBookForCustomer,
  attendeeCancelForCustomer,
  attendeeRescheduleForCustomer,
  seriesBookForCustomer,
  waitlistJoinForCustomer,
  appointmentAddForCustomer,
} from './appointment-ai';
import {
  estimateAnswerForCustomer,
  estimateCreateForCustomer,
  invoiceCreateForCustomer,
  subscriptionStartForCustomer,
} from './money-ai';
import {
  conversationHandOff,
  conversationHandToAi,
  conversationPickUp,
  conversationTakeOver,
} from './conversation-handling';
import { personHandBack, personNoteByHand, personTakeOver } from './person-hands';
import { indeedApplicantReceive, intakeSubmit } from './intake';
import {
  intakeSourceArchive,
  intakeSourceCreate,
  intakeSourceRotateKey,
  intakeSourceUpdate,
} from './intake-source';
import { leadRecordAnswers } from './lead.record_answers';
import {
  chatWidgetCreate,
  chatWidgetHideUntilTexting,
  chatWidgetPause,
  chatWidgetRecordSeen,
  chatWidgetResume,
  chatWidgetRotateKey,
  chatWidgetUpdate,
} from './chat-widget';
import { chatSetupSave } from './chat-setup';
import { facebookSetupSave } from './facebook-setup';
import { myCalendarSetupSave } from './my-calendar-setup';
import {
  chatBlockVisitor,
  chatIdentify,
  chatMarkRead,
  chatMarkSent,
  chatReceive,
  chatUnblockVisitor,
  chatVisitorRecordSeen,
  chatVisitorResume,
  chatVisitorRotateToken,
  chatVisitorStart,
} from './chat';
import {
  attentionAssign,
  attentionCancelAuto,
  attentionDismiss,
  attentionLetHandle,
  attentionMarkDone,
  attentionRecordAuto,
  attentionRestore,
  attentionSaveSettings,
  attentionSnooze,
  attentionUnsnooze,
} from './attention';
import { automationsSaveSettings } from './automations';
import { referralCreateLead } from './referral';
import { teammateLessonApply, teammateLessonDismiss } from './teammate-lesson';
import { aiTeammateAnswerFeedback, aiTeammateGiveFeedback } from './teammate-feedback';
import {
  teammateInstructionCreate,
  teammateInstructionDelete,
  teammateInstructionUpdate,
} from './teammate-instruction';
import { funnelCommands } from './funnel';
import { maintenanceSetSchedule } from './maintenance';
import { attendeeConfirm, attendeeConfirmByCall, attendeeConfirmOnline } from './attendee-confirm';
import { attendeeSetAttendance } from './attendance';
import { aiCallCommands } from './ai-call';
import { socialCommands } from './social';
import { metaLeadCommands } from './meta-lead';
import { paymentConnectionCommands } from './payment-connection';
import { campaignCommands } from './campaign';
import { contactAiCommands } from './contact-ai';
import {
  moneySaveSettings,
  planArchive,
  planCreate,
  planUpdate,
  productArchive,
  productCreate,
  productUpdate,
} from './money-catalog';
import { estimateCommands } from './estimate';
import { invoiceCommands } from './invoice';
import { orderCommands } from './order';
import { paymentCommands } from './payment';
import { partnerPayoutCommands } from './partner-payouts';
import { subscriptionCommands } from './subscription';
import { foundingCommands } from './founding';
import { billingCommands } from './billing';
import { billingStaffCommands } from './billing-staff';
import { affiliateCommands } from './affiliates';
import { walletCommands } from './wallet';
import { phoneModelCommands } from './phone-model';
import { phoneListenerCommands } from './phone-listener';
import { problemReportCommands } from './problem-report';
import { ownBusinessCommands } from './own-business';
import { videoCallsSwitchCommands } from './video-calls-switch';
import { mailFolderCommands } from './mail-folder';
import { inboxFolderCommands } from './inbox-folder';
import { ownMailDraftCommands } from './own-mail-draft';
import { aiProviderCommands } from './ai-provider';
import { pushDeviceRegister, pushDeviceRemove } from './push-device';
import { webPushSubscribe, webPushUnsubscribe } from './web-push';
import { notificationCommands } from './notification';
import { extensionSignInAnswer } from './extension-sign-in';
import {
  onboardingAsYouGo,
  onboardingFinish,
  onboardingRemind,
  onboardingSaveAnswers,
  onboardingSendLink,
  onboardingSetEnabled,
  onboardingSetView,
  onboardingSkip,
} from './onboarding';
import { migrationCommands } from './migration';

import { addonLifecycleCommands } from './addon';
import { ADDON_CATALOG } from '../addons/catalog';
import { ADDON_SERVER_MODULES } from '../addons/modules';

/**
 * Installing, turning on and off, uninstalling and deleting add-ons' data, over the real catalogue (0108). The
 * modules are for the shapes of their settings, which a save is checked against.
 */
const addonCommands = addonLifecycleCommands(ADDON_CATALOG, ADDON_SERVER_MODULES);
export const {
  install: addonInstall,
  enable: addonEnable,
  disable: addonDisable,
  uninstall: addonUninstall,
  purge: addonPurge,
  startFresh: addonStartFresh,
  saveSettings: addonSaveSettings,
  saveMySettings: addonSaveMySettings,
  dismissSuggestion: addonDismissSuggestion,
} = addonCommands;
export { addonLifecycleCommands, ADDON_MOVE_EVENTS } from './addon';

import { addonRoadmapCommands } from './addon-roadmap';

/** Voting on what's next: a business's vote, Home's note set aside, and the team's pick (0109). */
export const {
  vote: addonVote,
  unvote: addonUnvote,
  markNewsSeen: addonMarkNewsSeen,
  choosePick: addonPickChoose,
} = addonRoadmapCommands(ADDON_CATALOG);
export { addonRoadmapCommands } from './addon-roadmap';

import { addonBillingCommands } from './addon-billing';

/** Paying for a paid add-on: turning it off at the end of what's paid, keeping it, and the worker's half (20261027028500). */
export const {
  stop: addonBillingStop,
  keep: addonBillingKeep,
  recordCharge: addonBillingRecordCharge,
  turnOff: addonBillingTurnOff,
} = addonBillingCommands(ADDON_CATALOG);
export { addonBillingCommands } from './addon-billing';

import { addonGrantCommands } from './addon-grant';

/** Staff handing one business an add-on still being built, to try it (Real Estate, step 2). */
export const { give: addonGrantGive, takeBack: addonGrantTakeBack } =
  addonGrantCommands(ADDON_CATALOG);
export { addonGrantCommands } from './addon-grant';

import { addonOfferCommands } from './addon-offer';

/** Admin → Add-on prices: what each add-on costs, whether it's on sale, and the Add-ons page's order (20261027040200). */
export const {
  save: addonOfferSave,
  setSelling: addonOfferSetSelling,
  arrange: addonOfferArrange,
  promote: addonOfferPromote,
  setAi: addonOfferSetAi,
} = addonOfferCommands(ADDON_CATALOG);
export { addonOfferCommands } from './addon-offer';

import { addonConnectionCommands } from './addon-connection';

/** An add-on's accounts at other services: kept by the worker, let go by a person, HandsFreeOS's own by staff. */
export const {
  save: addonConnectionSave,
  disconnect: addonConnectionDisconnect,
  health: addonConnectionHealth,
  webhook: addonConnectionWebhook,
  beginSignIn: addonConnectionBeginSignIn,
  endSignIn: addonConnectionEndSignIn,
  tokens: addonConnectionTokens,
  platform: addonConnectionPlatform,
} = addonConnectionCommands(ADDON_CATALOG);
export {
  addonConnectionCommands,
  connectorOf,
  CONNECTION_FAILURES_BEFORE_ERROR,
} from './addon-connection';

import { addonSealedCommands } from './addon-sealed';

/** Values an add-on keeps sealed (round seven): each time one is shown again, kept in the history. */
export const { viewed: addonSealedViewed } = addonSealedCommands(ADDON_CATALOG);
export { addonSealedCommands } from './addon-sealed';

export {
  conversationAssign,
  conversationArchive,
  conversationClose,
  conversationCloseAll,
  conversationLinkPerson,
  conversationMarkRead,
  conversationMarkUnread,
  conversationOpen,
  conversationReopen,
  conversationRestore,
  conversationSnooze,
  messageAttachMedia,
  messageCancelScheduled,
  messageReceive,
  messageReleaseScheduled,
  messageRetry,
  messageSend,
  messageRecordOptOut,
  messageUpdateStatus,
  personSetSmsConsent,
  phoneNumberActivate,
  phoneNumberBuy,
  phoneNumberFail,
  phoneNumberMarkReleased,
  phoneNumberRelease,
  phoneNumberSetCallerId,
  phoneNumberSetRecordingNotice,
  phoneNumberSetDefault,
  phoneNumberSetLabel,
  phoneNumberSetMembers,
  phoneNumberSetRouting,
  phoneUpdateSettings,
  phoneSetupSave,
  guidedSetupSaveDraft,
  guidedSetupClearDraft,
  registrationEnsureContactForm,
  registrationSubmit,
  registrationSaveDraft,
  registrationUpdateStatus,
  registrationRecordCheck,
  registrationRecordPolicy,
  registrationSiteCheckStart,
  registrationSiteCheckSavePages,
  registrationSaveSiteScreenshot,
  registrationRequestReview,
  registrationReviewApprove,
  registrationReviewSendBack,
  registrationSendReviewed,
  registrationEmailWebPerson,
  registrationRecordLetter,
  registrationAppealRequest,
  registrationAppealMarkSent,
  registrationAppealTurnDown,
  callAttachRecording,
  callAttachTranscript,
  callCancelConnect,
  callConnectMe,
  callRecord,
  callStart,
  callUpdateStatus,
  userPhoneRecordCall,
  userPhoneStartVerification,
  userPhoneVerify,
  callRingsSet,
  userAboutSet,
  accountDelete,
  accountNoteDeleted,
  assistantConsent,
  emailAddressCreate,
  emailAddressReassign,
  emailAddressRemove,
  emailAddressSetAiReads,
  emailAddressUpdate,
  emailSignatureSave,
  emailTeamSignatureSave,
  emailClaimUnmatched,
  emailDismissUnmatched,
  emailDomainAdd,
  emailDomainReceive,
  emailDomainRecord,
  emailDomainRecordInbound,
  emailDomainRecordReceiving,
  emailDomainRemove,
  emailDomainStopReceiving,
  emailDomainVerify,
  emailDomainSendSteps,
  emailSetupApply,
  emailSetupLookUp,
  emailSetupRecordLookup,
  emailSetupSave,
  emailSuppressionAdd,
  emailSuppressionRelease,
  mailboxActivate,
  mailboxConnect,
  mailboxDisconnect,
  mailboxFail,
  mailboxResync,
  activityDelete,
  activityLog,
  activityUpdate,
  companyArchive,
  companyCreate,
  companyRestore,
  companyUpdate,
  fileBeginUpload,
  fileConfirm,
  fileDelete,
  fileLock,
  fileStore,
  fileSaveText,
  importCancel,
  importCreate,
  importStart,
  invitationAccept,
  invitationResend,
  invitationRevoke,
  leadArchive,
  leadCatchUp,
  leadCreate,
  leadMoveStage,
  leadRestore,
  leadSetNextAction,
  leadUpdate,
  leadWaitForOutcome,
  membershipChangeRole,
  membershipInvite,
  membershipRemove,
  organizationAddOwner,
  organizationCreate,
  permissionReset,
  permissionSetMember,
  permissionSetRole,
  personArchive,
  personCreate,
  personMerge,
  personRestore,
  personUpdate,
  pipelineArchive,
  pipelineCreate,
  pipelineUpdate,
  recordAddTag,
  recordAssign,
  recordRemoveTag,
  recordSetTags,
  recordUnassign,
  stageCreate,
  stageDelete,
  stageReorder,
  stageUpdate,
  tagCreate,
  tagDelete,
  tagUpdate,
  taskComplete,
  taskCreate,
  taskDelete,
  taskReopen,
  taskUpdate,
  userUpdateProfile,
  workspaceCreate,
  workspaceJoin,
  workspaceUpdate,
  workspaceDelete,
  assistantThreadArchive,
  assistantThreadRename,
  assistantRoutineCreate,
  assistantRoutineUpdate,
  assistantRoutineDelete,
  assistantRoutineRecordRun,
  assistantRoutineRecordAlert,
  calendarCreate,
  calendarSave,
  calendarRestoreRevision,
  calendarSetStatus,
  calendarSetSlug,
  calendarSetEmbedSites,
  calendarUseDesignEverywhere,
  calendarSetupSave,
  chatSetupSave,
  facebookSetupSave,
  myCalendarSetupSave,
  serviceCreate,
  serviceUpdate,
  serviceArchive,
  resourceCreate,
  resourceUpdate,
  resourceArchive,
  territoryCreate,
  territoryUpdate,
  territoryDelete,
  bookingSiteUpdate,
  bookingSiteSetPage,
  scheduleSet,
  timeOffAdd,
  timeOffRemove,
  dayStartSet,
  appointmentCreate,
  appointmentUpdate,
  appointmentSetMeetingLink,
  appointmentMakeMeetingLink,
  appointmentAttachTranscript,
  appointmentReschedule,
  appointmentReassign,
  appointmentCancel,
  appointmentSetStatus,
  appointmentStillGoing,
  appointmentAddAttendee,
  appointmentRemoveAttendee,
  sessionPublish,
  seriesCreate,
  seriesCancel,
  waitlistAdd,
  waitlistRemove,
  appointmentBookOnline,
  attendeeRescheduleOnline,
  attendeeCancelOnline,
  bookingConfirmDeposit,
  bookingReleaseHold,
  waitlistJoinOnline,
};
export { hashInvitationToken } from './invitation.accept';
export { teammateViewEnd, teammateViewStart } from './teammate-view';
export { INVITATION_TTL_MS } from './membership.invite';
export { DEFAULT_STAGES } from './pipeline.create';

/** Explicit list on purpose: greppable, bundler-safe, and the order the docs list them in. */
export { emailReceive, emailSuppressionRecord };
export { videoLinkCreate, videoLinkStartUpload, videoLinkReceiveUpload };
export {
  videoLinkStarted,
  videoLinkTokenHash,
  videoUploadPath,
  fileUploadPath,
} from './video-link';
export { fileLinkCreate, leadSaveFileAnswer, fileFinishCopy };
export { storedFilePath } from './file';

export const commands: readonly CommandDef[] = [
  organizationCreate,
  workspaceCreate,
  workspaceJoin,
  workspaceUpdate,
  workspaceDelete,
  membershipInvite,
  invitationResend,
  invitationRevoke,
  invitationAccept,
  membershipChangeRole,
  membershipRemove,
  permissionSetRole,
  permissionSetMember,
  permissionReset,
  organizationAddOwner,
  userUpdateProfile,
  accountDelete,
  assistantConsent,
  accountNoteDeleted,
  pipelineCreate,
  pipelineUpdate,
  pipelineArchive,
  stageCreate,
  stageUpdate,
  stageReorder,
  stageDelete,
  companyCreate,
  companyUpdate,
  companyArchive,
  companyRestore,
  personCreate,
  personUpdate,
  personArchive,
  personRestore,
  personMerge,
  tagCreate,
  tagUpdate,
  tagDelete,
  recordSetTags,
  recordAddTag,
  recordRemoveTag,
  recordAssign,
  recordUnassign,
  leadCreate,
  leadUpdate,
  leadMoveStage,
  leadSetNextAction,
  leadArchive,
  leadRestore,
  taskCreate,
  taskUpdate,
  taskComplete,
  taskReopen,
  taskDelete,
  activityLog,
  activityUpdate,
  activityDelete,
  fileBeginUpload,
  fileConfirm,
  fileDelete,
  fileLock,
  fileStore,
  fileSaveText,
  importCreate,
  importStart,
  importCancel,
  phoneNumberBuy,
  phoneNumberRelease,
  phoneNumberSetRouting,
  phoneNumberSetCallerId,
  phoneNumberSetRecordingNotice,
  phoneNumberSetDefault,
  phoneNumberSetLabel,
  phoneNumberSetMembers,
  phoneUpdateSettings,
  phoneSetupSave,
  guidedSetupSaveDraft,
  guidedSetupClearDraft,
  phoneNumberActivate,
  phoneNumberFail,
  phoneNumberMarkReleased,
  registrationSubmit,
  registrationSaveDraft,
  registrationUpdateStatus,
  registrationRecordCheck,
  registrationRecordPolicy,
  registrationSiteCheckStart,
  registrationSiteCheckSavePages,
  registrationSaveSiteScreenshot,
  registrationRequestReview,
  registrationReviewApprove,
  registrationReviewSendBack,
  registrationSendReviewed,
  registrationEmailWebPerson,
  registrationEnsureContactForm,
  // 2026-11-30: the IRS letter, and appealing a brand turned down over a new EIN.
  registrationRecordLetter,
  registrationAppealRequest,
  registrationAppealMarkSent,
  registrationAppealTurnDown,
  conversationOpen,
  conversationMarkRead,
  conversationMarkUnread,
  conversationAssign,
  conversationSnooze,
  conversationArchive,
  conversationClose,
  conversationCloseAll,
  conversationReopen,
  conversationRestore,
  conversationLinkPerson,
  messageSend,
  messageRetry,
  messageCancelScheduled,
  messageReleaseScheduled,
  messageReceive,
  messageUpdateStatus,
  messageAttachMedia,
  videoLinkCreate,
  videoLinkStartUpload,
  videoLinkReceiveUpload,
  fileLinkCreate,
  leadSaveFileAnswer,
  fileFinishCopy,
  personSetSmsConsent,
  messageRecordOptOut,
  callStart,
  callRecord,
  callUpdateStatus,
  callAttachRecording,
  callAttachTranscript,
  callConnectMe,
  callCancelConnect,
  userPhoneStartVerification,
  userPhoneRecordCall,
  userPhoneVerify,
  callRingsSet,
  userAboutSet,
  emailDomainAdd,
  emailDomainVerify,
  emailDomainRemove,
  emailDomainRecord,
  emailDomainReceive,
  emailDomainStopReceiving,
  emailDomainRecordReceiving,
  emailDomainRecordInbound,
  emailAddressCreate,
  emailAddressReassign,
  emailAddressRemove,
  emailAddressSetAiReads,
  emailAddressUpdate,
  // Each person's own email signature, and a team address's own (20261027038000).
  emailSignatureSave,
  emailTeamSignatureSave,
  // The business email step: onboarding's "Your business email", and Home's card.
  emailSetupSave,
  emailDomainSendSteps,
  // The guided email setup: look a website name up, then everything at once on "Set it up".
  emailSetupLookUp,
  emailSetupRecordLookup,
  emailSetupApply,
  mailboxConnect,
  mailboxDisconnect,
  mailboxResync,
  mailboxActivate,
  mailboxFail,
  emailClaimUnmatched,
  emailDismissUnmatched,
  emailSuppressionAdd,
  emailSuppressionRelease,
  // Moving email threads between the Inbox, Other mail and Spam (M19).
  ...mailFolderCommands,
  ...inboxFolderCommands,
  ...ownMailDraftCommands,
  emailReceive,
  emailSuppressionRecord,
  assistantThreadRename,
  assistantThreadArchive,
  assistantRoutineCreate,
  assistantRoutineUpdate,
  assistantRoutineDelete,
  assistantRoutineRecordRun,
  assistantRoutineRecordAlert,
  calendarCreate,
  calendarSave,
  calendarRestoreRevision,
  calendarSetStatus,
  calendarSetSlug,
  calendarSetEmbedSites,
  calendarUseDesignEverywhere,
  calendarSetupSave,
  serviceCreate,
  serviceUpdate,
  serviceArchive,
  resourceCreate,
  resourceUpdate,
  resourceArchive,
  territoryCreate,
  territoryUpdate,
  territoryDelete,
  bookingSiteUpdate,
  bookingSiteSetPage,
  scheduleSet,
  timeOffAdd,
  timeOffRemove,
  dayStartSet,
  appointmentCreate,
  appointmentUpdate,
  appointmentSetMeetingLink,
  appointmentMakeMeetingLink,
  appointmentAttachTranscript,
  appointmentReschedule,
  appointmentReassign,
  appointmentCancel,
  appointmentSetStatus,
  appointmentStillGoing,
  appointmentAddAttendee,
  appointmentRemoveAttendee,
  sessionPublish,
  seriesCreate,
  seriesCancel,
  waitlistAdd,
  waitlistRemove,
  appointmentBookOnline,
  attendeeRescheduleOnline,
  attendeeCancelOnline,
  bookingConfirmDeposit,
  bookingReleaseHold,
  waitlistJoinOnline,
  ...calendarConnectionCommands,
  ...meetingConnectionCommands,
  ...liveMeetingCommands,
  // HandsFreeOS video calls (docs/video-calls.md).
  ...videoCallCommands,
  // Webinars: a session's call (HANDSFREEOS_WEBINARS_IMPLEMENTATION_PLAN.md).
  ...webinarCommands,
  ...webinarScheduleCommands,
  // Live polls in a call (part 2).
  ...videoCallPollCommands,
  // Who to follow up with after one (part 5).
  ...videoCallLeadCommands,
  // A call's chat, kept whatever its AI notes (20261027022800).
  ...videoCallChatCommands,
  ...callSuggestionCommands,
  attendeeRecordReminder,
  waitlistPromote,
  waitlistOffer,
  waitlistExpire,
  waitlistClaimOnline,
  workflowCreate,
  workflowSaveDraft,
  workflowRename,
  workflowPublish,
  workflowPause,
  workflowResume,
  workflowArchive,
  workflowRestoreVersion,
  workflowTest,
  workflowEnrol,
  workflowRemoveContact,
  workflowStopRun,
  workflowDecideApproval,
  workflowRetryStep,
  workflowSkipStep,
  workflowProposalApply,
  workflowProposalCreate,
  workflowProposalMarkApplied,
  workflowTemplateCreateFromWorkflow,
  workflowTemplatePublish,
  workflowTemplatePush,
  workflowTemplateSaveDraft,
  workflowTemplateInstall,
  workflowTemplateApplyUpdate,
  workflowTemplateCreate,
  workflowTemplateRename,
  knowledgePackCreate,
  knowledgePackUpdate,
  knowledgePackPush,
  knowledgeProfileUpdate,
  knowledgeItemCreate,
  knowledgeItemUpdate,
  knowledgeItemPublish,
  knowledgeItemArchive,
  offerCreate,
  offerUpdate,
  offerArchive,
  mainOfferSaveDraft,
  mainOfferDiscardDraft,
  mainOfferScoreSave,
  mainOfferPublish,
  mainOfferSaveDirection,
  mainOfferSaveNames,
  mainOfferSaveList,
  mainOfferTrySave,
  mainOfferTryApply,
  // Partners (HANDSFREEOS_PARTNERS_IMPLEMENTATION_PLAN.md, stage 2).
  partnersSaveSettings,
  partnerAdd,
  partnerUpdate,
  partnerReferralSet,
  partnerReferralNote,
  partnerCommissionNote,
  partnerCommissionTakeBack,
  partnerCommissionGiveBack,
  partnerCommissionDisputeNote,
  portalPartnerAcceptTerms,
  // Paying partners (stage 3).
  ...partnerPayoutCommands,
  knowledgeItemImportFaqs,
  knowledgeDocumentBeginUpload,
  knowledgeDocumentAdd,
  knowledgeDocumentSaveText,
  knowledgeSourceSet,
  knowledgeScanStart,
  knowledgeSuggestionAccept,
  knowledgeSuggestionReject,
  knowledgeSuggestionPropose,
  knowledgeItemRecordUse,
  leadRecordAnswers,
  conversationHandOff,
  conversationTakeOver,
  conversationHandToAi,
  conversationPickUp,
  personTakeOver,
  personNoteByHand,
  personHandBack,
  aiTeammateCreate,
  aiTeammateSaveConfig,
  aiTeammateRestore,
  aiTeammateSetStatus,
  aiTeammateDecideDraft,
  aiTeammateSendDraft,
  aiTeammateRetry,
  aiSetupSave,
  aiSetupFinish,
  aiSetupNoteFound,
  aiSetupTemplateSave,
  aiSetupTemplateRename,
  aiSetupTemplateDelete,
  appointmentBookForCustomer,
  attendeeRescheduleForCustomer,
  attendeeCancelForCustomer,
  seriesBookForCustomer,
  waitlistJoinForCustomer,
  appointmentAddForCustomer,
  jobSetStatus,
  jobAddVisit,
  invoiceCreateForCustomer,
  estimateCreateForCustomer,
  estimateAnswerForCustomer,
  subscriptionStartForCustomer,
  chatSendCodeForCustomer,
  chatCheckCodeForCustomer,
  callSendCodeForCustomer,
  callCheckCodeForCustomer,
  portalAccessGive,
  portalAccessRevoke,
  portalSendCode,
  portalCheckCode,
  portalSessionSeen,
  portalSessionEnd,
  // Files in a customer's portal (round two, step 4).
  ...portalFileCommands,
  // Messages in a customer's portal (round two, step 5).
  ...portalMessageCommands,
  intakeSourceCreate,
  intakeSourceUpdate,
  intakeSourceRotateKey,
  intakeSourceArchive,
  intakeSubmit,
  indeedApplicantReceive,
  chatWidgetCreate,
  chatWidgetUpdate,
  chatSetupSave,
  facebookSetupSave,
  myCalendarSetupSave,
  chatWidgetPause,
  chatWidgetResume,
  chatWidgetHideUntilTexting,
  chatWidgetRotateKey,
  chatWidgetRecordSeen,
  chatVisitorStart,
  chatVisitorResume,
  chatVisitorRotateToken,
  chatVisitorRecordSeen,
  chatReceive,
  chatIdentify,
  chatMarkSent,
  chatMarkRead,
  chatBlockVisitor,
  chatUnblockVisitor,
  attentionSnooze,
  attentionUnsnooze,
  attentionDismiss,
  attentionMarkDone,
  attentionRestore,
  attentionAssign,
  attentionLetHandle,
  attentionCancelAuto,
  attentionSaveSettings,
  attentionRecordAuto,
  automationsSaveSettings,
  referralCreateLead,
  teammateLessonApply,
  teammateLessonDismiss,
  // Feedback on the AI teammate's replies, and its Instructions list (20261027006700).
  aiTeammateGiveFeedback,
  aiTeammateAnswerFeedback,
  teammateInstructionCreate,
  teammateInstructionUpdate,
  teammateInstructionDelete,
  // Funnels: the steps the AI teammate takes people through (20261027012000).
  ...funnelCommands,
  ...campaignCommands,
  ...aiCallCommands,
  // The AI's pass over the whole customer list, putting tags on and off (0107).
  ...contactAiCommands,
  maintenanceSetSchedule,
  leadCatchUp,
  // A deal a person marks won or lost themselves: Social Outreach's from a demo (20261027015700).
  leadWaitForOutcome,
  attendeeConfirm,
  attendeeConfirmOnline,
  attendeeSetAttendance,
  attendeeConfirmByCall,
  productCreate,
  productUpdate,
  productArchive,
  planCreate,
  planUpdate,
  planArchive,
  ...paymentConnectionCommands,
  ...estimateCommands,
  ...invoiceCommands,
  // Orders (product sellers, 20261027034500).
  ...orderCommands,
  ...paymentCommands,
  ...subscriptionCommands,
  ...walletCommands,
  ...foundingCommands,
  ...billingCommands,
  ...billingStaffCommands,
  // HandsFreeOS's own affiliate program (20261027014000).
  ...affiliateCommands,
  ...phoneModelCommands,
  ...phoneListenerCommands,
  // HandsFreeOS's own business, the one that may use handsfreeos.com for its email (M19).
  ...ownBusinessCommands,
  // HandsFreeOS video calls on or off for one business; every business starts with them on (docs/video-calls.md).
  ...videoCallsSwitchCommands,
  // Which AI answers: Claude, or OpenAI while Claude is in trouble.
  ...aiProviderCommands,
  // What our own tools saw when something didn't go, and staff marking it handled (20261027008100).
  ...problemReportCommands,
  moneySaveSettings,
  pushDeviceRegister,
  pushDeviceRemove,
  webPushSubscribe,
  webPushUnsubscribe,
  // Notifications under the bell: opened, and pressed (20261027012600).
  ...notificationCommands,
  // Approving an extension sign-in from the phone or the web (20261027002910).
  extensionSignInAnswer,
  ...migrationCommands,
  ...supportTicketCommands,
  ...supportStaffCommands,
  // Viewing the app as a teammate, read-only (20261018000100).
  ...teammateViewCommands,
  ...formCommands,
  // Documents to sign (20261027015200).
  ...documentTemplateCommands,
  ...documentCommands,
  ...templateCommands,
  ...reviewCommands,
  // Asking for reviews on their own (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 2).
  ...reviewAskCommands,
  // Reviews on the business's own website (part 4).
  ...reviewWidgetCommands,
  ...formResponseCommands,
  ...portCommands,
  // Numbers already in Twilio: a business's own account, or GoHighLevel's LC Phone (20261010000900).
  ...numberImportCommands,
  ...twilioConnectionCommands,
  // Phone & texting on or off: the business's own Twilio subaccount, made or closed on request.
  ...telephonyAccountCommands,
  ...inboxVisibilityCommands,
  ...brandedDomainCommands,
  // Relationships (0101): fields for every kind of record, the kinds a business makes up, and how records relate.
  ...customFieldCommands,
  ...customRecordCommands,
  // Who is on a record kept to its people (Real Estate step 4).
  ...customRecordTeamCommands,
  // Legal holds on records (Real Estate round six).
  ...recordHoldCommands,
  // Deleting customers, conversations and bookings for good, through the 30-day Deleted bin (20261027000400).
  ...binCommands,
  // Check-ins: a person's safety when they're alone at a customer's place (round six).
  ...safetyCommands,
  // HandsFreeOS support let into private records (Real Estate step 4).
  ...supportAccessCommands,
  // Practice businesses for Admin → Try onboarding (20261027027400).
  ...practiceCommands,
  // Admin → Money (20261027039800): what's left with a provider, typed in.
  ...adminMoneyCommands,
  // Admin → Broadcasts (20261027039900): emails and notifications from HandsFreeOS to the people who use it.
  ...adminBroadcastCommands,
  // Saying you've seen an add-on's alert, from its Home card (Real Estate step 5).
  ...addonAlertCommands,
  // Ideas an add-on's AI left, answered with Yes or Not now, and each add-on's switch (the add-on teamwork plan, round 2).
  ...addonIdeaCommands,
  ...relationshipCommands,
  // Ideas, the roadmap and What's new (0102).
  ...ideaCommands,
  ...expenseCommands,
  // A business's RCS sender: connected, paused, looked at again and let go (0103).
  ...rcsCommands,
  ...rcsRequestCommands,
  ...textingFeeCommands,
  // Facebook Messenger and Instagram: the Pages and accounts, their messages, and the ads that start them (20261025000100).
  ...socialCommands,
  ...metaLeadCommands,
  // Add-ons: installing, turning on and off, uninstalling, deleting their data, starting fresh, their settings (0108).
  addonInstall,
  addonEnable,
  addonDisable,
  addonUninstall,
  addonPurge,
  addonStartFresh,
  addonSaveSettings,
  addonSaveMySettings,
  addonDismissSuggestion,
  // Voting on what's next (0109).
  addonVote,
  addonUnvote,
  addonMarkNewsSeen,
  addonPickChoose,
  // Paying for a paid add-on (20261027028500).
  addonBillingStop,
  addonBillingKeep,
  addonBillingRecordCharge,
  addonBillingTurnOff,
  // Staff handing a business an add-on to try (Real Estate, step 2).
  addonGrantGive,
  addonGrantTakeBack,
  // Admin → Add-on prices (20261027040200).
  addonOfferSave,
  addonOfferSetSelling,
  addonOfferArrange,
  addonOfferPromote,
  addonOfferSetAi,
  // An add-on's accounts at other services (round five).
  addonConnectionSave,
  addonConnectionDisconnect,
  addonConnectionHealth,
  addonConnectionWebhook,
  addonConnectionBeginSignIn,
  addonConnectionEndSignIn,
  addonConnectionTokens,
  addonConnectionPlatform,
  // A sealed value shown again (round seven).
  addonSealedViewed,
  // Getting started.
  onboardingSaveAnswers,
  onboardingSkip,
  onboardingAsYouGo,
  onboardingSetView,
  onboardingFinish,
  onboardingSendLink,
  onboardingSetEnabled,
  onboardingRemind,
  // The onboarding setup: the guided questions a new business goes through.
  onboardingSetupSave,
  onboardingSetupFinish,
  // The business's logo and colour, on its booking page, website chat, invoices and emails.
  lookBeginUpload,
  lookUseUpload,
  lookSet,
  lookFind,
  lookNoteWebsite,
  lookNoteUpload,
  // Your pictures: the business's library for its forms, booking pages, emails, chat and invoices.
  pictureBeginUpload,
  pictureUseUpload,
  pictureUpdate,
  pictureRemove,
  pictureNoteMade,
  pictureStore,
] as unknown as readonly CommandDef[];
export { callPreview } from './call';
export { VERIFY_CALLS_PER_DAY, VERIFY_CALLS_PER_HOUR } from './user-phone';
export { attendeeFromPerson } from './appointment';
export { validateIntake } from './appointment-online';
export { DEPOSIT_HOLD_JOB, depositHoldKey, holdState } from './appointment-online';
export * from './calendar-connection';
export * from './admin-money';
export * from './admin-broadcasts';
export * from './meeting-connection';
export * from './live-meeting';
export * from './video-call';
export * from './webinar';
export * from './webinar-schedule';
export * from './video-call-poll';
export * from './video-call-leads';
export * from './video-call-chat';
export * from './call-suggestion';
export * from './number-import';
export * from './twilio-connection';
export * from './social';
export * from './meta-lead';
export * from './telephony-account';
export * from './reminder';
export * from './waitlist-offer';
export * from './form';
export * from './document';
export * from './document-template';
export * from './template';
export * from './review';
export * from './review-ask';
export * from './review-widget';
export * from './form-response';
export * from './workflow';
export * from './workflow-run';
export * from './workflow-template';
export * from './knowledge';
export * from './ai-team';
export * from './ai-setup';
export * from './ai-setup-template';
export * from './appointment-ai';
export * from './money-ai';
export * from './offer';
export * from './main-offer';
export * from './partners';
export * from './partner-payouts';
export * from './affiliates';
export * from './chat-verify';
export * from './call-verify';
export * from './portal-access';
export * from './portal-files';
export * from './portal-messages';
export * from './conversation-handling';
export * from './person-hands';
export { leadRecordAnswers } from './lead.record_answers';
export * from './chat-widget';
export * from './intake-source';
export * from './onboarding';
export * from './onboarding-setup';
export * from './look';
export * from './picture';
export * from './intake';
export * from './chat';
export * from './attention';
export * from './automations';
export * from './referral';
export * from './teammate-lesson';
export * from './teammate-feedback';
export * from './teammate-instruction';
export * from './funnel';
export * from './campaign';
export * from './ai-call';
export * from './contact-ai';
export * from './maintenance';
export * from './attendee-confirm';
export * from './attendance';
export * from './payment-connection';
export * from './money-catalog';
export * from './estimate';
export * from './invoice';
export * from './payment';
export * from './subscription';
export * from './wallet';
export * from './money-shared';
export * from './push-device';
export * from './web-push';
export * from './notification';
export * from './extension-sign-in';
export * from './migration';
export * from './support';
export * from './support-staff';
export * from './port';
export * from './rcs';
export * from './rcs-request';
export * from './texting-fee';
export * from './inbox-visibility';
export * from './branded-domain';
export * from './founding';
export * from './billing';
export * from './billing-staff';
export * from './phone-model';
export * from './phone-listener';
export * from './problem-report';
export * from './own-business';
export * from './video-calls-switch';
export * from './mail-folder';
export * from './inbox-folder';
export * from './own-mail-draft';
export * from './ai-provider';
export * from './job';
export * from './order';
export * from './custom-field';
export * from './custom-record';
export * from './relationship';
export * from './ideas';
