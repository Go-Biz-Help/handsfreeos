/**
 * AI Sales Coach: its manifest (HANDSFREEOS_SALES_COACH_IMPLEMENTATION_PLAN.md, docs/salescoach.md,
 * docs/addon-architecture.md). Browser-safe: the screens, the API, the worker and the AI all read it, so it holds no
 * server code. Everything it declares starts with its id, `salescoach`.
 *
 * It hears a business's phone calls as they happen (`liveCalls`), shows the person on the call what to say next from
 * the business's own playbooks, and after the call writes the notes, a follow-up and a score. The AI teammate's calls
 * to leads follow the same scripts (`callScripts`, round five). It took in the planned
 * Live Sales Assist (`salesassist`, retired, 2026-10-14). Its written conversations come next, then Zoom.
 *
 * It's in `development`: offered nowhere, and installable only where HandsFreeOS staff hand it out to try.
 */
import { defineAddon } from '../manifest';
import { ADDON_TRIAL_DAYS } from '../billing';

export const salescoachAddon = defineAddon({
  id: 'salescoach',
  name: 'AI Sales Coach',
  summary:
    'Coaches your team live on calls: what to say next, answers to objections, and notes, follow-ups and scores after.',
  description:
    'While someone on your team is on a call, the coach listens and shows them, from your own scripts, what to say next, how to answer an objection and the facts the customer just asked about. After the call it writes the notes, a follow-up to send, tasks for what they promised, and a score.',
  category: 'sales',
  version: '0.1.0',
  // One more whenever its data changes shape; the worker brings each business's data up a step at a time
  // (apps/worker/src/addons/salescoach/index.ts, `dataMigrations`).
  dataVersion: 1,
  catalog: {
    status: 'development',
    // The words someone uses when they need it: what recommendations and the AI's search match on.
    keywords: [
      'sales coach',
      'sales coaching',
      'call coaching',
      'objection handling',
      'sales scripts',
      'talking points',
      'live call assist',
      'call scoring',
    ],
    exampleNeeds: [
      'tell my reps what to say when a customer says it’s too expensive',
      'coach my team while they’re on sales calls',
      'score our sales calls',
    ],
    groups: ['Sales Enablement', 'Voice & Calling'],
  },
  capabilities: [
    {
      id: 'salescoach.use',
      label: 'Live call coaching',
      description:
        'What to say next, answers to objections and the facts asked about, on screen during a call.',
      permission: 'salescoach.use',
    },
    {
      id: 'salescoach.playbooks',
      label: 'Sales playbooks',
      description: 'The scripts, objection answers and talking points the coach uses.',
      permission: 'salescoach.manage',
    },
    {
      id: 'salescoach.review',
      label: 'Call scores',
      description: 'Every rep’s coached calls, notes and scores.',
      permission: 'salescoach.review',
    },
  ],
  // Exist only while it runs in a business. Its migration registers the same list (the parity test checks).
  permissions: [
    {
      key: 'salescoach.use',
      label: 'Be coached on calls',
      description:
        'Get live coaching on your own calls, and see your own coached calls, notes and scores.',
      defaultRoles: ['admin', 'member'],
    },
    {
      key: 'salescoach.review',
      label: 'See everyone’s coached calls',
      description: 'See every rep’s coached calls, notes and scores.',
      defaultRoles: ['admin'],
      requires: ['salescoach.use'],
    },
    {
      key: 'salescoach.manage',
      label: 'Write the playbooks',
      description:
        'Write and change the scripts, objection answers and talking points the coach uses.',
      defaultRoles: ['admin'],
      requires: ['salescoach.use'],
    },
    {
      // Owners only, until an owner gives it (Chris, 2026-10-16), as with records.delete.
      key: 'salescoach.delete',
      label: 'Delete coached calls',
      description: 'Delete a coached call for good: what was said, the cards and the write-up.',
      defaultRoles: [],
      requires: ['salescoach.review'],
    },
  ],
  tables: ['playbooks', 'calls', 'cards', 'suggestions', 'lessons'],
  // What it shares with other add-ons (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md): its brief, read first.
  shares: [
    {
      name: 'salescoach.brief',
      what: 'What’s going on in AI Sales Coach this week: calls coached, better answers waiting, reply ideas offered.',
    },
  ],
  // Its AI (docs/addon-architecture.md, "An add-on's AI"; the add-on teamwork plan, round 6). A coached call is its
  // rep's and the reviewers' alone, so it reads no calls or reps' trends: only a conversation's suggested replies
  // (each idea names the conversation, so only those who see it see the idea), the playbooks and a customer.
  brain: {
    job: 'You coach the business’s sales team from their written conversations with customers. Watch for customers who raised a question or an objection and are still waiting for an answer, promises made in a conversation that nobody has kept yet, and better answers the coach learned from wins that wait for an owner or admin to approve. Name the customer and the conversation, say what to answer from the reply the coach suggests and the business’s playbook, and leave a follow-up task when a customer is waiting. A customer waiting on an answer is urgent. You never write to a customer yourself.',
    wakesOn: ['salescoach.conversation.finished', 'salescoach.lessons.found'],
    reads: ['salescoach.suggestions', 'salescoach.playbook.list', 'person.get', 'task.list'],
    doesAlone: ['task.create'],
    suggests: [],
  },
  events: {
    emits: [
      'salescoach.playbook.saved',
      'salescoach.playbook.archived',
      'salescoach.call.started',
      'salescoach.card.added',
      'salescoach.card.dismissed',
      'salescoach.call.ended',
      'salescoach.call.stopped',
      'salescoach.call.resumed',
      'salescoach.call.deleted',
      'salescoach.call.finished',
      'salescoach.suggestions.ready',
      'salescoach.conversation.finished',
      'salescoach.win.noted',
      'salescoach.lessons.found',
      'salescoach.lesson.decided',
    ],
    // A customer wrote: replies to suggest (round two).
    // And wins, which it learns from (round four): a job booked, an estimate accepted, an invoice paid, a deal won.
    consumes: [
      'message.received',
      'appointment.booked',
      'estimate.accepted',
      'invoice.paid',
      'lead.won',
    ],
  },
  // After a call: the notes, the follow-up, the tasks and the score. After a customer writes: replies to suggest.
  // A written conversation that went quiet: its write-up.
  // Once a week: what it learned from wins.
  jobs: [
    'salescoach.after_call',
    'salescoach.suggest',
    'salescoach.conversation_quiet',
    'salescoach.learn',
  ],
  // It hears the calls of people who may be coached.
  // Zoom meetings too: HandsFreeOS's app inside Zoom opens the page's Zoom panel (`?view=zoom`).
  liveCalls: { permission: 'salescoach.use', zoom: { path: '', query: { view: 'zoom' } } },
  // The AI teammate's calls to leads follow its scripts, up to how much it matters, then book a person (round five).
  callScripts: true,
  // $47 a month for the whole business, after 14 days free (the owner's pick, 2026-11-17).
  billing: { model: 'paid', monthlyCents: 4700, trialDays: ADDON_TRIAL_DAYS },
  ui: {
    // One row in the side menu: the page has the live call, the coached calls, the trends and the playbooks (`?view=`).
    nav: [{ key: 'salescoach', label: 'AI Sales Coach', icon: 'headset', path: '' }],
    // The cards above the web's call bar while someone is on a call,
    // and the replies it suggests above the message box in a written conversation.
    slots: [
      { slot: 'call.panels', permission: 'salescoach.use' },
      { slot: 'composer.suggestions', permission: 'salescoach.use' },
    ],
    // On the phone: the live call (a cell call can't show a bar), from the push or under More.
    phone: [{ path: '', query: ['view'], web: { view: ['calls', 'trends', 'playbooks'] } }],
  },
  // What the Assistant is told while it runs here: what its tools cover. Where its tabs are (./ai-places.ts) is in
  // the server half, ./server.ts.
  ai: {
    directory:
      'live sales coaching on calls (the coach’s cards, stopping and starting it), the business’s sales playbooks (scripts, objection answers, talking points) and writing them, coached calls and written conversations with their write-ups and scores, each rep’s trends, what’s working (lessons from wins) and suggested replies in conversations',
  },
});
