import { toolInputSchema } from '@hfos/core/server';
import { describe, expect, it } from 'vitest';
import { ADDON_WORKER_MODULES } from '../src/addons/modules';
import { addonActionIssues, allAddonActionTools } from '../src/assistant/tools-addons';

/**
 * The add-ons' worker actions in the Assistant (docs/addon-architecture.md, "The AI sees only what it may use"): every
 * button a person presses that the worker answers is a tool. What isn't: what only a browser extension asks for, and
 * a picture drawn for a screen to show, which the Assistant can neither see nor pass on. Pure: no database.
 */

/** Worker actions only an add-on's browser extension asks for, with what it read: never the Assistant's. */
const EXTENSION_ONLY = new Set([
  // Social Outreach: the person's own profile as the extension read it, a post to like, a group's join questions.
  'outreach.profile.check',
  'outreach.like.pick',
  'outreach.join.answer',
  // Its AI helper on a step that didn't go (decision 142): a look at the page, and the learned ways to try first.
  'outreach.helper.look',
  'outreach.helper.ways',
  'outreach.helper.way',
  // AI Social Media Content Creator: the same helper on a read that didn't go (docs/socialcontent.md).
  'socialcontent.helper.look',
  // …and what its reading computer saw and heard watching a standout video.
  'socialcontent.post.watch',
]);

/**
 * Worker actions that answer with a picture for a screen to show. The Assistant reads words: megabytes of picture are
 * nothing it can see, and it has no way to hand one on. Each says here what the Assistant does in its place.
 */
const PICTURE_FOR_A_SCREEN = new Set([
  // Design Studio: a page of a design drawn for a phone, which can't draw one itself. The Assistant reads a design
  // with design_get_design, and gives someone one as a picture (design_keep_as_picture) or as a file on a customer.
  'design.page.draw',
]);
const NOT_TOOLS = new Set([...EXTENSION_ONLY, ...PICTURE_FOR_A_SCREEN]);

const actions = ADDON_WORKER_MODULES.flatMap((m) =>
  Object.entries(m.actions ?? {}).map(([name, action]) => ({ name, action })),
);

describe('the add-ons’ worker actions as Assistant tools', () => {
  it('are all well formed: the add-on’s own names, one object each, none taken', () => {
    expect(addonActionIssues(ADDON_WORKER_MODULES)).toEqual([]);
    for (const tool of allAddonActionTools(ADDON_WORKER_MODULES))
      expect(() => toolInputSchema(tool), tool.name).not.toThrow();
  });

  it('cover every button a person presses, and nothing only an extension or a screen’s picture asks for', () => {
    const tools = new Set(allAddonActionTools(ADDON_WORKER_MODULES).map((t) => t.actionName));
    // A new action is the Assistant's unless it's on a list.
    expect(actions.filter((a) => !tools.has(a.name) && !NOT_TOOLS.has(a.name))).toEqual([]);
    expect(actions.filter((a) => NOT_TOOLS.has(a.name) && a.action.ai)).toEqual([]);
    expect([...NOT_TOOLS].filter((n) => !actions.some((a) => a.name === n))).toEqual([]);
  });

  it('ask first only for what reaches people or changes something kept', () => {
    expect(
      allAddonActionTools(ADDON_WORKER_MODULES)
        .filter((t) => t.autonomy === 'confirm')
        .map((t) => t.actionName),
    ).toEqual([
      'realestate.esign.remind',
      // Booking the time a reply confirms sends them the invite (decision 149).
      'outreach.times.book',
      // Bringing in a free video or song keeps a copy among the business's files, and counts against what the
      // library lets us fetch: one at a time, and only one the person agreed to (docs/designstudio.md).
      'design.stock.keep',
    ]);
  });
});
