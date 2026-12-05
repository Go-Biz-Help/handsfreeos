# HandsFreeOS video calls (20261027013000, 20261027013300, 20261027013500, 20261027014600, 20261027019600, 20261027019800, 20261027019900, 20261027020000, 20261027020100, 20261027022000, 20261027022800)

HandsFreeOS's own Zoom-like calls. A calendar's Online place (or one service on it) can say **HandsFreeOS video
call**, and each appointment booked there gets its own call, with nothing for the business to connect. Customers
join from their own Join link in any browser, with no app and no sign-up; the team joins from the appointment. LiveKit
carries the video and sound.

Part 1, the call itself on the web, is built, and so is part 2, the AI hearing it: captions, "AI notes on", the
transcript on the appointment and today's After the call. So is part 3, the Sales Coach in the call: its cards beside
the video, and its write-up and score after. Part 4, the team's call screen in the phone app, is built too and reaches
phones with the next store build ("On the phone" below). So is part 5, calls any time: **Video call** on a customer's
page and in a conversation, and **Switch to video** during a phone call, send the customer their own link and open the
call ("Calls any time" below). A session's call is a **webinar**: up to 500 people, the presenter big and everyone
else watching, with a link anyone can use ("Webinars" below), and any call can carry **live polls**: questions and buttons that pop
up on customers' screens, asked by the team or by the AI when it hears them reach each one, with the answers landing
on their contacts, and everyone who came rated Hot, Warm or Cold for following up ("Live polls" and "Who to follow up
with" below;
`HANDSFREEOS_WEBINARS_IMPLEMENTATION_PLAN.md` is the plan they come from). Every business has calls on since 17 November 2026 (`20261027028400`, the owner's decision 16), and support can turn one off in /admin. Setting up LiveKit (the account, the worker's secrets and the
webhook) is "Video calls: LiveKit" in `docs/operations.md`.

## Where things are

| What                                         | Where                                                                                                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Tables, the /admin switch and the rate line  | `supabase/migrations/20261027013000_video_calls.sql`                                                                              |
| Rules and words both apps share              | `packages/core/src/meetings/video-calls.ts` (`VIDEO_CALL_WORDS`, `effectiveVideo`, `videoCallLinkOpens`)                          |
| Commands and the read                        | `packages/core/src/commands/video-call.ts`; the switch is `video-calls-switch.ts`                                                 |
| Where an appointment's call comes from       | `locationFor` in `packages/core/src/calendar/booking.ts`; the meeting job in `apps/worker/src/meetings/sync.ts`                   |
| LiveKit, and the stand-in                    | `apps/worker/src/video-calls/livekit.ts`, `fake.ts`, behind `provider.ts`                                                         |
| Tickets, the customer's Join, knocking       | `apps/worker/src/video-calls/routes.ts`                                                                                           |
| LiveKit's webhooks, acted on                 | `apps/worker/src/video-calls/reports.ts`; mute, remove and End for everyone in `handlers.ts`, from the events                     |
| The customer's page                          | `/j/<code>` (`apps/web/src/components/booking/join-session.tsx`), then `components/video-call/customer-call.tsx`                  |
| The call's own link                          | `/call/<id>` (`apps/web/src/app/call/[callId]/page.tsx`, `components/video-call/link-call.tsx`)                                   |
| The call screen                              | `apps/web/src/components/video-call/` (`call-room.tsx`, `call-stage.tsx`, `call-panels.tsx`, `pre-join.tsx`)                      |
| Join and who joined, on the appointment      | `apps/web/src/components/calendar/video-call-block.tsx`                                                                           |
| The Online place's choice                    | `LocationsModule` and `ServicesModule` in `apps/web/src/components/calendars/modules.tsx`                                         |
| The switch in /admin                         | `apps/web/src/components/admin/video-calls-block.tsx`                                                                             |
| The browser test                             | `apps/web/e2e/video-call.spec.ts`, on a real LiveKit server in CI                                                                 |
| The join and knock sounds                    | `call-sounds.ts` in the web's `components/video-call/` and the phone's `src/video-call/`; `scripts/video-call-sounds.mjs`         |
| Microphone trouble: causes, steps and words  | `packages/core/src/meetings/mic-help.ts` (`mediaTroubleOf`, `mediaHelp`, `MIC_WORDS`, the two judges)                             |
| Microphone trouble on the web                | `components/video-call/mic.tsx` (the box, the menu, the watch), used by `call-room.tsx` and `pre-join.tsx`; `devices.ts`          |
| What the AI heard, and the listener's list   | `supabase/migrations/20261027013300_video_call_words.sql` (`app.video_call_lines`, `video_calls_to_hear`)                         |
| The listener                                 | `apps/worker/src/media.ts` (the `media` process in `fly.toml`), `video-calls/listener.ts`                                         |
| Hearing each person, captions, lines         | `apps/worker/src/video-calls/hearing.ts`; LiveKit's media library only in `listener-room.ts`                                      |
| The transcript, once a stretch is over       | `video_call.keep_words` (core), queued by `onVideoCallEnded` in `apps/worker/src/video-calls/handlers.ts`                         |
| The coach in the call                        | `apps/worker/src/video-calls/coach.ts` (`CallCoach`, `finishCoaching`); `video_call.coach` (core)                                 |
| The coach's cards over the video             | `apps/web/src/components/video-call/call-coach.tsx` (the `call.panels` slot), in `coach-float.tsx`'s box                          |
| The phone's call screen                      | `apps/mobile/src/video-call/` (`phone-call.tsx`, `room.tsx`, `team-call.ts`), at `app/app/w/[workspaceId]/call/`                  |
| The coach's card on the phone                | `apps/mobile/src/addons/salescoach/call-card.tsx`, the phone registry's `CallCard`                                                |
| LiveKit in the phone's build                 | `apps/mobile/app.json` (its plugins and the camera and microphone words), `app.config.ts` (no screen share)                       |
| Calls any time: the link and the line        | `supabase/migrations/20261027014600_video_calls_any_time.sql`; `video_call.start` and `keepTimelineLine` (core)                   |
| Which call a customer's `/j/` link opens     | `apps/worker/src/video-calls/links.ts` (`resolveCustomerLink`); the start route in `video-calls/routes.ts`                        |
| Video call and Switch to video, on the web   | `apps/web/src/components/video-call/start-call.tsx`, used by `record-page.tsx`, `conversation-view.tsx` and `active-call-bar.tsx` |
| Video call and Switch to video, on the phone | `apps/mobile/src/video-call/start-call.tsx`, used by the customer's screen, the conversation and `call-sheet.tsx`                 |
| Notes from the call, on the timeline         | `components/video-call/call-notes.tsx` on the web, `src/video-call/call-notes.tsx` on the phone                                   |
| Webinars: columns, the door's lookup, sweep  | `supabase/migrations/20261027019600_webinar_room.sql`                                                                             |
| Webinars: who may send what, words           | `mayPublish`, `roomRightsOf`, `WEBINAR_WORDS` in `packages/core/src/meetings/video-calls.ts`; `rightsOf` in `video-call.ts`       |
| Webinars: the camera choice and the stage    | `video_call.set_attendee_video`, `video_call.stage` (core); LiveKit told in `apps/worker/src/video-calls/handlers.ts`             |
| Webinars: the link anyone can use            | `webinar.register` (`packages/core/src/commands/webinar.ts`), `apps/worker/src/http/webinar-door.ts`, the web's `/live/<key>`     |
| Webinars: starting now, missed it            | `apps/worker/src/video-calls/webinars.ts`                                                                                         |
| Webinars: the calendar's settings            | `WebinarSettings` in `apps/web/src/components/calendars/modules.tsx` (`locations.webinar` in the calendar's config)               |
| Live polls: tables                           | `supabase/migrations/20261027019700_live_poll_kinds.sql`, `20261027019800_live_polls.sql`                                         |
| Live polls: rules, the pop-up, the totals    | `packages/core/src/meetings/polls.ts`; what a poll may ask is `pollProblems` in `forms/definition.ts`                             |
| Live polls: commands and reads               | `packages/core/src/commands/video-call-poll.ts`                                                                                   |
| Live polls: the room told, the jobs          | `apps/worker/src/video-calls/polls.ts`; the customer's routes in `video-calls/routes.ts`                                          |
| Live polls: the pop-up and the team's panel  | `components/video-call/poll-popup.tsx`, `poll-panel.tsx`, placed by `call-room.tsx`                                               |
| Live polls: the AI asking, in the call       | `apps/worker/src/video-calls/poll-cues.ts`, made by `listener.ts`; `videoCallPollCueState` (core)                                 |
| Live polls: when-to-ask phrases by the AI    | `apps/worker/src/forms/poll-cue-routes.ts`; the editor's side in `apps/web/src/lib/forms/poll-cues.ts`                            |
| Slides: the rules, the message and the words | `packages/core/src/meetings/slides.ts`; `video_call.slide` in `commands/video-call-poll.ts`                                       |
| Slides: telling the room                     | `apps/worker/src/video-calls/slides.ts` (and `reports.ts` for someone coming in), drawn by `documents/pages.ts`                   |
| Slides: on the stage and turning them        | `components/video-call/slides.tsx`, `call-stage.tsx`; the editor's card in `components/forms/poll-slides.tsx`                     |
| Who to follow up with: the table             | `supabase/migrations/20261027020100_webinar_leads.sql` (`app.video_call_leads`)                                                   |
| Points, Hot, Warm or Cold, and the words     | `packages/core/src/meetings/leads.ts`; a poll's `leads` and `live.points` in `forms/definition.ts`                                |
| Scoring, the AI's lines, outcomes, the list  | `packages/core/src/commands/video-call-leads.ts`                                                                                  |
| After the call: the lines and the texts      | `apps/worker/src/video-calls/leads.ts`, started from `videoCallPollsFinishJob` in `video-calls/polls.ts`                          |
| Hot after a webinar, on Home                 | `packages/core/src/attention/detectors/webinar-hot.ts`, `attention/load-webinar.ts`                                               |
| The AI suggesting points, drafting a poll    | `apps/worker/src/forms/poll-draft-routes.ts`; the editor's side in `apps/web/src/lib/forms/poll-leads.ts`                         |
| The editor's cards, and the ranked list      | `components/forms/poll-leads.tsx`, `poll-draft.tsx`; `components/calendar/webinar-leads.tsx` on the appointment                   |
| What a call used: each connection            | `supabase/migrations/20261027022000_video_call_connections.sql` (`app.video_call_connections`); `video_call.data`, `.listener`    |
| What a call used: measuring and reporting    | `packages/core/src/meetings/call-data.ts` (`watchCallData`); `components/video-call/call-data.ts`, the phone's `call-data.ts`     |
| What a call used: the report, checked        | `POST /public/calls/data` in `apps/worker/src/video-calls/routes.ts` (`readTicket` in `livekit.ts`)                               |
| The chat's links, pressable                  | `chatLinkParts` in `packages/core/src/meetings/chat-links.ts`; `ChatText` in `video-call/chat-text.tsx`, web and phone            |
| The chat, kept: the table and the commands   | `supabase/migrations/20261027022800_video_call_chat.sql`; `packages/core/src/commands/video-call-chat.ts`                         |
| The chat, kept: each screen's report         | `call-chat.ts` on the web and the phone; `POST /public/calls/chat` in `apps/worker/src/video-calls/routes.ts`                     |
| The chat, read back                          | `components/video-call/call-chat-log.tsx` (appointment and the call's notes); `CallChat` in the phone's `calendar/meeting.tsx`    |
| The chat in the AI's notes and to the coach  | `video_call.keep_words` in `commands/video-call.ts`; the coach's from `listener-room.ts` (`CallHearing.typed`) and `coach.ts`     |
| Marks on a shared screen: rules and board    | `packages/core/src/meetings/screen-marks.ts` (`MarksBoard`, `MarksStore`, `markFrom`, `SCREEN_MARK_WORDS`)                        |
| Marks on a shared screen: drawn and made     | `components/video-call/screen-marks.tsx`, placed by `call-stage.tsx`; the phone's `src/video-call/screen-marks.tsx`               |

## How a call goes

1. **Booked.** An online appointment whose place (or service) says HandsFreeOS video call gets its call from the
   worker's meeting job (`video_call.open`), and the appointment's link becomes the team's way in, `/call/<id>`. The
   customer's confirmation, reminders and change notices carry their own Join link, `/j/<code>`, instead.
2. **The customer opens their link.** It opens the call itself from an hour before the start until the end, and for
   as long after as the call is still going (`videoCallLinkOpens`). They see the business's name, logo and colour, a
   camera and microphone check with the name on their booking filled in, and **Join**. A link opened inside
   Facebook's or Instagram's own browser is told to open in Safari or Chrome.
3. **Getting in** (the owner's 6a). A customer on their own link goes straight in once someone from the team is in
   the call. Until then they see "Dana will be right with you", their page asks again every few seconds, and the
   people on the appointment get a push. Anyone else on the call's link asks to be let in, and the team lets them in
   or turns them away.
4. **The team joins** with **Join video call** on the appointment, which opens `/call/<id>` in a tab of its own, or
   with **Join** on the appointment in the phone app, which opens the call screen there (part 4). The push about
   someone waiting opens the call too. Someone signed in who can't see the appointment asks to be let in like anyone
   else.
5. **In the call:** camera, microphone, screen share from a computer, chat (its links and email addresses can be
   pressed), background blur, reactions and raise hand. The team can let people in, turn them away, mute or remove
   someone, and end the call for everyone. A dropped connection reconnects on its own; a second tab or phone takes
   over from the first.
6. **The AI listens** (part 2) while the call's AI notes are on, which they are unless the team turns them off for
   that call. The worker's listener joins unseen and hears each person's microphone on its own. Each person's sound
   goes to Deepgram only while they talk. The words go to everyone as captions (CC) and are kept as lines, each with
   who said it. Everyone sees **AI notes on**.
7. **The coach** (part 3), in a business with AI Sales Coach, for someone on the team it's on for. What the listener
   hears goes to it line by line, as a Zoom meeting's transcript does. Its cards float over the video, under the
   camera to start with, and the call is written up and scored once it's over.
8. **After.** The appointment lists who joined and for how long, a customer's attendance is marked from whether they
   were really in, and everyone's minutes go on the business's balance as one line, `video.minute`. A minute after
   the call ends, what the AI heard becomes the appointment's transcript. Today's After the call starts from it, as
   with Zoom: the summary, tasks, a follow-up email and record changes, each waiting for a person.

A call that isn't for an appointment (part 5) starts with **Video call** or **Switch to video** instead of a booking,
and ends as its own line on the customer's timeline instead of on an appointment. Steps 3 and 5 to 7 are the same.

## The owner's decisions (2026-10-27)

The owner answered the 16 questions with "all picks except 12b". These are settled; ask before going against one.

| #   | Decision                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------- |
| 1   | LiveKit carries the video.                                                                                    |
| 2   | It's called "HandsFreeOS video call" in HandsFreeOS. Customers see the business's own name, never this.       |
| 3   | Customers see the business's name, logo and colour, with a small "Powered by HandsFreeOS".                    |
| 4   | It's the default for new Online places and ones with no link; Zoom, Meet and pasted links stay as they are.   |
| 5   | Calls start from booked appointments, a customer's page, a conversation, and Switch to video on a phone call. |
| 6   | A customer on their own link goes straight in once the team is there; anyone else waits to be let in.         |
| 7   | Up to 10 people on camera; bigger sessions come later with a presenter-and-audience view.                     |
| 8   | The AI listens on every call, after the notice; the host can turn it off for one call.                        |
| 9   | The notice is on the booking page, in the confirmation and before joining; joining is agreeing.               |
| 10  | No recording, just the words.                                                                                 |
| 11  | A CC button with live captions for everyone.                                                                  |
| 12  | Screen share (from a computer), chat, background blur, reactions and raise hand.                              |
| 13  | The team joins in the HandsFreeOS app too, with the coach's cards; that needs a new store build.              |
| 14  | The business pays on its usage balance at 1.5×.                                                               |
| 15  | Nothing else in the first version.                                                                            |
| 16  | Test businesses first; every business once parts 1 to 3 are in. Done 17 November 2026 (`20261027028400`).     |

The build order: (1) the call on the web; (2) the AI hears it: the listener, captions, the transcript and today's
After the call, the notice, AI notes on or off for one call; (3) the Sales Coach in the call; (4) the phone app;
(5) calls any time, from a customer's page, a conversation or a phone call; (6) later: big sessions, recordings,
joining by phone, team-only meetings.

## Rules worth knowing before changing anything

- **Only the worker talks to LiveKit.** It alone holds LiveKit's three values; the API refuses to start with any
  `LIVEKIT_*` in its environment, and the web build must never carry them. Nobody gets into a room without a ticket
  the worker signed, and it signs one only once core's commands say the person may come in.
- **Every change is a command,** LiveKit's reports included: `video_call.joined`, `.left` and `.finished` keep who
  was in and for how long. The worker tells LiveKit about a mute, a removal or End for everyone from the events those
  commands write, never from the request.
- **A person's identity in the room is their row of `app.video_call_people`.** The room is `hf-<call id>`. The AI's
  listener (part 2) is the one identity that isn't a row: it's never shown, counted or charged as a person.
- **Tickets last 15 minutes,** long enough to connect. Someone back on an old ticket after they were taken out or
  turned away is taken straight out again by `reports.ts`.
- **Who someone is to the call (`hfos.kind`) is a label for the screen, nothing more.** The team's powers come from
  commands with permissions: `video_call.join` needs `appointments.write`, and letting in, muting, removing and
  ending check the same. Nothing trusts what a page says about itself.
- **LiveKit's webhooks are checked against our key** (a signed token over the body), stored once per event id, and
  worked through in order. A room that isn't one of ours is answered and dropped.
- **A guest's request to come in is theirs alone.** Their page makes a random key and keeps it for the tab; the
  worker stores only its hash, so only that page can ask how it stands or come in on it.
- **The call's own link may be passed on,** so what it shows anyone who isn't on the team is the business's name and
  look, never the appointment's title or the customer.
- **Reactions and marks aren't kept,** and neither is video or sound (decision 10): they travel between the people
  in the call and go with it. **The chat is kept with every call,** whatever its AI notes (the owner, 3 November
  2026, "Kept on every call"): the team reads it on the appointment, and while AI notes are on the AI takes it in
  with what was said. What was typed while they were off never reaches the AI ("The chat, kept" below).
- **Background blur happens in the person's own browser,** before their camera is sent. Its model comes from its
  publisher's CDN the first time someone turns blur on, so a browser that can't fetch it simply can't blur.
- **Switching calls off doesn't take the choice away.** While a business has calls off, a place set to HandsFreeOS
  makes no call (`effectiveVideo`) and Settings says why. A call already made doesn't open: its own link says video
  calls aren't on for the business right now, and a customer's Join link says there's no online meeting yet.
- **Up to 10 people at once** (`VIDEO_CALL_MAX_PEOPLE`), the listener aside. The eleventh is told the call is full.

### The AI hearing the call (part 2)

- **The listener is the `media` process,** beside the worker in the same Fly app with the same secrets. It is not
  part of the worker's own process. It needs LiveKit and Deepgram. Without either it says so in its log and waits.
  LiveKit's media library (`@livekit/rtc-node`) is native code built only for glibc, which is why the worker's image
  is Debian. Only `listener-room.ts` imports it, so tests and the worker never load it.
- **It joins only what `private.video_calls_to_hear()` lists:** live calls with AI notes on, in a business with
  calls on. It checks the room first and joins only when someone is in it and no other listener is. It leaves once
  it's been alone 10 seconds, so an empty room closes.
- **One listener a call.** Every listener has the same identity (`hfos-listener`), so a second one joining replaces
  the first. The replaced one leaves the call to the other for a minute.
- **The listener is hidden, and its ticket can't publish sound or video,** only data (captions). Its ticket is
  signed by the worker like everyone's. It's never a row of the call's people, so it's never counted or charged as
  one.
- **Only talking is sent.** Each person's sound passes a voice gate (`GATE` in `hearing.ts`). Talking is sent with
  300 ms from before it and 1.2 s after, so Deepgram hears the pause that ends a sentence. Quiet is never sent, and
  Deepgram bills only what it's sent. The seconds sent go on the balance about once a minute as `speech.live.minute`.
  That's the same line as the phone's live speech.
- **Captions come only from the listener.** They travel on `hfos.captions`, a guess first and then the finished
  words. The screens show them with CC on. The listener is unseen, so its messages come from nobody in the room, and
  the call screen ignores that topic from anyone in it.
- **"AI notes on" is the room's metadata** (`hfos.ai`), which the listener sets as it joins. AI notes turned off
  clear it at once (`onVideoCallAiChanged`), and the listener leaves on its next look.
- **Lines are kept as they're heard,** a few at a time (`video_call.heard`), so a listener that restarts mid-call
  (a deploy) loses only its last few seconds. Each line's key carries the listener's own session, so a restarted
  listener's lines never clash with the last one's.
- **AI notes off forgets.** `video_call.set_ai` (the team's, `appointments.write`) deletes the lines heard so far in
  the same transaction, and `video_call.heard` keeps nothing for a call whose notes are off.
- **One transcript a stretch.** When the room closes, `video_call.ended` queues `video_call.keep_words` 20 seconds
  later, once the last lines are in. It makes the lines up to the stretch's end into the appointment's transcript
  (provider `handsfree`, kept once per stretch) and deletes them. Fewer than 15 words isn't kept: "Can you hear me?"
  is no conversation. A call that isn't for an appointment keeps its transcript on the call instead (part 5).
- **The transcript emits `appointment.transcript_ready`** exactly as Zoom's does, so After the call, the timeline's
  summary, the tasks it adds on its own and the suggestions need nothing of their own. The words themselves never go in an event or the
  activity log.
- **The notice** is on the booking page (`aiNotes` on a place or service), in the confirmation and reminders
  (`whereLine`), and on the page before joining, for the customer and for anyone on the call's link. Joining is
  agreeing (decision 9).

### The chat, kept (20261027022800)

The owner asked, on 3 November 2026, for HandsFreeOS to get the information people type in a call's chat as well as
what they say, and for the chat's links to open when pressed. Asked how, they picked "Kept on every call": the chat
is saved with the call even with AI notes off, and the AI uses it when they're on. What's typed (an email address, a
phone number, an address, a link) is no longer lost when the call ends.

- **Each screen reports what it sent.** The web's and the phone's chat send each message on LiveKit's chat topic
  (`VIDEO_CALL_CHAT_TOPIC`, `lk.chat`), and then post it to the worker's `POST /public/calls/chat` with the ticket
  they joined on (`call-chat.ts`, with LiveKit's id for the message). The worker reads who and which call off the
  ticket (`readTicket`), never off the message, so a message is only ever its sender's own; then `video_call.chat`
  keeps it in `app.video_call_messages`. The same message twice keeps one copy. The route always answers 204, so a
  page learns nothing from it.
- **Limits.** A message is 4,000 letters at most (`VIDEO_CALL_MESSAGE_MAX_CHARS`; the chat box sends 1,000), and one
  person keeps 500 in a call at most (`VIDEO_CALL_CHAT_MAX_PER_PERSON`), so someone flooding the chat can't fill it.
  Only someone let in, in the call or just gone, adds to it: someone taken out or turned away keeps nothing more.
- **The team reads it with the call** (`video_call.chat` the query, `records.read`): "Chat from the call · 12",
  folded away under its count on the appointment (web and phone), and in Notes from the call on the timeline line
  of a call that wasn't for an appointment. Oldest first, each with who sent it and when, links pressable. A long
  webinar chat shows its first 1,000, and says how many more there were. It goes with the call: deleting the
  appointment deletes it.
- **The AI's notes take it in** when a stretch of the call is over (`video_call.keep_words`), while they're on: each
  message is a line of its own in the transcript, "Dana (in the chat): dana@example.com", never run into what they
  said (`videoCallTranscript`, `VIDEO_CALL_TYPED_MARK`), its line breaks made spaces. Each message is taken once,
  marked with the stretch that took it. Typed words count towards the 15 a transcript needs.
- **So everything made from the transcript has it:** the summary, the follow-up, and the new email or phone number
  After the call suggests for the customer (the review's instructions say a typed line counts as much as a spoken
  one). The coach hears each message as "(in the chat) …" live, from the listener, which reads the chat topic while
  it's in the room (`listener-room.ts`, `CallHearing.typed`; never captioned, never kept by the listener), and again
  from the table when the stretch's coaching finishes (`finishCoaching`). The live poll goes by what the team says
  only.
- **AI notes off never gives the AI the chat.** Turning them off (`video_call.set_ai`) forgets what was heard as
  before, and marks every message not yet taken as not the AI's (`VIDEO_CALL_CHAT_NOT_FOR_AI`); turning them back on
  does the same to what was typed while they were off. Those messages stay with the call for the team. With the
  notes off when a stretch ends, its messages are marked taken and no transcript is made.
- **The notices say "said and typed"**: before joining, on the booking page and beside the Join link. The chat
  itself says, before anyone writes, that messages are seen by everyone in the call and kept with it
  (`chatKept`). Turning AI notes off says the chat is still kept (`aiOffConfirm`).
- **Links in the chat can be pressed,** on the web and the phone, in the call and read back, from one copy
  (`chatLinkParts`): web addresses with or without `https://`, `www.` ones, bare ones on a common ending
  (`acme.com/quote`), and email addresses. Only http(s) pages and `mailto:` open, never another scheme, and never an
  address with a name before its host (`https://bank.com@else.com`). On the web a page opens in a new tab, with no
  referrer.

### The coach in the call (part 3)

- **Each stretch of the call is a live meeting** (`app.live_meetings`, provider `handsfree`, the stretch's LiveKit
  room id as its meeting id) of the one person on the team it's coached for. Add-ons that listen (`liveCalls`) hear
  it as they hear a Zoom meeting, so the coach needs nothing of its own for our calls. Nobody claims it: the call
  knows who's in it.
- **Who's coached:** the first person on the team in the call that an add-on listens for (`liveListenersFor`), the
  host first, then whoever joined first. `video_call.coach` makes the live meeting only while the call is live, its
  AI notes are on and that person is in it. The customer is the one in the call, else the call's, else the
  appointment's first. While nobody in the call is coached, the listener asks again every 15 seconds.
- **The listener hands each line to the coach** as it's finished, the team's people on the team's side and everyone
  else on the customer's. Lines heard before it began (a rep who joined late, a listener that restarted) come first,
  from the lines kept so far.
- **The media process has the worker's services** (`services-env.ts`), so the coach thinks, bills and pushes there
  as it does on a phone call.
- **AI notes off forgets the coaching too.** The listener leaves, and the add-ons hear the end with nothing to keep
  (`forgotten`): the coach's call is stopped with no lines, its cards (which quote the customer) are deleted, and
  nothing is written up.
- **Leaving otherwise doesn't end it.** A listener that leaves (alone, a deploy, another listener took over) leaves
  the live meeting live, and the next listener carries on with the same one. When the stretch is over, the job that
  keeps its words (`video_call.keep_words`) first finishes any coaching still live from the lines kept, so the
  write-up has everything that was said.
- **The cards over the video** are the add-ons' `call.panels` slot, the same one above the phone's call bar. The
  call's page sits outside the business's pages, so it brings the business's add-ons, the person's permissions and
  the live updates along itself (`call-coach.tsx`). Only the team sees it.
- **The coach's box** (`coach-float.tsx`, the owner's picks of 12 Nov 2026) floats over the video, top middle, right
  under the camera, so reading it looks like looking at the customer. It stays over the video while Chat, People or
  Polls is open. Its bar moves it anywhere on the video (the grip moves it from the keyboard too, and a double-click
  puts it back), its corner makes it wider or taller, A− and A+ make its words smaller or bigger
  (`CALL_COACH_TEXT_SIZES`, by CSS `zoom`, so the words wrap again rather than spill), and it hides down to its bar.
  Every word of every card shows, wrapped onto more lines as it needs; the panel draws no edge of its own there
  (`framed`). Where it is and how big are kept in this browser (`hfos.call.coach`).
- **Pop out** (Chrome and Edge on a computer: Document Picture-in-Picture) moves the box into a window of its own
  that stays on top of every other one, as when the person switches to another app. It carries the page's look and
  the same live cards; the call shows where it went, with Back to the call, and leaving the call closes it. Popping
  out says to share a tab or a window, not the whole screen, since a whole screen would show it.

### On the phone (part 4)

- **Only the team joins in the app.** Customers and anyone else join on their links in a browser; the phones claim
  neither `/j` nor `/call` (`app.json`), so those links never open the app.
- **The same doors as the web's.** Join asks the worker for a ticket (`/v1/video-calls/join`, which runs
  `video_call.join`), the screen reads `video_call.get` every few seconds, and Let in, Turn away, Mute, Remove, End for
  everyone and AI notes off or on are the same commands. Nothing is kept on the phone, so
  `apps/sync/sync-config.yaml` is unchanged and a call needs signal.
- **Where it opens:** `videoCallAppPath`, `/app/w/<business>/call/<id>`. Join on the appointment opens it for a
  HandsFreeOS call (`callIdOfLink` reads the call from the appointment's link); Zoom and Meet still open their own
  apps. The push about someone waiting opens it too. On the web that path is a page that goes on to `/call/<id>`, so
  an older phone build, which doesn't know it, opens the browser and lands in the same call.
- **Before joining**, the screen says what the call is, who's waiting or in it already, and that AI takes notes when
  it does, with the microphone and camera to start with. Nothing turns on until Join; the phone asks for the camera
  and microphone the first time, and someone who said no is sent to Settings (`media.ts`).
- **In the call:** the person you're talking to fills the screen with you in the corner, more people share a grid,
  and a screen shared from a computer goes big. Microphone, camera, Flip, where the sound comes out (the iPhone's
  own picker; on Android speaker, phone or headphones), captions, People, Chat, and Leave or End for everyone. The
  screen stays awake while the call is open.
- **The coach's newest card sits over the top of the video** for someone with `salescoach.use`: the phone registry's
  `CallCard`, read from `salescoach.live` every 3 seconds, as the Live call screen does. Its whole title and words
  show, scrolling past most of the video's height; A− and A+ beside Got it make them smaller or bigger, kept on the
  phone (`salescoach.callTextSize`).
- **LiveKit loads with the first call** (`load-room.ts`), so the app doesn't start it, or its WebRTC, at launch.
- **While the app is open.** There's no background sound on an iPhone (no `audio` background mode) and no foreground
  service on Android, so the camera and microphone stop when the person leaves the app, and the call carries on when
  they come back. A call is something the phone is in front of you for.
- **A new store build,** because LiveKit's WebRTC is native code: the release run's fingerprint makes one rather than
  an over-the-air update. Until people update, Join on their phone opens the browser as before. The camera and
  microphone words, and what each Android permission is for, are in `apps/mobile/store/permissions.md`.

### Calls any time (part 5)

- **Video call** on a customer's page and in a conversation, and **Switch to video** on a phone call's bar (the call
  sheet on the phone), all run `video_call.start` through the worker's `/v1/video-calls/start`. It needs
  `appointments.write` and `inbox.use`, and the business must have calls on. In one change it makes the call, hosted
  by whoever pressed it, and sends the customer their own link as that person (`message.send`, so quiet hours, STOP
  and the conversation work as for any message). The screen then opens the call for them.
- **How the link goes** (`videoCallInviteChannel`): in a conversation, on its own channel; otherwise a text, else an
  email. A customer with both on the web or phone is asked which. Someone who texted STOP, or a business that can't
  text yet, gets the email. In quiet hours only a person's **Send the link anyway** sends a text, as in the composer.
- **The customer's own link is `/j/<key>`,** the same path as a booking's Join link. The key is 32 random letters and
  digits, and only its hash is kept (`link_key_hash`); a booking's link is 18 long, so `resolveCustomerLink` tells
  them apart by length. It opens the call for a day after it was made, and for as long as the call is going
  (`customerCallLinkOpens`); after that it says the call is over. Its page shows the business's name and look, never
  the customer's.
- **The customer goes straight in once the team is there** (the owner's 6a), as on an appointment: until then they
  wait, and whoever started it gets the push that someone is waiting.
- **The AI notice comes before joining** (decision 9): the link's message says AI takes notes, and so does the page
  before Join. A call is made with its AI notes on, and the host can turn them off for that call as usual.
- **Its own line on the timeline:** "Dana had a video call · 12:04" (`keepTimelineLine`), written when the first
  stretch ends and kept up to date by later ones, timed by the customer's own time in the call. The AI's summary
  becomes the line's body, and **Notes from the call** on it opens After the call and the transcript.
- **Transcripts and After the call** belong to an appointment or to one of these calls (`video_call_id`, exactly one
  of the two). The transcript emits `appointment.transcript_ready` with the customer and no appointment, so the
  summary and suggestions need nothing new. Search never reads transcripts (decision 15).
- **The phone asks `workspace.get` whether calls are on,** once while the app is open, since nothing about calls is
  kept on the phone. `apps/sync/sync-config.yaml` is unchanged.

### Webinars (20261027019600)

The owner's answers of 29 October 2026 are in `HANDSFREEOS_WEBINARS_IMPLEMENTATION_PLAN.md`; this is part 1 of it.

- **A session's call is a webinar** (`video_calls.format`), set when the call is made (`madeAs`) and never changed.
  Everything else stays a meeting. A webinar holds 500 (`WEBINAR_MAX_PEOPLE`), a meeting 10; the room's size is set
  by the first ticket used in it.
- **What each person may send is in their ticket** (`rightsOf` → `video_call.join`, `.enter` and `.knock_status` →
  the worker's ticket). The team sends everything. Attendees are muted with no screen share, and get a camera only
  when the camera choice allows one. Someone brought on stage (`video_call.stage`, three at most, never the team)
  talks and is on camera. LiveKit holds them to it: the ticket's `canPublishSources`, and on a change the worker's
  `updateParticipant` from the event, which also stops anything they may no longer send.
- **The same rights are attributes** (`hfos.format`, `hfos.video`, `hfos.stage`), read back with `roomRightsOf` by
  every page and the phone, so the buttons match what LiveKit allows. The worker updates them with the permissions.
- **The camera choice** (`video_calls.attendee_video`: off, team, everyone) starts from the calendar's
  `locations.webinar.attendeeVideo` and is the team's to change in the call. With **team**, an attendee's own page
  lets only the team's identities receive their camera (LiveKit's track subscription permissions): enforced by
  LiveKit, not just hidden.
- **The layout** (`call-stage.tsx`): a shared screen big, else whoever on stage spoke last; the rest of the team and
  anyone on stage beside it; attendees' cameras, when this page may see them, in a strip of 12 at most.
- **Attendees never see each other's names:** their People panel lists who's presenting and how many are watching,
  raised hands are toasted to the team only, and an attendee's name in the room starts as their first name.
- **Waiting for the team** gives one push for the crowd every ten minutes, not one per person.
- **The link anyone can use** (`/live/<key>`, 24 public letters and digits in `door_key`) shows the webinar and a
  door form. `webinar.register` books a seat on the session exactly as the booking page does (matching, consent,
  the session caps; up to 500 bookings an hour on a sessions calendar). Only a customer made from that very form gets
  their own Join link back; anyone already on file is sent theirs (`webinar.join_link`), so typing someone else's
  details gets nobody in as them. A webinar that asks for payment points to the booking page instead.
- **Starting now** (`webinar.starting`, every minute): webinars that started in the last 15 minutes
  (`private.webinars_starting`) text, else email, each person booked who isn't in yet their own Join link, then
  `video_call.starting_told` marks the call so it goes once. Off with the calendar's `webinar.startingNow`.
- **Missed it:** `attendee.no_show` on a webinar queues `webinar.missed`, which waits out quiet hours and tells them
  when the next session on the calendar with seats is, with its link anyone can use, unless they've booked a later
  one already. Off with `webinar.missedFollowUp`. The replay joins it once replays exist.

### Scheduling a webinar (owner, 30 October 2026)

The owner asked for a webinar calendar type, for one webinar or a repeating one, and for a webinar to be made without
a webinar calendar, making the calendar at the same time.

- **A webinar calendar** is Fixed sessions on a HandsFreeOS video call (`isWebinarCalendar` in
  `packages/core/src/calendar/webinars.ts`). The **Webinar** preset makes one: sessions, the HandsFreeOS place, 500
  seats, a waitlist, one hour, and staff repeats up to 52 (a weekly webinar for a year). Settings → Calendars → New
  calendar offers it while the business has video calls on.
- **`webinar.schedule`** (risk 2, appointments.write) takes a name, the start, length, presenter, seats and a repeat:
  none, every week, every 2 weeks, or every month on the same weekday ("the 2nd Tuesday", `monthly_nth`), 2 to 52
  dates. It goes on the calendar asked for, else the business's webinar calendar (an active one first, then the
  oldest). With none, it makes one called **Webinars** from the preset, with the person scheduling presenting, and
  turns it on. Making one needs calendars.manage; anyone else is told who can (`no_webinar_calendar`). A calendar
  that isn't a webinar one is refused (`not_a_webinar_calendar`), and so is everything while video calls are off.
- **The dates go through `session.publish` or `series.create`** (`executeCommandWithin`), with their own rules and
  events. Warnings (outside hours, busy, time off) ask once for every date: a repeat with only warnings in the way is
  refused whole as `needs_confirmation`, and "Publish anyway" books over them (`series.create`'s
  `acknowledgeWarnings`). Dates with a hard conflict are skipped and listed.
- **On the web**, New webinar sits beside New appointment on the Calendar page (a video button on the phone-width
  agenda). It shows a Calendar choice only when there are two webinar calendars or more, and opens the first date
  after, with its link anyone can use. New appointment on a Fixed sessions calendar publishes a date too, with its
  name and seats.
- **The phone app** doesn't schedule webinars yet; it shows them on the calendar like any session.

### Live polls (20261027019700, 20261027019800)

Part 2 of `HANDSFREEOS_WEBINARS_IMPLEMENTATION_PLAN.md`. Any HandsFreeOS call can carry one; a webinar is where it
matters.

- **A poll is a form** made as a **Live poll** (`mode = 'poll'`, "Live polls" in `docs/forms.md`). A call picks one
  (`video_calls.poll_form_id`, `video_call.set_poll`); a session's call starts with its calendar's
  (`locations.webinar.pollFormId`), taken only while that form is a live poll and not archived.
- **One question is up at a time.** The team asks from the poll panel (`video_call.poll_open`, Ask now); asking
  another closes the one that's up (`replaced`). A question asked once isn't asked again; one skipped
  (`video_call.poll_skip`) can be. Each asking is a row in `app.video_call_polls`, one per call and question, and a
  unique index keeps one open per call.
- **It closes** when its time is up (`liveOf(q).seconds`, 60 by default; the worker's `video_call.poll_close` job at
  `closes_at`, which leaves alone a question asked again since), once 90% of the customers in the call answered
  (`closesEarly`: the answer that gets it there closes it, in the same transaction), or on the team's Close.
- **The room is told by the worker, from the events,** on LiveKit's `hfos.polls` data topic. Pages trust a poll
  message only when LiveKit delivered it with nobody's name on it, which is how the server's messages arrive, so
  someone in the call sending the same topic is ignored. A page that joins late, or comes back after a drop, asks
  `GET /public/join/<token>/poll` what's up.
- **Answers come in on the customer's own Join link** (`POST /public/join/<token>/poll`, `video_call.poll_answer`).
  The first answer to a question stands; one sent after closing gets "closed" back (a few seconds' grace for answers
  already on their way). Only someone in the call answers, as themselves: their seat is their contact.
- **Each person's answers are one form response on their contact** (`form_responses.video_call_id`, one per call,
  form and person), filled in as the questions come with the ordinary `form_answers`, so Results, the timeline and
  the record read them unchanged. When a stretch of the call ends, `video_call.polls_finish` (10 seconds later, for
  late answers) sends each sheet, so `form.submitted` starts the workflows on "Somebody answers a form".
- **Totals** go to the team's panel live (`video_call.polls`, read every 2 seconds while a question is up), and to
  everyone after closing only when the question says **Show everyone the totals when it closes**. What people typed
  and who pressed a button are the team's alone.
- **A button** (`type = 'button'`) is pressed as its answer (`true`). **Book** opens the calendar's booking page, a
  **link** opens its https page in a new tab, and **talk to someone** just tells the team.
- **A poll can't be filled in anywhere else:** it has no public page, the AI teammate can't ask it, the phone's Forms
  list leaves it out, and `form_response.*` refuses it (`form_is_poll`).

#### The AI asking (20261027019900)

Part 3 of the plan: the owner's 10, 12, 13 and 19.

- **It hears the team only.** The listener hands each finished line to `CallPollCues` (`poll-cues.ts`), which keeps
  the team's (`video_call_people.kind = 'team'`) and drops everyone else's, someone on stage included. So the AI
  asks only in a call it hears: AI notes on. The panel says so when they're off.
- **A quick model decides** (the calls' model, `voiceAi`, thinking off): the newest team line and the three before
  it, against the questions not asked yet, each with its kind, choices and **when-to-ask phrases** (`live.cues`). It
  answers sure, fairly or no, with a one-line reason. A call with no published poll, or the AI off, never reaches it,
  and neither does a line while a question is up, in the 20 seconds after one closed, or under a dozen letters. One
  question to the model at a time per call; its tokens go on the business's AI as `meetings`, and an empty budget or
  balance stops it for ten minutes.
- **Sure** pops the question up as the system (`video_call.poll_open`, `opened_by = 'ai'`), when the call's
  `poll_ai` is `ask`. Core holds the AI to it: `poll_ai_off`, `poll_question_open` (it never takes one down),
  `poll_too_soon` and `poll_skipped` (a question the team skipped is theirs), and the matcher lets a refusal go.
- **Fairly sure**, or sure while `poll_ai` is `suggest`, sends `{t: 'suggest'}` on `hfos.polls` to the team's
  identities only (LiveKit's `destinationIdentities`), at most once per question every two minutes. `PollOffer`
  shows **Ask now?** over the stage for 30 seconds, panel open or not; customers' pages ignore it anyway.
- **How far it goes** is `video_calls.poll_ai` (ask, suggest, off): from the calendar's `locations.webinar.pollAi`,
  changed in the panel (`video_call.set_poll_ai`).
- **A question whose moment passed** simply waits for the next time the team's words fit. In the last five minutes
  before the appointment's end, the panel lists those not asked yet with Ask now.
- **When-to-ask phrases** are written by the business, by the AI from the editor (**Write them for me** on a question,
  or for every question without any: `POST /v1/forms/ai/cues` on the worker, which saves nothing; the editor puts
  them in the draft as edits), or by the Assistant's form builder, which makes live polls with them.

#### Slides (20261027020000)

Part 4 of the plan: the presenter's slides inside HandsFreeOS, so nobody shares a screen, and the AI knows where in
the talk each question goes.

- **A poll holds the slides** as a PDF (`definition.slides = {fileId, name, pages}`, 100 pages and 25 MB at most),
  added in the forms editor's **Your slides** card: `form.begin_slides_upload`, the upload, `file.confirm`, then
  `set_form {slides}` in the draft like any edit, published with the poll. The file's record is the form (record type
  `form`): behind forms.manage, never tagged, on no timeline, and never deleted (`slides_file_kept`), since published
  versions still show it. A copied poll keeps its original's file.
- **Each question can go with a slide** (`live.slide`, counted from 1), picked by the business or by the AI: **Read
  the slides and write when to ask each question** sends the slides' words (what the worker read in the file, or the
  PDF itself when that isn't done yet) to `POST /v1/forms/ai/cues`, which gives each question its slide and phrases in
  the slides' own words. A slide the PDF doesn't have is a problem to fix before publishing.
- **The team shows them** from the Live poll panel (**Show slides**, Stop), then turns them with the bar over the
  stage or the arrow keys (Page Up and Page Down too, which presentation clickers send): `video_call.slide`, kept in
  `video_calls.slide` (null while they're down). Picking another poll takes them down.
- **The worker tells the room** each change (`video_call.slide_changed`) on `hfos.slides`, from the server, with links
  to a picture of the slide and of the next one that work for six hours. Pages are drawn as documents' are and kept
  beside the PDF (`pages-v1/`), the next one with each. Someone who comes in, or back after a reload, is told the slide
  that's up as LiveKit reports them joining. The slide takes the big place on everyone's stage, cameras beside it.
- **The AI uses them.** The matcher is told which slide is up and each question's slide, so a question near its slide
  is likelier; the words still decide. And when a slide comes up that a question not asked yet goes with, the team is
  offered it (**Ask now?**, "It goes with the slide that just came up"), unless the AI is off for the call.

#### Who to follow up with (20261027020100)

Part 5 of the plan: the owner's 11 and 20 to 23. After a call with a live poll, everyone who came is rated, the
hottest reached first.

- **Points** come from each answer (`live.points` on its question: "Points for each answer" in its settings), each
  button pressed (its `pressed`), and staying to the end (the poll's `leads.stayed`, 10 by default). The business sets
  them, or the AI suggests them all at once (**Suggest points for every question** in the poll's **Who to follow up
  with** card: `POST /v1/forms/ai/points` on the worker, which saves nothing).
- **Hot, Warm or Cold** from the points, at the poll's lines (`leads.hot`, 30 by default, and `leads.warm`, 10; Warm
  must be below Hot to publish). `scoreLead` in `meetings/leads.ts` is the one sum, read by the editor (the most anyone
  can get) and by the scoring.
- **Scored when the answers are sent:** the `video_call.polls_finish` job runs `video_call.score_leads` straight
  after, about ten seconds past the end. Each customer who came with a contact gets one `app.video_call_leads` row per
  call: points, rating, what they came from (`parts`), whether they stayed (still in within two minutes of the last
  teammate leaving) and their seconds. A call that goes again is scored again when it ends: only a changed rating is
  told again, and the AI's line stays only while the points are the same.
- **Each rating is told once:** `webinar.rated`, the workflow trigger **Somebody is rated after a webinar** (with
  **Rated** and **Webinar points** to branch on), and a line on their timeline ("rated them Hot after “Roofing
  webinar” · 42 points", what the points came from beneath it).
- **The AI's one line** on why (`video_call.lead_reasons`): one quick call per fifty people, the hot ones first, on
  the business's AI as `meetings`. It reads what they did and how long they stayed, never their points. With no
  budget or balance the lines are left out and nothing else waits.
- **What happens to hot ones** is the poll's `leads.hotAction`. **Just the list**; **the list, and a card on Home**
  (`webinar_hot`, one per hot one, until somebody writes or calls them, for three days); or **the AI teammate texts
  them**, the default. That's a `webinar.text_hot` job each, queued as soon as the hot ones' lines are in (or failed),
  so it goes within a minute or two of the end: the teammate's first message, with what they answered and its line,
  a draft to OK while it's on training wheels, held by quiet hours. Someone the team already wrote to is left alone;
  with no teammate, the teammate off, or a person on their conversation, the Home card asks a person instead. What
  became of it is the row's `outcome` (sent, drafted, card, skipped), set once.
- **The ranked list** is on the webinar's appointment, under the call (`video_call.leads`): hottest first, each with
  the AI's line (or what they did), how long they stayed and what became of the text.
- **The AI drafts a poll** too: **Draft the questions with AI** in the editor takes what the webinar is for, reads the
  poll's slides when it has them, and writes the questions and a closing button, each with points, when-to-ask phrases
  and a slide, plus the lines (`POST /v1/forms/ai/draft-poll`). They land in the draft as edits to read and change.

### What a call used (20261027022000)

The owner asked to charge each call for what it really used (thread "Charge video calls for real usage", plan doc
of 3 November 2026). LiveKit bills two things: every connection's minutes ($0.0005 a minute) and the data it sends
down to each one ($0.12 a GB). Its own report of each call needs its $500-a-month Scale plan, so HandsFreeOS measures
both itself.

The owner's answers (2026-11-03): **1** the AI listener's connection is charged too; **2** Billing & Usage shows the
price as a person-minute plus a GB ("Video calls: 0.075¢ a person per minute, plus 18¢ for each GB of video watched");
**3** each call's cost shows only in Billing & Usage, not on the appointment; **4** calls already charged stay as
they are; **5** sending smaller videos in big meetings comes later, after a month of real numbers.

Part 1, built, only measures. The balance is still charged the flat `video.minute` until part 2 prices calls from
what's kept here, once a week of it has been checked against LiveKit's bill. Part 3 shows each call's cost in Usage
& balance.

- **Every connection LiveKit tells of is a row** of `app.video_call_connections`: a person's (`video_call.joined`,
  once per participant sid, a reload's included) or the AI listener's (`video_call.listener`, from its own webhooks,
  which the route now lets through). It's closed when LiveKit says it left, or when the room closes with it open.
- **Each call screen measures what it downloads** with WebRTC's own counters: the transport's bytes received, else
  the chosen candidate pair's, else every stream's with headers (`bytesReceivedOf`). `watchCallData` reads them every
  15 seconds and reports every minute when the count grew, and once more as the screen goes (leaving, the tab
  closing, the phone app going to the background), from the last reading. A new participant sid starts from zero; a
  peer connection LiveKit replaced keeps what it counted.
- **A report speaks only for its own connection.** It comes with the ticket the screen joined on, which the worker
  signed: `readTicket` reads who and which room off it, accepting one that ran out up to 12 hours ago, since tickets
  last 15 minutes and calls last hours. `video_call.data` keeps it only for a connection of that person LiveKit told
  of, as the most it has said, and never past what 10 HD videos could carry in the time (130 MB a minute, with a
  minute's grace: `mostDownloadable`). Reports more than five minutes after the connection left are too late.
- **The web sends it as a beacon**, plain text, so it goes without a preflight from a business's own address and as
  the page closes. The phone sends JSON. The route answers 204 whatever it was, so it tells nothing about tickets.
- **Only the worker writes the rows**, and only people who can read the business's money see them.

### Marks on a shared screen (owner, 3 November 2026)

Someone watching a shared screen can point at it and draw on it, and everyone in the call sees it there: the person
sharing too, on their own screen's tile (unless that's hidden, "Your own shared screen" below). Controlling another person's screen waits for a desktop app or a browser
extension, the owner's call on 3 November 2026 ("Not yet" below).

- **Point and Draw** sit on the big shared screen for whoever may mark it. With **Point**, their pointer shows to
  everyone as a bright dot in their own colour with their name, and a click spreads a ring where they clicked. With
  **Draw**, they draw a line, to circle something. A line fades three seconds after its last point, like a laser
  pointer. Esc stops marking.
- **Who may mark**: anyone in a meeting; in a webinar, only the team. A page trusts LiveKit's own permissions on the
  sender for that (in a webinar only the team may share a screen), never the sender's attributes, which a page can
  change about itself.
- **The person sharing can turn marks off** for their screen with **Marks on** on its tile: everything on it goes, and
  the people watching see "Marks are off" instead of the tools. It's their attribute in the room (`hfos.marks`), so
  someone who comes in later sees it too.
- **Where on the screen** travels as a fraction of the shared picture, so a mark lands on the same spot whatever the
  size of each person's window, and never in the dark bands around the picture.
- **What travels**: the pointer at most 20 times a second and lossy, the newest place winning; clicks and lines
  reliably, a line a stretch at a time. It's tiny next to the video, and nothing is kept.
- **The person sharing is usually looking at what they share,** not at the call. A browser can't draw over their
  real screen, so while their call tab is hidden its title says who is pointing at their screen until they come back
  to it.
- **On the phone** the marks show on a shared screen the same way. Making them from the phone comes later.

### Your own shared screen (owner, 5 December 2026)

Someone who shares the call's own tab, the window it's in or the whole screen it's on would see the call inside
itself over and over, like two mirrors facing. So while what they share has the call in it, their own tile shows
"You're sharing your screen" instead of the share. Everyone else sees the share as usual. The owner chose this over
taking the call's tab out of the browser's share picker, so the picker is left as the browser has it.

- **Which shares count** is core's `ownShareRepeats` (`packages/core/src/meetings/own-share.ts`); the web asks the
  browser in `components/video-call/own-share.tsx`, used by the tile in `call-stage.tsx`.
- **A tab** counts only when it's this one. The call's tab gets a capture handle as the share starts (Chrome and Edge,
  the browsers that share tabs, have them; only HandsFreeOS's own pages may read it), and Chrome also names a share
  of the current tab as such. Another tab of the same window is shown as usual.
- **A window or a whole screen**: no browser says which one was picked, so it counts when it's the same shape as
  the browser window (a window) or the screen that window is on (a whole screen), within 4%. A size not known yet
  counts too: a note for a moment is better than the mirror.
- **Show it anyway** on the note, for another window or screen of the same shape (a second screen, say). It's kept
  for that share, and **Hide it** on the tile puts the note back.
- **It's looked at again every second,** and as the window changes size or the shared tab changes ("Share this tab
  instead"), since a share can move from one thing to another while it goes.
- **Marks on it**: Marks on stays on the note, but the marks themselves show only on the share, so the person sharing
  sees them only with Show it anyway.

### Sounds (owner, 12 November 2026)

The owner asked for a sound when someone joins a call, so the team knows without watching the screen.

- **Two sounds**: a soft chime going up as someone comes in, and a door chime going down for the team as someone on
  the call's link asks to be let in, beside the "asking to join" note. The web and the phone play the same two files,
  which `scripts/video-call-sounds.mjs` makes.
- **Who hears the join sound**: everyone in a meeting, as someone else comes in, never for themselves and never for
  the AI's listener (`joinSoundFor`). In a webinar it plays only as someone from the team comes in, so hundreds of
  attendees arriving stay quiet. Someone coming into a call hears nothing for the people already in it.
- **When**: once for several coming in together (`VIDEO_CALL_SOUND_GAP_MS`), and never while a page's own connection
  comes back, or just after, when LiveKit tells it of everyone already there again (`videoCallSoundGate`).
- **On the web** they play through Web Audio, which a browser allows once the page has been pressed (Join counts). A
  browser that still holds sound back gets it on the next press. The files are in `public/sounds`, and `proxy.ts`
  leaves `.wav` files alone, so a customer's call on a business's own domain loads them from there.
- **On the phone** they play inside the call's own sound. The players never change the audio mode, and they keep the
  iPhone's sound on as they end (`keepAudioSessionActive`): otherwise the end of a chime would cut off the call. So
  a chime comes out wherever the call's sound does. They're only code and two sound files, so they reach phones as
  an update, with no store build.
- **There's no switch to turn them off** yet.

### Microphone trouble (owner, 12 November 2026)

The owner said people sometimes couldn't unmute or get their microphone working. The owner's picks were in
`/mnt/project-files/video-call-mic/questions.md` (all ★a, built while waiting).

- **A blocked microphone gets a box that stays until it works**, before joining and in the call: what's blocking it
  and the steps for that browser and device (`mediaHelp`). The browser (someone pressed Block) and the computer itself
  (a Mac's or Windows's privacy settings, which Chrome and Edge report as "Permission denied by system") are told
  apart, since they're fixed in different places. Try again starts it; in Chrome, Edge and Safari it starts by itself
  the moment it's allowed (`useWhenAllowed`). A camera that's blocked goes in the same box; one that's busy or missing
  is a note. Closed, the box comes back with the microphone button, which carries a "!" until it works. Someone who
  joins with a blocked microphone still gets the "!" in the call (`micTrouble` carries in).
- **Each error is told once.** LiveKit tells the room about a device's error and throws it from the call that
  failed too, and it says which device it was: before, that was two notes, one of them sometimes about the camera.
- **The arrow beside the microphone button** picks a microphone, with a bar that moves as it hears them, and, on a
  computer whose browser lets a page pick (not Safari), a speaker. Both are remembered with the rest
  (`hfos.call.devices`). Before joining, the microphone list shows even with only one, so they can see which.
- **A paused microphone comes back.** A phone (an iPhone for a phone call or Siri) can hold the microphone quiet
  while it still looks on, and LiveKit stops sending it a few seconds later. Unmuting alone doesn't wake it, so turning
  it on starts it again first (`micNeedsRestart`), the button shows it off meanwhile, and a note says so.
- **Muted by someone else, they're told:** "Someone on the team muted you" when the team (or the Assistant for them)
  did, and "Your microphone stopped" when LiveKit muted it because it ended and couldn't come back.
- **Talking while muted** brings up "You're muted" over the buttons, and **a microphone that sends nothing** (pure
  silence, which a working one never sends however quiet the room: a mute switch, a dead microphone) says so with
  the microphone list. Both listen to a copy of the microphone in the browser (`useMicWatch`, `mutedTalkGate`,
  `silentMicJudge`); nothing is sent or kept. Not on an iPhone or iPad, where the pause above is what goes wrong.
- **Everyone else sees it:** their own page sets their `hfos.mic` attribute to `blocked` or `silent`, and their tile
  and People say "Mic blocked" or "No sound from their mic", on the web and the phone, with what the team can do. Like
  `hfos.kind`, it's a label for the screen and nothing more.
- **On the phone** (the team's app), a microphone the phone won't let the app use is a note that stays, with
  Settings, and coming back to the app tries it again. The pause, the double note and being muted are handled as on
  the web. It's code only, so it reaches phones as an update.
- **More apps' own browsers** are told to open the link in Safari or Chrome: LinkedIn, Threads, Snapchat, Pinterest,
  X and any Android app's web view, beside Facebook's, Instagram's and the others.

## Running it locally

Without LiveKit the worker uses its stand-in: tickets connect to nothing and the call screen shows a stand-in for
the video, which is enough for the commands, getting in and the tests. To see real video, run LiveKit's server in
Docker as "Video calls: LiveKit" in `docs/operations.md` says, and give the worker its dev keys. The browser test
(`e2e/video-call.spec.ts`) runs only when the worker is on LiveKit, as it is in CI.

To hear calls too, run the listener beside the worker: `pnpm --filter @hfos/worker media`. With the stand-in speech
service (`VOICE_AGENT=fake`, the default on a laptop), anyone talking is heard as "Hello, can you hear me?", which is
enough to see captions and lines arrive. With `DEEPGRAM_API_KEY` and `VOICE_AGENT=deepgram` it hears the real words.

## Not yet

- From the phone app: sharing the phone's screen (Android's screen share service is taken out of the manifest),
  background blur, reactions and raising a hand. A hand raised on a computer still shows on the phone as a note.
- Bluetooth earbuds for a call on Android 12 and later, which needs the "Nearby devices" permission; the phone's
  speaker, earpiece and wired headphones work, and on an iPhone AirPods too, from its own picker.
- A call that keeps going with the phone app in the background, or locked.
- Starting a call from the Assistant. It can let people in, mute, remove and end a call as the call screen does,
  but **Video call** goes on to open the call for whoever pressed it, so for now it's only a button.
- Screen share from a phone's browser, which phones don't allow; they can watch someone else's.
- Joining by phone, recordings, breakout rooms and picture backgrounds.
- Controlling another person's shared screen, and marks drawn on top of their real screen rather than in the call.
  A browser can't move someone else's mouse or draw over their screen. The owner chose (3 November 2026) to wait
  until there's a HandsFreeOS desktop app or browser extension the other person installs, rather than doing it only
  on shared HandsFreeOS tabs.
- Pointing and drawing from the phone app: it shows marks others make.
- Charging each call for what it really used ("What a call used" above): part 1 measures it, and the balance still
  takes the flat `video.minute` until part 2.
- Live polls and slides on the phone's call screen: the team asks and presents from the web for now, and the phone
  shows whoever is presenting. The ranked list after a webinar is on the web too; the phone has the Home cards.
- Slides in any form but a PDF (PowerPoint and Keynote save as one), and animations or videos inside slides.
- Webinar controls on the phone: it shows who's presenting, but the camera choice and Bring on stage are on the web.
