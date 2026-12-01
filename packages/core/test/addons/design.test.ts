/**
 * Design Studio's manifest and operations, held to the add-on rules (docs/addon-architecture.md). Pure: no database.
 */
import { describe, expect, it } from 'vitest';
import {
  addonAiIssues,
  addonModuleIssues,
  addonSearchIssues,
  commands,
  manifestIssues,
  queries,
} from '../../src/server';
import { designAddon } from '../../src/addons/design/manifest';
import { designAddonServer } from '../../src/addons/design/server';

describe('Design Studio', () => {
  it('has a valid manifest', () => {
    expect(manifestIssues(designAddon)).toEqual([]);
  });

  it('joins core’s operations cleanly', () => {
    const core = {
      commands: commands.filter((c) => c.addon?.id !== 'design'),
      queries: queries.filter((q) => q.addon?.id !== 'design'),
    };
    expect(addonModuleIssues(core, [designAddonServer])).toEqual([]);
  });

  it('offers the AI only what it may use', () => {
    expect(addonAiIssues([designAddonServer])).toEqual([]);
  });

  it('answers searches only as core runs them', () => {
    expect(addonSearchIssues([designAddonServer])).toEqual([]);
  });
});
