/**
 * Real Estate Agent, server side: its commands and queries (docs/addon-architecture.md). Each is an ordinary kernel
 * operation stamped with the add-on, so it's refused, for every kind of actor, while the add-on is off, and
 * everything it does is its own in history. The business logic lives in `ops/`: never in its screens, never in a
 * prompt.
 */
import type { AddonServerModule } from '../server';
import { REALESTATE_LOOK_ALIKES, REALESTATE_PLACES } from './ai-places';
import { RealestateSettingsSchema } from './settings';
import { realestateAddon } from './manifest';
import { clientUpdateCommands, clientUpdateQueries } from './ops/client-updates';
import { dealLifeCommands } from './ops/deals';
import { documentCommands } from './ops/documents';
import { dutyQueries } from './ops/duty-queries';
import { dutyCommands } from './ops/duties';
import { editorCommands, editorQueries } from './ops/editor';
import { healthCommands, healthQueries } from './ops/health';
import { homeCommands, homeQueries } from './ops/homes';
import { memoryCommands, memoryQueries } from './ops/memory';
import { tourCommands, tourQueries } from './ops/tours';
import { cmaCommands, cmaQueries } from './ops/cma';
import { offerCommands, offerQueries } from './ops/offers';
import { financingCommands, financingQueries } from './ops/financing';
import { inspectionCommands, inspectionQueries } from './ops/inspections';
import { clientTaskCommands, clientTaskQueries } from './ops/client-tasks';
import { portalCommands, portalQueries } from './ops/portal';
import { listingCommands, listingQueries } from './ops/listing';
import { descriptionCommands } from './ops/description';
import { marketingCommands, marketingQueries } from './ops/marketing';
import { publicCommands, publicQueries } from './ops/public';
import { openHouseCommands, openHouseQueries } from './ops/open-houses';
import { offerCompareCommands, offerCompareQueries } from './ops/offer-compare';
import { priceCommands, priceQueries } from './ops/price';
import { matchingCommands, matchingQueries } from './ops/matching';
import { sellerPortalCommands, sellerPortalQueries } from './ops/seller-portal';
import { dealPeopleCommands } from './ops/people';
import { briefQueries } from './ops/brief';
import { realestateQueries } from './ops/queries';
import { termCommands } from './ops/terms';
import { contractCommands, contractQueries } from './ops/contract';
import { contingencyCommands, contingencyQueries } from './ops/contingencies';
import { waitCommands } from './ops/waits';
import { coordinateQueries } from './ops/coordinate';
import { esignCommands, esignQueries } from './ops/esign';
import { feedCommands } from './ops/feed';
import { showingCommands, showingQueries } from './ops/showings';
import { vendorCommands, vendorQueries } from './ops/vendors';
import { connectionQueries } from './ops/connections';
import { searchCommands, searchQueries } from './ops/searches';
import { searchEverythingQueries } from './ops/search';
import { fieldCommands, fieldQueries } from './ops/field';
import { exportCommands, exportQueries } from './ops/export';
import { lockboxCommands, lockboxQueries } from './ops/lockboxes';

export const realestateAddonServer: AddonServerModule = {
  manifest: realestateAddon,
  settings: { workspace: RealestateSettingsSchema },
  // Its pages, said only where it runs, so the Assistant names them, gives the clicks for what only the person does
  // (uploading photos, a lockbox's code) and knows the deal a question is asked from.
  ai: { places: REALESTATE_PLACES, lookAlikes: REALESTATE_LOOK_ALIKES },
  commands: [
    ...dealLifeCommands,
    ...dealPeopleCommands,
    ...termCommands,
    ...dutyCommands,
    ...documentCommands,
    ...healthCommands,
    ...editorCommands,
    ...clientUpdateCommands,
    ...homeCommands,
    ...memoryCommands,
    ...tourCommands,
    ...cmaCommands,
    ...offerCommands,
    ...financingCommands,
    ...inspectionCommands,
    ...clientTaskCommands,
    ...portalCommands,
    // Round three: the listing.
    ...listingCommands,
    ...descriptionCommands,
    ...marketingCommands,
    ...publicCommands,
    ...openHouseCommands,
    ...offerCompareCommands,
    ...priceCommands,
    ...matchingCommands,
    ...sellerPortalCommands,
    // Round four: coordinator and risk.
    ...contractCommands,
    ...contingencyCommands,
    ...waitCommands,
    // Round five: listing data from the feed, and buyers' saved searches on it.
    ...feedCommands,
    ...esignCommands,
    ...showingCommands,
    ...vendorCommands,
    ...searchCommands,
    ...fieldCommands,
    ...exportCommands,
    ...lockboxCommands,
  ],
  queries: [
    ...realestateQueries,
    ...briefQueries,
    ...dutyQueries,
    ...healthQueries,
    ...editorQueries,
    ...clientUpdateQueries,
    ...homeQueries,
    ...memoryQueries,
    ...tourQueries,
    ...cmaQueries,
    ...offerQueries,
    ...financingQueries,
    ...inspectionQueries,
    ...clientTaskQueries,
    ...portalQueries,
    ...listingQueries,
    ...marketingQueries,
    ...publicQueries,
    ...openHouseQueries,
    ...offerCompareQueries,
    ...priceQueries,
    ...matchingQueries,
    ...sellerPortalQueries,
    ...contractQueries,
    ...esignQueries,
    ...showingQueries,
    ...vendorQueries,
    ...connectionQueries,
    ...contingencyQueries,
    ...coordinateQueries,
    ...searchQueries,
    ...fieldQueries,
    ...exportQueries,
    ...lockboxQueries,
    // Search everything: never a route, run only inside core's search.
    ...searchEverythingQueries,
  ],
  // Everything else a person does is a tool: exceptions, waives, ending or archiving a deal, the final commission, the
  // team and the duty list too, each with a person's OK (the owner's decision, 2026-10-26, docs/realestate.md).
  notForTheAssistant: {
    'realestate.open_house.sign_in':
      'A visitor signing in at an open house on the host’s phone: theirs, not the agent’s.',
    'realestate.lockbox.save': 'A lockbox’s code never goes through the AI.',
  },
};
