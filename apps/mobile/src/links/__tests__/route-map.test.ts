/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { PHONE_HAND_BACK, searchHref, type SearchRecordRef } from '@hfos/core';

import { decideLink, NOT_YOURS } from '../decide';
import { phonePathOf, ROUTES, routeFor, targetOfLink, webPathOf } from '../route-map';

/**
 * The one map from the web's addresses to the phone's screens: every route in it, the web-only areas, the three ways a
 * link arrives (a notification's path, an email's https link, the app's scheme), and customer pages never being the
 * app's, here or in what the phones claim (app.json).
 */

const WS = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ROOT = resolve(__dirname, '../../../../..');

/** A web path for a rule, with a uuid for each part that varies. */
const exampleOf = (web: string) => `/app/w/${WS}${web ? `/${web.replace(/:[A-Za-z]+/g, ID)}` : ''}`;

describe('the route map', () => {
  it('opens each of the web’s pages the phone has on its screen, or its tab until a later step builds it', () => {
    const expected: Record<string, { href: string; later: boolean }> = {
      '': { href: '', later: false },
      inbox: { href: 'inbox', later: false },
      'inbox/:conversationId': { href: `inbox/${ID}`, later: false },
      pipeline: { href: 'pipeline', later: false },
      'leads/:leadId': { href: `leads/${ID}`, later: false },
      customers: { href: 'customers', later: false },
      // Add contact, from the Quick actions widget.
      'customers/new': { href: 'customers/new', later: false },
      'customers/people/:personId': { href: `customers/people/${ID}`, later: false },
      'customers/companies/:companyId': { href: `customers/companies/${ID}`, later: false },
      tasks: { href: 'tasks', later: false },
      calendar: { href: 'calendar', later: false },
      'call/:callId': { href: `call/${ID}`, later: false },
      money: { href: 'money', later: false },
      'money/invoices': { href: 'money', later: false },
      'money/invoices/:invoiceId': { href: `money/invoices/${ID}`, later: false },
      'money/estimates': { href: 'money', later: false },
      'money/estimates/:estimateId': { href: `money/estimates/${ID}`, later: false },
      'money/payments': { href: 'money', later: false },
      'money/plans': { href: 'money', later: false },
      'money/expenses': { href: 'money/expenses', later: false },
      'workflows/approvals': { href: 'approvals', later: false },
      // Ask HandsFreeOS: the web's panel, the phone's full screen.
      assistant: { href: 'ask', later: false },
      settings: { href: 'settings', later: false },
      // Its Notifications section, where the Assistant's alert cards land: the phone's Notifications screen.
      'settings#notifications': { href: 'settings/notifications', later: false },
      // About you, where the Assistant's card for it lands: a screen of its own on the phone too.
      'settings#about-you': { href: 'settings/about-you', later: false },
      // Settings → Billing & Usage: the wallet's emails and notifications open the phone's Balance screen.
      'settings/usage': { href: 'settings/usage', later: false },
      // Settings → Main offer: its Review step and the live version are on the phone too.
      'settings/main-offer': { href: 'settings/main-offer', later: false },
      // Add-ons: owners and admins manage them on the phone too. It was a Settings tab once.
      'add-ons': { href: 'add-ons', later: false },
      'settings/add-ons': { href: 'add-ons', later: false },
      // Ideas, the roadmap and What's new (0102), all live on the phone.
      ideas: { href: 'ideas', later: false },
      'ideas/roadmap': { href: 'ideas/roadmap', later: false },
      'ideas/whats-new': { href: 'ideas/whats-new', later: false },
      'ideas/:ideaId': { href: `ideas/${ID}`, later: false },
      // The AI teammate's quick setup: the same screens on the phone (HANDSFREEOS_AI_QUICK_SETUP_IMPLEMENTATION_PLAN.md §8).
      'ai-team/setup': { href: 'ai-setup', later: false },
      // Forms the phone fills in, and one response's answers (a search result opens on it).
      forms: { href: 'forms', later: false },
      'forms/:formId': { href: `forms/${ID}`, later: false },
      'forms/:formId/answers/:responseId': { href: `forms/${ID}/answers/${ID}`, later: false },
      // Documents sent to sign and the templates, one of each, and sending one (docs/documents.md, part 3).
      documents: { href: 'documents', later: false },
      'documents/templates/:templateId': { href: `documents/templates/${ID}`, later: false },
      'documents/send': { href: 'documents/send', later: false },
      'documents/:documentId': { href: `documents/${ID}`, later: false },
      // Search everything, by address.
      search: { href: 'search', later: false },
    };
    const screens = ROUTES.filter((r) => r.phone !== 'web');
    const keyOf = (r: (typeof ROUTES)[number]) => (r.hash ? `${r.web}#${r.hash}` : r.web);
    expect(screens.map(keyOf).sort()).toEqual(Object.keys(expected).sort());
    for (const rule of screens) {
      const want = expected[keyOf(rule)]!;
      const target = routeFor(`${exampleOf(rule.web)}${rule.hash ? `#${rule.hash}` : ''}`);
      expect({ web: rule.web, target }).toEqual({
        web: rule.web,
        target: expect.objectContaining({
          kind: 'screen',
          href: `/app/w/${WS}${want.href ? `/${want.href}` : ''}`,
          businessId: WS,
          later: want.later ? expect.any(String) : null,
        }),
      });
    }
  });

  it('keeps what a path names and its query for the screen a later step opens', () => {
    expect(routeFor(`/app/w/${WS}/inbox/${ID}`)).toMatchObject({
      href: `/app/w/${WS}/inbox/${ID}`,
      params: { conversationId: ID },
    });
    // A scheduled question's answer opens its own chat.
    expect(routeFor(`/app/w/${WS}/assistant?chat=${ID}`)).toMatchObject({
      href: `/app/w/${WS}/ask?chat=${ID}`,
      later: null,
      params: { chat: ID },
    });
    // The home-screen widgets' buttons: Ask HandsFreeOS starts talking, Snap receipt opens Add expense.
    expect(routeFor(`/app/w/${WS}/assistant?talk=1`)).toMatchObject({
      href: `/app/w/${WS}/ask?talk=1`,
    });
    expect(routeFor(`/app/w/${WS}/money/expenses?add=1`)).toMatchObject({
      href: `/app/w/${WS}/money/expenses?add=1`,
    });
    expect(targetOfLink(`handsfreeos://app/w/${WS}/customers/new`)).toMatchObject({
      kind: 'screen',
      href: `/app/w/${WS}/customers/new`,
    });
    // New invoice is written on the web, as every raised document is.
    expect(routeFor(`/app/w/${WS}/money/invoices/new`)).toMatchObject({ kind: 'web' });
    // Home opens on the item, and Approvals on the AI teammate's drafts: the query stays on their addresses.
    expect(routeFor(`/app/w/${WS}?item=${ID}`)).toMatchObject({
      href: `/app/w/${WS}?item=${ID}`,
      later: null,
      params: { item: ID },
    });
    // A customer's page and a lead's open themselves now (step 15), with what the path named.
    expect(routeFor(`/app/w/${WS}/customers/people/${ID}`)).toMatchObject({
      href: `/app/w/${WS}/customers/people/${ID}`,
      later: null,
      params: { personId: ID },
    });
    expect(routeFor(`/app/w/${WS}/leads/${ID}`)).toMatchObject({
      href: `/app/w/${WS}/leads/${ID}`,
      later: null,
      params: { leadId: ID },
    });
    // The Pipeline tab keeps the pipeline a link names, so an email opens the right board.
    expect(routeFor(`/app/w/${WS}/pipeline?pipeline=${ID}`)).toMatchObject({
      href: `/app/w/${WS}/pipeline?pipeline=${ID}`,
      params: { pipeline: ID },
    });
    // The Calendar tab reads ?appt= and opens the appointment itself (step 16).
    expect(routeFor(`/app/w/${WS}/calendar?appt=${ID}`)).toMatchObject({
      href: `/app/w/${WS}/calendar?appt=${ID}`,
      later: null,
      params: { appt: ID },
    });
    expect(routeFor(`/app/w/${WS}/workflows/approvals?filter=ai`)).toMatchObject({
      href: `/app/w/${WS}/approvals?filter=ai`,
      later: null,
      params: { filter: 'ai' },
    });
    // A push about one approval, or one of the teammate's drafts, opens Approvals at it (decision 202 in
    // docs/outreach.md: "every notification should take you directly to what it’s referencing").
    expect(routeFor(`/app/w/${WS}/workflows/approvals?approval=${ID}`)).toMatchObject({
      href: `/app/w/${WS}/approvals?approval=${ID}`,
      params: { approval: ID },
    });
    expect(routeFor(`/app/w/${WS}/workflows/approvals?filter=ai&draft=${ID}`)).toMatchObject({
      href: `/app/w/${WS}/approvals?filter=ai&draft=${ID}`,
      params: { filter: 'ai', draft: ID },
    });
    // Add-ons at one add-on (the web's "See it"): the phone's list opens that add-on's own screen, from the old
    // Settings address too.
    expect(routeFor(`/app/w/${WS}/add-ons?addon=fxprop`)).toMatchObject({
      href: `/app/w/${WS}/add-ons?addon=fxprop`,
      params: { addon: 'fxprop' },
    });
    // Quick setup after Save (`?at=try`) opens on its test chat.
    expect(routeFor(`/app/w/${WS}/ai-team/setup?at=try`)).toMatchObject({
      href: `/app/w/${WS}/ai-setup?at=try`,
      params: { at: 'try' },
    });
    expect(routeFor(`/app/w/${WS}/settings/add-ons?addon=fxprop`)).toMatchObject({
      href: `/app/w/${WS}/add-ons?addon=fxprop`,
      params: { addon: 'fxprop' },
    });
    // Only the query a screen reads is kept.
    expect(routeFor(`/app/w/${WS}?item=${ID}&utm=email`)).toMatchObject({
      href: `/app/w/${WS}?item=${ID}`,
    });
  });

  it('opens Search everything with what was typed, read from after `#` and kept on the phone', () => {
    expect(routeFor(`/app/w/${WS}/search#q=dana%20smith&kind=contacts`)).toEqual({
      kind: 'screen',
      href: `/app/w/${WS}/search?q=dana%20smith&kind=contacts`,
      businessId: WS,
      later: null,
      params: { q: 'dana smith', kind: 'contacts' },
    });
    // Everything, when no kind is named; what the search page's other switches say stays on the web.
    expect(routeFor(`/app/w/${WS}/search#q=1042&archived=1`)).toMatchObject({
      href: `/app/w/${WS}/search?q=1042`,
      params: { q: '1042' },
    });
    expect(routeFor(`/app/w/${WS}/search`)).toMatchObject({ href: `/app/w/${WS}/search` });
    // Only a rule that names a pair after `#` reads it: Add a contact's name never reaches the Contacts tab.
    expect(routeFor(`/app/w/${WS}/customers#add=person&name=dana`)).toMatchObject({
      href: `/app/w/${WS}/customers`,
      params: {},
    });
  });

  it('opens each search result where it lands, with what its screen reads', () => {
    const at = '2026-10-17T14:02:11.123456Z';
    expect(routeFor(`/app/w/${WS}/inbox/${ID}?message=${OTHER}&at=${at}`)).toMatchObject({
      href: `/app/w/${WS}/inbox/${ID}?message=${OTHER}&at=${encodeURIComponent(at)}`,
      params: { conversationId: ID, message: OTHER, at },
    });
    expect(routeFor(`/app/w/${WS}/tasks?task=${ID}`)).toMatchObject({
      href: `/app/w/${WS}/tasks?task=${ID}`,
      params: { task: ID },
    });
    expect(routeFor(`/app/w/${WS}/customers/people/${ID}?activity=${OTHER}`)).toMatchObject({
      href: `/app/w/${WS}/customers/people/${ID}?activity=${OTHER}`,
      params: { personId: ID, activity: OTHER },
    });
    expect(routeFor(`/app/w/${WS}/customers/people/${ID}?compose=sms`)).toMatchObject({
      href: `/app/w/${WS}/customers/people/${ID}?compose=sms`,
    });
    expect(routeFor(`/app/w/${WS}/forms/${ID}/answers/${OTHER}`)).toMatchObject({
      kind: 'screen',
      href: `/app/w/${WS}/forms/${ID}/answers/${OTHER}`,
      params: { formId: ID, responseId: OTHER },
    });
    // A business's own kinds of records, a file on a record and a setting have no screen here: the web, whole. The
    // file links are core's own, on a customer, a company and a lead.
    const base = `/app/w/${WS}/`;
    const fileOn = (on: SearchRecordRef) =>
      searchHref(WS, { type: 'file', id: OTHER, on, page: 3 }).slice(base.length);
    for (const page of [
      `customers/records/${ID}`,
      `customers/records/${ID}?activity=${OTHER}`,
      fileOn({ type: 'person', id: ID }),
      fileOn({ type: 'company', id: ID }),
      fileOn({ type: 'lead', id: ID }),
      fileOn({ type: 'custom_record', id: ID }),
      'settings/deleted-bin?item=abc',
      'settings/texting#quiet-hours',
    ])
      expect(routeFor(`/app/w/${WS}/${page}`)).toEqual({
        kind: 'web',
        path: `/app/w/${WS}/${page}`,
        businessId: WS,
      });
    // The money tab a customer's link names still opens their screen here.
    expect(routeFor(`/app/w/${WS}/customers/people/${ID}?tab=money`)).toMatchObject({
      kind: 'screen',
    });
  });

  it('opens every page a notification links to', () => {
    // apps/worker/src/push/README.md, "Kinds of push": each kind's Opens.
    const opens: [string, string][] = [
      [`/app/w/${WS}/inbox/${ID}`, `/app/w/${WS}/inbox/${ID}`],
      [`/app/w/${WS}?item=${ID}`, `/app/w/${WS}?item=${ID}`],
      [`/app/w/${WS}/workflows/approvals?filter=ai`, `/app/w/${WS}/approvals?filter=ai`],
      [`/app/w/${WS}/workflows/approvals`, `/app/w/${WS}/approvals`],
      [`/app/w/${WS}/calendar?appt=${ID}`, `/app/w/${WS}/calendar?appt=${ID}`],
      // Someone waiting in a HandsFreeOS video call: the call screen itself.
      [`/app/w/${WS}/call/${ID}`, `/app/w/${WS}/call/${ID}`],
      [`/app/w/${WS}/leads/${ID}`, `/app/w/${WS}/leads/${ID}`],
      [`/app/w/${WS}/tasks`, `/app/w/${WS}/tasks`],
      [`/app/w/${WS}/money/invoices/${ID}`, `/app/w/${WS}/money/invoices/${ID}`],
      // A document everyone signed, someone declined, or that ran out of time: the document.
      [`/app/w/${WS}/documents/${ID}`, `/app/w/${WS}/documents/${ID}`],
      // A new support ticket, to the support people: the phone's Support desk.
      [`/admin/tickets/${ID}`, `/app/admin/tickets/${ID}`],
    ];
    for (const [path, href] of opens)
      expect(routeFor(path)).toMatchObject({ kind: 'screen', href });
  });

  it('opens the web for the desk work the phone leaves out', () => {
    const webOnly = [
      'workflows',
      'workflows/new',
      `workflows/${ID}`,
      `workflows/runs/${ID}`,
      'workflows/runs?workflow=abc',
      'ai-team',
      'ai-team/activity',
      'knowledge',
      `knowledge/items/${ID}`,
      'knowledge/profile',
      'imports/new',
      `imports/${ID}`,
      'audit',
      'members',
      'settings/workspace',
      'settings/pipelines',
      `settings/calendars/${ID}`,
      'settings/calendars/booking-site',
      'settings/texting',
      'settings/email',
      'settings/payments',
      'settings/payments/products',
      'settings/website-chat',
      'settings/action-center',
      'settings/my-calendar',
      'settings/imports',
      // A page the web gains later: the web has it until the phone does.
      'something-new',
    ];
    for (const page of webOnly)
      expect({ page, target: routeFor(`/app/w/${WS}/${page}`) }).toEqual({
        page,
        target: { kind: 'web', path: `/app/w/${WS}/${page}`, businessId: WS },
      });
    expect(routeFor(`/app/org/${ID}/businesses`)).toEqual({
      kind: 'web',
      path: `/app/org/${ID}/businesses`,
      businessId: null,
    });
    // Every web-only rule is a whole area of the web.
    for (const rule of ROUTES.filter((r) => r.phone === 'web')) expect(rule.deeper).toBe(true);
  });

  it('opens an add-on’s page on the phone once this build has its screen, keeping the query it reads', () => {
    // A deal, as an alert's push names it, with the duty it points at (round six, board 78).
    expect(routeFor(`/app/w/${WS}/a/realestate/deals/${ID}?duty=${OTHER}&x=1`)).toEqual({
      kind: 'screen',
      href: `/app/w/${WS}/a/realestate/deals/${ID}?duty=${OTHER}`,
      businessId: WS,
      later: null,
      params: { dealId: ID, duty: OTHER, x: '1' },
    });
    expect(routeFor(`/app/w/${WS}/a/realestate/deals/${ID}/updates/${OTHER}`)).toMatchObject({
      kind: 'screen',
      href: `/app/w/${WS}/a/realestate/deals/${ID}/updates/${OTHER}`,
    });
    expect(routeFor(`/app/w/${WS}/a/realestate?view=attention`)).toMatchObject({
      kind: 'screen',
      href: `/app/w/${WS}/a/realestate?view=attention`,
    });
    // What the add-on keeps on the web, an add-on nobody built, and a page it doesn't have: the web, and nothing later.
    for (const page of [
      'a/realestate/settings',
      `a/realestate/deals/${ID}/nothing`,
      'a/realestate/deals/not-an-id',
      `a/someday/things/${ID}`,
      'a',
    ])
      expect({ page, target: routeFor(`/app/w/${WS}/${page}`) }).toEqual({
        page,
        target: { kind: 'web', path: `/app/w/${WS}/${page}`, businessId: WS },
      });
    // What the app does with it: the deal's screen.
    expect(decideLink(`/app/w/${WS}/a/realestate/deals/${ID}`, { businessIds: [WS] })).toEqual({
      kind: 'screen',
      href: `/app/w/${WS}/a/realestate/deals/${ID}`,
      later: null,
    });
  });

  it('fills a phone path’s parts from what the web path named', () => {
    expect(phonePathOf('inbox/:conversationId', { conversationId: ID })).toBe(`inbox/${ID}`);
    expect(phonePathOf('inbox', { conversationId: ID })).toBe('inbox');
    expect(phonePathOf('', { item: ID })).toBe('');
    // Every part a phone path fills is one its web path names.
    for (const rule of ROUTES.filter((r) => r.phone !== 'web')) {
      const named = rule.web.split('/').filter((p) => p.startsWith(':'));
      for (const part of rule.phone.split('/').filter((p) => p.startsWith(':')))
        expect({ rule: rule.web, part, named: named.includes(part) }).toEqual({
          rule: rule.web,
          part,
          named: true,
        });
    }
  });

  it('opens /app itself on the phone’s own choice of business', () => {
    expect(routeFor('/app')).toMatchObject({ kind: 'screen', href: '/app', businessId: null });
  });

  it('opens an email’s idea in the business the phone had open last, since the board is everybody’s', () => {
    // The worker's emails link to /app/ideas/<id>, which names no business (app/ideas/[ideaId].tsx picks one).
    expect(routeFor(`/app/ideas/${ID}`)).toEqual({
      kind: 'screen',
      href: `/app/ideas/${ID}`,
      businessId: null,
      later: null,
      params: { ideaId: ID },
    });
    expect(
      decideLink(`https://app.handsfreeos.com/app/ideas/${ID}`, { businessIds: [WS] }),
    ).toEqual({
      kind: 'screen',
      href: `/app/ideas/${ID}`,
      later: null,
    });
    // The roadmap and What's new are pages of a business; an idea's own page takes only an id.
    expect(routeFor(`/app/w/${WS}/ideas/roadmap`)).toMatchObject({
      href: `/app/w/${WS}/ideas/roadmap`,
    });
    expect(routeFor(`/app/w/${WS}/ideas/not-an-id`)).toEqual({
      kind: 'web',
      path: `/app/w/${WS}/ideas/not-an-id`,
      businessId: WS,
    });
    expect(routeFor('/app/ideas/not-an-id')).toEqual({
      kind: 'web',
      path: '/app/ideas/not-an-id',
      businessId: null,
    });
  });

  it('opens an extension sign-in’s push on its own screen, which belongs to no business', () => {
    expect(routeFor(`/app/extension-sign-in/${ID}`)).toEqual({
      kind: 'screen',
      href: `/app/extension-sign-in/${ID}`,
      businessId: null,
      later: null,
      params: { requestId: ID },
    });
    expect(routeFor('/app/extension-sign-in/not-an-id').kind).not.toBe('screen');
  });

  it('opens a message from HandsFreeOS on its own screen, which belongs to no business', () => {
    expect(routeFor(`/app/announcements/${ID}`)).toEqual({
      kind: 'screen',
      href: `/app/announcements/${ID}`,
      businessId: null,
      later: null,
      params: { broadcastId: ID },
    });
    expect(routeFor('/app/announcements/not-an-id').kind).not.toBe('screen');
  });

  it('opens the support desk’s pages on the phone’s Support desk, which belongs to no business', () => {
    // A new-ticket notification names the web's /admin/tickets/<id>; the phone's desk is /app/admin.
    expect(routeFor(`/admin/tickets/${ID}`)).toEqual({
      kind: 'screen',
      href: `/app/admin/tickets/${ID}`,
      businessId: null,
      later: null,
      params: {},
    });
    expect(decideLink(`/admin/tickets/${ID}`, { businessIds: [] })).toEqual({
      kind: 'screen',
      href: `/app/admin/tickets/${ID}`,
      later: null,
    });
    expect(routeFor('/admin')).toMatchObject({ kind: 'screen', href: '/app/admin' });
    expect(routeFor('/app/admin/health')).toMatchObject({ href: '/app/admin/health' });
    expect(routeFor(`/admin/businesses/${ID}`)).toMatchObject({
      href: `/app/admin/businesses/${ID}`,
    });
    expect(routeFor('/admin/ideas/whats-new')).toMatchObject({
      href: '/app/admin/ideas/whats-new',
    });
    // A desk page the phone hasn't got, or a ticket that isn't an id, opens the web.
    expect(routeFor('/admin/tickets/not-an-id')).toEqual({
      kind: 'web',
      path: '/admin/tickets/not-an-id',
      businessId: null,
    });
    expect(routeFor('/admin/something-new')).toMatchObject({ kind: 'web' });
    expect(routeFor('/admin/assistant')).toMatchObject({ href: '/app/admin/assistant' });
    // The web's desk is at /admin, whichever address the link used.
    expect(routeFor('/app/admin/something-new?x=1')).toEqual({
      kind: 'web',
      path: '/admin/something-new?x=1',
      businessId: null,
    });
    // A page's own settings go with it, as the phone's screens read them.
    expect(routeFor('/admin/health?hours=72')).toMatchObject({
      href: '/app/admin/health?hours=72',
      params: { hours: '72' },
    });
    expect(
      decideLink('/admin/businesses?sort=quietest&q=bayou%20air', { businessIds: [] }),
    ).toEqual({
      kind: 'screen',
      href: '/app/admin/businesses?sort=quietest&q=bayou%20air',
      later: null,
    });
  });

  it('never handles a customer’s page, or anything else outside /app', () => {
    const customerPages = [
      '/i/abc123',
      '/e/abc123',
      '/p/abc123',
      '/b/abc123',
      '/book/lonestar',
      '/book/lonestar/ac-tune-up',
      '/m/abc123',
      '/hold/abc123',
      '/w/abc123',
      '/chat/key123',
      '/embed/v1/chat.js',
      '/invite/abc123',
      '/',
      '/sign-in',
      '/delete-account',
      '/apps/w/x',
      `/application/w/${WS}`,
    ];
    for (const path of customerPages) {
      expect({ path, target: routeFor(path) }).toEqual({ path, target: { kind: 'none' } });
      expect(targetOfLink(`https://app.handsfreeos.com${path}`)).toEqual({ kind: 'none' });
      expect(targetOfLink(`handsfreeos://${path.slice(1)}`)).toEqual({ kind: 'none' });
    }
    // A business path whose business isn't an id isn't the app's either.
    expect(routeFor('/app/w/not-an-id/inbox')).toEqual({ kind: 'none' });
  });

  it('opens Documents and its templates on the phone, and sending about a record on the web', () => {
    for (const page of [
      `documents/send?template=${ID}&person=${OTHER}&from=${ID}`,
      'documents?tab=templates',
      `documents/templates/${ID}`,
    ])
      expect({ page, target: routeFor(`/app/w/${WS}/${page}`) }).toMatchObject({
        page,
        target: { kind: 'screen', href: `/app/w/${WS}/${page}` },
      });
    const page = `documents/send?template=${ID}&record=${OTHER}`;
    expect(routeFor(`/app/w/${WS}/${page}`)).toEqual({
      kind: 'web',
      path: `/app/w/${WS}/${page}`,
      businessId: WS,
    });
    // Sign now's way back closes the signing page the phone opened: it opens no screen.
    expect(targetOfLink(PHONE_HAND_BACK)).toEqual({ kind: 'none' });
  });

  it('reads a notification’s path, an email’s link and the app’s scheme alike', () => {
    const path = `/app/w/${WS}/inbox/${ID}`;
    expect(webPathOf(path)).toBe(path);
    expect(webPathOf(`https://app.handsfreeos.com${path}`)).toBe(path);
    expect(webPathOf(`https://APP.handsfreeos.com${path}?x=1`)).toBe(`${path}?x=1`);
    expect(webPathOf(`handsfreeos://app/w/${WS}/inbox/${ID}`)).toBe(path);
    expect(webPathOf(`handsfreeos:///app/w/${WS}/inbox/${ID}`)).toBe(path);
    // A local stack's web address, in test builds.
    expect(webPathOf(`http://localhost:3000${path}`, ['http://localhost:3000'])).toBe(path);
    // Another site, or a plain http link to HandsFreeOS: not a link the app opens.
    expect(webPathOf(`https://evil.example${path}`)).toBeNull();
    expect(webPathOf(`http://app.handsfreeos.com${path}`)).toBeNull();
    expect(webPathOf(`https://app.handsfreeos.com.evil.example${path}`)).toBeNull();
    expect(webPathOf(`//app.handsfreeos.com${path}`)).toBeNull();
    expect(webPathOf(`exp+handsfreeos://expo-development-client/?url=x`)).toBeNull();
  });

  it('says plainly when a link is for a business the person isn’t part of', () => {
    const link = `https://app.handsfreeos.com/app/w/${OTHER}/inbox/${ID}`;
    expect(decideLink(link, { businessIds: [WS] })).toEqual({
      kind: 'not-yours',
      message: NOT_YOURS,
    });
    expect(
      decideLink(`https://app.handsfreeos.com/app/w/${OTHER}/workflows`, { businessIds: [WS] }),
    ).toEqual({
      kind: 'not-yours',
      message: NOT_YOURS,
    });
    expect(decideLink(link, { businessIds: [WS, OTHER] })).toEqual({
      kind: 'screen',
      href: `/app/w/${OTHER}/inbox/${ID}`,
      later: null,
    });
    expect(decideLink(`handsfreeos://app/w/${WS}/audit`, { businessIds: [WS] })).toEqual({
      kind: 'web',
      path: `/app/w/${WS}/audit`,
    });
    expect(decideLink('https://app.handsfreeos.com/i/abc', { businessIds: [WS] })).toEqual({
      kind: 'ignore',
    });
  });
});

describe('what the phones claim', () => {
  const app = JSON.parse(readFileSync(join(__dirname, '../../../app.json'), 'utf8')) as {
    expo: {
      scheme: string;
      ios: { associatedDomains: string[] };
      android: {
        intentFilters: {
          action: string;
          autoVerify: boolean;
          data: { scheme: string; host: string; pathPrefix?: string }[];
          category: string[];
        }[];
      };
    };
  };

  it('claims only app.handsfreeos.com/app/… on Android, verified, and the same domain on iPhone', () => {
    expect(app.expo.scheme).toBe('handsfreeos');
    expect(app.expo.ios.associatedDomains).toEqual(['applinks:app.handsfreeos.com']);
    expect(app.expo.android.intentFilters).toEqual([
      {
        action: 'VIEW',
        autoVerify: true,
        data: [{ scheme: 'https', host: 'app.handsfreeos.com', pathPrefix: '/app/' }],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ]);
  });

  it('never claims a page the web keeps for customers', () => {
    // The web's own list of customer pages, which its apple-app-site-association excludes.
    const source = readFileSync(join(ROOT, 'apps/web/src/lib/app-links.ts'), 'utf8');
    const customerPaths = [...source.matchAll(/path: '(\/[a-z-]+)\/\*'/g)].map((m) => m[1]!);
    expect(customerPaths).toEqual(
      expect.arrayContaining([
        '/i',
        '/e',
        '/p',
        '/book',
        '/m',
        '/hold',
        '/w',
        '/chat',
        '/embed',
        '/invite',
      ]),
    );
    const prefixes = app.expo.android.intentFilters.flatMap((f) => f.data.map((d) => d.pathPrefix));
    for (const path of customerPaths) {
      expect(
        prefixes.some((prefix) => prefix !== undefined && `${path}/x`.startsWith(prefix)),
      ).toBe(false);
      expect(targetOfLink(`https://app.handsfreeos.com${path}/abc`)).toEqual({ kind: 'none' });
    }
  });
});
