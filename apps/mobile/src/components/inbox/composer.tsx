import {
  COMPOSER_WORDS,
  composerPlaceholder,
  EMAIL_SIGNATURE_WORDS,
  crossChannelLine,
  emailFromLabel,
  isSocialChannel,
  OWN_ADDRESS_TAG,
  PENDING_REPLY_WORDS,
  PHOTO_CHOICE_WORDS,
  photosSavedLine,
  portalReplyLine,
  REPLY_WORDS,
  SEND_LATER_WORDS,
  sendLabel,
  SOCIAL_CHANNEL_NAMES,
  textFromLine,
  THREAD_WORDS,
  type ComposerNote,
  type RichCheck,
  type RichDraft,
  type WordPart,
  VIDEO_LINK_WORDS,
} from '@hfos/core';
import type { LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Image, Pressable, TextInput, View } from 'react-native';

import {
  Camera,
  Check,
  ChevronDown,
  CircleAlert,
  Clock,
  Image as ImageIcon,
  Mail,
  MessageCircle,
  Paperclip,
  PenLine,
  Phone,
  RectangleEllipsis,
  Reply,
  Video,
  Send,
  Sparkles,
  X,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import type { TrayPhoto } from '@/inbox/send';
import { cn } from '@/lib/utils';
import { keptPhotoUri } from '@/sync/kept-uri';
import { useColors } from '@/theme';

import { newRichDraft, RichEditor } from './rich-editor';
import { SendLaterSheet } from './send-later-sheet';

/**
 * A website chat's and a client portal's replies stay where they were written: no switch, no photos. So do a
 * Messenger or Instagram thread's (20261025000200), which carry photos.
 */
export type ComposerMode = 'sms' | 'email' | 'chat' | 'portal' | 'messenger' | 'instagram';

/** Over the box while a reply waiting on the phone is reopened from Still send? or the quiet-hours question. */
export const EDITING = 'Editing what you wrote. Send puts it back in line.';

/** A photo on the tray, as the phone keeps it (encrypted) until the reply goes; nothing once it's gone. */
export function localPhotoUri(userId: string, localName: string): string | undefined {
  return keptPhotoUri(userId, localName) ?? undefined;
}

/** A sentence with a word or two in bold. */
export function Words({ parts, className }: { parts: readonly WordPart[]; className?: string }) {
  return (
    <Text className={className}>
      {parts.map((p, i) =>
        typeof p === 'string' ? (
          p
        ) : (
          <Text key={i} className={cn(className, 'font-semibold')}>
            {p.strong}
          </Text>
        ),
      )}
    </Text>
  );
}

const NOTE_ICON: Record<ComposerNote['icon'], LucideIcon> = {
  alert: CircleAlert,
  clock: Clock,
  phone: Phone,
  mail: Mail,
};

/** Why the box is off: texting isn't set up, the customer opted out, no address. */
function NoteBox({ note }: { note: ComposerNote }) {
  const tone =
    note.tone === 'danger'
      ? 'bg-danger-soft text-danger-text'
      : note.tone === 'warning'
        ? 'bg-warning-soft text-warning-text'
        : 'bg-accent-soft text-accent-text';
  const [bg, text] = tone.split(' ');
  return (
    <View
      className={cn('flex-row items-start gap-2 rounded-menu px-3 py-2.5', bg)}
      testID="composer-note"
    >
      <Icon as={NOTE_ICON[note.icon]} className={cn('mt-0.5 size-4', text)} />
      <Words
        parts={note.parts}
        className={cn('min-w-0 flex-1 text-[13.5px] leading-[19px]', text)}
      />
    </View>
  );
}

/**
 * The composer, as the Inbox canvas draws it: Text or Email (each keeps its own thread, as on the web), the From line,
 * photos on a tray ("Photos you send are saved to Mike’s files too."), the box and Send. With no signal it says texts go
 * on their own within 30 minutes; when sending takes the conversation from the AI teammate, it says so first. In a
 * client's portal thread (board 92) the box says "Reply in Ann’s portal…" and, under it, that the reply goes back to
 * the portal and not by text; on Messenger or Instagram, that it goes to their inbox there.
 */
export function Composer({
  userId,
  mode,
  modes,
  onMode,
  body,
  onBody,
  subject,
  onSubject,
  showSubject,
  photos,
  onAddPhoto,
  onRemovePhoto,
  canPhoto,
  note,
  off,
  first,
  phoneDisplay,
  fromNumber,
  fromEmail,
  fromEmailOwn = false,
  elsewhere,
  handover,
  online,
  editing,
  onCancelEdit,
  busy,
  onSend,
  boxKey = 0,
  rich = null,
  onRich,
  richCheck = null,
  canRich = false,
  canCarousel = false,
  onCardPhoto,
  canAskVideo = false,
  askingVideo = false,
  onAskVideo,
  counter = null,
  signature = null,
  sendLater = null,
  replying = null,
  fromChoices = null,
  fromPicked = null,
  onPickFrom,
  fromMoves = null,
  fresh = null,
  inBar = false,
}: {
  userId: string;
  mode: ComposerMode;
  /** The switch's two choices, or null in a website chat or a client's portal (no switch). */
  modes: readonly ('sms' | 'email')[] | null;
  onMode: (mode: 'sms' | 'email') => void;
  body: string;
  onBody: (body: string) => void;
  subject: string;
  onSubject: (subject: string) => void;
  showSubject: boolean;
  photos: readonly TrayPhoto[];
  onAddPhoto: (source: 'camera' | 'library') => void;
  onRemovePhoto: (photo: TrayPhoto) => void;
  /** Photos go to the customer's files, so they need a customer; a website chat or a portal reply takes none. */
  canPhoto: boolean;
  note: ComposerNote | null;
  off: boolean;
  first: string | null;
  phoneDisplay: string;
  fromNumber: string | null;
  fromEmail: string | null;
  /** The From address is the person's own (M19): "From chris@lonestarhvac.com (yours)". */
  fromEmailOwn?: boolean;
  /** Sending from this thread to the customer's other channel: where it goes. */
  elsewhere: string | null;
  handover: string | null;
  online: boolean;
  editing: boolean;
  onCancelEdit: () => void;
  busy: boolean;
  onSend: () => void;
  /** Changes after a send, so an iPhone's box shrinks back to one line (it keeps a cleared box's height). */
  boxKey?: number;
  /** A text's buttons, card or carousel being written (RCS, 0103), and core's check of it with the words. */
  rich?: RichDraft | null;
  onRich?: (next: RichDraft | null) => void;
  richCheck?: RichCheck | null;
  /** Buttons go with texts, not emails or website chats, and not while a waiting reply is being edited. */
  canRich?: boolean;
  /** A carousel's pictures go to the customer's files, so it needs a customer. */
  canCarousel?: boolean;
  onCardPhoto?: (cardKey: string, source: 'camera' | 'library') => void;
  /** "Ask for a video" (20261018000300): a link to send a full-quality video, put into the box. Texts only. */
  canAskVideo?: boolean;
  askingVideo?: boolean;
  onAskVideo?: () => void;
  /** A Messenger or Instagram reply's length against what it takes ("912 / 1,000"), once that's worth saying. */
  counter?: { readonly label: string | null; readonly over: boolean } | null;
  /** An email's Signature button, for someone with a signature here: on for this one or not. */
  signature?: { readonly on: boolean; readonly onToggle: () => void } | null;
  /**
   * An email's Send later (a customer, 1 Dec 2026: "My ass sending emails at 1am"): the times on the business's clock,
   * and what sends it then.
   */
  sendLater?: { readonly timeZone: string; readonly onPick: (at: Date) => void } | null;
  /** Reply or Reply all on one email in the thread (the owner, 2 Dec 2026): which, and the way out of it. */
  replying?: { readonly label: string; readonly onStop: () => void } | null;
  /**
   * With signal and more than one: the addresses an email can go from, their own among them (the owner, 2 Dec 2026:
   * "still can't send this email as chris@…"). Pressing the From line opens them.
   */
  fromChoices?: readonly { readonly id: string; readonly label: string }[] | null;
  fromPicked?: string | null;
  onPickFrom?: (id: string) => void;
  /** Under From: their own address picked in a team thread, whose email goes in their own conversation. */
  fromMoves?: string | null;
  /**
   * New message opened a conversation they already have (the owner, 2 Dec 2026: "why is it a reply box? i didn't hit
   * reply"): a new email, not a reply to the ones above, and the way back to a reply.
   */
  fresh?: { readonly onStop: () => void } | null;
  /**
   * On the iPhone Duo the Text or Email switch, Attach, Buttons and Ask for a video are in Apple's bar, in the column
   * down the edge (the conversation's `column`), so the box gets the whole width; the composer leaves them out.
   */
  inBar?: boolean;
}) {
  const colors = useColors();
  const [choosing, setChoosing] = React.useState(false);
  const [later, setLater] = React.useState(false);
  const [pickingFrom, setPickingFrom] = React.useState(false);
  const canPickFrom = mode === 'email' && !!fromChoices && fromChoices.length > 1 && !!onPickFrom;
  const placeholder = composerPlaceholder({
    mode,
    off,
    note,
    firstName: first,
    phoneDisplay,
    compact: true,
  });
  const from =
    mode === 'email'
      ? fromEmail
        ? emailFromLabel(fromEmail, fromEmailOwn ? OWN_ADDRESS_TAG : null)
        : null
      : mode === 'sms' && fromNumber
        ? textFromLine(fromNumber)
        : null;
  const ready = !off && !busy && body.trim().length > 0;
  const richOn = !!rich && canRich && !off;
  return (
    <View className="gap-2 border-t border-border bg-card px-3 pb-2 pt-2.5" testID="composer">
      {!online && !off ? (
        <Text className="px-1 text-xs leading-[17px] text-text-3" testID="composer-offline">
          {PENDING_REPLY_WORDS.offline(mode)}
        </Text>
      ) : null}
      {handover && !off ? (
        <View className="flex-row items-center gap-1.5 px-1" testID="composer-handover">
          <Icon as={Sparkles} className="size-3.5 text-text-3" />
          <Text className="min-w-0 flex-1 text-xs leading-[17px] text-text-3">{handover}</Text>
        </View>
      ) : null}
      {editing ? (
        <View className="flex-row items-center gap-2 px-1" testID="composer-editing">
          <Text className="min-w-0 flex-1 text-xs font-medium text-accent-text">{EDITING}</Text>
          <Pressable
            role="button"
            onPress={onCancelEdit}
            hitSlop={12}
            className="h-7 justify-center px-1.5"
            testID="composer-cancel-edit"
          >
            <Text className="text-[13px] font-semibold text-accent-text">
              {THREAD_WORDS.cancel}
            </Text>
          </Pressable>
        </View>
      ) : null}
      {(modes && !inBar) || from ? (
        <View className="min-h-9 flex-row items-center gap-2">
          {modes && !inBar ? (
            <View
              role="tablist"
              accessibilityLabel="Text or email"
              className="flex-row gap-0.5 rounded-[9px] bg-card-2 p-[3px]"
            >
              {modes.map((m) => {
                const on = m === mode;
                return (
                  <Pressable
                    key={m}
                    role="tab"
                    accessibilityState={{ selected: on }}
                    onPress={() => onMode(m)}
                    hitSlop={{ top: 6, bottom: 6 }}
                    testID={`composer-mode-${m}`}
                    className={cn(
                      'h-[30px] flex-row items-center gap-1.5 rounded-[7px] px-3',
                      on && 'bg-card',
                    )}
                    style={on ? { boxShadow: '0 1px 2px rgba(16,24,40,0.12)' } : undefined}
                  >
                    <Icon
                      as={m === 'sms' ? MessageCircle : Mail}
                      className={cn('size-3.5', on ? 'text-text' : 'text-text-2')}
                    />
                    <Text
                      className={cn('text-[13px] font-medium', on ? 'text-text' : 'text-text-2')}
                    >
                      {m === 'sms' ? COMPOSER_WORDS.text : COMPOSER_WORDS.email}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          <View className="flex-1" />
          {from && canPickFrom ? (
            <Pressable
              role="button"
              accessibilityLabel={`${from}. ${COMPOSER_WORDS.changeFrom}`}
              onPress={() => setPickingFrom(true)}
              hitSlop={{ top: 8, bottom: 8 }}
              className="shrink flex-row items-center gap-1"
              testID="composer-from-pick"
            >
              <Text numberOfLines={1} className="shrink text-xs text-text-2" testID="composer-from">
                {from}
              </Text>
              <Icon as={ChevronDown} className="size-3.5 text-text-3" />
            </Pressable>
          ) : from ? (
            <Text numberOfLines={1} className="shrink text-xs text-text-3" testID="composer-from">
              {from}
            </Text>
          ) : null}
        </View>
      ) : null}
      {fromMoves && mode === 'email' && !off ? (
        <Text className="px-1 text-xs leading-[17px] text-text-2" testID="composer-from-moves">
          {fromMoves}
        </Text>
      ) : null}
      {fresh && mode === 'email' && !off ? (
        <View className="flex-row items-center gap-1.5 px-1" testID="composer-fresh">
          <Icon as={Mail} className="size-3.5 text-text-3" />
          <Text numberOfLines={1} className="min-w-0 flex-1 text-xs text-text-2">
            {REPLY_WORDS.fresh}
          </Text>
          <Pressable
            role="button"
            onPress={fresh.onStop}
            hitSlop={10}
            className="h-7 justify-center px-1"
            testID="composer-fresh-stop"
          >
            <Text className="text-xs font-semibold text-accent-text">{REPLY_WORDS.makeReply}</Text>
          </Pressable>
        </View>
      ) : null}
      {replying && mode === 'email' && !off ? (
        <View className="flex-row items-center gap-1.5 px-1" testID="composer-replying">
          <Icon as={Reply} className="size-3.5 text-accent-text" />
          <Text numberOfLines={1} className="min-w-0 flex-1 text-xs font-medium text-accent-text">
            {replying.label}
          </Text>
          <Pressable
            role="button"
            accessibilityLabel={REPLY_WORDS.stopReplying}
            onPress={replying.onStop}
            hitSlop={12}
            className="size-7 items-center justify-center"
            testID="composer-replying-stop"
          >
            <Icon as={X} className="size-3.5 text-accent-text" />
          </Pressable>
        </View>
      ) : null}
      {elsewhere && !off ? (
        <Text className="px-1 text-xs text-text-3" testID="composer-elsewhere">
          {crossChannelLine(mode === 'email' ? 'email' : 'sms', elsewhere)}
        </Text>
      ) : null}
      {note ? <NoteBox note={note} /> : null}
      {richOn && rich && richCheck && onRich ? (
        <RichEditor
          draft={rich}
          onChange={onRich}
          onClose={() => onRich(null)}
          check={richCheck}
          photos={photos.length}
          canCarousel={canCarousel}
          callNumber={fromNumber}
          photoUri={(localName) => localPhotoUri(userId, localName)}
          onCardPhoto={(key, source) => onCardPhoto?.(key, source)}
        />
      ) : null}
      {photos.length > 0 ? (
        <View className="flex-row items-center gap-2.5" testID="composer-photos">
          <View className="flex-row gap-2">
            {photos.map((p, i) => (
              <View key={p.fileId} className="size-[62px]">
                <Image
                  source={{ uri: localPhotoUri(userId, p.localName) }}
                  accessibilityIgnoresInvertColors
                  className="size-[62px] rounded-[10px] bg-card-2"
                  testID="composer-photo"
                />
                <Pressable
                  role="button"
                  accessibilityLabel={PHOTO_CHOICE_WORDS.remove(i + 1)}
                  onPress={() => onRemovePhoto(p)}
                  hitSlop={10}
                  className="absolute -right-1.5 -top-1.5 size-[22px] items-center justify-center rounded-full bg-toast-bg"
                  testID={`composer-photo-remove-${i + 1}`}
                >
                  <Icon as={X} className="size-3 text-toast-text" strokeWidth={2} />
                </Pressable>
              </View>
            ))}
          </View>
          <Text className="min-w-0 flex-1 text-xs leading-[17px] text-text-3" testID="photos-saved">
            {photosSavedLine(first)}
          </Text>
        </View>
      ) : null}
      {mode === 'email' && signature && !off ? (
        <View className="flex-row items-center gap-2 px-1">
          <Pressable
            role="switch"
            accessibilityLabel={EMAIL_SIGNATURE_WORDS.chip}
            accessibilityState={{ checked: signature.on }}
            onPress={signature.onToggle}
            hitSlop={{ top: 8, bottom: 8 }}
            className={cn(
              'h-[30px] flex-row items-center gap-1.5 rounded-full border px-3',
              signature.on ? 'border-accent bg-accent-soft' : 'border-border-strong bg-card',
            )}
            testID="composer-signature"
          >
            <Icon
              as={signature.on ? Check : PenLine}
              className={cn('size-3.5', signature.on ? 'text-accent-text' : 'text-text-2')}
              strokeWidth={signature.on ? 2.25 : 1.75}
            />
            <Text
              className={cn(
                'text-[13px] font-medium',
                signature.on ? 'text-accent-text' : 'text-text-2',
              )}
            >
              {EMAIL_SIGNATURE_WORDS.chip}
            </Text>
          </Pressable>
          <Text numberOfLines={1} className="min-w-0 flex-1 text-xs text-text-3">
            {signature.on ? EMAIL_SIGNATURE_WORDS.chipOnPhone : EMAIL_SIGNATURE_WORDS.chipOff}
          </Text>
        </View>
      ) : null}
      {showSubject && !off ? (
        <TextInput
          value={subject}
          onChangeText={onSubject}
          placeholder={COMPOSER_WORDS.subject}
          placeholderTextColor={colors.placeholder}
          accessibilityLabel={COMPOSER_WORDS.subject}
          className="h-10 rounded-menu border border-border-strong bg-card px-3.5 font-sans text-[15px] text-text"
          testID="composer-subject"
        />
      ) : null}
      <View className="flex-row items-end gap-2">
        {canPhoto && !off && !inBar ? (
          <Pressable
            role="button"
            accessibilityLabel={COMPOSER_WORDS.attachPhoto}
            onPress={() => setChoosing(true)}
            className="size-11 items-center justify-center rounded-full active:bg-card-2"
            testID="composer-attach"
          >
            <Icon as={Paperclip} className="size-5 text-text-2" />
          </Pressable>
        ) : null}
        {canRich && !off && onRich && !inBar ? (
          <Pressable
            role="button"
            accessibilityLabel={COMPOSER_WORDS.addButtons}
            accessibilityState={{ selected: richOn }}
            onPress={() => onRich(rich ? null : newRichDraft())}
            className={cn(
              'size-11 items-center justify-center rounded-full active:bg-card-2',
              richOn && 'bg-accent-soft',
            )}
            testID="composer-rich"
          >
            <Icon
              as={RectangleEllipsis}
              className={cn('size-5', richOn ? 'text-accent-text' : 'text-text-2')}
            />
          </Pressable>
        ) : null}
        {canAskVideo && !off && onAskVideo && !inBar ? (
          <Pressable
            role="button"
            accessibilityLabel={VIDEO_LINK_WORDS.button}
            accessibilityState={{ busy: askingVideo, disabled: askingVideo }}
            disabled={askingVideo}
            onPress={onAskVideo}
            className={cn(
              'size-11 items-center justify-center rounded-full active:bg-card-2',
              askingVideo && 'opacity-50',
            )}
            testID="composer-ask-video"
          >
            <Icon as={Video} className="size-5 text-text-2" />
          </Pressable>
        ) : null}
        <View
          className={cn(
            'min-h-11 min-w-0 flex-1 justify-center rounded-[22px] border border-border-strong bg-card px-4',
            off && 'bg-card-2',
          )}
        >
          <TextInput
            key={boxKey}
            value={body}
            onChangeText={onBody}
            editable={!off}
            multiline
            placeholder={placeholder}
            placeholderTextColor={colors.placeholder}
            selectionColor={colors.accent}
            cursorColor={colors.accent}
            accessibilityLabel={placeholder}
            className="max-h-[128px] py-2.5 font-sans text-base leading-[22px] text-text"
            textAlignVertical="center"
            testID="composer-body"
          />
        </View>
        {sendLater && mode === 'email' && !off && !editing ? (
          <Pressable
            role="button"
            accessibilityLabel={SEND_LATER_WORDS.title}
            accessibilityState={{ disabled: !ready }}
            disabled={!ready}
            onPress={() => setLater(true)}
            className={cn(
              'size-11 items-center justify-center rounded-full active:bg-card-2',
              !ready && 'opacity-50',
            )}
            testID="composer-send-later"
          >
            <Icon as={Clock} className="size-5 text-accent-text" />
          </Pressable>
        ) : null}
        <Pressable
          role="button"
          accessibilityLabel={sendLabel(mode, false, off)}
          accessibilityState={{ disabled: !ready }}
          disabled={!ready}
          onPress={onSend}
          className={cn(
            'size-11 items-center justify-center rounded-full bg-accent active:bg-accent-hover',
            !ready && 'opacity-50',
          )}
          testID="composer-send"
        >
          <Icon as={Send} className="size-[18px] text-white" />
        </Pressable>
      </View>
      {counter?.label ? (
        <Text
          className={cn(
            'px-1 text-right text-xs tabular-nums',
            counter.over ? 'font-medium text-danger-text' : 'text-text-3',
          )}
          testID="composer-social-counter"
        >
          {counter.label}
        </Text>
      ) : null}
      {mode === 'portal' && !off ? (
        <Text className="px-1 text-xs leading-[17px] text-text-3" testID="composer-portal">
          {portalReplyLine(first)}
        </Text>
      ) : null}
      {isSocialChannel(mode) && !off ? (
        <Text className="px-1 text-xs leading-[17px] text-text-3" testID="composer-social">
          {COMPOSER_WORDS.socialReplies(SOCIAL_CHANNEL_NAMES[mode])}
        </Text>
      ) : null}
      {sendLater ? (
        <SendLaterSheet
          open={later}
          onClose={() => setLater(false)}
          timeZone={sendLater.timeZone}
          onPick={sendLater.onPick}
        />
      ) : null}
      {canPickFrom ? (
        <Sheet
          open={pickingFrom}
          onClose={() => setPickingFrom(false)}
          title={COMPOSER_WORDS.sendFrom}
          testID="composer-from-sheet"
        >
          <View
            role="radiogroup"
            className="mt-3 overflow-hidden rounded-menu border border-border bg-card"
          >
            {fromChoices!.map((c, n) => {
              const on = c.id === fromPicked;
              return (
                <Pressable
                  key={c.id}
                  role="radio"
                  aria-checked={on}
                  accessibilityLabel={c.label}
                  onPress={() => {
                    onPickFrom!(c.id);
                    setPickingFrom(false);
                  }}
                  className={cn(
                    'min-h-12 flex-row items-center gap-3 px-4 py-3',
                    n > 0 && 'border-t border-border',
                    on ? 'bg-accent-soft' : 'active:bg-card-2',
                  )}
                  testID={`composer-from-${c.id}`}
                >
                  <View
                    className={cn(
                      'size-[18px] items-center justify-center rounded-full border-[1.5px]',
                      on ? 'border-accent' : 'border-border-strong',
                    )}
                  >
                    {on ? <View className="size-2.5 rounded-full bg-accent" /> : null}
                  </View>
                  <Text numberOfLines={1} className="min-w-0 flex-1 text-[15px]">
                    {c.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Sheet>
      ) : null}
      <Sheet
        open={choosing}
        onClose={() => setChoosing(false)}
        title={PHOTO_CHOICE_WORDS.title}
        testID="photo-choice"
      >
        <View className="mt-3 gap-2">
          <Button
            variant="secondary"
            icon={Camera}
            onPress={() => {
              setChoosing(false);
              // The picker opens once the sheet has gone: an iPhone won't show it over a closing sheet.
              setTimeout(() => onAddPhoto('camera'), 450);
            }}
            testID="photo-camera"
          >
            {PHOTO_CHOICE_WORDS.camera}
          </Button>
          <Button
            variant="secondary"
            icon={ImageIcon}
            onPress={() => {
              setChoosing(false);
              // The picker opens once the sheet has gone: an iPhone won't show it over a closing sheet.
              setTimeout(() => onAddPhoto('library'), 450);
            }}
            testID="photo-library"
          >
            {PHOTO_CHOICE_WORDS.library}
          </Button>
        </View>
      </Sheet>
    </View>
  );
}
