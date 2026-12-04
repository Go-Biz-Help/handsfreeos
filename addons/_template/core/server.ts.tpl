/**
 * __NAME__, server side: its commands and queries (docs/addon-architecture.md). Each is an ordinary kernel operation
 * stamped with the add-on, so it's refused, for every kind of actor, while the add-on is off, and everything it does
 * is its own in history. The business logic lives here: never in its screens, never in a prompt.
 */
import { z } from 'zod';
import { defineAddonQuery, type AddonServerModule } from '../server';
import { AddonBriefInput, AddonBriefOutput, unwrittenBrief } from '../together';
import { __CONST__ } from './manifest';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});

/** An example to start from: what the add-on says about itself here. Replace it with its real operations. */
const overview = defineAddonQuery(__CONST__, {
  name: '__ID__.overview',
  description: 'What __NAME__ is, and which version runs here.',
  input: z.object({ workspaceId: z.uuid() }),
  output: z.object({ name: z.string(), version: z.string() }),
  permission: '__ID__.use',
  scope: inWorkspace,
  // Offered to the AI behind tool search, only while the add-on is on and the person holds the permission.
  ai: { tool: '__ID___overview', description: 'Say what __NAME__ is and which version runs here.' },
  handler: async () => ({ name: __CONST__.name, version: __CONST__.version }),
});

/**
 * Its brief: a few plain lines on what's going on in it now, which other add-ons read first (docs/addon-architecture.md,
 * "Working together"). One line starting "No" or "Nothing" when there's nothing, through `briefLines`. Never a route of
 * its own. Its tests fail until the handler is its own: write what's going on in place of `unwrittenBrief`.
 */
const brief = defineAddonQuery(__CONST__, {
  name: '__ID__.brief',
  description: 'What’s going on in __NAME__ now, for other add-ons.',
  input: AddonBriefInput,
  output: AddonBriefOutput,
  permission: '__ID__.use',
  scope: inWorkspace,
  actors: ['human', 'system'],
  route: false,
  handler: unwrittenBrief,
});

export const __CONST__Server: AddonServerModule = {
  manifest: __CONST__,
  commands: [],
  queries: [overview, brief],
  // What only a server reads goes here, never in the manifest, which every signed-in page loads: the shapes of its
  // settings (`settings: { workspace: Schema }`, with `settings: { version: 1 }` in the manifest) and where its pages
  // are for the Assistant (`ai: { places, lookAlikes }`). See "The manifest stays light" in docs/addon-architecture.md.
  // A person's operations the Assistant never runs, with why (most declare `ai` instead): see "The AI sees only what
  // it may use" in docs/addon-architecture.md.
  notForTheAssistant: {},
};
