/**
 * Design Studio, server side: its commands and queries (docs/designstudio.md, docs/addon-architecture.md). Each is
 * an ordinary kernel operation stamped with the add-on, so it's refused, for every kind of actor, while the add-on is
 * off, and everything it does is its own in history. The business logic lives here: never in its screens, never in a
 * prompt.
 */
import type { AddonServerModule } from '../server';
import { DESIGN_LOOK_ALIKES, DESIGN_PLACES } from './ai-places';
import { designAddon } from './manifest';
import { designPictureCommands, designPictureQueries } from './ops/aipictures';
import { briefQueries } from './ops/brief';
import { designCommands } from './ops/commands';
import { designQueries } from './ops/queries';
import { designSearchQueries } from './ops/search';

export const designAddonServer: AddonServerModule = {
  manifest: designAddon,
  commands: [...designCommands, ...designPictureCommands],
  queries: [...designQueries, ...designPictureQueries, ...designSearchQueries, ...briefQueries],
  ai: { places: DESIGN_PLACES, lookAlikes: DESIGN_LOOK_ALIKES },
  // A person's operations the Assistant never runs, with why (every other one declares `ai`).
  notForTheAssistant: {
    'design.design.save':
      'The editor’s own save: a whole drawing, placed by eye. The Assistant makes a design with design_make_design and changes one a step at a time with design_change_design.',
    'design.design.keep_preview':
      'The small picture the editor draws after a save, in the browser. Nothing for the Assistant to draw.',
    'design.design.previews':
      'The Designs page’s small pictures: image data, which says nothing in words. design_list_designs and design_get_design say what a design is.',
    'design.kit.get':
      'The editor’s copy of the brand kit and the business’s details. The Assistant reads those with core’s own look-ups.',
    'design.fill.list':
      'What the editor fills a design’s blanks with to draw a copy for each customer in the browser. The Assistant reads a customer with core’s own look-ups, and makes one for each with design_put_on_each.',
    'design.version.get':
      'An earlier version’s whole drawing, for the editor to show. design_list_versions says which versions there are, and design_bring_back_version brings one back.',
  },
};
