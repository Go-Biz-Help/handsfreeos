'use client';
import { AddonSlot } from '@/components/addons/slot';
import {
  CHAT_BLOCKED_NOTE,
  checkRich,
  COMPOSE_WORDS,
  COMPOSER_WORDS,
  REPLY_WORDS,
  replyAllCopies,
  SEND_LATER_WORDS,
  composerKeySends,
  EMAIL_SIGNATURE_WORDS,
  emailSignatureFilled,
  composerPlaceholder,
  crossChannelCanText,
  crossChannelLine,
  emailFromLabel,
  OWN_ADDRESS_TAG,
  emailNote as emailNoteWords,
  emailSubjectOf,
  fillReplyTemplate,
  isSocialChannel,
  photosSavedLine,
  quietLine as quietLineOf,
  quietQuestion,
  SENT_WORDS,
  signatureStartsOn,
  sendLabel,
  SOCIAL_CHANNEL_NAMES,
  SOCIAL_MAX_ATTACHMENTS,
  socialAttachmentAccept,
  socialCounterLabel,
  socialNote,
  switchRefusal,
  TEMPLATE_PICKER_WORDS,
  TEXTING_STATUS_LINK,
  textFromLine,
  textNote as textNoteWords,
  type ComposerNote,
  type ComposerDraft,
  type RichDraft,
  VIDEO_LINK_WORDS,
} from '@hfos/core';
import {
  AlertTriangle,
  Check,
  CircleAlert,
  Clock,
  DoorOpen,
  Globe,
  Image as ImageIcon,
  Mail,
  MessageCircle,
  Moon,
  Paperclip,
  PenLine,
  Phone,
  RectangleEllipsis,
  Send,
  Video,
  X,
  CornerUpLeft,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { toast } from 'sonner';
import { Callout } from '@/components/crm/chips';
import { uploadFile } from '@/components/files/upload-zone';
import { providerName } from '@/components/settings/provider-logos';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { apiBrowser, ApiError, errorMessage, unwrap } from '@/lib/api/client';
import type { ConversationGet, EmailComposeOptions, PhoneSetupStatus } from '@/lib/api/types';
import type { ComposerReplyTo } from '@/lib/assistant/drafts';
import { useFocusOnOpen } from '@/lib/focus-on-open';
import { formatDate } from '@/lib/format';
import { useIsMac } from '@/lib/keys';
import { readDraft, writeDraft } from '@/lib/inbox-drafts';
import { useLiveVersion } from '@/lib/realtime/live-provider';
import { cn } from '@/lib/utils';
import { useWorkspaceShell } from '@/components/shell/workspace-shell';
import { AttachmentChip } from './attachment-chip';
import { ChannelIcon, QuietStrip, SegmentCounter, Words } from './bits';
import { SendLaterMenu } from './send-later-menu';
import type { PendingText } from './hooks';
import { newRichDraft, RichEditor } from './rich-editor';
import { SocialMark } from './social-bits';
import { TemplatePicker, type PickedTemplate } from './template-picker';

/** A text in quiet hours: ask first, send now anyway, or hold it until quiet hours end. */
type QuietChoice = 'ask' | 'now' | 'later';

const PHOTO_TYPES = 'image/jpeg,image/png,image/gif';
const PHOTO = new Set(PHOTO_TYPES.split(','));

/**
 * Texts and email switch between each other; a website chat's replies stay in the chat, a client portal's in
 * their portal (Real Estate round two), and Messenger's and Instagram's where they wrote (20261025000200).
 */
type Mode = 'sms' | 'email' | 'chat' | 'portal' | 'messenger' | 'instagram';

interface Attachment {
  readonly fileId: string;
  readonly name: string;
  /** A local preview, for photos only. */
  readonly preview: string;
  /** Texts carry photos only; email carries any file, and Messenger and Instagram their own kinds. */
  readonly photo: boolean;
}

/** What the composer needs to know about who it writes to and whether it can. */
export interface ComposerTarget {
  readonly workspaceId: string;
  /** The conversation, or the customer when there isn't one yet (the record page). */
  readonly conversationId?: string;
  readonly personId?: string | null;
  /** "Mike", or null for a number nobody has linked. */
  readonly firstName: string | null;
  /** The thread's channel, where the composer starts (texts when there's no thread). */
  readonly channel?: Mode;
  /** "(713) 555-0142", where texts go; empty when there's no number. */
  readonly phoneDisplay: string;
  /** Where email goes, when the customer has an address. */
  readonly email?: string | null;
  readonly canText: ConversationGet['canText'];
  readonly quiet: ConversationGet['quiet'];
  /** The business's time zone: a held text goes when quiet hours end there. */
  readonly timeZone: string;
  readonly fromNumber: string | null;
  readonly businessName?: string;
  /**
   * Above the box when sending changes who answers: the AI teammate is handling the conversation, or it waits
   * for a person ("Sending takes this conversation over from Ava.").
   */
  readonly handoverNote?: string | null;
  /** A website chat whose visitor was blocked: replies can't reach them. */
  readonly chatBlocked?: boolean;
  /** Texts go RCS first for this business right now (0103): the buttons editor says what that means. */
  readonly rcs?: boolean;
  /** A Messenger or Instagram thread's own facts: its Page or account, and Meta's reply window. */
  readonly social?: ConversationGet['social'];
}

const NOTE_ICON: Record<ComposerNote['icon'], LucideIcon> = {
  alert: CircleAlert,
  clock: Clock,
  phone: Phone,
  mail: Mail,
};

interface Note {
  /** Core's words for the note. */
  readonly words: ComposerNote;
  readonly tone: 'danger' | 'info' | 'warning';
  readonly icon: LucideIcon;
  readonly body: ReactNode;
  readonly placeholder: string;
  readonly action?: ReactNode;
}

interface FromChoice {
  readonly key: string;
  readonly label: string;
  readonly address: string;
  readonly emailAddressId?: string;
  readonly mailboxConnectionId?: string;
  /** Their own address in a team thread: the email goes in their own conversation with the customer instead. */
  readonly moves?: boolean;
  /** The signature an email from it goes with: a team address's own, or theirs (undefined: an API from before). */
  readonly signature?: {
    readonly text: string;
    readonly html: string;
    readonly auto: boolean;
    readonly team: boolean;
  } | null;
}

/** Core's note as the composer shows it: its icon, its words with the bold parts, a link and a button. */
function noteOf(
  words: ComposerNote | null,
  workspaceId: string,
  actions: { email?: () => void; editPerson?: () => void },
): Note | null {
  if (!words) return null;
  const onAction =
    words.action?.kind === 'email'
      ? actions.email
      : words.action?.kind === 'edit_person'
        ? actions.editPerson
        : undefined;
  return {
    words,
    tone: words.tone,
    icon: NOTE_ICON[words.icon],
    body: (
      <>
        <Words parts={words.parts} />
        {words.link === 'texting_status' ? (
          <>
            {' '}
            <Link href={`/app/w/${workspaceId}/settings/texting`} className="font-medium underline">
              {TEXTING_STATUS_LINK}
            </Link>
          </>
        ) : null}
      </>
    ),
    placeholder: words.placeholder,
    action:
      words.action && onAction ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={onAction}
          data-testid={words.action.kind === 'email' ? 'note-email' : 'note-edit-person'}
        >
          {words.action.kind === 'email' ? (
            <Mail className="h-3.5 w-3.5" strokeWidth={1.5} />
          ) : null}
          {words.action.label}
        </Button>
      ) : undefined,
  };
}

/** The note that replaces the box when texting can't happen, and the box's placeholder then. */
function textNote(
  target: ComposerTarget,
  reason: ConversationGet['canText']['reason'],
  setup: PhoneSetupStatus | null,
  onEmail?: () => void,
): Note | null {
  const reg = setup?.registrations.find(
    (r) => r.status === 'submitted' || r.status === 'in_review',
  );
  return noteOf(
    textNoteWords(reason, {
      firstName: target.firstName,
      inReviewSince: reg?.submittedAt ? formatDate(reg.submittedAt) : null,
      tollFree: setup?.number?.numberType !== 'local',
      offerEmail: !!onEmail,
    }),
    target.workspaceId,
    { email: onEmail },
  );
}

/**
 * The mode a composer starts on: the thread's own, or the one a carried draft was written as, when this composer
 * offers the Text / Email switch and the customer has what that one needs (as the switch itself would ask).
 */
function startMode(
  channel: Mode,
  wanted: 'sms' | 'email' | undefined,
  canSwitch: boolean,
  target: ComposerTarget,
): Mode {
  if (!wanted || wanted === channel || !canSwitch) return channel;
  if (channel !== 'sms' && channel !== 'email') return channel;
  if (wanted === 'email') return target.email ? 'email' : channel;
  return target.phoneDisplay ? 'sms' : channel;
}

/** Why email to this customer can't go out: no address, or the address is stopped (bounced, spam, by hand). */
function emailNote(
  opts: EmailComposeOptions | null,
  target: ComposerTarget,
  onEditPerson?: () => void,
): Note | null {
  if (!opts) return null;
  return noteOf(
    emailNoteWords(opts.canEmail, {
      to: opts.to,
      suppressedReason: opts.suppressed?.reason ?? null,
      firstName: target.firstName,
      canEditPerson: !!onEditPerson,
    }),
    target.workspaceId,
    { editPerson: onEditPerson },
  );
}

/** The copies a box starts with: Reply all's people, or a cancelled email's Cc. */
const startingCc = (
  replyTo: ComposerReplyTo | undefined,
  cc: readonly string[] | undefined,
): readonly string[] => (replyTo?.all ? replyTo.people : (cc ?? []));

/**
 * Write a text or an email. Texts: Enter sends and Shift+Enter adds a line, photos ride along as a picture
 * message, and quiet hours ask "send it now anyway?". Email: from a workspace address (or a connected
 * mailbox), a subject, copies and any file; Enter starts a new line and Ctrl/⌘+Enter sends. `variant` picks the desktop box (with the Text / Email switch),
 * the phone's rounded input, or the record page's sheet; the last two write in the thread's own channel.
 */
export function Composer({
  target,
  variant,
  roomy = false,
  typedRef,
  onPending,
  onSettled,
  onDropPending,
  onSent,
  onEditPerson,
  initialText,
  initialSubject,
  initialMode,
  initialCc,
  initialReplyTo,
  initialFresh = false,
  draftScope = null,
}: {
  target: ComposerTarget;
  variant: 'desktop' | 'phone' | 'sheet';
  /**
   * The conversation full screen or in a window of its own: the box grows with the words up to half the window. An
   * email's starts at four lines, not eight, so the emails above keep the room to be read (the customer, 1 Dec: "I
   * popped it out. All I see is this and then my signature").
   */
  roomy?: boolean;
  /** Kept up to date with what's typed, so Open in a new window can take it along. */
  typedRef?: RefObject<{ text: string; subject?: string; mode?: 'sms' | 'email' } | null>;
  onPending?: (p: Omit<PendingText, 'messageId' | 'error'>) => void;
  onSettled?: (clientId: string, result: { messageId?: string }) => void;
  onDropPending?: (clientId: string) => void;
  /**
   * `crossChannel`: it went to the customer's other thread (an email from a text thread, or back). `moved`: an email
   * from their own address, which went in their own conversation with the customer (`conversationId`).
   */
  onSent?: (out: {
    messageId: string;
    conversationId: string;
    crossChannel: boolean;
    moved?: boolean;
  }) => void;
  /** Opens the customer's edit dialog (the bounced-email note offers it). */
  onEditPerson?: () => void;
  /** A draft to start from (the Assistant's Edit, or what was typed before opening a new window). */
  initialText?: string;
  initialSubject?: string;
  /** Text or email to start on, when the draft was written as the other one; only where the switch is offered. */
  initialMode?: 'sms' | 'email';
  /** An email's copies to start with (an email sent later, cancelled, back in the box). */
  initialCc?: readonly string[];
  /**
   * Reply or Reply all on one email in the thread (the owner, 2 Dec 2026): the answer goes in that email's thread, and
   * Reply all copies in the others who were on it (`people`), less the business's own addresses.
   */
  initialReplyTo?: ComposerReplyTo;
  /**
   * New message opened a conversation they already have (the owner, 2 Dec 2026: "why is it a reply box? i didn't hit
   * reply"): the email starts as a new one, under its own subject and not threaded under the ones above.
   */
  initialFresh?: boolean;
  /**
   * Where what's typed is kept on this device until it's sent (`composerDraftKey`): coming back to the conversation
   * finds the reply as it was left. Left out, nothing is kept.
   */
  draftScope?: string | null;
}) {
  const channel: Mode = target.channel ?? 'sms';
  const [mode, setMode] = useState<Mode>(() =>
    startMode(channel, initialMode, variant === 'desktop', target),
  );
  const [text, setText] = useState(initialText ?? '');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmQuiet, setConfirmQuiet] = useState(false);
  const [setup, setSetup] = useState<PhoneSetupStatus | null>(null);
  const [opts, setOpts] = useState<EmailComposeOptions | null>(null);
  const [optsNonce, setOptsNonce] = useState(0);
  const [subject, setSubject] = useState<string | null>(initialSubject ?? null);
  const [replyTo, setReplyTo] = useState<ComposerReplyTo | null>(initialReplyTo ?? null);
  const [fresh, setFresh] = useState(initialFresh && !initialReplyTo);
  const [cc, setCc] = useState(() => startingCc(initialReplyTo, initialCc).join(', '));
  const [ccOpen, setCcOpen] = useState(() => startingCc(initialReplyTo, initialCc).length > 0);
  const [fromKey, setFromKey] = useState<string | null>(null);
  // The Signature button, pressed for this email: null follows "Add it to every email I write".
  const [signaturePick, setSignaturePick] = useState<boolean | null>(null);
  /** Buttons, a card or a carousel going with the text (0103), while the editor is open. */
  const [rich, setRich] = useState<RichDraft | null>(null);
  /** Making a video link (20261018000300): the button waits for it. */
  const [askingVideo, setAskingVideo] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const previews = useRef(new Set<string>());
  const ccId = useId();
  const email = mode === 'email';
  const onMac = useIsMac();

  // A half-written reply (1 Dec 2026): kept on this device as it's typed, and found again when the person comes back.
  // The first pass reads what was kept (unless the box was handed a draft of its own); later ones keep what's typed,
  // a moment after the typing stops, and at once when the box goes away (another conversation picked).
  const { userId } = useWorkspaceShell();
  const draftRead = useRef(false);
  const unsaved = useRef<Omit<ComposerDraft, 'at'> | null>(null);
  useEffect(() => {
    if (!draftScope) return;
    if (!draftRead.current) {
      draftRead.current = true;
      if (initialText !== undefined) return;
      const kept = readDraft(userId, target.workspaceId, draftScope);
      if (!kept) return;
      setText(kept.text);
      if (kept.subject !== undefined) setSubject(kept.subject);
      if (kept.cc) {
        setCc(kept.cc);
        setCcOpen(true);
      }
      if (kept.mode) setMode(startMode(channel, kept.mode, variant === 'desktop', target));
      return;
    }
    const now: Omit<ComposerDraft, 'at'> = {
      text,
      ...(subject !== null ? { subject } : {}),
      ...(cc ? { cc } : {}),
      ...((mode === 'sms' || mode === 'email') && mode !== channel ? { mode } : {}),
    };
    unsaved.current = now;
    const timer = setTimeout(() => {
      writeDraft(userId, target.workspaceId, draftScope, now);
      unsaved.current = null;
    }, 400);
    return () => clearTimeout(timer);
    // Only what's typed moves it; the rest is read when it runs.
  }, [text, subject, cc, mode, draftScope]);
  useEffect(
    () => () => {
      if (draftScope && unsaved.current)
        writeDraft(userId, target.workspaceId, draftScope, unsaved.current);
    },
    [draftScope, userId, target.workspaceId],
  );
  // A reply that stays where it was written: a website chat, or a client's portal.
  const chat = mode === 'chat' || mode === 'portal';
  const portal = mode === 'portal';
  // Messenger or Instagram: it stays where they wrote too, with photos and files of the kinds Meta carries.
  const social = isSocialChannel(mode) ? mode : null;
  const cross = mode !== channel;
  // Texting from an email thread goes to the customer's text thread; the server has the last word there.
  const canText = crossChannelCanText(
    channel,
    target.canText,
    target.phoneDisplay,
    target.fromNumber,
  );
  const reason = canText.reason;
  const who = target.firstName ?? target.phoneDisplay;
  const emailLive = useLiveVersion(
    ['email_suppression', 'email_address', 'mailbox', 'person'],
    300,
  );

  // "In review since…" needs the registration; only fetched when it matters.
  useEffect(() => {
    if (reason !== 'not_ready' || email) return;
    let cancelled = false;
    apiBrowser()
      .POST('/v1/queries/phone.setup_status', { body: { workspaceId: target.workspaceId } })
      .then((r) => {
        if (!cancelled) setSetup(unwrap(r));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [reason, email, target.workspaceId]);

  // Email needs the addresses it can go from, the reply subject, and whether the customer's address takes
  // mail. An email thread asks about itself; anywhere else asks about the customer.
  const optsConversation = channel === 'email' ? (target.conversationId ?? null) : null;
  const optsPerson = optsConversation ? null : (target.personId ?? null);
  useEffect(() => {
    if (!email || (!optsConversation && !optsPerson)) return;
    let cancelled = false;
    apiBrowser()
      .POST('/v1/queries/email.compose_options', {
        body: {
          workspaceId: target.workspaceId,
          ...(optsConversation ? { conversationId: optsConversation } : { personId: optsPerson! }),
        },
      })
      .then((r) => {
        if (!cancelled) setOpts(unwrap(r));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [email, optsConversation, optsPerson, target.workspaceId, emailLive, optsNonce]);

  // Reply or Reply all pressed on an email: the cursor goes in the box, ready for the answer (not on a phone's).
  useEffect(() => {
    if (initialReplyTo && variant !== 'phone') requestAnimationFrame(() => area.current?.focus());
  }, [initialReplyTo, variant]);
  // Reply all: the business's own addresses come out of Cc once the box knows them (once, so it never undoes an edit).
  const ccCleaned = useRef(false);
  useEffect(() => {
    if (!opts || !replyTo?.all || ccCleaned.current) return;
    ccCleaned.current = true;
    const ours = [
      ...opts.addresses.map((a) => a.address),
      ...opts.mailboxes.map((m) => m.accountEmail),
    ];
    setCc((typed) => {
      const kept = replyAllCopies(
        { fromAddress: null, toAddresses: typed.split(/[\s,;]+/), ccAddresses: [], subject: null },
        opts.to ?? null,
        ours,
      );
      if (!kept.length) setCcOpen(false);
      return kept.join(', ');
    });
  }, [opts, replyTo]);

  // Photo previews are local object URLs: let them go with the component.
  useEffect(() => {
    const all = previews.current;
    return () => all.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  // The textarea grows with the draft, up to about six lines; full screen or in its own window, up to half the window.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    const most = roomy ? Math.max(160, Math.round(window.innerHeight * 0.5)) : 160;
    el.style.height = `${Math.min(el.scrollHeight, most)}px`;
  }, [text, roomy, mode]);

  // What's typed, for the conversation's Open in a new window. Only a text or an email: a chat's reply stays put.
  useEffect(() => {
    if (!typedRef) return;
    typedRef.current = {
      text,
      ...(subject ? { subject } : {}),
      ...(mode === 'sms' || mode === 'email' ? { mode } : {}),
    };
  }, [typedRef, text, subject, mode]);

  const choices: FromChoice[] = opts
    ? [
        ...[...opts.addresses]
          .filter((a) => a.usable)
          .sort(
            (a, b) =>
              Number(b.id === opts.fromAddressId) - Number(a.id === opts.fromAddressId) ||
              Number(b.isDefault) - Number(a.isDefault),
          )
          .map((a) => ({
            key: `a:${a.id}`,
            label: emailFromLabel(a.address, a.mine ? OWN_ADDRESS_TAG : null),
            address: a.address,
            emailAddressId: a.id,
            ...(a.moves ? { moves: true } : {}),
            signature: a.signature,
          })),
        ...opts.mailboxes
          .filter((m) => m.accountEmail)
          .map((m) => ({
            key: `m:${m.id}`,
            label: emailFromLabel(m.accountEmail!, providerName(m.provider)),
            address: m.accountEmail!,
            mailboxConnectionId: m.id,
            signature: m.signature,
          })),
      ]
    : [];
  const from = choices.find((c) => c.key === fromKey) ?? choices[0] ?? null;
  // The signature that goes with where it's from (20261027038000): a team address's own, always on, or theirs as they
  // set it. The button shows only when there is one.
  const signature = from?.signature !== undefined ? from.signature : opts?.signature;
  const hasSignature = email && emailSignatureFilled(signature);
  const signatureOn = hasSignature && (signaturePick ?? signatureStartsOn(signature));
  const teamSignature = !!(signature && 'team' in signature && signature.team);
  const subjectValue = subject ?? (fresh ? '' : (opts?.replySubject ?? ''));
  // Their own address picked in a team thread: it goes in their own conversation with the customer, not this one.
  const moving = email && !cross && !!from?.moves;
  const socialWords =
    social && target.social
      ? socialNote(social, {
          account: target.social.account,
          window: target.social.window,
          everWrote: target.social.everWrote,
          firstName: target.firstName,
        })
      : null;
  const note: Note | null = social
    ? noteOf(socialWords, target.workspaceId, {})
    : chat
      ? target.chatBlocked
        ? noteOf(CHAT_BLOCKED_NOTE, target.workspaceId, {})
        : null
      : email
        ? emailNote(opts, target, onEditPerson)
        : textNote(
            target,
            reason,
            setup,
            variant === 'desktop' && target.email ? () => switchMode('email') : undefined,
          );
  const off = social
    ? !target.social || !!socialWords?.off
    : chat
      ? !!target.chatBlocked
      : email
        ? !!opts && !opts.canEmail.ok
        : !canText.ok;
  // Only in a text thread: the link goes by text, into this conversation.
  const canAskVideo = !email && !chat && channel === 'sms' && !!target.conversationId;
  // The buttons belong to a text: switching to email keeps them for when the person switches back.
  const richOn = !!rich && mode === 'sms';
  const richCheck = rich && richOn ? checkRich(rich, text, files.length) : null;
  const carousel = richOn && rich?.kind === 'carousel';
  const sendDisabled = off || busy || !text.trim() || (email && (!opts || !from));
  // Open a conversation, then type: the reply box has the cursor, on a computer. The message sheet's box gets it
  // from the sheet, and phones keep the keyboard down until the box is tapped.
  useFocusOnOpen(area, variant === 'desktop' && !off, target.conversationId);

  function switchMode(next: Mode) {
    if (next === mode) return;
    if (next === 'email' && !target.email) {
      toast(
        switchRefusal('email', {
          personId: target.personId ?? null,
          firstName: target.firstName,
        }),
      );
      return;
    }
    if (next === 'sms' && !target.phoneDisplay) {
      toast(
        switchRefusal('sms', { personId: target.personId ?? null, firstName: target.firstName }),
      );
      return;
    }
    setMode(next);
    setConfirmQuiet(false);
    // A text carries photos only.
    if (next === 'sms') setFiles((all) => all.filter((f) => f.photo));
  }

  function removeFile(fileId: string) {
    setFiles((all) => all.filter((x) => x.fileId !== fileId));
  }

  /**
   * A saved template into the box where the cursor is, filled for this customer; an email's subject too, when
   * there isn't one yet. What it can't fill stays in the words, and a note says what is left.
   */
  function insertTemplate(t: PickedTemplate) {
    const who = {
      firstName: target.firstName,
      email: target.email,
      phone: target.phoneDisplay || null,
      businessName: target.businessName,
    };
    const body = fillReplyTemplate(t.body, who);
    const from = area.current?.selectionStart ?? text.length;
    const to = area.current?.selectionEnd ?? from;
    setText(text.slice(0, from) + body.text + text.slice(to));
    const left = [...body.left];
    // A reply keeps its "Re:" subject, so it stays in the customer's thread.
    if (email && t.subject && !subjectValue.trim()) {
      const s = fillReplyTemplate(t.subject, who);
      setSubject(s.text);
      for (const l of s.left) if (!left.includes(l)) left.push(l);
    }
    if (left.length) toast.info(TEMPLATE_PICKER_WORDS.left(left));
    requestAnimationFrame(() => area.current?.focus());
    // Counted so the library sorts itself by what the business says most; a lost count loses nothing.
    void apiBrowser()
      .POST('/v1/commands/template.used', {
        body: { workspaceId: target.workspaceId, templateId: t.id },
      })
      .catch(() => null);
  }

  /**
   * "Ask for a video": a link the customer sends a full-quality video through, put into the reply box with a line
   * asking for it. The person sends it as any text, so quiet hours, STOP and the rest apply as they always do.
   */
  async function askForVideo() {
    if (!target.conversationId) return;
    setAskingVideo(true);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/video_link.create', {
          body: { workspaceId: target.workspaceId, conversationId: target.conversationId },
        }),
      );
      const ask = VIDEO_LINK_WORDS.ask(`${window.location.origin}${out.path}`);
      const from = area.current?.selectionStart ?? text.length;
      const to = area.current?.selectionEnd ?? from;
      const before = text.slice(0, from);
      setText(`${before}${before && !/\s$/.test(before) ? ' ' : ''}${ask}${text.slice(to)}`);
      requestAnimationFrame(() => area.current?.focus());
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setAskingVideo(false);
    }
  }

  async function attach(list: FileList | null) {
    if (!list || !target.personId) return;
    if (social && files.length + list.length > SOCIAL_MAX_ATTACHMENTS) {
      toast.error(COMPOSER_WORDS.socialTooMany(SOCIAL_CHANNEL_NAMES[social]));
      return;
    }
    setUploading(true);
    try {
      for (const file of Array.from(list)) {
        const fileId = await uploadFile(target.workspaceId, 'person', target.personId, file);
        const photo = PHOTO.has(file.type);
        const preview = photo ? URL.createObjectURL(file) : '';
        if (preview) previews.current.add(preview);
        setFiles((all) => [...all, { fileId, name: file.name, preview, photo }]);
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  /**
   * A text. In quiet hours `ask` puts the question first: Send now (`acknowledgeQuietHours`), or Send at 8:00 AM
   * when quiet hours end (`sendAfterQuietHours`: it waits in the thread, cancellable, and goes then).
   */
  async function sendText(body: string, when: QuietChoice) {
    const extras = richOn && rich ? checkRich(rich, body, files.length) : null;
    if (extras && !extras.ok) {
      toast.error(extras.error);
      return;
    }
    if (target.quiet.quiet && when === 'ask') {
      setConfirmQuiet(true);
      return;
    }
    const clientId = crypto.randomUUID();
    if (!cross) onPending?.({ clientId, body, at: new Date().toISOString() });
    setText('');
    setBusy(true);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/message.send', {
          body: {
            workspaceId: target.workspaceId,
            ...(!cross && target.conversationId
              ? { conversationId: target.conversationId }
              : { personId: target.personId! }),
            channel: 'sms',
            body,
            attachmentFileIds: files.map((f) => f.fileId),
            ...(extras?.ok ? { rich: extras.value } : {}),
            clientId,
            ...(when === 'later'
              ? { sendAfterQuietHours: true }
              : { acknowledgeQuietHours: when === 'now' }),
          },
        }),
      );
      if (!cross) onSettled?.(clientId, { messageId: out.messageId });
      setFiles([]);
      setRich(null);
      setConfirmQuiet(false);
      if (out.scheduledFor) toast.success(SENT_WORDS.held(who, out.scheduledFor, target.timeZone));
      else if (cross) toast.success(SENT_WORDS.textElsewhere(target.phoneDisplay));
      onSent?.({
        messageId: out.messageId,
        conversationId: out.conversationId,
        crossChannel: cross,
      });
    } catch (e) {
      if (!cross) onDropPending?.(clientId);
      setText(body);
      if (e instanceof ApiError && e.rule === 'quiet_hours') setConfirmQuiet(true);
      else toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /** An email, now or (Send later) at `sendAt`, when it waits in the thread instead of showing as sending. */
  async function sendEmail(body: string, sendAt?: Date) {
    if (!opts || !from) return;
    // A new email with no subject goes out under the business name.
    const subj = emailSubjectOf(subjectValue, {
      defaultDisplayName: opts.addresses.find((a) => a.isDefault)?.displayName,
      businessName: target.businessName,
    });
    const copies = cc.split(/[\s,;]+/).filter(Boolean);
    const clientId = crypto.randomUUID();
    const here = !cross && !moving;
    if (here && !sendAt)
      onPending?.({
        clientId,
        body,
        at: new Date().toISOString(),
        channel: 'email',
        subject: subj,
        from: from.address,
      });
    setText('');
    setBusy(true);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/message.send', {
          body: {
            workspaceId: target.workspaceId,
            ...(!cross && target.conversationId
              ? { conversationId: target.conversationId }
              : target.personId
                ? { personId: target.personId }
                : { toEmail: opts.to! }),
            channel: 'email',
            body,
            subject: subj,
            cc: copies,
            ...(from.mailboxConnectionId
              ? { mailboxConnectionId: from.mailboxConnectionId }
              : { emailAddressId: from.emailAddressId }),
            ...(hasSignature ? { signature: signatureOn } : {}),
            attachmentFileIds: files.map((f) => f.fileId),
            ...(replyTo && !cross ? { inReplyToMessageId: replyTo.messageId } : {}),
            ...(fresh && !replyTo && !cross ? { fresh: true } : {}),
            ...(sendAt ? { sendAt: sendAt.toISOString() } : {}),
            clientId,
          },
        }),
      );
      if (here && !sendAt) onSettled?.(clientId, { messageId: out.messageId });
      setFiles([]);
      setCc('');
      setCcOpen(false);
      setSubject(null);
      setReplyTo(null);
      setFresh(false);
      const moved = moving && out.conversationId !== target.conversationId;
      if (out.scheduledFor)
        toast.success(
          SEND_LATER_WORDS.scheduled(who ?? opts.to ?? '', out.scheduledFor, target.timeZone),
        );
      else if (moved) toast.success(COMPOSE_WORDS.sentFromOwn(who ?? opts.to ?? ''));
      setSignaturePick(null);
      setOptsNonce((n) => n + 1);
      if (cross) toast.success(SENT_WORDS.emailElsewhere(opts.to ?? ''));
      onSent?.({
        messageId: out.messageId,
        conversationId: out.conversationId,
        crossChannel: cross,
        ...(moved ? { moved: true } : {}),
      });
    } catch (e) {
      if (here && !sendAt) onDropPending?.(clientId);
      setText(body);
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /** Send later on an email: it waits in the thread until `at`, and can be cancelled until then. */
  function sendLater(at: Date) {
    const body = text.trim();
    if (!body || busy || off || !email) return;
    void sendEmail(body, at);
  }

  /**
   * A reply in the website chat or a client's portal: it shows in their chat window or their portal (no quiet hours,
   * no attachments).
   */
  async function sendChat(body: string) {
    if (!target.conversationId) return;
    const clientId = crypto.randomUUID();
    onPending?.({ clientId, body, at: new Date().toISOString() });
    setText('');
    setBusy(true);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/message.send', {
          body: {
            workspaceId: target.workspaceId,
            conversationId: target.conversationId,
            channel: portal ? 'portal' : 'chat',
            body,
            clientId,
          },
        }),
      );
      onSettled?.(clientId, { messageId: out.messageId });
      onSent?.({
        messageId: out.messageId,
        conversationId: out.conversationId,
        crossChannel: false,
      });
    } catch (e) {
      onDropPending?.(clientId);
      setText(body);
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /**
   * A Messenger or Instagram reply: it goes out from the thread's Page or account, its photos and files first. No
   * quiet hours: Meta's own window says when a reply may go, and the note above the box says when it can't.
   */
  async function sendSocial(body: string) {
    if (!target.conversationId || !social) return;
    const clientId = crypto.randomUUID();
    onPending?.({ clientId, body, at: new Date().toISOString() });
    setText('');
    setBusy(true);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/message.send', {
          body: {
            workspaceId: target.workspaceId,
            conversationId: target.conversationId,
            channel: social,
            body,
            attachmentFileIds: files.map((f) => f.fileId),
            clientId,
          },
        }),
      );
      onSettled?.(clientId, { messageId: out.messageId });
      setFiles([]);
      onSent?.({
        messageId: out.messageId,
        conversationId: out.conversationId,
        crossChannel: false,
      });
    } catch (e) {
      onDropPending?.(clientId);
      setText(body);
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function send(when: QuietChoice = 'ask') {
    const body = text.trim();
    if (!body || busy || off) return;
    void (social
      ? sendSocial(body)
      : chat
        ? sendChat(body)
        : email
          ? sendEmail(body)
          : sendText(body, when));
  }

  // An email's Enter starts a new line, as in any mail app; Ctrl/⌘+Enter or Send sends it. A text sends on Enter.
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const press = {
      key: e.key,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey,
      isComposing: e.nativeEvent.isComposing,
    };
    if (composerKeySends(press, email)) {
      e.preventDefault();
      send();
    }
  }
  /** Quiet hours' question: send now, or when they end where the business is. */
  const ask = quietQuestion(target.quiet, who);

  const placeholder = composerPlaceholder({
    mode,
    off,
    note: note?.words ?? null,
    firstName: target.firstName,
    phoneDisplay: target.phoneDisplay,
    compact: variant === 'phone',
  });
  const handover = target.handoverNote ? (
    <div
      className={cn(
        'flex items-start gap-1.5 text-xs leading-[1.4] text-warning-text',
        variant === 'phone' && 'mx-3 mt-2',
      )}
      data-testid="composer-handover"
    >
      <AlertTriangle className="mt-px h-3.5 w-3.5 flex-none" strokeWidth={1.75} />
      <span>{target.handoverNote}</span>
    </div>
  ) : null;
  const hidden = (
    <input
      ref={fileInput}
      type="file"
      accept={email ? undefined : social ? socialAttachmentAccept(social) : PHOTO_TYPES}
      multiple
      className="sr-only"
      aria-label={email || social ? 'Choose files' : 'Choose photos'}
      data-testid="composer-file"
      onChange={(e) => {
        void attach(e.target.files);
        e.target.value = '';
      }}
    />
  );
  // Photos show as pictures; email's files, and Messenger's and Instagram's other files, as chips.
  const photos = email ? [] : files.filter((f) => f.photo);
  const others = email ? files : social ? files.filter((f) => !f.photo) : [];
  // What add-ons suggest writing (Sales Coach's replies), above the box. A click fills the box, never sends.
  const suggested =
    target.conversationId && !off ? (
      <AddonSlot
        name="composer.suggestions"
        workspaceId={target.workspaceId}
        conversationId={target.conversationId}
        channel={mode}
        onUse={(words) => {
          setText(words);
          area.current?.focus();
        }}
      />
    ) : null;
  const tray =
    photos.length > 0 ? (
      <div className="flex items-center gap-2" data-testid="attachment-tray">
        {photos.map((f) => (
          <div key={f.fileId} className="relative h-16 w-16 flex-none">
            {/* A local preview of a photo about to be sent. */}
            <img
              src={f.preview}
              alt={f.name}
              className="h-16 w-16 rounded-[10px] border border-border object-cover"
            />
            <button
              type="button"
              aria-label={`Remove ${f.name}`}
              onClick={() => removeFile(f.fileId)}
              className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-text text-card"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        ))}
        <span className="flex-1 text-xs text-text-3">{photosSavedLine(target.firstName)}</span>
      </div>
    ) : null;
  const chips =
    others.length > 0
      ? others.map((f) => (
          <AttachmentChip
            key={f.fileId}
            file={{ name: f.name }}
            onRemove={() => removeFile(f.fileId)}
          />
        ))
      : null;
  const quietLine = quietLineOf(target.quiet);
  const noteBox = note ? (
    <Callout
      tone={note.tone}
      icon={note.icon}
      className={variant === 'phone' ? 'mx-3 mt-2.5 px-3 py-2.5' : 'px-3 py-2.5'}
      action={note.action}
      data-testid="composer-note"
    >
      {note.body}
    </Callout>
  ) : null;

  const subjectInput = (
    <Input
      inputSize="sm"
      aria-label={COMPOSER_WORDS.subject}
      placeholder={COMPOSER_WORDS.subject}
      maxLength={200}
      value={subjectValue}
      onChange={(e) => setSubject(e.target.value)}
      data-testid="composer-subject"
    />
  );
  // New message opened a conversation they already have: a new email, with the way back to a reply.
  const freshLine =
    email && fresh && !replyTo && !cross && !off ? (
      <div className="flex items-center gap-1.5 text-xs text-text-2" data-testid="composer-fresh">
        <Mail className="h-3.5 w-3.5 flex-none text-text-3" strokeWidth={1.75} />
        <span className="min-w-0 flex-1 truncate">{REPLY_WORDS.fresh}</span>
        <button
          type="button"
          onClick={() => {
            setFresh(false);
            if (!subject?.trim()) setSubject(null);
          }}
          className="rounded-control px-1 text-xs font-medium text-accent-text hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          data-testid="composer-fresh-stop"
        >
          {REPLY_WORDS.makeReply}
        </button>
      </div>
    ) : null;

  if (variant === 'phone')
    return (
      <div
        className="flex-none border-t border-border bg-card"
        data-testid="composer"
        data-mode={mode}
      >
        {handover}
        {noteBox}
        {freshLine ? (
          <div className="flex flex-col gap-1.5 px-3 pt-2.5">
            {freshLine}
            {subjectInput}
          </div>
        ) : null}
        {suggested ? <div className="px-3 pt-2.5 empty:hidden">{suggested}</div> : null}
        {tray ? <div className="px-3 pt-2.5">{tray}</div> : null}
        {chips ? <div className="flex flex-wrap gap-1.5 px-3 pt-2.5">{chips}</div> : null}
        <div
          className={cn(
            'flex items-end gap-1.5 pb-[calc(env(safe-area-inset-bottom)+10px)] pr-2.5 pt-2',
            chat ? 'pl-3' : 'pl-2.5',
          )}
        >
          {hidden}
          {chat ? null : (
            <button
              type="button"
              title={social ? COMPOSER_WORDS.attachPhotoOrFile : COMPOSER_WORDS.attachPhoto}
              aria-label={social ? COMPOSER_WORDS.attachPhotoOrFile : COMPOSER_WORDS.attachPhoto}
              disabled={off || uploading || !target.personId}
              onClick={() => fileInput.current?.click()}
              className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-text-2 disabled:opacity-45"
            >
              <Paperclip className="h-[18px] w-[18px]" strokeWidth={1.5} />
            </button>
          )}
          <TemplatePicker
            workspaceId={target.workspaceId}
            email={email}
            disabled={off}
            onPick={insertTemplate}
            size="phone"
          />
          {canAskVideo ? (
            <button
              type="button"
              title={VIDEO_LINK_WORDS.button}
              aria-label={VIDEO_LINK_WORDS.button}
              disabled={off || askingVideo}
              onClick={() => void askForVideo()}
              className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-text-2 disabled:opacity-45"
              data-testid="composer-ask-video"
            >
              <Video className="h-[18px] w-[18px]" strokeWidth={1.5} />
            </button>
          ) : null}
          <textarea
            ref={area}
            rows={1}
            value={text}
            disabled={off}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            enterKeyHint={email ? 'enter' : 'send'}
            aria-label="Message"
            placeholder={placeholder}
            className="min-h-11 flex-1 resize-none rounded-[22px] border border-border-strong bg-card px-4 py-[10px] text-base leading-[1.4] placeholder:text-placeholder focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-ring disabled:border-border disabled:bg-card-2"
          />
          <button
            type="button"
            title="Send"
            aria-label="Send"
            data-testid="composer-send"
            disabled={sendDisabled}
            onClick={() => send()}
            className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-accent text-white disabled:opacity-45"
          >
            <Send className="h-[18px] w-[18px]" strokeWidth={1.5} />
          </button>
        </div>
        <Sheet open={confirmQuiet} onOpenChange={setConfirmQuiet}>
          <SheetContent title="Quiet hours" hideHeader>
            <div className="flex items-start gap-3">
              <ChannelIcon icon={Moon} tone="warning" size={40} />
              <div className="flex flex-col gap-1">
                <h3 className="text-[15px] font-semibold">{ask.title}</h3>
                <p className="text-[13px] text-text-2">{ask.body}</p>
              </div>
            </div>
            <div className="mt-[18px] flex flex-col gap-2">
              <Button size="lg" onClick={() => send('later')} data-testid="quiet-send-later">
                {ask.later}
              </Button>
              <Button
                size="lg"
                variant="secondary"
                onClick={() => send('now')}
                data-testid="quiet-send-now"
              >
                {ask.now}
              </Button>
              <Button size="lg" variant="ghost" onClick={() => setConfirmQuiet(false)}>
                {ask.keep}
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    );

  const fromControl =
    choices.length > 1 ? (
      <Select
        selectSize="sm"
        aria-label="Send from"
        value={from?.key}
        onChange={(e) => {
          setFromKey(e.target.value);
          // Another address can go with another signature: it starts as that one says.
          setSignaturePick(null);
        }}
        className="min-w-0 max-w-[310px] flex-1 text-[13px]"
        data-testid="composer-from"
      >
        {choices.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </Select>
    ) : from ? (
      <span className="truncate text-xs text-text-3" data-testid="composer-from">
        {emailFromLabel(from.address)}
      </span>
    ) : null;

  return (
    <div
      className={cn(
        'flex flex-none flex-col gap-2 border-t border-border bg-card',
        variant === 'sheet' ? 'px-5 pb-2.5 pt-3' : 'px-4 py-3',
      )}
      data-testid="composer"
      data-mode={mode}
    >
      {variant === 'desktop' && chat ? (
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex h-7 items-center gap-1.5 rounded-[6px] bg-card-2 px-2.5 text-[13px] font-medium text-text-2"
            data-testid={portal ? 'composer-mode-portal' : 'composer-mode-chat'}
          >
            {portal ? (
              <DoorOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
            ) : (
              <Globe className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            {portal ? COMPOSER_WORDS.clientPortal : COMPOSER_WORDS.websiteChat}
          </span>
          <span className="truncate text-xs text-text-3">
            {portal ? COMPOSER_WORDS.portalReplies : COMPOSER_WORDS.chatReplies}
          </span>
        </div>
      ) : null}
      {variant === 'desktop' && social ? (
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex h-7 items-center gap-1.5 rounded-[6px] bg-card-2 px-2.5 text-[13px] font-medium text-text-2"
            data-testid={`composer-mode-${social}`}
          >
            <SocialMark channel={social} label={false} />
            {COMPOSER_WORDS[social]}
          </span>
          <span className="truncate text-xs text-text-3">
            {target.social?.account
              ? `From ${target.social.account.label} · ${COMPOSER_WORDS.socialReplies(SOCIAL_CHANNEL_NAMES[social])}`
              : COMPOSER_WORDS.socialReplies(SOCIAL_CHANNEL_NAMES[social])}
          </span>
        </div>
      ) : null}
      {variant === 'desktop' && !chat && !social ? (
        <div className="flex items-center justify-between gap-2">
          <Segmented
            value={mode}
            onChange={switchMode}
            ariaLabel="Send as"
            options={[
              {
                value: 'sms',
                label: COMPOSER_WORDS.text,
                icon: <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.5} />,
                testId: 'composer-mode-text',
              },
              {
                value: 'email',
                label: COMPOSER_WORDS.email,
                icon: <Mail className="h-3.5 w-3.5" strokeWidth={1.5} />,
                testId: 'composer-mode-email',
              },
            ]}
          />
          {email ? (
            fromControl
          ) : target.fromNumber ? (
            <span className="truncate text-xs text-text-3">
              {textFromLine(target.fromNumber, target.businessName)}
            </span>
          ) : null}
        </div>
      ) : null}
      {variant === 'desktop' && cross ? (
        <p className="text-xs text-text-2" data-testid="composer-cross">
          {email
            ? crossChannelLine('email', opts?.to ?? target.email ?? '')
            : crossChannelLine('sms', target.phoneDisplay)}
        </p>
      ) : null}
      {handover}
      {noteBox ??
        (!email && !chat && !social && target.quiet.quiet ? (
          <QuietStrip>{quietLine}</QuietStrip>
        ) : null)}
      {moving && !off ? (
        <p className="text-xs text-text-2" data-testid="composer-from-moves">
          {COMPOSE_WORDS.fromOwnMoves(who ?? opts?.to ?? '')}
        </p>
      ) : null}
      {freshLine}
      {email && replyTo && !cross && !off ? (
        <div
          className="flex items-center gap-1.5 text-xs text-text-2"
          data-testid="composer-replying"
        >
          <CornerUpLeft className="h-3.5 w-3.5 flex-none text-text-3" strokeWidth={1.75} />
          <span className="min-w-0 flex-1 truncate">
            {REPLY_WORDS.replyingTo(replyTo.all, replyTo.subject)}
          </span>
          <button
            type="button"
            aria-label={REPLY_WORDS.stopReplying}
            title={REPLY_WORDS.stopReplying}
            onClick={() => {
              if (replyTo.all) {
                setCc('');
                setCcOpen(false);
              }
              setSubject(null);
              setReplyTo(null);
            }}
            className="rounded-control p-0.5 text-text-3 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            data-testid="composer-replying-stop"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      ) : null}
      {email && !off && variant === 'desktop' ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2 text-[13px]">
            <span className="w-[52px] flex-none text-text-3">{COMPOSER_WORDS.to}</span>
            <span className="min-w-0 flex-1 truncate font-medium" data-testid="composer-to">
              {opts?.to ?? target.email}
            </span>
            {ccOpen ? null : (
              <button
                type="button"
                onClick={() => setCcOpen(true)}
                className="text-xs font-medium text-accent-text hover:underline"
                data-testid="composer-add-cc"
              >
                {COMPOSER_WORDS.cc}
              </button>
            )}
          </div>
          {ccOpen ? (
            <div className="flex items-center gap-2 text-[13px]">
              <label htmlFor={ccId} className="w-[52px] flex-none text-text-3">
                {COMPOSER_WORDS.cc}
              </label>
              <Input
                id={ccId}
                inputSize="sm"
                autoFocus={!replyTo?.all}
                value={cc}
                onChange={(e) => setCc(e.target.value)}
                placeholder="name@example.com"
                className="min-w-0 flex-1"
                data-testid="composer-cc"
              />
            </div>
          ) : null}
          {subjectInput}
        </div>
      ) : null}
      {email && !off && variant === 'sheet' ? subjectInput : null}
      {suggested}
      {tray}
      {rich && richOn && !off ? (
        <RichEditor
          draft={rich}
          onChange={setRich}
          onClose={() => setRich(null)}
          body={text}
          photos={files.length}
          rcs={!!target.rcs}
          workspaceId={target.workspaceId}
          personId={target.personId ?? null}
          callNumber={target.fromNumber}
        />
      ) : null}
      <div
        className={cn(
          'rounded-card border transition-[border-color,box-shadow]',
          off
            ? 'cursor-not-allowed border-border bg-card-2'
            : 'border-border-strong bg-card focus-within:border-accent focus-within:ring-[3px] focus-within:ring-ring',
        )}
      >
        {hidden}
        <textarea
          ref={area}
          rows={roomy && email ? 4 : variant === 'sheet' ? 3 : 2}
          value={text}
          disabled={off}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          aria-label="Message"
          placeholder={placeholder}
          className="block min-h-[46px] w-full resize-none bg-transparent px-3 pb-0.5 pt-2.5 text-[14.5px] leading-[1.45] placeholder:text-placeholder focus:outline-none disabled:cursor-not-allowed"
        />
        <div className="flex items-center gap-1 px-1.5 pb-1.5 pt-1">
          {chat ? null : (
            <Button
              variant="ghost"
              size="icon"
              title={
                !target.personId
                  ? COMPOSER_WORDS.addCustomerForPhotos
                  : carousel
                    ? COMPOSER_WORDS.carouselPictures
                    : email || social
                      ? variant === 'sheet'
                        ? COMPOSER_WORDS.attach
                        : COMPOSER_WORDS.attachPhotoOrFile
                      : COMPOSER_WORDS.attachPhoto
              }
              aria-label={
                email
                  ? COMPOSER_WORDS.attachFile
                  : social
                    ? COMPOSER_WORDS.attachPhotoOrFile
                    : COMPOSER_WORDS.attachPhoto
              }
              disabled={off || uploading || !target.personId || carousel}
              loading={uploading}
              onClick={() => fileInput.current?.click()}
            >
              {uploading ? null : <Paperclip className="h-[18px] w-[18px]" strokeWidth={1.5} />}
            </Button>
          )}
          <TemplatePicker
            workspaceId={target.workspaceId}
            email={email}
            disabled={off}
            onPick={insertTemplate}
          />
          {chat || email || social ? null : (
            <Button
              variant="ghost"
              size="icon"
              title={COMPOSER_WORDS.addButtons}
              aria-label={COMPOSER_WORDS.addButtons}
              aria-pressed={richOn}
              disabled={off}
              onClick={() => setRich(rich ? null : newRichDraft())}
              className={cn(richOn && 'bg-accent-soft text-accent-text')}
              data-testid="composer-rich"
            >
              <RectangleEllipsis className="h-[18px] w-[18px]" strokeWidth={1.5} />
            </Button>
          )}
          {canAskVideo ? (
            <Button
              variant="ghost"
              size="icon"
              title={VIDEO_LINK_WORDS.button}
              aria-label={VIDEO_LINK_WORDS.button}
              disabled={off}
              loading={askingVideo}
              onClick={() => void askForVideo()}
              data-testid="composer-ask-video"
            >
              {askingVideo ? null : <Video className="h-[18px] w-[18px]" strokeWidth={1.5} />}
            </Button>
          ) : null}
          {hasSignature ? (
            <button
              type="button"
              aria-pressed={signatureOn}
              title={
                !signatureOn
                  ? EMAIL_SIGNATURE_WORDS.chipOff
                  : teamSignature && from
                    ? EMAIL_SIGNATURE_WORDS.chipOnTeam(from.address)
                    : EMAIL_SIGNATURE_WORDS.chipOn
              }
              disabled={off}
              onClick={() => setSignaturePick(!signatureOn)}
              data-testid="composer-signature"
              className={cn(
                'ml-0.5 inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
                signatureOn
                  ? 'border-[color-mix(in_oklab,var(--accent)_35%,var(--border))] bg-accent-soft text-accent-text'
                  : 'border-border-strong text-text-2 hover:bg-card-2 hover:text-text',
              )}
            >
              {signatureOn ? (
                <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <PenLine className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              {EMAIL_SIGNATURE_WORDS.chip}
            </button>
          ) : null}
          {variant === 'desktop' ? (
            <span
              className="hidden pl-0.5 text-xs text-text-3 lg:inline"
              data-testid="composer-enter-hint"
            >
              {email ? COMPOSER_WORDS.emailEnterSends(onMac) : COMPOSER_WORDS.enterSends}
            </span>
          ) : null}
          <span className="flex-1" />
          {off || email || chat ? null : social ? (
            socialCounterLabel(social, text) ? (
              <span
                className={cn(
                  'whitespace-nowrap text-xs tabular-nums',
                  text.length > (target.social?.textLimit ?? Infinity)
                    ? 'font-medium text-danger-text'
                    : 'text-text-3',
                )}
                data-testid="composer-social-counter"
              >
                {socialCounterLabel(social, text)}
              </span>
            ) : null
          ) : (
            // With buttons, a phone without RCS gets them written out: that is what counts.
            <SegmentCounter
              text={richCheck?.ok && richCheck.plain ? richCheck.plain : text}
              photos={files.length}
            />
          )}
          <div className="flex items-center">
            <Button
              size="sm"
              disabled={sendDisabled}
              loading={busy}
              onClick={() => send()}
              title={email ? COMPOSER_WORDS.emailSendTitle(onMac) : undefined}
              className={cn(email && !off && 'rounded-r-none')}
              data-testid="composer-send"
            >
              {busy ? null : <Send className="h-3.5 w-3.5" strokeWidth={1.5} />}
              {sendLabel(mode, target.quiet.quiet, off)}
            </Button>
            {/* Send later, on an email (a customer, 1 Dec 2026: "My ass sending emails at 1am"). */}
            {email && !off ? (
              <SendLaterMenu
                timeZone={target.timeZone}
                disabled={sendDisabled}
                onPick={sendLater}
              />
            ) : null}
          </div>
        </div>
      </div>
      {email && (chips || (variant === 'desktop' && !cross && !off)) ? (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="email-attachments">
          {chips}
          {variant === 'desktop' && !cross && !off ? (
            <span className="text-xs text-text-3">{COMPOSER_WORDS.repliesHere}</span>
          ) : null}
        </div>
      ) : null}
      {social && chips ? (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="social-attachments">
          {chips}
        </div>
      ) : null}
      {confirmQuiet ? (
        <div className="flex flex-wrap items-center justify-end gap-2" data-testid="quiet-confirm">
          <span className="min-w-[160px] flex-1 text-xs text-text-2">{ask.inline}</span>
          <Button variant="ghost" size="sm" onClick={() => setConfirmQuiet(false)}>
            {ask.keepShort}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => send('now')}
            data-testid="quiet-send-now"
          >
            {ask.now}
          </Button>
          <Button size="sm" onClick={() => send('later')} data-testid="quiet-send-later">
            {ask.laterLong}
          </Button>
        </div>
      ) : null}
      {files.length === 0 && uploading ? (
        <span className="inline-flex items-center gap-1.5 text-xs text-text-3">
          <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
          {email || social ? COMPOSER_WORDS.addingFile : COMPOSER_WORDS.addingPhoto}
        </span>
      ) : null}
    </div>
  );
}
