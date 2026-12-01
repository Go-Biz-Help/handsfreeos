import type { AiToolDefinition } from '@hfos/ai';
import {
  ADDON_SERVER_MODULES,
  addonPlaces,
  addonPlacesText,
  allAddonAiTools,
  assistantTools,
  deskSectionsFor,
  screenPlace,
} from '@hfos/core/server';
import {
  answerBlocks,
  answerParts,
  APP_PLACES,
  assistantToolByName,
  placeLine,
  settingsArea,
  settingsAreaLine,
} from '@hfos/core';
import { describe, expect, it } from 'vitest';
import {
  contextText,
  lastingText,
  SPOKEN,
  SYSTEM,
  turnText,
  type PromptContext,
} from '../src/assistant/prompt';
import { ADDON_WORKER_MODULES } from '../src/addons/modules';
import { assistantRequest } from '../src/assistant/runtime';
import { allAddonActionTools } from '../src/assistant/tools-addons';
import { allScreenActionTools } from '../src/assistant/tools-screen-actions';
import { settingsReadTools } from '../src/assistant/tools-settings';

const PROMPT: PromptContext = {
  businessName: 'Lone Star HVAC',
  personName: 'Dale',
  role: 'Owner',
  timezone: 'America/Chicago',
  now: new Date('2026-09-27T14:16:00Z'),
  pipelines: [{ name: 'Sales', stages: [{ id: 's1', name: 'New', kind: 'open' }] }],
  team: [{ userId: 'u1', fullName: 'Dale', role: 'owner' }],
  calendars: [],
  services: [],
  page: null,
  workflows: [],
  approvals: [{ id: 'a1', workflow: 'Follow-up', customer: 'Mike', what: 'a text' }],
  knowledge: { brief: 'What they do: HVAC.', rules: 'State only facts.' },
  attention: null,
};

describe('how the Assistant writes (owner, 2026-11-11)', () => {
  it('answers in as few words as it takes, simply, with more only when asked, and no notes to itself', () => {
    expect(SYSTEM).toContain('Write at a 5th grade reading level');
    expect(SYSTEM).toContain('Start with the answer itself, in one short sentence');
    expect(SYSTEM).toContain('only when they ask for them ("how", "why", "tell me more")');
    expect(SYSTEM).toContain("Don't write notes to yourself");
  });
});

describe('answers read at a glance (owner, 2026-11-23)', () => {
  it('asks for short paragraphs, bullets for lists and bold for the key thing, which the chat shows', () => {
    expect(SYSTEM).toContain('Never write a wall of text');
    expect(SYSTEM).toContain('a blank line between paragraphs');
    expect(SYSTEM).toContain('as a bullet starting "- ", or "1. " for steps in order');
    expect(SYSTEM).toContain('**bold**');
    // The old rule asked for one paragraph and no lists; it must not come back.
    expect(SYSTEM).not.toContain('no lists unless they ask');
    // What it's asked to write is what the web and the phone draw: paragraphs, bullets, steps, bold.
    expect(
      answerBlocks(
        'You have **3** visits today.\n\n- 9:00 AM Mike\n- 1:00 PM Sue\n\n1. Open it\n2. Press Send',
      ),
    ).toEqual([
      { kind: 'p', lines: ['You have **3** visits today.'] },
      { kind: 'ul', items: ['9:00 AM Mike', '1:00 PM Sue'] },
      { kind: 'ol', items: ['Open it', 'Press Send'] },
    ]);
  });

  it('keeps lists and symbols out when the answer is read out loud', () => {
    expect(SPOKEN).toContain('in place of the bullets, bold and line breaks in How to write');
    expect(SPOKEN).toContain('no lists, tables or symbols');
  });
});

describe('Assistant context (PERF-M20)', () => {
  it('keeps what stays the same apart from what changes each question, so it can be cached', () => {
    const later: PromptContext = {
      ...PROMPT,
      now: new Date('2026-09-27T18:40:00Z'),
      page: { type: 'person', id: 'p1', label: 'Mike Johnson', next: null },
      approvals: [],
      spoken: true,
    };
    expect(lastingText(later)).toBe(lastingText(PROMPT));
    expect(lastingText(PROMPT)).toContain('Business: Lone Star HVAC.');
    expect(lastingText(PROMPT)).toContain('<business_profile>');
    // The knowledge rules cover what customers are told, never the owner asking what they set up.
    expect(lastingText(PROMPT)).toContain(
      'Rules for what you say to customers, or write for them, about the business:',
    );
    expect(SYSTEM).toContain(
      'When the person asks what they have set up in Knowledge (a service’s price, their policies as written), read get_settings knowledge and quote the profile exactly as written, prices included',
    );
    expect(lastingText(PROMPT)).not.toContain('It is ');
    expect(turnText(PROMPT)).toMatch(/^It is Sunday, September 27, 2026/);
    expect(turnText(PROMPT)).toContain('(approval id a1)');
    expect(turnText(later)).toContain('On screen now: Mike Johnson');
    expect(contextText(PROMPT)).toBe(`${lastingText(PROMPT)}\n${turnText(PROMPT)}`);
  });

  it('lists the AI teammate’s drafts beside the workflow approvals, says when more wait, and names pipelines by id', () => {
    const waiting = turnText({
      ...PROMPT,
      moreApprovals: true,
      teammateDrafts: [{ id: 'd1', what: 'Ava’s reply to Mike Johnson' }],
    });
    expect(waiting).toContain(
      'Workflow approvals waiting on this person (the newest 10 waiting; list_workflow_approvals reads the rest):',
    );
    expect(waiting).toContain('- Ava’s reply to Mike Johnson (draft id d1)');
    expect(turnText(PROMPT)).not.toContain('draft id');
    expect(
      lastingText({
        ...PROMPT,
        pipelines: [{ id: 'p1', name: 'Sales', stages: PROMPT.pipelines[0]!.stages }],
      }),
    ).toContain('- Sales (pipeline id p1): New [open] (stage id s1)');
  });

  it('names what each Action Center item is about, and the phone’s own unsent changes, as data', () => {
    const about = turnText({
      ...PROMPT,
      attention: {
        scope: 'everyone',
        total: 1,
        items: [
          {
            id: 'i1',
            title: 'Rosa Diaz mentioned Tom',
            kind: 'Referral',
            urgent: false,
            chips: ['Mentioned 2 days ago'],
            subject: { type: 'referral', id: 'r1' },
          },
        ],
      },
    });
    expect(about).toContain(
      '1. Rosa Diaz mentioned Tom [Referral] Mentioned 2 days ago (about referral id r1) (attention item id i1)',
    );

    const phone = turnText({
      ...PROMPT,
      deviceChanges: {
        waiting: 2,
        needsYou: [{ title: 'Text to Dana Reyes', why: 'Refused: Dana texted STOP.' }],
        moreNeedYou: 0,
        sentJustNow: ['Note for Mike Johnson'],
      },
    });
    expect(phone).toContain('2 waiting to send on their own, 1 needing them.');
    expect(phone).toContain('- Needs them: "Text to Dana Reyes", "Refused: Dana texted STOP."');
    expect(phone).toContain('Sent just now: "Note for Mike Johnson"');
    expect(phone).toContain('under More, then Changes on this phone');
    expect(
      turnText({
        ...PROMPT,
        deviceChanges: { waiting: 0, needsYou: [], moreNeedYou: 0, sentJustNow: [] },
      }),
    ).toContain('Changes on this phone (asked on the phone): up to date, nothing waiting.');
    // Asked on the web, there's nothing of the phone's to say.
    expect(turnText(PROMPT)).not.toContain('Changes on this phone');
  });

  it('gives the phone’s ways first when asked on the phone, with the web’s whole link for what only the web does', () => {
    const fromPhone = {
      webApp: 'https://app.handsfreeos.com',
      accountPage: 'https://app.handsfreeos.com/app/w/w1/settings',
    };
    const phone = turnText({ ...PROMPT, fromPhone });
    expect(phone).toContain('They are asking from the phone app.');
    expect(phone).toContain('https://app.handsfreeos.com/app/w/w1/settings');
    expect(phone).toContain('More, then Settings, then Appearance, kept on that phone alone');
    expect(phone).toContain('The phone has no side menu');
    // Only this question's words: the lasting part, shared and cached, never changes with the app asking.
    expect(lastingText({ ...PROMPT, fromPhone })).toBe(lastingText(PROMPT));
    expect(turnText(PROMPT)).not.toContain('asking from the phone app');
  });

  it('says when there are more workflows than it lists, and how to read a run on screen', () => {
    const flows = Array.from({ length: 25 }, (_, i) => ({
      id: `w${i}`,
      name: `Flow ${i}`,
      status: 'active',
      trigger: 'When someone starts it',
    }));
    expect(lastingText({ ...PROMPT, workflows: flows, workflowsTotal: 31 })).toContain(
      'Workflows (the first 25 of 31; list_workflows has the rest; their ids start, pause and resume them):',
    );
    expect(lastingText({ ...PROMPT, workflows: flows })).toContain(
      'Workflows (their ids start, pause and resume them):',
    );
    expect(
      turnText({
        ...PROMPT,
        page: { type: 'workflow_run', id: 'r1', label: 'a run of Follow-up', next: null },
      }),
    ).toContain(
      'On screen now: a run of Follow-up (workflow_run id r1). get_workflow_run reads it step by step.',
    );
  });

  it('says which page or setting is open when no record is, with the ids in its address', () => {
    const ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const on = (path: string) => turnText({ ...PROMPT, place: screenPlace(path) });
    expect(on(`/settings/calendars/${ID}`)).toContain(
      `On screen now: Calendars in the setup (Settings → Calendars; its area is calendars), showing calendar id ${ID}.`,
    );
    expect(on(`/money/invoices/${ID}`)).toContain(
      `On screen now: An invoice (Money → Invoices, then press the invoice), showing invoice id ${ID}.`,
    );
    expect(on('/audit')).toContain('On screen now: Audit log (Audit log).');
    // A knowledge item open on screen, by the id get_knowledge_item and manage_knowledge_item take.
    expect(on(`/knowledge/items/${ID}`)).toContain(
      `On screen now: A knowledge item (Knowledge → Items, then press the item), showing item id ${ID}.`,
    );
    // The Calendar's view and day, and whose it is, so "this week" means the week that's open.
    expect(on(`/calendar?view=week&date=2026-11-09&people=${ID}`)).toContain(
      `, on the week view of 2026-11-09, showing user id ${ID}.`,
    );
    expect(on(`/customers/companies/${ID}`)).toContain(
      'On screen now: A company’s page (Contacts → Companies, then press the company)',
    );
    // A pet, vehicle or property on screen is a record "this" can mean, read with get_record_details.
    expect(
      turnText({ ...PROMPT, page: { type: 'custom_record', id: ID, label: 'Rex (pet)' } }),
    ).toContain(
      `On screen now: Rex (pet), one of the business’s own records (customRecordId ${ID}). "It" or "this" usually means this record; get_record_details with recordType record reads it`,
    );
    // A conversation on screen says who it's with, by their id, so "book her" needs no search.
    const convo = turnText({
      ...PROMPT,
      page: {
        type: 'conversation',
        id: ID,
        label: 'Instagram messages with Dana Reyes',
        related: 'It is with Dana Reyes (person id p1).',
      },
    });
    expect(convo).toContain(
      `On screen now: Instagram messages with Dana Reyes (conversation id ${ID}).`,
    );
    expect(convo).toContain('It is with Dana Reyes (person id p1).');
    expect(on(`/a/realestate/deals/${ID}`)).toContain(
      `On screen now: the page at /a/realestate/deals/${ID}, which isn’t one of the places above, showing deal id ${ID}.`,
    );
    // A record on screen is said as before, and a screen that didn't say keeps the old line.
    expect(
      turnText({
        ...PROMPT,
        page: { type: 'person', id: 'p1', label: 'Mike Johnson', next: null },
        place: screenPlace('/customers/people/p1'),
      }),
    ).toContain('On screen now: Mike Johnson');
    expect(turnText(PROMPT)).toContain('No customer, lead or appointment is on screen.');
    // The place changes per question, so it never reaches the part that's cached.
    expect(lastingText({ ...PROMPT, place: screenPlace('/audit') })).toBe(lastingText(PROMPT));
  });

  it('says where an add-on’s pages are where it runs, and names the one open', () => {
    const ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const may = ['outreach.use'];
    const lasting = lastingText({
      ...PROMPT,
      addonPlaces: addonPlacesText(ADDON_SERVER_MODULES, ['outreach'], may),
    });
    expect(lasting).toContain('Social Outreach’s pages, from its row in the side menu:');
    expect(lasting).toContain('- Team is at Social Outreach → Settings → Team:');
    expect(lastingText(PROMPT)).not.toContain('Social Outreach → Settings → Team');
    const places = addonPlaces(ADDON_SERVER_MODULES, ['outreach'], may);
    const on = turnText({
      ...PROMPT,
      place: screenPlace(`/a/outreach/settings/team?for=${ID}`, places),
    });
    expect(on).toContain('On screen now: Team (Social Outreach → Settings → Team)');
    expect(on).toContain(`showing user id ${ID}`);
  });

  it('names the AI Sales Coach tab open, by the address’s view, with the coached call on it', () => {
    const ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const may = ['salescoach.use'];
    const lasting = lastingText({
      ...PROMPT,
      addonPlaces: addonPlacesText(ADDON_SERVER_MODULES, ['salescoach'], may),
    });
    expect(lasting).toContain('- Playbooks is at AI Sales Coach → Playbooks:');
    expect(lasting).toContain('Make it the usual one');
    const places = addonPlaces(ADDON_SERVER_MODULES, ['salescoach'], may);
    const on = (path: string) => turnText({ ...PROMPT, place: screenPlace(path, places) });
    expect(on(`/a/salescoach?view=calls&call=${ID}`)).toContain(
      `On screen now: Coached (AI Sales Coach → Coached), showing coached call id ${ID}.`,
    );
    expect(on('/a/salescoach')).toContain('On screen now: Live call (AI Sales Coach → Live call)');
  });

  it('tells HandsFreeOS’s own support people the Admin area’s menu for their role and the way in, and nobody else', () => {
    const agent = lastingText({
      ...PROMPT,
      staffRole: 'Support agent',
      staffSections: deskSectionsFor(['support.read', 'platform.businesses.read']).map(
        (s) => s.label,
      ),
    });
    expect(agent).toContain(
      'Its menu, for them: Tickets, Businesses, Getting started, Saved replies, Support people, Demo player.',
    );
    expect(agent).toContain(
      'The way in: press the business name at the top of the side menu, then Admin area; on the phone, More, then Support desk. The way back: Back to the app, under its menu.',
    );
    expect(agent).toContain('the Admin area’s Support people, not Members');
    expect(agent).not.toContain('Founding');
    // Nobody else is told it exists (the owner, 2026-10-27).
    expect(lastingText(PROMPT)).not.toMatch(/Admin area|Support desk|Support people/);
  });
});

describe('where things are, looked up (30 Nov 2026)', () => {
  it('holds every place in short and sends it to where_is for what is on the screen and how to do things', () => {
    expect(SYSTEM).toContain('call where_is with the names of the places that could hold it');
    expect(SYSTEM).toContain(
      '- Territories (territories) is at Settings → Calendars → Territories',
    );
    expect(SYSTEM).toContain('- An invoice is at Money → Invoices, then press the invoice');
    // What is on each screen isn't read with every question any more.
    expect(SYSTEM).not.toContain(APP_PLACES[0]!.onScreen[0]!);
    expect(SYSTEM.length).toBeLessThan(45_000);
    const request = assistantRequest(assistantTools, { toolSearch: true });
    expect(request.tools.find((t) => t.name === 'where_is')?.deferred).toBeFalsy();
  });

  it('answers with each place’s whole line, and says when nothing matched', async () => {
    const ctx = { workspaceId: 'w1' } as never;
    const ask = (args: Record<string, unknown>) =>
      settingsReadTools['where_is']!(null as never, ctx, args) as Promise<{
        result: { places: string[]; note?: string };
      }>;
    const found = await ask({ places: ['Territories', 'An invoice'] });
    expect(found.result.places).toEqual([
      settingsAreaLine(settingsArea('territories')),
      placeLine(APP_PLACES.find((p) => p.label === 'An invoice')!),
    ]);
    expect(found.result.note).toBeUndefined();
    expect((await ask({ places: ['Quiet hours'] })).result.note).toContain(
      'Not a place by that name',
    );
    expect((await ask({ words: 'the' })).result).toMatchObject({ places: [] });
  });

  it('links each place with a screen of its own in this business, and says to write its name as that link (1 Dec 2026)', async () => {
    const WS = '0b6a8d2e-4c1f-4e7a-9d3b-2f5c8a1e7b90';
    const found = (await settingsReadTools['where_is']!(
      null as never,
      { workspaceId: WS } as never,
      {
        places: ['Account', 'An invoice', 'Calendar'],
      },
    )) as { result: { places: string[]; links?: { place: string; link: string }[] } };
    expect(found.result.places).toHaveLength(3);
    expect(found.result.links).toEqual([
      { place: 'Account', link: `/app/w/${WS}/settings` },
      { place: 'Calendar', link: `/app/w/${WS}/calendar` },
    ]);
    expect(SYSTEM).toContain(
      'write its name as a link to its page, like [Calendar](/app/w/…/calendar), with the link exactly as where_is or another tool gave it',
    );
    // As the answer is drawn: the name, pressed to open it in the app.
    const answer = `Your alerts are in [Account](${found.result.links![0]!.link}).`;
    expect(answerBlocks(answer)).toEqual([{ kind: 'p', lines: [answer] }]);
    expect(answerParts(answer)).toContainEqual({
      text: 'Account',
      href: `/app/w/${WS}/settings`,
      inApp: true,
    });
    // The tool says so too, for whoever reads only it.
    expect(assistantToolByName.get('where_is')!.description).toContain(
      'write the place’s name as a link to it',
    );
    // A setup area's help gives its screen's link too.
    const help = (await settingsReadTools['settings_help']!(
      null as never,
      { workspaceId: WS } as never,
      {
        area: 'usage',
      },
    )) as { result: { where: string; link?: string } };
    expect(help.result).toMatchObject({
      where: 'Settings → Billing & Usage',
      link: `/app/w/${WS}/settings/usage`,
    });
  });
});

describe('what every question sends (assistantRequest)', () => {
  const addonTools = allAddonAiTools(ADDON_SERVER_MODULES);
  const inView = (tools: readonly AiToolDefinition[]) =>
    tools.filter((t) => !t.deferred).map((t) => t.name);

  it('keeps the same short list in view however many add-on tools come with it', () => {
    const searching = { toolSearch: true };
    const core = assistantRequest(assistantTools, searching);
    const all = assistantRequest([...assistantTools, ...addonTools], searching);
    expect(addonTools.filter((t) => t.addonId === 'outreach').length).toBeGreaterThan(60);
    expect(inView(all.tools)).toEqual(inView(core.tools));
    expect(inView(core.tools).length).toBeLessThanOrEqual(30);
    expect(all.system).toBe(core.system);
    expect(all.tools.filter((t) => t.name.startsWith('outreach_')).every((t) => t.deferred)).toBe(
      true,
    );
    // The add-ons' worker actions too: found by search, never in view.
    const actions = allAddonActionTools(ADDON_WORKER_MODULES);
    expect(actions.length).toBeGreaterThan(10);
    const withActions = assistantRequest([...assistantTools, ...addonTools, ...actions], searching);
    expect(inView(withActions.tools)).toEqual(inView(core.tools));
    expect(withActions.system).toBe(core.system);
    // The screens' own commands too.
    const screens = allScreenActionTools();
    expect(screens.length).toBeGreaterThan(100);
    const withScreens = assistantRequest([...assistantTools, ...screens], searching);
    expect(inView(withScreens.tools)).toEqual(inView(core.tools));
    expect(withScreens.system).toBe(core.system);
  });

  it('works out each tool once, so the next question sends the very same definitions', () => {
    const offered = [...assistantTools, ...addonTools];
    const first = assistantRequest(offered, { toolSearch: true });
    const next = assistantRequest(offered, { toolSearch: true });
    expect(next).toEqual(first);
    next.tools.forEach((t, i) => expect(t.inputSchema).toBe(first.tools[i]!.inputSchema));
  });

  it('sends every core tool in view when the model can’t search, and add-ons’ tools still deferred', () => {
    const plain = assistantRequest([...assistantTools, ...addonTools], { toolSearch: false });
    expect(inView(plain.tools)).toEqual(assistantTools.map((t) => t.name));
  });
});
