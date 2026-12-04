/**
 * Contractor Operations, server side: its commands and queries (docs/contractor.md, docs/addon-architecture.md). Each
 * is an ordinary kernel operation stamped with the add-on, so it's refused, for every kind of actor, while the add-on
 * is off, and everything it does is its own in history. The business logic lives here: never in its screens, never
 * in a prompt.
 *
 * Every operation a person runs declares `ai`, so the Assistant can do whatever the screens do (the owner's rule,
 * 2026-10-26). Its settings are saved by core's `addon.save_settings`, which the Assistant already covers.
 */
import type { AddonServerModule } from '../server';
import { CONTRACTOR_LOOK_ALIKES, CONTRACTOR_PLACES } from './ai-places';
import { ContractorSettingsSchema } from './schemas';
import { contractorAddon } from './manifest';
import { budgetAdvise, budgetCheck } from './ops/budget';
import { jobCosting, otherCostAdd, otherCostRemove, profit } from './ops/costing';
import { crewArchive, crewList, crewSave } from './ops/crews';
import { dispatch } from './ops/dispatch';
import {
  estimateDraftDismiss,
  estimateDraftKeep,
  estimateDraftList,
  estimateDraftSource,
} from './ops/drafts';
import {
  estimateAskOk,
  estimateBuilder,
  estimateFillJob,
  estimateList,
  estimateOk,
  estimateSave,
  estimateSendBuilt,
  estimatingSave,
  itemCostList,
  itemCostSet,
} from './ops/estimates';
import {
  jobFollowVisit,
  jobMakeProject,
  jobOpen,
  jobSetMoney,
  jobSetPercent,
  jobSetStatus,
  jobTeamAdd,
  jobTeamRemove,
  jobUpdate,
  propertyAdd,
} from './ops/jobs';
import {
  materialAdd,
  materialCount,
  materialList,
  materialRemove,
  materialSetCost,
  materialStampCost,
  materialUpdate,
} from './ops/materials';
import { noteAdd, noteList, noteRemove, noteTranscribed } from './ops/notes';
import { phaseAdd, phaseRemove, phaseReorder, phaseUpdate } from './ops/phases';
import { contractorBrief } from './ops/brief';
import { jobGet, jobList, overview, propertyList } from './ops/queries';
import { reportKeep, reportList, reportSend, reportSource, reportUpdate } from './ops/reports';
import {
  laborRateList,
  laborRateSet,
  timeAdd,
  timeFix,
  timeFollowStatus,
  timeList,
  timeRemove,
  timeSetBreak,
  timeStampCosts,
  timeStopOverrun,
} from './ops/time';
import {
  workOrderGet,
  workOrderItemAdd,
  workOrderItemRemove,
  workOrderItemSet,
  workOrderItemUpdate,
  workOrderSetCrew,
  workOrderStart,
  workOrderSubAdd,
  workOrderSubRemove,
  workOrderSubSet,
  workOrderTellSubs,
  workOrderUpdate,
} from './ops/work-orders';

export const contractorAddonServer: AddonServerModule = {
  manifest: contractorAddon,
  settings: { workspace: ContractorSettingsSchema },
  ai: { places: CONTRACTOR_PLACES, lookAlikes: CONTRACTOR_LOOK_ALIKES },
  commands: [
    jobOpen,
    jobUpdate,
    jobSetStatus,
    jobSetPercent,
    jobTeamAdd,
    jobTeamRemove,
    jobMakeProject,
    jobSetMoney,
    propertyAdd,
    phaseAdd,
    phaseUpdate,
    phaseRemove,
    phaseReorder,
    jobFollowVisit,
    estimateSave,
    estimateAskOk,
    estimateOk,
    estimateSendBuilt,
    estimatingSave,
    itemCostSet,
    estimateFillJob,
    crewSave,
    crewArchive,
    workOrderStart,
    workOrderUpdate,
    workOrderSetCrew,
    workOrderSubAdd,
    workOrderSubRemove,
    workOrderSubSet,
    workOrderTellSubs,
    workOrderItemAdd,
    workOrderItemUpdate,
    workOrderItemRemove,
    workOrderItemSet,
    materialAdd,
    materialUpdate,
    materialCount,
    materialRemove,
    materialSetCost,
    materialStampCost,
    timeFollowStatus,
    timeSetBreak,
    timeFix,
    timeAdd,
    timeRemove,
    timeStampCosts,
    timeStopOverrun,
    laborRateSet,
    otherCostAdd,
    otherCostRemove,
    noteAdd,
    noteRemove,
    noteTranscribed,
    estimateDraftKeep,
    estimateDraftDismiss,
    budgetCheck,
    budgetAdvise,
    reportKeep,
    reportUpdate,
    reportSend,
  ],
  queries: [
    overview,
    contractorBrief,
    jobList,
    jobGet,
    propertyList,
    estimateBuilder,
    estimateList,
    itemCostList,
    crewList,
    workOrderGet,
    dispatch,
    materialList,
    timeList,
    laborRateList,
    jobCosting,
    profit,
    noteList,
    estimateDraftSource,
    estimateDraftList,
    reportSource,
    reportList,
  ],
  notForTheAssistant: {},
};
