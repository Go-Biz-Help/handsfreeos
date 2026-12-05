import type { QueryDef } from '../kernel/types';
import { portalAccessGet } from '../commands/portal-access';
import { portalQueries } from './portal';
import { portalFileQueries } from '../commands/portal-files';
import { portalMessageQueries } from '../commands/portal-messages';
import { formQueries } from './form';
import { orderQueries } from './order';
export { orderList, orderGet } from './order';
import { documentQueries } from './document';
import { campaignQueries } from './campaign';
import { contactAiQueries } from './contact-ai';
import { maintenanceForPerson } from './maintenance';
import { callRingsGet } from './call-rings';
import { reviewQueries } from './review';
import { reviewAskQueries } from './review-ask';
import { reviewWidgetQueries } from './review-widget';
import { relationshipQueries } from './relationship';
import { supportAccessList } from './support-access';
import { recordHoldQueries } from './record-hold';
import { binQueries } from './bin';
export { binList, binPreview } from './bin';
import { searchEverything, searchKind } from './search';
export { searchEverything, searchKind } from './search';
import { keyboardBusiness, keyboardSearch } from './keyboard';
export { keyboardBusiness, keyboardSearch } from './keyboard';
import { safetyQueries } from './safety';
import { templateQueries } from './template';
import { platformQueries } from './platform';
import { problemReportQueries } from './problem-reports';
import { assistantLedgerQueries } from './assistant-ledger';
import { teammateViewQueries } from './teammate-view';
import { foundingQueries } from './founding';
import { billingQueries } from './billing';
import { affiliateQueries } from './affiliates';
import { supportQueries } from './support';
import { practiceQueries } from './practice';
import { adminMoneyQueries } from './admin-money';
import { adminBroadcastQueries } from './admin-broadcasts';
import { ideaQueries } from './ideas';
import { onboardingClients, onboardingStatus, platformOnboardingCounts } from './onboarding';
import {
  accountDeletionCheck,
  pushDeviceList,
  userAboutGet,
  userPhoneGet,
  webPushKey,
  webPushList,
} from './account';
import { notificationList, notificationQueries } from './notification';
import { aiTeammateActivity, aiTeammateDraftList, aiTeammateGet } from './ai-team';
import {
  aiTeammateFeedbackList,
  aiTeammateReview,
  teammateInstructionList,
} from './teammate-feedback';
import { funnelQueries } from './funnel';
import { aiSetupGet, aiSetupTemplateList } from './ai-setup';
import { onboardingSetupGet } from './onboarding-setup';
import {
  attentionForRecord,
  attentionList,
  attentionPreviewHandle,
  attentionSettingsGet,
  attentionSummary,
} from './attention';
import { assistantThreadGet, assistantThreadList } from './assistant';
import { assistantRoutineList } from './assistant-routine';
import { expenseList, moneyInAndOut } from './expense';
export * from './expense';
import { pictureList } from './picture';
export * from './picture';
import { chatWidgetGet, chatWidgetList } from './chat';
import { auditList } from './audit.list';
import { appointmentTranscriptList, meetingConnectionList } from '../commands/meeting-connection';
import { liveMeetingAccountMine } from '../commands/live-meeting';
import { videoCallQueries } from '../commands/video-call';
import { videoCallPollQueries } from '../commands/video-call-poll';
import { videoCallLeadQueries } from '../commands/video-call-leads';
import { videoCallChatQueries } from '../commands/video-call-chat';
import { callSuggestionList } from '../commands/call-suggestion';
import {
  appointmentGet,
  appointmentList,
  bookingSiteGet,
  calendarAvailability,
  calendarConnectionList,
  calendarGet,
  calendarList,
  resourceList,
  scheduleTeam,
  dayStartGet,
  serviceList,
  territoryList,
  waitlistList,
} from './calendar';
import { companyGet, companyList } from './company';
import {
  crmFindMatches,
  crmMetrics,
  crmSummary,
  fileFingerprints,
  fileList,
  importGet,
  importList,
  tagList,
} from './crm-misc';
import {
  callLog,
  conversationGet,
  conversationThread,
  inboxList,
  inboxSummary,
  messageGet,
} from './inbox';
import {
  emailSenderRuleList,
  emailSetupStatus,
  emailSuppressionList,
  emailUnmatchedList,
} from './email';
import { emailComposeOptions } from './email-compose';
import { emailSignatureGet } from './email-signature';
import { emailSetupGet } from './email-setup';
import { invitationPreview } from './invitation.preview';
import { intakeList } from './intake';
import { phoneSetupStatus } from './phone';
import { brandedDomainGet } from './branded-domain';
import { numberPortList } from './port';
import { guidedSetupGetDraft } from './guided-setup';
import { myCalendarSetupGet } from './my-calendar-setup';
import {
  registrationGetDraft,
  registrationGetPolicies,
  registrationLastCheck,
  registrationAppealForStaff,
  registrationAppealGet,
  registrationLetterGet,
  registrationReviewForStaff,
  registrationReviewGet,
} from './registration';
import { numberImportList, twilioConnectionList } from './number-import';
import { attributionList, metaAccountList, metaAccountTestMessages } from './social';
import { leadBoard, leadGet, leadList } from './lead';
import { me } from './me';
import { extensionSignInPending } from './extension-sign-in';
import { personGet, personList } from './person';
import { personInHands } from './person-hands';
import { pipelineList } from './pipeline.list';
import { taskList } from './task.list';
import { timelineList } from './timeline.list';
import { activityGet } from './activity.get';
import { workspaceGet } from './workspace.get';
import { workspaceInvitations } from './workspace.invitations';
import { workspaceMembers } from './workspace.members';
import { permissionSettings } from './permission';
import { migrationQueries } from './migration';
import { walletQueries } from './wallet';
import { offerList } from './offer';
import { mainOfferGet, mainOfferTryList, mainOfferVersionList } from './main-offer';
import {
  partnerGet,
  partnerList,
  partnerOfPerson,
  partnersSettings,
  portalPartner,
} from './partners';
import { partnerPayoutGet, partnerPayouts, platformPartnerPayoutsGet } from './partner-payouts';
import {
  workflowApprovalList,
  workflowCatalogs,
  workflowGet,
  workflowList,
  workflowProposalGet,
  workflowRunGet,
  workflowRunList,
  workflowStats,
  workflowTemplateGet,
  workflowTemplateList,
  workflowVersionGet,
} from './workflow';
import {
  estimateGet,
  estimateList,
  invoiceGet,
  invoiceList,
  moneyForRecord,
  moneySettingsGet,
  moneySummary,
  paymentConnectionList,
  paymentList,
  planList,
  productList,
  subscriptionGet,
  subscriptionList,
} from './money';
import {
  knowledgeItemGet,
  knowledgeItemList,
  knowledgePackList,
  knowledgeProfileGet,
  knowledgeScanGet,
  knowledgeSearch,
  knowledgeSuggestionList,
} from './knowledge';

export {
  accountDeletionCheck,
  callRingsGet,
  pushDeviceList,
  webPushKey,
  webPushList,
  notificationList,
  userPhoneGet,
  userAboutGet,
  conversationGet,
  conversationThread,
  callLog,
  inboxList,
  inboxSummary,
  messageGet,
  emailSetupStatus,
  emailSetupGet,
  emailSuppressionList,
  emailUnmatchedList,
  emailSenderRuleList,
  intakeList,
  phoneSetupStatus,
  numberPortList,
  guidedSetupGetDraft,
  myCalendarSetupGet,
  registrationGetDraft,
  registrationGetPolicies,
  registrationLastCheck,
  registrationReviewGet,
  registrationReviewForStaff,
  registrationLetterGet,
  registrationAppealGet,
  registrationAppealForStaff,
  brandedDomainGet,
  assistantThreadGet,
  assistantThreadList,
  assistantRoutineList,
  auditList,
  companyGet,
  companyList,
  crmFindMatches,
  crmMetrics,
  crmSummary,
  fileList,
  fileFingerprints,
  importGet,
  importList,
  invitationPreview,
  leadBoard,
  leadGet,
  leadList,
  me,
  personGet,
  personList,
  personInHands,
  pipelineList,
  tagList,
  taskList,
  timelineList,
  activityGet,
  workspaceGet,
  workspaceInvitations,
  workspaceMembers,
  permissionSettings,
  calendarList,
  calendarGet,
  calendarAvailability,
  appointmentList,
  appointmentGet,
  waitlistList,
  scheduleTeam,
  dayStartGet,
  serviceList,
  resourceList,
  territoryList,
  bookingSiteGet,
  calendarConnectionList,
  meetingConnectionList,
  liveMeetingAccountMine,
  appointmentTranscriptList,
  callSuggestionList,
};

export { emailComposeOptions, emailSignatureGet };

import { addonQueries } from './addon';
import { ADDON_CATALOG } from '../addons/catalog';

/** What a business has and could have, what a change would touch, and settings, over the real catalogue (0108). */
const addonQueryDefs = addonQueries(ADDON_CATALOG);
export const {
  list: addonList,
  impact: addonImpact,
  settings: addonSettings,
  suggestion: addonSuggestion,
  billingList: addonBillingList,
} = addonQueryDefs;
export { addonQueries } from './addon';

import { addonOfferQueries } from './addon-offer';

/** Admin → Add-on prices: every built add-on's prices, selling and numbers (20261027040200). */
export const { list: addonOfferList } = addonOfferQueries(ADDON_CATALOG);
export { addonOfferQueries } from './addon-offer';

import { addonConnectionQueries } from './addon-connection';

/** What an add-on connects to, and the business's accounts there (round five). */
export const { list: addonConnectionList } = addonConnectionQueries(ADDON_CATALOG);
export { addonConnectionQueries } from './addon-connection';

import { addonRoadmapQueries } from './addon-roadmap';

/** Voting on what's next: the planned list, Home's note, and the team's view (0109). */
export const {
  roadmap: addonRoadmap,
  news: addonNews,
  overview: addonPickOverview,
} = addonRoadmapQueries(ADDON_CATALOG);
export { addonRoadmapQueries, ADDON_NEWS_DAYS } from './addon-roadmap';

import { addonIdeaList } from './addon-idea';
export { addonIdeaList } from './addon-idea';

export const queries: readonly QueryDef[] = [
  ...migrationQueries,
  portalAccessGet,
  // A customer's own, in their portal (Real Estate round two).
  ...portalQueries,
  ...portalFileQueries,
  ...portalMessageQueries,
  // HandsFreeOS video calls (docs/video-calls.md).
  ...videoCallQueries,
  ...videoCallPollQueries,
  ...videoCallLeadQueries,
  ...videoCallChatQueries,
  ...supportQueries,
  // Practice businesses for Admin → Try onboarding (20261027027400).
  ...practiceQueries,
  ...platformQueries,
  // Admin → Money (20261027039800): HandsFreeOS's own books.
  ...adminMoneyQueries,
  // Admin → Broadcasts (20261027039900), and the page a broadcast's notification opens.
  ...adminBroadcastQueries,
  // What our own tools saw when something didn't go (20261027008100).
  ...problemReportQueries,
  // Every item on every screen and how the Assistant covers it (assistant/ledger).
  ...assistantLedgerQueries,
  // Viewing the app as a teammate (20261018000100).
  ...teammateViewQueries,
  ...foundingQueries,
  ...billingQueries,
  // HandsFreeOS's own affiliate program (20261027014000).
  ...affiliateQueries,
  me,
  accountDeletionCheck,
  pushDeviceList,
  // Computer pop-ups: the key a browser signs up with, and the computers that get them (20261027038400).
  webPushKey,
  webPushList,
  // Notifications under the bell (20261027012600).
  ...notificationQueries,
  // Approving an extension sign-in from the phone or the web (20261027002910).
  extensionSignInPending,
  userPhoneGet,
  // Where calls ring for you, or for the business owner the founder stands in for (30 Nov 2026).
  callRingsGet,
  userAboutGet,
  workspaceGet,
  workspaceMembers,
  permissionSettings,
  workspaceInvitations,
  invitationPreview,
  auditList,
  pipelineList,
  companyList,
  companyGet,
  personList,
  personGet,
  personInHands,
  tagList,
  leadBoard,
  leadList,
  leadGet,
  taskList,
  timelineList,
  // One timeline line, for a search result's ?activity= link.
  activityGet,
  fileList,
  fileFingerprints,
  importGet,
  importList,
  crmFindMatches,
  crmSummary,
  crmMetrics,
  intakeList,
  phoneSetupStatus,
  numberPortList,
  guidedSetupGetDraft,
  myCalendarSetupGet,
  registrationGetDraft,
  registrationGetPolicies,
  registrationLastCheck,
  registrationReviewGet,
  registrationReviewForStaff,
  registrationLetterGet,
  registrationAppealGet,
  registrationAppealForStaff,
  numberImportList,
  twilioConnectionList,
  brandedDomainGet,
  callLog,
  inboxList,
  inboxSummary,
  conversationGet,
  conversationThread,
  messageGet,
  // Facebook Messenger and Instagram: the Pages and accounts, and where customers came from (20261025000200).
  metaAccountList,
  metaAccountTestMessages,
  attributionList,
  emailSetupStatus,
  emailSetupGet,
  emailSuppressionList,
  emailUnmatchedList,
  emailSenderRuleList,
  emailComposeOptions,
  emailSignatureGet,
  assistantThreadList,
  assistantThreadGet,
  assistantRoutineList,
  expenseList,
  moneyInAndOut,
  pictureList,
  calendarList,
  calendarGet,
  calendarAvailability,
  appointmentList,
  appointmentGet,
  waitlistList,
  scheduleTeam,
  dayStartGet,
  serviceList,
  resourceList,
  territoryList,
  bookingSiteGet,
  calendarConnectionList,
  meetingConnectionList,
  liveMeetingAccountMine,
  appointmentTranscriptList,
  callSuggestionList,
  workflowList,
  workflowGet,
  workflowVersionGet,
  workflowCatalogs,
  workflowRunList,
  workflowRunGet,
  workflowStats,
  workflowApprovalList,
  workflowProposalGet,
  workflowTemplateList,
  workflowTemplateGet,
  knowledgeProfileGet,
  knowledgeItemList,
  offerList,
  mainOfferGet,
  mainOfferVersionList,
  mainOfferTryList,
  partnersSettings,
  partnerList,
  partnerGet,
  partnerOfPerson,
  portalPartner,
  partnerPayouts,
  partnerPayoutGet,
  platformPartnerPayoutsGet,
  knowledgeItemGet,
  knowledgeSearch,
  knowledgeScanGet,
  knowledgeSuggestionList,
  knowledgePackList,
  aiTeammateGet,
  aiTeammateDraftList,
  aiTeammateActivity,
  aiTeammateFeedbackList,
  aiTeammateReview,
  teammateInstructionList,
  ...funnelQueries,
  aiSetupGet,
  aiSetupTemplateList,
  chatWidgetList,
  chatWidgetGet,
  attentionList,
  attentionSummary,
  attentionForRecord,
  attentionPreviewHandle,
  attentionSettingsGet,
  maintenanceForPerson,
  productList,
  planList,
  paymentConnectionList,
  estimateList,
  estimateGet,
  invoiceList,
  invoiceGet,
  paymentList,
  subscriptionList,
  subscriptionGet,
  moneySummary,
  moneyForRecord,
  moneySettingsGet,
  // Orders (product sellers, 20261027034500).
  ...orderQueries,
  ...walletQueries,
  ...formQueries,
  ...documentQueries,
  ...campaignQueries,
  ...contactAiQueries,
  ...templateQueries,
  ...reviewQueries,
  ...reviewAskQueries,
  ...reviewWidgetQueries,
  ...relationshipQueries,
  // HandsFreeOS support let into private records (Real Estate step 4).
  supportAccessList,
  ...recordHoldQueries,
  // The Deleted bin (20261027000400).
  ...binQueries,
  ...safetyQueries,
  // Ideas, the roadmap and What's new (0102).
  ...ideaQueries,
  // Add-ons (0108).
  addonList,
  addonImpact,
  addonSettings,
  // What a business pays for add-ons (20261027028500).
  addonBillingList,
  addonConnectionList,
  addonSuggestion,
  // Voting on what's next (0109).
  addonRoadmap,
  addonNews,
  addonPickOverview,
  // Admin → Add-on prices (20261027040200).
  addonOfferList,
  // Ideas from add-ons' AIs: Home's card and each add-on's Ideas list (the add-on teamwork plan, round 2).
  addonIdeaList,
  // Getting started.
  onboardingStatus,
  onboardingClients,
  platformOnboardingCounts,
  // The onboarding setup.
  onboardingSetupGet,
  // Search everything (HANDSFREEOS_SEARCH_IMPLEMENTATION_PLAN.md).
  searchEverything,
  searchKind,
  // The phone keyboard, once it goes online (docs/phone-keyboard.md).
  keyboardSearch,
  keyboardBusiness,
] as unknown as readonly QueryDef[];

export {
  productList,
  planList,
  paymentConnectionList,
  estimateList,
  estimateGet,
  invoiceList,
  invoiceGet,
  paymentList,
  subscriptionList,
  subscriptionGet,
  moneySummary,
  moneyForRecord,
  moneySettingsGet,
  attentionList,
  attentionSummary,
  attentionForRecord,
  attentionPreviewHandle,
  attentionSettingsGet,
  chatWidgetList,
  chatWidgetGet,
  workflowList,
  workflowGet,
  workflowVersionGet,
  workflowCatalogs,
  workflowRunList,
  workflowRunGet,
  workflowStats,
  workflowApprovalList,
  workflowProposalGet,
  workflowTemplateList,
  workflowTemplateGet,
  knowledgeProfileGet,
  knowledgeItemList,
  knowledgeItemGet,
  knowledgeSearch,
  knowledgeScanGet,
  knowledgeSuggestionList,
  knowledgePackList,
  aiTeammateGet,
  aiTeammateDraftList,
  aiTeammateActivity,
  aiTeammateFeedbackList,
  aiTeammateReview,
  teammateInstructionList,
  aiSetupGet,
  aiSetupTemplateList,
  onboardingSetupGet,
};

export * from './form';
export * from './document';
export * from './funnel';
export * from './portal';
export * from './campaign';
export * from './contact-ai';
export * from './maintenance';
export * from './extension-sign-in';
export * from './template';
export * from './review';
export * from './review-ask';
export * from './review-widget';
export * from './migration';
export * from './number-import';
export * from './social';
export * from './support';
export * from './platform';
export * from './admin-money';
export * from './admin-broadcasts';
export * from './problem-reports';
export * from './assistant-ledger';
export * from './teammate-view';
export * from './wallet';
export * from './port';
export * from './branded-domain';
export * from './founding';
export * from './billing';
export * from './affiliates';
export * from './offer';
export * from './main-offer';
export * from './partners';
export * from './partner-payouts';
export * from './relationship';
export * from './support-access';
export * from './record-hold';
export * from './safety';
export * from './onboarding';
export * from './ideas';
export * from './person-hands';
