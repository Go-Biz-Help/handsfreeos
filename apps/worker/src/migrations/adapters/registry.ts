/**
 * Which adapter reads which CRM. The engine asks this and nothing else, so adding HubSpot is a file next to
 * GoHighLevel's plus one line here — and a change anywhere else would mean the seam has leaked.
 */
import type { CrmSourceAdapter } from '@hfos/core/server';
import { createActiveCampaignAdapter } from './activecampaign';
import { createFakeSourceAdapter, type FakeSource } from './fake';
import { createFreshsalesAdapter } from './freshsales';
import { createGoHighLevelAdapter, type GoHighLevelConfig } from './gohighlevel';
import { createHousecallProAdapter } from './housecall-pro';
import { createJobberAdapter, type JobberConfig } from './jobber';
import { createPipedriveAdapter } from './pipedrive';

export interface MigrationAdapters {
  get(system: string): CrmSourceAdapter | undefined;
  readonly systems: readonly string[];
  /** The stand-in's own data, for local development and the tests. Null when the real adapter is in use. */
  readonly fake: FakeSource | null;
}

export interface AdapterConfig {
  /** Off locally and in tests: every source is then the stand-in, so nothing reaches a real account. */
  readonly live: boolean;
  readonly goHighLevel: GoHighLevelConfig;
  /** Left out (the tests do), Jobber is there but unconfigured: connecting says it isn't set up. */
  readonly jobber?: JobberConfig;
}

export function createMigrationAdapters(config: AdapterConfig): MigrationAdapters {
  if (!config.live) {
    const fake = createFakeSourceAdapter();
    // The stand-in answers for every source, so a spec can migrate "from GoHighLevel" with no account.
    return {
      get: () => fake.adapter,
      systems: ['gohighlevel'],
      fake,
    };
  }
  const byName = new Map<string, CrmSourceAdapter>([
    ['gohighlevel', createGoHighLevelAdapter(config.goHighLevel)],
    [
      'jobber',
      createJobberAdapter(config.jobber ?? { clientId: '', clientSecret: '', configured: false }),
    ],
    ['housecall_pro', createHousecallProAdapter()],
    ['pipedrive', createPipedriveAdapter()],
    // A pasted API URL and key, one account each: nothing to configure on the server.
    ['activecampaign', createActiveCampaignAdapter()],
    // A pasted address and API key: nothing to configure here.
    ['freshsales', createFreshsalesAdapter()],
  ]);
  return { get: (s) => byName.get(s), systems: [...byName.keys()], fake: null };
}
