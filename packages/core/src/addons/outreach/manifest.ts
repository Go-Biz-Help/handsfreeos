/**
 * Social Outreach: its manifest (docs/outreach.md, docs/addon-architecture.md). Browser-safe: the screens, the API,
 * the worker, the extension and the AI all read it, so it holds no server code. Everything it declares starts with
 * its id, `outreach`.
 *
 * It's in `development`: offered nowhere, and installable only where HandsFreeOS staff hand it out to try. The
 * browser extension (apps/extension) connects only to businesses where it runs and the person holds `outreach.use`.
 */
import { defineAddon } from '../manifest';
import { ADDON_TRIAL_DAYS } from '../billing';
import { OUTREACH_PAGES } from './pages';

export const outreachAddon = defineAddon({
  id: 'outreach',
  name: 'Social Outreach',
  summary:
    'Find and follow up with prospects on Facebook from a browser extension, with every person, chat and step kept in HandsFreeOS.',
  description:
    'A browser extension works beside you on Facebook: it saves the people you find and your chats with them to Contacts, and your playbooks say who you’re looking for, how you sound and which of your tags to use.',
  category: 'sales',
  version: '0.11.0',
  // One more whenever its data changes shape; the worker brings each business's data up a step at a time
  // (apps/worker/src/addons/outreach/index.ts, `dataMigrations`). 2: a playbook's questions have answers, and it
  // has a pace. 3: a playbook has a niche inside the main offer, its problem and proof, and something useful to send.
  // 4: a playbook's follow-ups are 5 to 7, each with its quiet days (no longer one number), and it has a video link.
  // 5: a playbook has its short video's script. 6: a partner playbook says which kinds of partner it looks for.
  // 7: a playbook runs on its own networks only; a customers' playbook saved before gets Facebook and LinkedIn, as it
  // ran on both. 8: a playbook has each network's own words (hashtags on Instagram, LinkedIn's post searches, kinds of
  // business on Alignable), whether it works with clients online, and which networks' words the AI wrote; empty on one
  // saved before. 9: a playbook has phrases for Facebook's post search, and the AI's hashtags and LinkedIn phrases,
  // written before around who it's for, are written again around its topic (decision 141). 10: the posts an older
  // check called good, still open for a comment, are checked again for the owner's own field (decision 143).
  dataVersion: 10,
  catalog: {
    status: 'development',
    // The words someone uses when they need it: what recommendations and the AI's search match on.
    keywords: [
      'outreach',
      'facebook',
      'social media',
      'prospecting',
      'friend requests',
      'messenger',
    ],
  },
  capabilities: [
    {
      id: 'outreach.use',
      label: 'Social Outreach',
      description:
        'Save people and chats from Facebook to Contacts with the browser extension, guided by your playbooks.',
      permission: 'outreach.use',
    },
    {
      id: 'outreach.playbooks',
      label: 'Outreach playbooks',
      description:
        'Write who you’re looking for on social media, how you sound and which tags to use.',
      permission: 'outreach.manage',
    },
  ],
  // Exist only while it runs in a business. Its migration registers the same list (the parity test checks).
  permissions: [
    {
      key: 'outreach.use',
      label: 'Use Social Outreach',
      description:
        'Save people and chats from Facebook with the browser extension, and see the playbooks.',
      defaultRoles: ['admin', 'member'],
    },
    {
      key: 'outreach.manage',
      label: 'Run Social Outreach',
      description: 'Write the playbooks: the goal, who it’s for, the words and the tags.',
      defaultRoles: ['admin'],
      requires: ['outreach.use'],
    },
  ],
  // $97 a month for the whole business, after 14 days free (the owner's pick, 2026-11-17).
  billing: { model: 'paid', monthlyCents: 9700, trialDays: ADDON_TRIAL_DAYS },
  // The business's main offer, built in core so other add-ons share it (HANDSFREEOS_MAIN_OFFER_IMPLEMENTATION_PLAN.md).
  uses: ['main_offer', 'partners'],
  // What it shares with other add-ons (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md): its brief, read first.
  shares: [
    {
      name: 'outreach.brief',
      what: 'What’s going on in Social Outreach this week: who wrote back, new friends, and messages waiting to go.',
    },
  ],
  // Its AI (docs/addon-architecture.md, "An add-on's AI"; the add-on teamwork plan, round 6). Each person's own social
  // lists and chats are theirs, so it reads only what the whole team shares: its brief, the playbooks, a customer.
  brain: {
    job: 'You help the team turn social media conversations into customers. Watch for people who wrote back and are waiting for an answer, demos and calls booked from outreach, referrals found, people who asked to be a lead, and warnings from a network that mean the team should slow down. Name the person and what they said or did, suggest the next step, and leave a task when someone has to answer by hand. Someone waiting on a reply is urgent. You never message, follow, friend or comment on anyone yourself: the team and their browser extension do that.',
    wakesOn: [
      'outreach.reply.seen',
      'outreach.demo.booked',
      'outreach.warning.seen',
      'outreach.referral.found',
      'outreach.lead.wanted',
    ],
    reads: ['outreach.playbook.list', 'person.get', 'task.list'],
    doesAlone: ['task.create'],
    suggests: [],
  },
  events: {
    emits: [
      'outreach.playbook.saved',
      'outreach.playbook.archived',
      'outreach.playbook.words_written',
      'outreach.profile.saved',
      'outreach.chat.saved',
      'outreach.touch.saved',
      'outreach.friend.answered',
      'outreach.friends.saved',
      'outreach.friend.marked',
      'outreach.download.saved',
      'outreach.chat.read',
      'outreach.chats.collected',
      'outreach.groups.saved',
      'outreach.group.saved',
      'outreach.friend.ended',
      'outreach.warning.seen',
      'outreach.posts.saved',
      'outreach.post.checked',
      'outreach.post.skipped',
      'outreach.comment.replied',
      'outreach.reply.seen',
      'outreach.opener.used',
      'outreach.demo.marked',
      'outreach.demo.booked',
      'outreach.automation.saved',
      'outreach.warm_up.missed',
      'outreach.request.closed',
      'outreach.send.queued',
      'outreach.send.approved',
      'outreach.send.skipped',
      'outreach.send.done',
      'outreach.wheels.ended',
      'outreach.live.changed',
      'outreach.live.watched',
      'outreach.day.started',
      'outreach.day.stopped',
      'outreach.plan.changed',
      'outreach.lists.saved',
      'outreach.computer.renamed',
      'outreach.computer.removed',
      'outreach.need.noted',
      'outreach.need.cleared',
      'outreach.request.set_aside',
      'outreach.request.answered',
      'outreach.ask.made',
      'outreach.ask.started',
      'outreach.ask.progressed',
      'outreach.ask.replied',
      'outreach.ask.coded',
      'outreach.ask.cancelled',
      'outreach.ask.ended',
      'outreach.setup.saved',
      'outreach.readiness.saved',
      'outreach.check.looked',
      'outreach.check.saved',
      'outreach.checks.again',
      'outreach.stage.marked',
      'outreach.group.looked',
      'outreach.group.checked',
      'outreach.join.noted',
      'outreach.helpful.asked',
      'outreach.helpful.drafted',
      'outreach.helpful.oked',
      'outreach.helpful.skipped',
      'outreach.helpful.posted',
      'outreach.helpful.engaged',
      'outreach.engaged.saved',
      'outreach.referral.found',
      'outreach.hands.taken',
      'outreach.hands.given_back',
      'outreach.referral.done',
      'outreach.referral.skipped',
      'outreach.referral.approved',
      'outreach.refer_ask.found',
      'outreach.refer_ask.answered',
      'outreach.country.unskipped',
      'outreach.country.decided',
      'outreach.their_work.set',
      'outreach.location.set',
      'outreach.my_calendars.set',
      'outreach.partner.looked',
      'outreach.partner.saved',
      'outreach.partner.marked',
      'outreach.client.marked',
      'outreach.finds.saved',
      'outreach.later.marked',
      'outreach.friend.accepted',
      'outreach.lead.wanted',
      'outreach.lead.opened',
      'outreach.demo.decided',
      'outreach.owner.moved',
      'outreach.occasions.saved',
      'outreach.like_yours.found',
      'outreach.like_yours.changed',
      'outreach.friends.cancel_all',
      'outreach.requests.paused',
      'outreach.requests.started_again',
      'outreach.times.check',
      'outreach.autopilot.listed',
      'outreach.autopilot.answered',
      'outreach.comment_research.changed',
      'outreach.call.noted',
      'outreach.call.prepped',
    ],
    // The last part of a download, and chats read in Messenger, start the AI's read of the chats
    // (apps/worker/src/addons/outreach/chats.ts); group posts worth a look start its check of them (./posts.ts), and
    // friends and people chatted with, read off their pages, its check of whether they fit (./checks.ts), and a
    // group's About page, rules and posts its check of whether the business's people are there (./group-checks.ts).
    // A reply seen, or one handed over to the person (decision 27), pushes to their phone, and a change to the settings
    // moves the morning push (./alerts.ts) and the weekly report (./weekly.ts); a booking through a demo link counts as a demo (./demos.ts).
    // A Facebook warning pushes to the person's phone, and what the extension tells the app keeps the feed's pruning
    // armed (decision 41, ./live.ts). A message waiting for the person's OK, and a step the extension needs them for,
    // reach their phone as their pushes setting says (decision 40, ./waiting.ts). An ask that first needs the person
    // pushes to them at once (decision 43, ./asks.ts), and one waiting on a code from their email keeps a notification
    // up till the code comes, it ends, or the code runs out (decision 82). A post asking for what the business offers pushes to the person
    // who found it at once (decision 49, ./posts.ts). A helpful post asked for is written by the AI (decision 50,
    // ./helpful.ts). People found in a group or asking to be friends, and a change to the country setting, have the AI
    // work out where they live when the setting skips anyone (decision 61, ./countries.ts). Starting the day, or
    // saving one's settings, arms the day's report, and a new main offer tells whoever OK'd their messages against an
    // older one (decision 70, ./tracking.ts). Someone who could partner, read off their profile, waits for the AI's
    // partner check (decision 81, ./partners.ts). A playbook saved, a network turned on, the day started and the
    // morning's first list saved (decision 123) have the AI write each network's own words for a customers' playbook
    // that has none yet (decision 92, ./words.ts). Someone
    // accepting the person's friend request pushes to their phone, when they switched that on (decision 101, ./alerts.ts).
    // Someone who wants a demo, or answered the playbook's questions, goes in the main pipeline (decision 105, ./leads.ts);
    // once they came to the demo, their lead moves on and waits for the person's won or lost (decision 106). Accounts
    // an Instagram search showed for accounts like yours wait for the AI to pick the best (decision 110, ./like-yours.ts).
    // Someone who says yes to a demo under the person's comment on Threads or X pushes to their phone (decision 163,
    // ./posts.ts).
    // An OK'd message that offers times, or books one, has them checked again and the booking made before it goes
    // (decision 149, ./times.ts).
    // A comment research started or read has the worker sum it up when its days end or it's full (decision 166,
    // ./comment-research.ts).
    // A referral found pushes to the person who read its post (decision 174, ./referrals.ts); one done arms the ask
    // after two, and the ask found pushes too (decision 185).
    // Someone coming into a person's hands, and a reply seen, arm the ask about them (decision 182, ./hands.ts); a
    // customer given back to the AI in Contacts is given back here too.
    // A networking call booked, or moved, arms its prep push half an hour before (decision 187, ./calls.ts).
    consumes: [
      'outreach.download.saved',
      'outreach.chats.collected',
      'outreach.posts.saved',
      'outreach.post.checked',
      'outreach.check.looked',
      'outreach.group.looked',
      'outreach.helpful.asked',
      'outreach.reply.seen',
      'outreach.comment.replied',
      'outreach.send.queued',
      'addon.settings_saved',
      'appointment.booked',
      'outreach.warning.seen',
      'outreach.live.changed',
      'outreach.need.noted',
      'outreach.ask.progressed',
      'outreach.ask.coded',
      'outreach.ask.ended',
      'outreach.ask.cancelled',
      'outreach.group.saved',
      'outreach.friends.saved',
      'outreach.day.started',
      'outreach.automation.saved',
      'main_offer.published',
      'outreach.partner.looked',
      'outreach.playbook.saved',
      'outreach.lists.saved',
      'outreach.friend.accepted',
      'outreach.lead.wanted',
      'appointment.completed',
      'appointment.rescheduled',
      'outreach.like_yours.found',
      'outreach.times.check',
      'outreach.comment_research.changed',
      'outreach.referral.found',
      'outreach.referral.done',
      'outreach.refer_ask.found',
      'outreach.hands.taken',
      'person.handed_back',
    ],
  },
  jobs: [
    'outreach.read_chats',
    'outreach.check_posts',
    'outreach.check_people',
    'outreach.check_groups',
    'outreach.draft_helpful',
    'outreach.morning',
    'outreach.weekly',
    'outreach.live_prune',
    'outreach.waiting_push',
    'outreach.guess_countries',
    'outreach.day_report',
    'outreach.review',
    'outreach.check_partners',
    'outreach.write_words',
    'outreach.pick_like_yours',
    'outreach.goal_check',
    'outreach.goal_midday',
    'outreach.autopilot_list',
    'outreach.autopilot_reminder',
    'outreach.sum_comment_research',
    'outreach.find_referral',
    'outreach.refer_ask',
    'outreach.call_prep',
    'outreach.hands_ask',
  ],
  // Who from the chats brought in goes in Contacts (./chat-read.ts), how long a sent request waits, the hour of the
  // morning push, the weekly report, and which countries it reaches: Social Outreach → Settings → General, For your
  // team, with each network's page for its own say.
  // Their shape (OutreachSettingsSchema) is in the server half: ./server.ts.
  settings: { version: 1, permission: 'outreach.manage' },
  // Its own tables, in `addon_outreach` (packages/core/src/addons/outreach/tables.ts mirrors them).
  tables: [
    'ask_codes',
    'asks',
    'automation',
    'autopilot_people',
    'calls',
    'check_trials',
    'checks',
    'comment_research',
    'comment_samples',
    'computers',
    'days',
    'demos',
    'engagements',
    'event_people',
    'event_reads',
    'events',
    'file_chats',
    'file_people',
    'finds',
    'follow_ups',
    'follower_reads',
    'followers',
    'friend_ends',
    'friends',
    'group_people',
    'groups',
    'hands',
    'helpful',
    'imports',
    'joins',
    'like_yours',
    'list_saves',
    'live_steps',
    'my_groups',
    'needs',
    'network_starts',
    'occasions',
    'opener_uses',
    'partner_leads',
    'partner_searches',
    'partners',
    'plan_changes',
    'plan_days',
    'playbooks',
    'posts',
    'profiles',
    'refer_asks',
    'referrals',
    'replies',
    'request_pauses',
    'reviews',
    'sends',
    'setup',
    'stages',
    'tallies',
    'threads',
    'time_offers',
    'touches',
    'waiting_pushes',
    'warnings',
  ],
  // What phones keep with no signal (decision 44, owner answer 19b): each person's messages waiting for their OK,
  // theirs alone, so OK, change, skip and Approve all work on the phone with none. Its migration registers the same
  // (20261027001800, `private.addon_phone_own_table`).
  offline: {
    permission: 'outreach.use',
    tables: [
      {
        table: 'sends',
        owner: 'user_id',
        keep: { column: 'state', values: ['waiting'] },
        columns: [
          'user_id',
          'profile_id',
          'kind',
          'thread_key',
          'text',
          'state',
          'handed_over',
          'needs_you',
          'name',
          'profile_url',
          'created_at',
          'updated_at',
        ],
      },
    ],
  },
  ui: {
    // Its pages in the side menu, which pop out from its one row (the owner's decision, 2026-10-09; decision 127):
    // one page for each thing the person comes to do, shown only while it runs and to people who may open it. The
    // bare page (`path: ''`) isn't one of them: it forwards the old `?view=` addresses to these.
    nav: [
      // First while anything's left to set up: the web's registry draws its row, with "6 of 9" (decision 129).
      { key: 'setup', label: OUTREACH_PAGES.setup, icon: 'list-checks', path: 'set-up' },
      { key: 'needs-you', label: OUTREACH_PAGES['needs-you'], icon: 'inbox', path: 'needs-you' },
      { key: 'today', label: OUTREACH_PAGES.today, icon: 'sun', path: 'today' },
      { key: 'people', label: OUTREACH_PAGES.people, icon: 'users', path: 'people' },
      { key: 'find', label: OUTREACH_PAGES.find, icon: 'search', path: 'find' },
      { key: 'results', label: OUTREACH_PAGES.results, icon: 'chart-column', path: 'results' },
      { key: 'playbooks', label: OUTREACH_PAGES.playbooks, icon: 'book-open', path: 'playbooks' },
      // Not `settings`: that key would put the page in Settings search, which opens it on the web.
      { key: 'gear', label: OUTREACH_PAGES.gear, icon: 'settings', path: 'settings' },
    ],
    // The business's own settings (the team's rules, countries, the extension's link) are on Settings → Team.
    settingsPath: 'settings/team',
    // A customer's Facebook profile and the chats saved with them; and how the main offer's live version is doing.
    slots: [
      { slot: 'person.panels', permission: 'outreach.use' },
      { slot: 'main_offer.panels', permission: 'outreach.use' },
    ],
    // The whole add-on on the phone, under More (decision 44): one page with the web's tabs (`?view=`), so the pushes'
    // links (`?view=waiting`, `live`, `today`) open the phone's screens; Settings' part (`?part=`, decision 73) and the
    // network shown (`?net=`) with them; the code an ask waits on (`?view=code&ask=`, decision 82); a group's own page
    // (`?view=groups&group=`, decision 103); the thing a push is about (`?item=`, decision 202), marked on Needs you
    // or Today; and a playbook. Friends came to the phone with People's views (decision 128); the old Activity stays
    // on the web, and its links open it.
    phone: [
      {
        path: '',
        query: ['view', 'part', 'for', 'net', 'show', 'tag', 'q', 'ask', 'group', 'item'],
        web: { view: ['activity'] },
      },
      { path: 'playbooks/:playbookId' },
    ],
  },
  // Its tools are everything a person does on its screens (each operation's `ai`); what the browser extension and
  // the worker send in stays theirs (docs/outreach.md, "The Assistant").
  ai: {
    directory:
      'Facebook, LinkedIn, Instagram and Alignable outreach with a browser extension: setting it up and getting the extension, today’s list, messages to OK, friends, chats, groups, the pipeline, helpful posts, partners, playbooks and its settings. A yes to the first message gets the ask for a demo with the booking link; videos from the business’s video library (Settings → Videos, which owners and admins change) go in follow-ups, another time after a missed demo and replies, where they fit',
    // Its pages (./ai-places.ts) are in the server half, ./server.ts: written from its words, which stay out of here.
  },
});
