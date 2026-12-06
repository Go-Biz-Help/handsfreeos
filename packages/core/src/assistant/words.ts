/**
 * The Assistant's words and its small pieces of working out, in one browser-safe place (M10 step 17): the consent
 * step, the notice cards, the composer, the chats list, and everything a confirmation says once it is answered.
 * The web's panel (`apps/web/src/components/assistant`) and the phone's Ask HandsFreeOS screen both read them, so
 * neither copies the other's wording by hand.
 *
 * Icons are named, not drawn: each app maps a name to its own icon set (lucide-react on the web,
 * lucide-react-native on the phone).
 */
import type { z } from 'zod';
import {
  ASSISTANT_SCREEN_PATH_MAX,
  type AssistantCard,
  type AssistantPageRecord,
} from '../schemas/assistant';

/** The record a question is asked from (`AssistantPageRecord`'s own shape). */
export type PageRecord = z.infer<typeof AssistantPageRecord>;

export type ConfirmCard = Extract<AssistantCard, { type: 'confirm' }>;

/** Why an answer stopped short; each has its own card (design/m4/States.dc.html). */
export type AssistantNoticeCode =
  | 'budget_reached'
  | 'wallet_empty'
  | 'busy'
  | 'already_running'
  | 'failed'
  | 'stopped'
  | 'unreachable'
  | 'dropped'
  | 'forbidden'
  | 'unfinished';

export type AssistantNoticeIcon = 'limit' | 'offline' | 'waiting' | 'locked' | 'alert';

export interface AssistantNoticeWords {
  readonly icon: AssistantNoticeIcon;
  readonly tone: 'warning' | 'danger' | 'neutral';
  readonly title: string;
  /** The line under the title. */
  readonly sub: string;
  readonly action: 'retry' | 'reload' | null;
}

interface NoticeCopy {
  readonly icon: AssistantNoticeIcon;
  readonly tone: 'warning' | 'danger' | 'neutral';
  readonly title: (workspaceName: string) => string;
  /** The line under the title; the worker's own words when null. */
  readonly sub: string | null;
  readonly action: 'retry' | 'reload' | null;
}

const NOTICES: Record<Exclude<AssistantNoticeCode, 'stopped'>, NoticeCopy> = {
  budget_reached: {
    icon: 'limit',
    tone: 'warning',
    title: (ws) => `${ws} reached its daily AI limit`,
    sub: 'The AI pauses until midnight. An owner or admin can raise the limit in Settings → Billing & Usage.',
    action: null,
  },
  // Unlike the daily limit, nothing waits for midnight: a top-up and the next question goes through.
  wallet_empty: {
    icon: 'limit',
    tone: 'warning',
    title: (ws) => `${ws}’s balance has run out`,
    sub: 'The AI pauses until it’s topped up. An owner or admin can top up in Settings → Billing & Usage.',
    action: null,
  },
  busy: {
    icon: 'offline',
    tone: 'neutral',
    title: () => 'The Assistant is busy right now',
    sub: 'Nothing was changed. Try again in a minute.',
    action: 'retry',
  },
  unreachable: {
    icon: 'offline',
    tone: 'neutral',
    title: () => 'The Assistant isn’t reachable right now',
    sub: 'Nothing was changed. Check your connection, then try again.',
    action: 'retry',
  },
  already_running: {
    icon: 'waiting',
    tone: 'neutral',
    title: () => 'Still answering your last question',
    sub: 'It may be in another tab. Wait for it to finish, then try again.',
    action: 'retry',
  },
  dropped: {
    icon: 'offline',
    tone: 'neutral',
    title: () => 'The connection dropped',
    sub: 'The answer is saved in this chat when it finishes.',
    action: 'reload',
  },
  // A question with no answer and nothing answering it: the worker was cut off mid-answer (it saves a line of its
  // own when it can, so this is only when it couldn't).
  unfinished: {
    icon: 'alert',
    tone: 'neutral',
    title: () => 'This answer didn’t finish',
    sub: 'It was cut off before it was done. Try again and it starts over.',
    action: 'retry',
  },
  forbidden: {
    icon: 'locked',
    tone: 'neutral',
    title: () => 'You can’t use the Assistant here',
    sub: null,
    action: null,
  },
  failed: {
    icon: 'alert',
    tone: 'danger',
    title: () => 'Something went wrong',
    sub: 'Try again in a minute.',
    action: 'retry',
  },
};

/**
 * What a notice card says. `stopped` has no card (Stop says its own line in the chat), so it answers null.
 * `message` is what the worker said, shown where the card has no words of its own.
 */
export function assistantNotice(
  code: AssistantNoticeCode,
  { workspaceName, message }: { workspaceName: string; message: string },
): AssistantNoticeWords | null {
  if (code === 'stopped') return null;
  const copy = NOTICES[code];
  return {
    icon: copy.icon,
    tone: copy.tone,
    title: copy.title(workspaceName),
    sub: copy.sub ?? message,
    action: copy.action,
  };
}

/** The label on a notice's button, or null when the card has none. */
export function assistantNoticeAction(notice: AssistantNoticeWords): string | null {
  return notice.action === 'retry'
    ? 'Try again'
    : notice.action === 'reload'
      ? 'Reload the chat'
      : null;
}

export type ConsentPointIcon = 'chat' | 'shield' | 'check';

export interface ConsentWords {
  readonly title: string;
  readonly lead: string;
  readonly points: readonly { readonly icon: ConsentPointIcon; readonly text: string }[];
  readonly ok: string;
  readonly notNow: string;
}

/**
 * The consent step before the first question (design/m10/Assistant.dc.html, "The first time"): what is sent, that
 * nothing reaches a customer without an OK, and that the OK is kept with the account. Only the last point changes
 * with where it is read.
 */
export function assistantConsentWords(place: 'web' | 'phone'): ConsentWords {
  return {
    title: 'How the Assistant answers you',
    lead: 'What you ask about is sent to an AI service to answer you.',
    points: [
      {
        icon: 'chat',
        text: 'Your question, and the customers, messages, appointments or money it looks up to answer it.',
      },
      {
        icon: 'shield',
        text: 'Nothing goes to a customer, and nothing is booked or changed, until you say OK.',
      },
      {
        icon: 'check',
        text:
          place === 'phone'
            ? 'Your OK is kept with your account, so you won’t be asked again on your phone or on the web.'
            : 'Your OK is kept with your account, so you won’t be asked again here or on your phone.',
      },
    ],
    ok: 'OK, continue',
    notNow: 'Not now',
  };
}

/** The panel and the screen, beyond the cards themselves. */
export const ASSISTANT_WORDS = {
  title: 'Ask HandsFreeOS',
  /**
   * The composer's placeholder. The full one is what the boards draw, on the web's panel and on the phone app's own
   * screen (design/m10/Assistant.dc.html); the short one is for the web's panel at phone width, where the box has a
   * send button beside it and no room for the rest.
   */
  placeholder: { full: 'Ask anything, or tell me what to do…', compact: 'Ask HandsFreeOS…' },
  hint: 'Asks before it contacts customers or changes records',
  /** The web's hint while an answer comes in: leaving doesn't stop it. */
  hintWhileAnswering: 'You can leave. The answer will be here when you come back.',
  send: 'Send',
  stop: 'Stop',
  /**
   * Pictures sent with a question (a paper form, a screenshot of another form): up to ASSISTANT_PICTURES_MAX, shown to
   * the AI with that question only and not kept, so a saved chat says only that they came with it.
   */
  pictures: {
    add: 'Add a picture',
    take: 'Take a photo',
    choose: 'Choose a picture',
    remove: 'Remove this picture',
    /** On a saved question whose pictures aren't kept. */
    sent: (n: number) => (n === 1 ? 'Sent with a picture' : `Sent with ${n} pictures`),
    tooMany: (max: number) => `Up to ${max} pictures go with one question. The rest were left out.`,
    unreadable: 'That picture couldn’t be opened. Try a screenshot, or a JPEG or PNG.',
    /** Beside the pictures waiting to go. */
    hint: 'The AI sees these with this question. They aren’t kept.',
  },
  /**
   * Files sent with a question (a price list, a contract, a spreadsheet): up to ASSISTANT_FILES_MAX, read by the AI
   * with that question only and not kept, so a saved chat says only their names. The same button adds pictures.
   */
  files: {
    /** The one button that adds a picture or a file. */
    add: 'Add a picture or a file',
    choose: 'Choose a file',
    remove: (name: string) => `Remove ${name}`,
    /** On a saved question whose files aren't kept. */
    sent: (names: readonly string[]) =>
      names.length === 1 ? `Sent with ${names[0]}` : `Sent with ${names.length} files`,
    tooMany: (max: number) => `Up to ${max} files go with one question. The rest were left out.`,
    tooBig: (mb: number) =>
      `Files sent with one question can come to ${mb} MB together. That one was left out.`,
    unreadable: (name: string) => `${name} couldn’t be opened. Try it again, or save it as a PDF.`,
    /** Beside the pictures and files waiting to go. */
    hint: 'The AI reads these with this question. They aren’t kept.',
  },
  stopped: 'Stopped. Anything that needs your OK did not happen.',
  /**
   * Under an answer still coming that this screen isn't streaming: the person came back while it was being worked
   * out, or the connection dropped. It finishes and saves on HandsFreeOS either way (`assistant/catch-up.ts`).
   */
  stillWorking: 'Still working on it. It’ll be here when you come back.',
  newChat: 'New chat',
  /** The chats list. */
  history: {
    title: 'Your chats',
    back: 'Back to the chat',
    loading: 'Loading your chats…',
    empty: 'No chats yet. Ask something and it’s saved here.',
    privacy:
      'Only you can see your chats. Anything the Assistant changes shows in the audit log as done by you, through the Assistant.',
    rename: 'Rename',
    renameTitle: 'Rename chat',
    archive: 'Archive',
    archived: 'Chat archived',
  },
  /** Today's budget is spent: the box says so rather than taking a question. */
  paused: { text: 'The Assistant is paused for today', hint: 'Back at midnight' },
  /** No model on the worker at all. */
  notAvailable: {
    title: 'The Assistant isn’t available yet',
    body: 'It hasn’t been set up for HandsFreeOS yet. Everything else works as usual.',
    hint: 'Shows until the Assistant is set up',
  },
  /**
   * The phone app built without the worker's address (`EXPO_PUBLIC_WORKER_URL`): the Assistant may well be running
   * fine, this copy of the app just can't reach it. Said apart from `notAvailable` because the fix is a new build,
   * not setting the Assistant up — and telling someone "not available yet" when it works on the web sends them
   * looking in the wrong place.
   */
  notInThisBuild: {
    title: 'The Assistant can’t be reached from this app',
    body: 'This build of the app wasn’t given the address it needs. Updating to the latest version usually fixes it — if it doesn’t, tell us from Get help.',
    hint: 'Shows until the app is built with it',
  },
  /**
   * The phone with no signal (design/m10/Assistant.dc.html, "No signal"). The Assistant is one of the few things
   * that needs it: the question stays in the chat and nothing is queued.
   */
  offline: {
    title: 'The Assistant needs signal',
    body: 'Your question is saved — ask again when you’re back online.',
    again: 'Ask again',
    works:
      'Contacts, notes, photos, tasks, the calendar and most of Money keep working with no signal.',
    composer: 'The Assistant needs signal',
    hint: 'Ask again when you’re back online',
  },
  /**
   * Copying an answer. The web's Copy under each one takes all of it (core's `answerCopyText`), and a part is
   * selected as on any page. On the phone, Android selects any part where it is; on iOS, which only copies a whole
   * line of text, pressing and holding an answer opens it in Select text, where any part can be picked.
   */
  copy: {
    button: 'Copy',
    label: 'Copy this answer',
    done: 'Copied',
    selectTitle: 'Select text',
    selectHint:
      'Press and hold a word, then drag to pick what you want and tap Copy. Select All takes everything.',
    close: 'Done',
  },
  /** The first thing the screen says, before anything is asked. */
  emptyTitle: 'Ask HandsFreeOS anything',
  emptyBody: 'Ask about a customer, your day or the money you’re owed, or say what to do next.',
} as const;

/** What a confirmation card says while it waits, and once it is answered. */
export const ASSISTANT_CONFIRM_WORDS = {
  needsOk: 'Needs your OK',
  edit: 'Edit',
  cancel: 'Cancel',
  /** Cancelling an appointment: the way out keeps it. */
  keepIt: 'Keep it',
  /** A rule stops it, so there is nothing to confirm. */
  close: 'Close',
  done: 'Done.',
  failed: 'That didn’t work. Nothing was changed.',
  expired: 'Replaced by a newer card, so nothing happened.',
  whyLost: 'Why was it lost?',
  chooseReason: 'Choose a reason',
  /**
   * Edit on a phone opens the conversation with the words in the box, and the card is cancelled there and then, so
   * the same message can't also go from the card.
   */
  editedInstead: 'You’re writing your own version instead.',
} as const;

/** How a warning on a confirmation reads: a caution, something to know, or a refusal. */
export function assistantWarningTone(kind: string): 'warning' | 'accent' | 'danger' {
  if (kind === 'blocked') return 'danger';
  if (kind === 'duplicate' || kind === 'note' || kind === 'scheduled') return 'accent';
  return 'warning';
}

const lostMove = (card: ConfirmCard) =>
  card.reasons.length > 0 || card.confirmLabel === 'Mark as lost' || /lost\?$/.test(card.title);

/** Won and Lost read green and red, like the pipeline; every other stage is open. */
export function assistantStageKind(name: string): 'open' | 'won' | 'lost' {
  return /^won$/i.test(name) ? 'won' : /^lost$/i.test(name) ? 'lost' : 'open';
}

/** Where a lead's move ends up, for the badge's colour. */
export function assistantMoveKind(card: ConfirmCard): 'open' | 'won' | 'lost' {
  return lostMove(card) ? 'lost' : /won\?$/.test(card.title) ? 'won' : 'open';
}

/** "Mike" from the To line ("Mike Johnson · (713) 555-0142"). */
function firstOfTo(card: ConfirmCard): string | null {
  return (
    card.fields
      .find((f) => f.label === 'To')
      ?.value.split(' · ')[0]
      ?.trim()
      .split(/\s+/)[0] ?? null
  );
}

/** What a cancelled card says: what did not happen, in the words of the thing it would have done. */
export function assistantCancelledText(card: ConfirmCard): string {
  const first = firstOfTo(card);
  switch (card.tool) {
    case 'send_text':
    case 'send_email':
    case 'reply_in_conversation':
      return first ? `Not sent. Nothing went to ${first}.` : 'Not sent.';
    case 'start_video_call':
      return 'Not started. No link went to them.';
    case 'move_lead':
      return lostMove(card)
        ? `Not changed. It stays in ${card.stageFrom}.`
        : `Not moved. It stays in ${card.stageFrom}.`;
    case 'create_customer':
    case 'import_contacts':
      return 'Nothing added.';
    case 'create_lead':
      return 'No lead opened.';
    case 'book_appointment':
      return 'Not booked. Nothing was added to the calendar.';
    case 'reschedule_appointment': {
      const was = card.fields.find((f) => f.label === 'Was')?.value;
      return was ? `Not moved. It stays ${was}.` : 'Not moved.';
    }
    case 'cancel_appointment':
      return 'Kept. The appointment is still on.';
    case 'start_workflow':
      return 'Not started. Nothing was sent.';
    case 'pause_workflow':
      return 'Not paused. It’s still on.';
    case 'resume_workflow':
      return 'Still paused.';
    case 'remove_contact_from_workflow':
      return 'Left in. Nothing stopped.';
    case 'answer_workflow_approval':
      return 'Not answered. It’s still waiting for a decision.';
    case 'add_knowledge_item':
      return 'Nothing added.';
    case 'schedule_question':
      return 'Not set up. Nothing will be asked.';
    case 'set_alert':
      return 'No alert set.';
    case 'email_file':
      return 'Not sent. The file is still in the chat.';
    case 'add_expense':
      return 'Not filed. Nothing was added to your expenses.';
    case 'put_expense_receipt':
      return 'Not changed. The expense keeps the receipt it had.';
    case 'call_for_me':
      return 'Not called. Nobody was phoned.';
    case 'handle_attention_item':
      return 'Not handled. It’s still on Home.';
    case 'update_attention_item':
      return card.confirmLabel === 'Snooze'
        ? 'Not snoozed. It’s still on Home.'
        : card.confirmLabel === 'Dismiss'
          ? 'Not dismissed. It’s still on Home.'
          : 'Not changed.';
    default:
      return 'Not changed.';
  }
}

const OPEN_LABELS: Record<string, string> = {
  start_workflow: 'See runs',
  remove_contact_from_workflow: 'See runs',
  pause_workflow: 'Open workflow',
  resume_workflow: 'Open workflow',
  answer_workflow_approval: 'See the run',
  add_knowledge_item: 'Open item',
  // The call itself, as the Video call button opens it.
  start_video_call: 'Join',
  // The import's own page: how far it's got, and any row it couldn't add.
  import_contacts: 'See the import',
};

/** An Action Center card opens where its result landed: the conversation, the lead, or Home. */
const attentionOpenLabel = (href: string) =>
  /\/inbox\//.test(href) ? 'Open conversation' : /\/leads\//.test(href) ? 'Open lead' : 'Open Home';

/** The link under a card that did something: where it went. */
export function assistantOpenLabel(tool: string, href: string): string {
  if (tool === 'handle_attention_item' || tool === 'update_attention_item')
    return attentionOpenLabel(href);
  return (
    OPEN_LABELS[tool] ??
    (tool === 'send_text' || tool === 'send_email' || tool === 'reply_in_conversation'
      ? 'Open conversation'
      : tool === 'create_customer' || tool === 'update_customer'
        ? 'Open customer'
        : tool.endsWith('_lead')
          ? 'Open lead'
          : 'Open')
  );
}

/** The link under a money card: what its list is called (design/m10 "A money card": "Open invoices"). */
export function assistantMoneyOpenLabel(href: string): string {
  if (/\/money\/estimates(\?|$)/.test(href)) return 'Open estimates';
  if (/\/money\/payments(\?|$)/.test(href)) return 'Open payments';
  if (/\/money\/plans(\?|$)/.test(href)) return 'Open plans';
  if (/\/money(\?|$)/.test(href)) return 'Open invoices';
  return 'Open';
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const RECORD_ROUTES: readonly (readonly [PageRecord['type'], string])[] = [
  ['person', 'customers/people'],
  ['company', 'customers/companies'],
  ['custom_record', 'customers/records'],
  ['lead', 'leads'],
  ['conversation', 'inbox'],
  ['workflow_run', 'workflows/runs'],
  ['workflow', 'workflows'],
  // The phone opens a visit at /calendar/<appointmentId>.
  ['appointment', 'calendar'],
];

/**
 * The record on screen when the question is asked, so "text him" means the customer whose page is open. The phone's
 * screens sit at the web's own addresses, so both read it the same way: `/app/w/<ws>/customers/people/<id>` is a
 * person, `customers/companies/<id>` a company, `customers/records/<id>` a pet, vehicle or property (a business's
 * own kind of record), `leads/<id>` a lead, `inbox/<id>` a conversation, `workflows/<id>` a workflow,
 * `workflows/runs/<id>` a run of one, `/calendar?appt=<id>` the appointment that's open (the phone's own visit screen is
 * `calendar/<id>`), and `/pipeline?lead=<id>` the lead open in the board's side sheet. Every other page has no record.
 */
export function assistantPageRecord(
  pathname: string,
  workspaceId: string,
  appt: string | null = null,
  lead: string | null = null,
): PageRecord | null {
  const base = `/app/w/${workspaceId}/`;
  if (!pathname.startsWith(base)) return null;
  const rest = pathname.slice(base.length);
  const isId = (v: string | null): v is string => !!v && new RegExp(`^${UUID}$`, 'i').test(v);
  if (/^calendar\/?$/.test(rest))
    return isId(appt) ? { type: 'appointment', id: appt.toLowerCase() } : null;
  if (/^pipeline\/?$/.test(rest))
    return isId(lead) ? { type: 'lead', id: lead.toLowerCase() } : null;
  for (const [type, prefix] of RECORD_ROUTES) {
    const m = new RegExp(`^${prefix}/(${UUID})(?:/|$)`, 'i').exec(rest);
    if (m) return { type, id: m[1]!.toLowerCase() };
  }
  return null;
}

/**
 * The screen a question is asked from, inside the business: the address after `/app/w/<ws>`, with its query string
 * (`/settings/calendars/<id>`, `/calendar?appt=<id>`, `/` for Home), so the worker can tell the Assistant which page
 * or setting is open, not only which record. Null outside the business. The phone's screens sit at the web's own
 * addresses, so both send it the same way.
 */
export function assistantScreenPath(
  pathname: string,
  workspaceId: string,
  search = '',
): string | null {
  const base = `/app/w/${workspaceId}`;
  if (!workspaceId || (pathname !== base && !pathname.startsWith(`${base}/`))) return null;
  const query = search.replace(/^\?/, '');
  const path = `${pathname.slice(base.length) || '/'}${query ? `?${query}` : ''}`;
  return path.slice(0, ASSISTANT_SCREEN_PATH_MAX);
}

const clock = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/**
 * When a chat or an answer happened: "Today, 2:16 PM", then "Yesterday" and "Sep 10" (with the time too
 * when `time` is set).
 */
export function assistantChatWhen(
  iso: string,
  opts: { time?: boolean } = {},
  now = new Date(),
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (d.toDateString() === now.toDateString()) return `Today, ${clock(d)}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const day =
    d.toDateString() === yesterday.toDateString()
      ? 'Yesterday'
      : d.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
        });
  return opts.time ? `${day}, ${clock(d)}` : day;
}
