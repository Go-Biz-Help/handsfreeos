'use client';
/**
 * A HandsFreeOS video call in progress (docs/video-calls.md): LiveKit's room, joined on the ticket the worker signed.
 * The same screen for the team, a customer and anyone let in; the team's has their buttons on people too.
 *
 * - **The controls**: microphone, camera, screen share (from a computer: phones' browsers can't share), background
 *   blur where the browser can, reactions, raise hand, chat, who's here, and Leave. The team's Leave also offers
 *   End for everyone.
 * - **Reactions aren't kept.** They travel on their own data topic, one emoji at a time. Chat is LiveKit's, and each
 *   message this screen sends is reported to the worker too (./call-chat.ts), so the call keeps its chat whatever
 *   its AI notes. Links and email addresses in it can be pressed.
 * - **A raised hand** is an attribute of the person in the room, so someone who comes in later sees it too.
 * - **The AI's notes** (part 2): "AI notes on" shows while the AI's unseen listener hears the call (the room's
 *   metadata says so). The team's pill also turns them off or on for this call. CC shows the listener's captions,
 *   which come only from it: anyone else's message on that topic is ignored.
 * - **How it ends** is LiveKit's word on why the room let them go: they left, the team took them out, the call was
 *   ended for everyone, or they joined again somewhere else. A dropped connection rejoins on its own first.
 * - **The stand-in** (`fake:` tickets, on laptops and in tests without LiveKit) has no video to carry, so the screen
 *   says so; the team's panel still works, from the API.
 * - **A webinar** (a session's call, HANDSFREEOS_WEBINARS_IMPLEMENTATION_PLAN.md): the presenter is the big picture
 *   (call-stage.tsx), and the buttons follow what each person may send, as their attributes in the room say (the
 *   worker keeps them in step with LiveKit's permissions). The team's header has the attendees' cameras choice and
 *   how many are watching. An attendee whose camera only the team may see lets only the team's pages receive it
 *   (LiveKit's track subscription permissions).
 * - **A live poll** (part 2): the team's Live poll panel asks the call's poll questions (./poll-panel.tsx), and a
 *   customer on their own link sees each pop up and answers it (./poll-popup.tsx). The AI hearing the team asks
 *   them too, or offers the team "Ask now?" over the stage (part 3, `PollOffer`).
 * - **The poll's slides** (part 4): while the team shows them they're the big picture for everyone (./slides.tsx),
 *   and the team turns them from the bar over the stage, the panel or the arrow keys.
 * - **What it used**: the screen reports what it has downloaded every minute and as it goes (./call-data.ts), so the
 *   call is priced by what it really used.
 * - **Marks on a shared screen** (./screen-marks.tsx): someone watching points at it or draws on it, and everyone sees
 *   it. Like reactions, marks travel on their own data topic and aren't kept. In a webinar only the team marks.
 * - **Your own shared screen** (./own-share.tsx): while what you share has the call in it, your tile shows a note
 *   instead, so the call doesn't show inside itself over and over. Everyone else sees the share as usual.
 * - **Sounds** (./call-sounds.ts): a chime as someone comes in, for everyone in the call (in a webinar, only as someone
 *   from the team does), and for the team a door chime as someone asks to be let in.
 * - **Microphone trouble** (./mic.tsx): a blocked microphone (or camera) gets a box with the steps for this browser
 *   and device until it works; the arrow beside the microphone picks another one, or a speaker; turning the
 *   microphone on starts it again when the phone paused it; and they're told when the team muted them, when they talk
 *   while muted, and when it sends nothing at all. Everyone else sees "Mic blocked" or "No sound from their mic" on
 *   them (their `hfos.mic` attribute).
 */
import {
  ATTENDEE_VIDEO_CHOICES,
  LISTENER_IDENTITY,
  MIC_WORDS,
  POLL_WORDS,
  VIDEO_CALL_ATTRIBUTES,
  VIDEO_CALL_CAPTIONS_TOPIC,
  VIDEO_CALL_REACTIONS,
  VIDEO_CALL_REACTIONS_TOPIC,
  VIDEO_CALL_WORDS,
  WEBINAR_WORDS,
  attendeeSeenBy,
  captionOf,
  isPersonIdentity,
  roomAiOn,
  roomRightsOf,
  videoCallTitle,
  type AttendeeVideo,
  type MediaKind,
  type MicState,
  type VideoCallCaption,
} from '@hfos/core';
import {
  RoomAudioRenderer,
  RoomContext,
  useChat,
  useConnectionState,
  useDataChannel,
  useLocalParticipant,
  useParticipantAttribute,
  useParticipantAttributes,
  useParticipants,
  useRoomContext,
  useRoomInfo,
  useSequentialRoomConnectDisconnect,
  useStartAudio,
} from '@livekit/components-react';
import {
  ConnectionState,
  DisconnectReason,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type LocalAudioTrack,
  type LocalTrackPublication,
  type LocalVideoTrack,
  type Participant,
  type TrackPublication,
} from 'livekit-client';
import {
  Camera,
  Captions,
  CaptionsOff,
  Check,
  ChevronDown,
  FileText,
  Hand,
  ListChecks,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  SmilePlus,
  Sparkles,
  Users,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Avatar } from '@/components/ui/avatar';
import { BrandMark } from '@/components/ui/brand';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { VideoTicket } from '@/lib/api/public-booking';
import { errorMessage } from '@/lib/api/errors';
import { brandLook } from '@/lib/look';
import { cn } from '@/lib/utils';
import { canBlur, setBlur } from './blur';
import { keepCallChat } from './call-chat';
import { useCallSounds } from './call-sounds';
import { useCallData } from './call-data';
import { ChatPanel, PeoplePanel } from './call-panels';
import { CoachFloat } from './coach-float';
import { CallStage } from './call-stage';
import { markThisTab } from './own-share';
import { MarksProvider } from './screen-marks';
import { PollOffer, PollPanel } from './poll-panel';
import { PollPopup } from './poll-popup';
import { SlideBar, useSlides } from './slides';
import {
  ANY_DEVICE,
  helpFor,
  MediaHelpBox,
  MicMenu,
  MicNote,
  micNeedsRestart,
  useCallDevice,
  useMediaTroubles,
  useMicPaused,
  useMicWatch,
  useWhenAllowed,
  type MediaTroubles,
} from './mic';
import {
  actOn,
  endForEveryone,
  setAiNotes,
  setAttendeeVideo,
  useVideoCall,
  type VideoCallGot,
} from './team-call';
import { toast } from './toast';
import type { CallEnd, CallHeading, DeviceChoices, TeamSide } from './types';

/** The stand-in's tickets (apps/worker/src/video-calls/fake.ts): nothing to connect to. */
export const STAND_IN_URL = 'fake:';

export interface CallRoomProps {
  readonly ticket: VideoTicket;
  readonly choices: DeviceChoices;
  readonly heading: CallHeading;
  /** The business's colour, on the pages its customers see; null for the team's own. */
  readonly color?: string | null;
  /** The team's side; null for a customer or a guest. */
  readonly team?: TeamSide | null;
  /** For the team: what add-ons show over the video (the Sales Coach's cards, ./call-coach.tsx, in ./coach-float.tsx). */
  readonly coach?: ReactNode;
  /** For a customer on their own link: the link, which answers the live poll's questions (./poll-popup.tsx). */
  readonly poll?: { readonly token: string; readonly business: string } | null;
  readonly onEnd: (why: CallEnd) => void;
}

export function CallRoom(props: CallRoomProps) {
  return props.ticket.url === STAND_IN_URL ? <StandIn {...props} /> : <LiveRoom {...props} />;
}

function endOf(reason: DisconnectReason | undefined): CallEnd {
  switch (reason) {
    case DisconnectReason.CLIENT_INITIATED:
      return 'left';
    case DisconnectReason.PARTICIPANT_REMOVED:
      return 'removed';
    case DisconnectReason.ROOM_DELETED:
    case DisconnectReason.ROOM_CLOSED:
      return 'ended';
    case DisconnectReason.DUPLICATE_IDENTITY:
      return 'elsewhere';
    default:
      return 'lost';
  }
}

/** Phones' browsers can't share a screen; computers' can. */
const canShareScreen = () =>
  typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';

function cameraOf(room: Room): LocalVideoTrack | undefined {
  return room.localParticipant.getTrackPublication(Track.Source.Camera)?.track as
    LocalVideoTrack | undefined;
}

function LiveRoom({ ticket, choices, heading, color, team, coach, poll, onEnd }: CallRoomProps) {
  const [room] = useState(
    () =>
      new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          resolution: VideoPresets.h720.resolution,
          ...(choices.videoDeviceId ? { deviceId: choices.videoDeviceId } : {}),
        },
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(choices.audioDeviceId ? { deviceId: choices.audioDeviceId } : {}),
        },
        ...(choices.audioOutputId ? { audioOutput: { deviceId: choices.audioOutputId } } : {}),
      }),
  );
  const { connect, disconnect } = useSequentialRoomConnectDisconnect(room);
  // What didn't start, and why: the microphone's trouble from before joining carries in.
  const troubles = useMediaTroubles(choices.micTrouble);
  const report = useRef(troubles.report);
  report.current = troubles.report;
  const ending = useRef(onEnd);
  ending.current = onEnd;
  const first = useRef(choices);
  const [blur, setBlurOn] = useState(choices.blur);
  const blurWanted = useRef(choices.blur);
  blurWanted.current = blur;

  useEffect(() => {
    const gone = (reason?: DisconnectReason) => ending.current(endOf(reason));
    // LiveKit says which device it was; told once even though the call that failed hears of it too (./mic.tsx).
    const failed = (e: Error, kind?: MediaDeviceKind) =>
      report.current(
        e,
        kind === 'audioinput'
          ? 'microphone'
          : kind === 'videoinput'
            ? 'camera'
            : /audio|microphone/i.test(e.message)
              ? 'microphone'
              : 'camera',
      );
    // A camera that starts later (turned on in the call) gets the blur they asked for.
    const published = (pub: LocalTrackPublication) => {
      if (pub.source === Track.Source.Camera && blurWanted.current && pub.track)
        void setBlur(pub.track as LocalVideoTrack, true).catch(() => undefined);
    };
    room.on(RoomEvent.Disconnected, gone);
    room.on(RoomEvent.MediaDevicesError, failed);
    room.on(RoomEvent.LocalTrackPublished, published);
    let live = true;
    connect(ticket.url, ticket.token)
      .then(async () => {
        if (!live) return;
        const want = first.current;
        // A webinar's attendee may send only what their ticket says (none of it, mostly): nothing else is tried.
        const may = roomRightsOf(room.localParticipant.attributes).publish;
        await room.localParticipant
          .setMicrophoneEnabled(want.mic && may.microphone)
          .catch((e: unknown) => report.current(e, 'microphone'));
        await room.localParticipant
          .setCameraEnabled(want.camera && may.camera)
          .catch((e: unknown) => report.current(e, 'camera'));
      })
      .catch(() => {
        // Never got in: the page offers to join again, with a new ticket.
        if (live) ending.current('lost');
      });
    return () => {
      live = false;
      room.off(RoomEvent.Disconnected, gone);
      room.off(RoomEvent.MediaDevicesError, failed);
      room.off(RoomEvent.LocalTrackPublished, published);
      void disconnect();
    };
  }, [room, connect, disconnect, ticket.url, ticket.token]);
  // What this screen downloads, so the call is priced by what it really used.
  useCallData(room, ticket.token);

  const toggleBlur = useCallback(
    async (on: boolean) => {
      setBlurOn(on);
      const cam = cameraOf(room);
      if (!cam) return;
      try {
        await setBlur(cam, on);
      } catch {
        setBlurOn(false);
        toast.error('Your browser couldn’t blur your background.');
      }
    },
    [room],
  );

  return (
    <RoomContext.Provider value={room}>
      <CallScreen
        heading={heading}
        color={color}
        team={team ?? null}
        coach={team ? coach : null}
        poll={team ? null : (poll ?? null)}
        blur={blur}
        onBlur={(on) => void toggleBlur(on)}
        troubles={troubles}
        onLeave={() => void room.disconnect()}
        onChatSent={(id, text) => keepCallChat(ticket.token, id, text)}
      />
      <RoomAudioRenderer />
    </RoomContext.Provider>
  );
}

interface Floating {
  readonly id: number;
  readonly emoji: string;
  readonly from: string;
}

/** Inside the room: the stage, the panels and the controls. */
function CallScreen({
  heading,
  color,
  team,
  coach,
  poll,
  blur,
  onBlur,
  troubles,
  onLeave,
  onChatSent,
}: {
  heading: CallHeading;
  color?: string | null | undefined;
  team: TeamSide | null;
  coach: ReactNode;
  poll: CallRoomProps['poll'];
  blur: boolean;
  onBlur: (on: boolean) => void;
  /** What didn't start, and why (./mic.tsx). */
  troubles: MediaTroubles;
  onLeave: () => void;
  /** A chat message this screen just sent, so the call keeps it. */
  onChatSent: (id: string, text: string) => void;
}) {
  const state = useConnectionState();
  const room = useRoomContext();
  const {
    localParticipant,
    isMicrophoneEnabled,
    isCameraEnabled,
    isScreenShareEnabled,
    microphoneTrack,
  } = useLocalParticipant();
  const people = useParticipants().filter((p) => isPersonIdentity(p.identity));
  const [panel, setPanel] = useState<'chat' | 'people' | 'poll' | null>(null);
  const chat = useChat();
  const sendChat = useCallback(
    async (text: string) => {
      const sent = await chat.send(text);
      onChatSent(sent.id, text);
      return sent;
    },
    [chat, onChatSent],
  );
  const [seen, setSeen] = useState(0);
  const [floating, setFloating] = useState<Floating[]>([]);
  const [blurs, setBlurs] = useState(false);
  const [sharing, setSharing] = useState(false);
  const hand = useParticipantAttribute(VIDEO_CALL_ATTRIBUTES.hand, {
    participant: localParticipant,
  });
  const { got, reload } = useVideoCall(team?.workspaceId ?? '', team?.callId ?? '', !!team);
  const slides = useSlides(team);
  // What this page may send, and whether it's a webinar, from their own attributes in the room.
  const mine = roomRightsOf(useParticipantAttributes({ participant: localParticipant }).attributes);
  const webinar = mine.format === 'webinar';
  const watching = webinar
    ? people.filter((p) => roomRightsOf(p.attributes).kind !== 'team').length
    : 0;
  // The team reads the camera choice from the call; an attendee from what the worker last put on them.
  const attendeeVideo: AttendeeVideo = team
    ? (got?.call?.attendeeVideo ?? mine.attendeeVideo)
    : mine.attendeeVideo;
  useStageNotice(webinar && !team, mine.onStage);
  useCameraPrivacy(
    webinar && !team && state === ConnectionState.Connected,
    attendeeSeenBy({ onStage: mine.onStage, attendeeVideo: mine.attendeeVideo }),
    people,
  );
  const [changingVideo, setChangingVideo] = useState(false);
  const [ending, setEnding] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  // The AI hearing the call: the listener says so in the room; the team also knows the call's own setting.
  const aiHeard = roomAiOn(useRoomInfo().metadata);
  const aiNotes = team && got?.call ? got.call.aiNotes : aiHeard;
  const [cc, setCc] = useState(false);
  const captions = useCaptions(cc);
  const [confirmAiOff, setConfirmAiOff] = useState(false);
  const [turningAi, setTurningAi] = useState(false);

  useEffect(() => {
    void canBlur().then(setBlurs);
  }, []);

  // Chat that arrives while the chat is closed: a count on its button, and the message in passing.
  const count = chat.chatMessages.length;
  useEffect(() => {
    if (panel === 'chat') {
      setSeen(count);
      return;
    }
    const last = chat.chatMessages[count - 1];
    if (last && count > seen && !last.from?.isLocal)
      toast(`${last.from?.name || 'Guest'}: ${last.message}`, { duration: 4000 });
    // Only a new message says anything, not the panel closing: `seen` and the list are read, not watched.
  }, [count, panel]);
  const unread = panel === 'chat' ? 0 : Math.max(0, count - seen);

  const float = useCallback((emoji: string, from: string) => {
    const id = Date.now() + Math.random();
    setFloating((f) => [...f.slice(-11), { id, emoji, from }]);
    setTimeout(() => setFloating((f) => f.filter((x) => x.id !== id)), 4000);
  }, []);
  const { send: sendData } = useDataChannel(VIDEO_CALL_REACTIONS_TOPIC, (msg) => {
    const emoji = new TextDecoder().decode(msg.payload);
    if ((VIDEO_CALL_REACTIONS as readonly string[]).includes(emoji))
      float(emoji, msg.from?.name || 'Guest');
  });
  const react = (emoji: string) => {
    float(emoji, 'You');
    void sendData(new TextEncoder().encode(emoji), { reliable: true }).catch(() => undefined);
  };

  // A hand going up says so, for whoever isn't looking at that tile: in a webinar, only to the team.
  useHandsUp(!webinar || !!team);
  // A sound as someone comes in, and for the team as someone asks to (./call-sounds.ts).
  const { knock } = useCallSounds(webinar);

  // Someone asking to come in, for the team: who, with Let in right there, and the knock.
  const told = useRef(new Set<string>());
  useEffect(() => {
    if (!team || !got) return;
    for (const p of got.people) {
      if (p.state !== 'waiting' || p.kind !== 'guest' || told.current.has(p.id)) continue;
      told.current.add(p.id);
      knock();
      toast(VIDEO_CALL_WORDS.askingToJoin(p.name), {
        duration: 10_000,
        action: {
          label: VIDEO_CALL_WORDS.letIn,
          onClick: () => setPanel('people'),
        },
      });
    }
  }, [got, team, knock]);
  const asking = got?.people.filter((p) => p.state === 'waiting' && p.kind === 'guest').length ?? 0;

  // The microphone (./mic.tsx): on only if it's really sending, since a phone can pause it while it still looks on.
  const micTrack = microphoneTrack?.track as LocalAudioTrack | undefined;
  const paused = useMicPaused(micTrack);
  const micOn = isMicrophoneEnabled && !paused;
  const device = useCallDevice();
  const [micMenu, setMicMenu] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [talkingMuted, setTalkingMuted] = useState(false);
  const [silent, setSilent] = useState(false);
  // When this page last turned its own microphone off, so the team muting them can be told apart.
  const ownMicChange = useRef(0);
  const turnMicOn = async () => {
    // Unmuting alone doesn't wake a microphone the phone paused or the computer ended: it starts again first.
    if (micTrack && micNeedsRestart(micTrack)) await micTrack.restartTrack();
    await localParticipant.setMicrophoneEnabled(true);
    troubles.clear('microphone');
  };
  const toggleMic = async () => {
    if (micBusy) return;
    setMicBusy(true);
    try {
      if (micOn) {
        ownMicChange.current = Date.now();
        await localParticipant.setMicrophoneEnabled(false);
      } else await turnMicOn();
    } catch (e) {
      troubles.report(e, 'microphone');
    } finally {
      setMicBusy(false);
    }
  };
  const toggleCamera = () =>
    void localParticipant
      .setCameraEnabled(!isCameraEnabled)
      .then(() => troubles.clear('camera'))
      .catch((e: unknown) => troubles.report(e, 'camera'));
  // Try again in the box, or the browser saying yes at last: start whatever had trouble.
  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    const tried: [MediaKind, () => Promise<unknown>][] = [];
    if (troubles.mic) tried.push(['microphone', turnMicOn]);
    if (troubles.camera)
      tried.push([
        'camera',
        async () => {
          await localParticipant.setCameraEnabled(true);
          troubles.clear('camera');
        },
      ]);
    for (const [kind, start] of tried)
      await start().catch((e: unknown) => {
        troubles.report(e, kind);
        // The same trouble again: the box opens again, in case they'd closed it.
        troubles.setOpen(true);
      });
    setRetrying(false);
  };
  useWhenAllowed(
    [
      ...(troubles.mic === 'blocked' || troubles.mic === 'system' ? (['microphone'] as const) : []),
      ...(troubles.camera ? (['camera'] as const) : []),
    ],
    () => void retry(),
  );
  // Talking while muted, and a microphone that sends nothing: not on an iPhone or iPad (./mic.tsx).
  const talkTimer = useRef<number | null>(null);
  useMicWatch({
    track: micTrack,
    muted: !isMicrophoneEnabled,
    on: state === ConnectionState.Connected && !!device && device.os !== 'ios',
    onTalkingMuted: () => {
      setTalkingMuted(true);
      if (talkTimer.current) window.clearTimeout(talkTimer.current);
      talkTimer.current = window.setTimeout(() => setTalkingMuted(false), 5000);
    },
    onSilent: setSilent,
  });
  useEffect(() => {
    if (isMicrophoneEnabled) setTalkingMuted(false);
  }, [isMicrophoneEnabled]);
  // Muted by someone else: the team (or the Assistant for them), or LiveKit when the microphone ended for good.
  useEffect(() => {
    const muted = (pub: TrackPublication, p: Participant) => {
      if (!p.isLocal || pub.source !== Track.Source.Microphone) return;
      if (Date.now() - ownMicChange.current < 2000) return;
      const still = pub.track?.mediaStreamTrack.readyState === 'live';
      toast(still ? MIC_WORDS.mutedByTeam : MIC_WORDS.stopped, { duration: 8000 });
    };
    room.on(RoomEvent.TrackMuted, muted);
    return () => {
      room.off(RoomEvent.TrackMuted, muted);
    };
  }, [room]);
  // What everyone else sees on them: blocked, or on and silent (their own attribute in the room).
  const micState: MicState | null =
    troubles.mic === 'blocked' || troubles.mic === 'system'
      ? 'blocked'
      : silent && isMicrophoneEnabled
        ? 'silent'
        : null;
  useEffect(() => {
    if (state !== ConnectionState.Connected || !mine.publish.microphone) return;
    const want = micState ?? '';
    if ((localParticipant.attributes[VIDEO_CALL_ATTRIBUTES.mic] ?? '') === want) return;
    void localParticipant
      .setAttributes({ [VIDEO_CALL_ATTRIBUTES.mic]: want })
      .catch(() => undefined);
  }, [state, micState, localParticipant, mine.publish.microphone]);
  const help = helpFor(troubles, device ?? ANY_DEVICE);
  const toggleShare = async () => {
    if (sharing) return;
    setSharing(true);
    // So a share of this very tab is known, and their own view of it hidden (./own-share.tsx).
    if (!isScreenShareEnabled) markThisTab();
    try {
      await localParticipant.setScreenShareEnabled(!isScreenShareEnabled, { audio: false });
    } catch (e) {
      // Pressing Cancel in the browser's picker is no trouble.
      if (!(e instanceof Error && e.name === 'NotAllowedError'))
        toast.error('Your screen didn’t share. Try again, or pick a window instead.');
    } finally {
      setSharing(false);
    }
  };
  const toggleHand = () =>
    void localParticipant
      .setAttributes({ [VIDEO_CALL_ATTRIBUTES.hand]: hand === 'up' ? '' : 'up' })
      .catch(() => toast.error('Your hand didn’t go up. Try again in a moment.'));

  const end = async () => {
    if (!team || ending) return;
    setEnding(true);
    try {
      await endForEveryone({ workspaceId: team.workspaceId, callId: team.callId });
      setConfirmEnd(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setEnding(false);
    }
  };

  const changeAttendeeVideo = async (next: AttendeeVideo) => {
    if (!team || changingVideo || next === attendeeVideo) return;
    setChangingVideo(true);
    try {
      await setAttendeeVideo({
        workspaceId: team.workspaceId,
        callId: team.callId,
        attendeeVideo: next,
      });
      reload();
      toast(WEBINAR_WORDS.attendeeVideoChanged[next]);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setChangingVideo(false);
    }
  };

  const turnAi = async (on: boolean) => {
    if (!team || turningAi) return;
    setTurningAi(true);
    try {
      await setAiNotes({ workspaceId: team.workspaceId, callId: team.callId, on });
      setConfirmAiOff(false);
      reload();
      toast(on ? VIDEO_CALL_WORDS.aiTurnedOn : VIDEO_CALL_WORDS.aiTurnedOff);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setTurningAi(false);
    }
  };

  const look = brandLook(color);
  const title = team ? teamTitle(got, heading.title) : heading.title;
  const detail =
    team && got?.appointment
      ? got.appointment.customers.map((c) => c.name).join(', ') || null
      : (heading.detail ?? null);

  return (
    <div data-theme="dark" className="fixed inset-0 z-40 bg-[#0b0e13] text-text">
      <div
        className={cn('flex h-full flex-col', look.className)}
        style={look.style as CSSProperties | undefined}
        data-testid="call-room"
      >
        <header className="flex items-center gap-3 px-4 py-2.5">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[15px] font-medium" data-testid="call-title">
              {title}
            </span>
            {detail ? <span className="truncate text-[12px] text-text-3">{detail}</span> : null}
          </span>
          {webinar ? (
            <span
              className="hidden flex-none items-center gap-1.5 rounded-full bg-[#2c3139] px-2.5 py-1 text-[12px] text-text-2 sm:inline-flex"
              data-testid="call-watching-count"
            >
              <Users size={13} aria-hidden />
              {WEBINAR_WORDS.watching(watching)}
            </span>
          ) : null}
          {webinar && team && got?.call ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={cn(aiPillClass(attendeeVideo !== 'off'), 'hover:brightness-110')}
                  disabled={changingVideo}
                  data-testid="call-attendee-video"
                >
                  <Camera size={13} aria-hidden />
                  <span className="hidden sm:inline">
                    {WEBINAR_WORDS.attendeeVideoShort[attendeeVideo]}
                  </span>
                  <ChevronDown size={13} aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" data-theme="dark" className="max-w-[300px]">
                <p className="px-2 pb-1.5 pt-1 text-[12px] text-text-3">
                  {WEBINAR_WORDS.attendeeVideoHelp}
                </p>
                {ATTENDEE_VIDEO_CHOICES.map((c) => (
                  <DropdownMenuItem
                    key={c}
                    onSelect={() => void changeAttendeeVideo(c)}
                    data-testid={`call-attendee-video-${c}`}
                  >
                    <Check
                      size={14}
                      aria-hidden
                      className={cn('flex-none', c === attendeeVideo ? 'opacity-100' : 'opacity-0')}
                    />
                    {WEBINAR_WORDS.attendeeVideoChoices[c]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {team && got?.call ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={cn(aiPillClass(aiNotes), 'hover:brightness-110')}
                  data-testid="call-ai-notes"
                >
                  <FileText size={13} aria-hidden />
                  {aiNotes ? VIDEO_CALL_WORDS.aiOn : 'AI notes off'}
                  <ChevronDown size={13} aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" data-theme="dark">
                {aiNotes ? (
                  <DropdownMenuItem
                    onSelect={() => setConfirmAiOff(true)}
                    data-testid="call-ai-notes-off"
                  >
                    {VIDEO_CALL_WORDS.aiTurnOff}
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    onSelect={() => void turnAi(true)}
                    data-testid="call-ai-notes-on"
                  >
                    {VIDEO_CALL_WORDS.aiTurnOn}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : aiNotes ? (
            <span className={aiPillClass(true)} data-testid="call-ai-notes">
              <FileText size={13} aria-hidden />
              {VIDEO_CALL_WORDS.aiOn}
            </span>
          ) : null}
          {team ? null : (
            <span className="flex flex-none items-center gap-1 text-[11.5px] text-text-3">
              <BrandMark size={12} />
              {VIDEO_CALL_WORDS.poweredBy}
            </span>
          )}
        </header>
        {state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting ? (
          <p
            className="mx-auto mb-1 rounded-full bg-warning-soft px-3 py-1 text-[12.5px] text-warning-text"
            role="status"
            data-testid="call-reconnecting"
          >
            {VIDEO_CALL_WORDS.reconnecting}
          </p>
        ) : null}
        <div className="relative flex min-h-0 flex-1 gap-2 px-2">
          <div className="relative min-h-0 min-w-0 flex-1">
            {state === ConnectionState.Connecting ? (
              <div className="flex h-full items-center justify-center text-[13px] text-text-2">
                {VIDEO_CALL_WORDS.joining}
              </div>
            ) : (
              <MarksProvider
                format={webinar ? 'webinar' : 'meeting'}
                canMark={!webinar || mine.publish.screen}
              >
                <CallStage
                  alone={team ? VIDEO_CALL_WORDS.aloneTeam : VIDEO_CALL_WORDS.aloneOthers}
                  webinar={webinar ? { attendeeVideo, team: !!team } : null}
                  slide={slides.stage}
                />
              </MarksProvider>
            )}
            {team ? <SlideBar slides={slides} /> : null}
            <Reactions floating={floating} />
            {cc ? <CaptionLines lines={captions} aiOn={aiNotes} /> : null}
            {poll ? <PollPopup token={poll.token} business={poll.business} /> : null}
            {team ? <PollOffer team={team} /> : null}
            {/* The coach's cards float over the video, under the camera to start with; nothing while there are none. */}
            {coach ? <CoachFloat>{coach}</CoachFloat> : null}
            {troubles.open && help ? (
              <div className="absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
                <MediaHelpBox
                  className="w-full max-w-[460px]"
                  title={help.title}
                  steps={help.steps}
                  retrying={retrying}
                  onRetry={() => void retry()}
                  onClose={() => troubles.setOpen(false)}
                />
              </div>
            ) : null}
          </div>
          {panel === 'chat' ? (
            <ChatPanel
              messages={chat.chatMessages}
              send={sendChat}
              sending={chat.isSending}
              onClose={() => setPanel(null)}
            />
          ) : panel === 'people' ? (
            <PeoplePanel
              team={team}
              got={got}
              reload={reload}
              onClose={() => setPanel(null)}
              webinar={webinar}
            />
          ) : panel === 'poll' && team ? (
            <PollPanel team={team} slides={slides} onClose={() => setPanel(null)} />
          ) : null}
        </div>
        <StartAudioPrompt />
        {mine.publish.microphone && !troubles.mic ? (
          paused ? (
            <MicNote
              text={MIC_WORDS.paused}
              action={{ label: 'Turn it on', onClick: () => void toggleMic() }}
              testId="call-mic-paused"
            />
          ) : silent && isMicrophoneEnabled ? (
            <MicNote
              text={MIC_WORDS.silent}
              action={{ label: MIC_WORDS.pickAnother, onClick: () => setMicMenu(true) }}
              testId="call-mic-silent"
            />
          ) : talkingMuted && !isMicrophoneEnabled ? (
            <MicNote
              text={MIC_WORDS.talkingMuted}
              action={{ label: 'Unmute', onClick: () => void toggleMic() }}
              testId="call-talking-muted"
            />
          ) : null
        ) : null}
        {webinar && !mine.publish.microphone ? (
          <p
            className="mx-auto max-w-[560px] px-4 pt-2 text-center text-[12.5px] text-text-3"
            data-testid="call-watch-only"
          >
            {WEBINAR_WORDS.watchOnly}
          </p>
        ) : null}
        <nav
          className="flex flex-none items-center justify-center gap-1.5 overflow-x-auto px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:gap-2"
          aria-label="Call controls"
        >
          {mine.publish.microphone ? (
            <div className="flex flex-none items-center rounded-full bg-[#2c3139]">
              <MicMenu
                room={room}
                track={micTrack}
                open={micMenu}
                onOpenChange={setMicMenu}
                onPicked={() => {
                  // A new microphone for one that had trouble, or was paused: turned on.
                  if (troubles.mic || paused)
                    void turnMicOn().catch((e: unknown) => troubles.report(e, 'microphone'));
                }}
                onError={(e) => troubles.report(e, 'microphone')}
              />
              <Control
                label={micOn ? 'Turn off microphone' : 'Turn on microphone'}
                off={!micOn}
                alert={!!troubles.mic}
                onClick={() => {
                  // Their microphone has trouble: the steps come back, and it tries once more.
                  if (troubles.mic) troubles.setOpen(true);
                  void toggleMic();
                }}
                testId="call-mic"
              >
                {micOn ? <Mic size={19} /> : <MicOff size={19} />}
              </Control>
            </div>
          ) : null}
          {mine.publish.camera ? (
            <Control
              label={isCameraEnabled ? 'Turn off camera' : 'Turn on camera'}
              off={!isCameraEnabled}
              onClick={toggleCamera}
              testId="call-camera"
            >
              {isCameraEnabled ? <Video size={19} /> : <VideoOff size={19} />}
            </Control>
          ) : null}
          {mine.publish.screen && canShareScreen() ? (
            <Control
              label={isScreenShareEnabled ? 'Stop sharing your screen' : 'Share your screen'}
              active={isScreenShareEnabled}
              onClick={() => void toggleShare()}
              testId="call-share"
            >
              <MonitorUp size={19} />
            </Control>
          ) : null}
          {blurs && isCameraEnabled ? (
            <Control
              label={blur ? 'Stop blurring your background' : 'Blur your background'}
              active={blur}
              onClick={() => onBlur(!blur)}
              testId="call-blur"
            >
              <Sparkles size={19} />
            </Control>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Send a reaction"
                title="Send a reaction"
                className={controlClass()}
                data-testid="call-react"
              >
                <SmilePlus size={19} />
              </button>
            </DropdownMenuTrigger>
            {/* Menus open outside the call's dark frame, so each says dark itself. */}
            <DropdownMenuContent
              align="center"
              side="top"
              className="flex min-w-0 gap-1 p-1.5"
              data-theme="dark"
            >
              {VIDEO_CALL_REACTIONS.map((emoji) => (
                <DropdownMenuItem
                  key={emoji}
                  className="h-10 w-10 justify-center px-0 text-[22px]"
                  aria-label={`React with ${emoji}`}
                  onSelect={() => react(emoji)}
                >
                  {emoji}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Control
            label={hand === 'up' ? 'Lower your hand' : 'Raise your hand'}
            active={hand === 'up'}
            onClick={toggleHand}
            testId="call-raise-hand"
          >
            <Hand size={19} />
          </Control>
          <Control
            label={cc ? VIDEO_CALL_WORDS.captionsOff : VIDEO_CALL_WORDS.captionsOn}
            active={cc}
            onClick={() => setCc(!cc)}
            testId="call-captions-button"
          >
            {cc ? <Captions size={19} /> : <CaptionsOff size={19} />}
          </Control>
          <Control
            label="People"
            active={panel === 'people'}
            badge={team ? asking : webinar ? undefined : people.length}
            badgeTone={team && asking ? 'warning' : 'plain'}
            onClick={() => setPanel(panel === 'people' ? null : 'people')}
            testId="call-people-button"
          >
            <Users size={19} />
          </Control>
          {team ? (
            <Control
              label={POLL_WORDS.panel}
              active={panel === 'poll'}
              onClick={() => setPanel(panel === 'poll' ? null : 'poll')}
              testId="call-poll-button"
            >
              <ListChecks size={19} />
            </Control>
          ) : null}
          <Control
            label="Chat"
            active={panel === 'chat'}
            badge={unread}
            badgeTone="warning"
            onClick={() => setPanel(panel === 'chat' ? null : 'chat')}
            testId="call-chat-button"
          >
            <MessageSquare size={19} />
          </Control>
          {team ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex h-11 flex-none items-center gap-2 rounded-full bg-[#c43335] px-4 text-[14px] font-medium text-white hover:brightness-95"
                  data-testid="call-leave"
                >
                  <PhoneOff size={18} />
                  Leave
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" data-theme="dark">
                <DropdownMenuItem onSelect={onLeave} data-testid="call-leave-only">
                  {VIDEO_CALL_WORDS.leaveOnly}
                </DropdownMenuItem>
                <DropdownMenuItem
                  danger
                  onSelect={() => setConfirmEnd(true)}
                  data-testid="call-end-for-everyone"
                >
                  {VIDEO_CALL_WORDS.endForEveryone}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <button
              type="button"
              onClick={onLeave}
              className="inline-flex h-11 flex-none items-center gap-2 rounded-full bg-[#c43335] px-4 text-[14px] font-medium text-white hover:brightness-95"
              data-testid="call-leave"
            >
              <PhoneOff size={18} />
              Leave
            </button>
          )}
        </nav>
      </div>
      <Dialog open={confirmEnd} onOpenChange={setConfirmEnd}>
        <DialogContent
          title={VIDEO_CALL_WORDS.endForEveryoneConfirm}
          description={VIDEO_CALL_WORDS.endForEveryoneHow}
        >
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button
              variant="danger"
              loading={ending}
              onClick={() => void end()}
              data-testid="call-end-confirm"
            >
              {VIDEO_CALL_WORDS.endForEveryone}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={confirmAiOff} onOpenChange={setConfirmAiOff}>
        <DialogContent
          title={`${VIDEO_CALL_WORDS.aiTurnOff}?`}
          description={VIDEO_CALL_WORDS.aiOffConfirm}
        >
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button
              variant="danger"
              loading={turningAi}
              onClick={() => void turnAi(false)}
              data-testid="call-ai-notes-off-confirm"
            >
              Turn off AI notes
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const aiPillClass = (on: boolean) =>
  cn(
    'inline-flex flex-none items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium',
    on ? 'bg-accent-soft text-accent-text' : 'bg-[#2c3139] text-text-3',
  );

/** A caption on screen: when it last changed, so finished ones can go after a moment. */
type ShownCaption = VideoCallCaption & { readonly at: number };

/** How long a finished caption stays, and one still being heard that stopped changing. */
const CAPTION_STAYS_MS = 6_000;
const CAPTION_STALE_MS = 10_000;

/**
 * The listener's captions, while CC is on: the newest few, each replaced as its words firm up. The listener is
 * unseen, so its messages come from nobody in the room; one from someone in the room isn't a caption.
 */
function useCaptions(on: boolean): readonly ShownCaption[] {
  const [lines, setLines] = useState<ShownCaption[]>([]);
  const want = useRef(on);
  want.current = on;
  useDataChannel(VIDEO_CALL_CAPTIONS_TOPIC, (msg) => {
    if (!want.current || (msg.from && msg.from.identity !== LISTENER_IDENTITY)) return;
    const c = captionOf(msg.payload);
    if (!c) return;
    setLines((now) => [...now.filter((x) => x.id !== c.id), { ...c, at: Date.now() }].slice(-3));
  });
  useEffect(() => {
    if (!on) {
      setLines([]);
      return;
    }
    const t = setInterval(() => {
      const now = Date.now();
      setLines((list) => {
        const keep = list.filter(
          (x) => now - x.at < (x.final ? CAPTION_STAYS_MS : CAPTION_STALE_MS),
        );
        return keep.length === list.length ? list : keep;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [on]);
  return lines;
}

function CaptionLines({ lines, aiOn }: { lines: readonly ShownCaption[]; aiOn: boolean }) {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex flex-col items-center gap-1 px-4"
      aria-live="polite"
      data-testid="call-captions"
    >
      {lines.length ? (
        lines.map((l) => (
          <p
            key={l.id}
            className="max-w-[720px] rounded-md bg-black/75 px-3 py-1.5 text-[15px] leading-snug text-white"
          >
            <span className="font-medium text-white/70">{l.name}: </span>
            {l.text}
          </p>
        ))
      ) : aiOn ? null : (
        <p className="max-w-[520px] rounded-md bg-black/75 px-3 py-1.5 text-center text-[13px] text-white/85">
          {VIDEO_CALL_WORDS.captionsNeedAi}
        </p>
      )}
    </div>
  );
}

/** An attendee brought on stage or sent back, in a webinar: said once, on their own page. */
function useStageNotice(on: boolean, onStage: boolean) {
  const was = useRef(onStage);
  useEffect(() => {
    if (!on || was.current === onStage) return;
    was.current = onStage;
    toast(onStage ? WEBINAR_WORDS.youreOnStage : WEBINAR_WORDS.backInAudience);
  }, [on, onStage]);
}

/**
 * A webinar's attendee whose camera only the team may see: LiveKit sends it only to the team's pages, so it isn't
 * merely hidden. On stage, or with everyone seeing everyone, anyone may receive it. Said again as the team comes and
 * goes.
 */
function useCameraPrivacy(
  on: boolean,
  seenBy: 'everyone' | 'team',
  people: readonly Participant[],
) {
  const room = useRoomContext();
  const teamIds = people
    .filter((p) => !p.isLocal && roomRightsOf(p.attributes).kind === 'team')
    .map((p) => p.identity)
    .sort()
    .join(' ');
  useEffect(() => {
    if (!on) return;
    if (seenBy === 'everyone') room.localParticipant.setTrackSubscriptionPermissions(true);
    else
      room.localParticipant.setTrackSubscriptionPermissions(
        false,
        (teamIds ? teamIds.split(' ') : []).map((id) => ({
          participantIdentity: id,
          allowAll: true,
        })),
      );
  }, [room, on, seenBy, teamIds]);
}

/** "Dana raised their hand", for everyone else. */
function useHandsUp(on: boolean) {
  const room = useRoomContext();
  useEffect(() => {
    if (!on) return;
    const changed = (attrs: Record<string, string>, p: Participant) => {
      if (p.isLocal || attrs[VIDEO_CALL_ATTRIBUTES.hand] !== 'up') return;
      toast(`${p.name || 'Someone'} raised their hand`, { icon: '✋' });
    };
    room.on(RoomEvent.ParticipantAttributesChanged, changed);
    return () => {
      room.off(RoomEvent.ParticipantAttributesChanged, changed);
    };
  }, [room, on]);
}

/** Browsers hold sound back until the page is pressed; Join usually counts, but not always on a phone. */
function StartAudioPrompt() {
  const { mergedProps, canPlayAudio } = useStartAudio({ props: {} });
  if (canPlayAudio) return null;
  return (
    <div className="flex justify-center pb-1">
      <button
        type="button"
        onClick={mergedProps.onClick}
        className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-[13.5px] font-medium text-white"
        data-testid="call-start-audio"
      >
        <Volume2 size={16} />
        Turn on sound
      </button>
    </div>
  );
}

function Reactions({ floating }: { floating: readonly Floating[] }) {
  return (
    <div
      className="pointer-events-none absolute bottom-12 left-3 z-10 flex flex-col-reverse gap-1.5"
      aria-live="polite"
    >
      {floating.map((f) => (
        <FloatingReaction key={f.id} f={f} />
      ))}
    </div>
  );
}

function FloatingReaction({ f }: { f: Floating }) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setUp(true));
    return () => cancelAnimationFrame(t);
  }, []);
  return (
    <span
      className={cn(
        'flex w-fit items-center gap-1.5 rounded-full bg-black/55 py-1 pl-1.5 pr-2.5 text-[12.5px] text-white transition-all duration-[3800ms] ease-out',
        up ? '-translate-y-24 opacity-0' : 'translate-y-0 opacity-100',
      )}
      data-testid="call-reaction"
    >
      <span className="text-[22px] leading-none">{f.emoji}</span>
      {f.from}
    </span>
  );
}

function controlClass(opts: { off?: boolean; active?: boolean } = {}) {
  return cn(
    'relative inline-flex h-11 w-11 flex-none items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-white/60',
    opts.off
      ? 'bg-[#c43335] text-white hover:brightness-95'
      : opts.active
        ? 'bg-accent text-white'
        : 'bg-[#2c3139] text-white hover:bg-[#3a4049]',
  );
}

function Control({
  label,
  off,
  active,
  badge,
  badgeTone = 'plain',
  alert,
  onClick,
  testId,
  children,
}: {
  label: string;
  /** Microphone or camera off: red, as every call app shows it. */
  off?: boolean;
  /** Something they turned on (sharing, blur, a hand up, an open panel). */
  active?: boolean;
  badge?: number;
  badgeTone?: 'plain' | 'warning';
  /** Something's wrong with it (a blocked microphone): a "!" that says to press it. */
  alert?: boolean;
  onClick: () => void;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active ?? (off === undefined ? undefined : !off)}
      onClick={onClick}
      className={controlClass({ off, active })}
      data-testid={testId}
    >
      {children}
      {alert ? (
        <span
          className="absolute -right-0.5 -top-0.5 inline-flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#f0a93b] text-[12px] font-bold text-[#191d25]"
          aria-hidden
          data-testid={testId ? `${testId}-alert` : undefined}
        >
          !
        </span>
      ) : badge ? (
        <span
          className={cn(
            'absolute -right-0.5 -top-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-semibold',
            badgeTone === 'warning' ? 'bg-[#f0a93b] text-[#191d25]' : 'bg-white text-[#191d25]',
          )}
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
}

/**
 * The stand-in's call (`fake:` tickets): no video or sound to carry, so the screen says so. Leaving works, and the
 * team's panel works from the API, so the rest of a call's flow can be tried without LiveKit.
 */
/** What the team sees on top: the appointment's title, or who a call that isn't for one is with (part 5). */
function teamTitle(got: VideoCallGot | null, fallback: string): string {
  if (got?.appointment) return got.appointment.title;
  return got?.customer ? videoCallTitle(got.customer.name) : fallback;
}

function StandIn({ heading, team, onEnd }: CallRoomProps) {
  const { got, reload } = useVideoCall(team?.workspaceId ?? '', team?.callId ?? '', !!team);
  return (
    <div
      data-theme="dark"
      className="fixed inset-0 z-40 flex flex-col bg-[#0b0e13] text-text"
      data-testid="call-room"
    >
      <header className="px-4 py-2.5">
        <span className="text-[15px] font-medium" data-testid="call-title">
          {team ? teamTitle(got, heading.title) : heading.title}
        </span>
      </header>
      <div
        className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center"
        data-testid="call-stand-in"
      >
        <Avatar name={heading.title} size="lg" />
        <p className="max-w-[420px] text-[13.5px] text-text-2">{VIDEO_CALL_WORDS.standIn}</p>
        {team && got ? (
          <div className="w-full max-w-[420px] text-left">
            {got.people
              .filter((p) => p.state === 'waiting' && p.kind === 'guest')
              .map((p) => (
                <StandInAsking
                  key={p.id}
                  name={p.name}
                  personId={p.id}
                  team={team}
                  reload={reload}
                />
              ))}
          </div>
        ) : null}
      </div>
      <nav className="flex justify-center pb-4">
        <button
          type="button"
          onClick={() => onEnd('left')}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-[#c43335] px-4 text-[14px] font-medium text-white"
          data-testid="call-leave"
        >
          <PhoneOff size={18} />
          Leave
        </button>
      </nav>
    </div>
  );
}

function StandInAsking({
  name,
  personId,
  team,
  reload,
}: {
  name: string;
  personId: string;
  team: TeamSide;
  reload: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-1.5 text-[13.5px]">
      {VIDEO_CALL_WORDS.askingToJoin(name)}
      <Button
        size="sm"
        onClick={() =>
          void actOn('admit', { workspaceId: team.workspaceId, callId: team.callId, personId })
            .then(reload)
            .catch((e: unknown) => toast.error(errorMessage(e)))
        }
      >
        {VIDEO_CALL_WORDS.letIn}
      </Button>
    </div>
  );
}
