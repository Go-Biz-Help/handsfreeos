# Social Outreach

Social Outreach is an add-on (id `outreach`, in Sales) and a browser extension (`apps/extension`) that work beside a
person on Facebook, and later LinkedIn and Instagram. The extension reads the page they have open and notes the steps
they take there; the add-on keeps the people they find, their chats with them, what they've done, and the business's
playbooks in HandsFreeOS.

It's in `development`: offered to nobody, and installable only where HandsFreeOS staff hand it out to try
(docs/addon-architecture.md, "Handing one out to try").

## What's built

Phase 1, steps 1 to 5, the playbook builder, tracking with the activity panel, friends, Facebook's download
file's dates, chats read by the AI from the file or live in Messenger, groups, the list for today, tidying up friends,
Facebook's warnings, comments on group posts, looking people up before drafting, phone alerts, which openers work, the
demo link, the extension working on its own (the first part), its settings in HandsFreeOS, its live status with
Start my day and Stop for today in the app, Waiting for you, the bare-bones extension, with what needs the browser
asked of it from the app, the whole add-on on the phone, the setup, Social Outreach's onboarding, in HandsFreeOS, the
good fits among friends and chats (growth part 1), stages with the moment to pitch (growth part 2), groups,
theirs first, then new ones (growth part 3), posts asking for what the business offers, fast (growth part 4),
helpful posts with the people who engage (growth part 5), the owner's notes after trying it (decisions 51 to 58:
how the AI writes, the chat so far beside a message, Start fresh and the setup's welcome), the redesign
(decision 59: four tabs and the gear on the web and the phone, and the panel in HandsFreeOS's look), and the main
offer's plan (decisions 62 to 70: the playbook's niche, Get ready, the profile's check, the conversation: warm up,
ask straight out, the video, the link, follow-ups until they answer; the short video's script; and the daily numbers,
with the day's report and the week's review), finding people by topic on Instagram, LinkedIn and Alignable
(decision 92), the safety for new accounts: half limits on a network new to the person, and no new friend
requests while 200 wait or near the cap (decisions 96 and 97), tidying up on its own on every network (decision
98, extension 0.97.0), every part of the profile put in for the person, with a read on its own on the 1st of each
month (decision 99, extension 0.98.0), and Later on a person, a push when a request is accepted, and LinkedIn's
comments waiting for an OK at first (decisions 100 to 102, extension 0.99.0), and everything it does counted at the top of Today with a ticker of what it's doing now along
the bottom of every page (decision 140, extension 0.120.0), and Threads and X: a search for posts on the topic every
hour with comments on the good ones, replies to those comments answered, the warm-up and a follow for the good fits,
and Check Threads and Check X (decision 163, extension 0.137.0), then messages on Threads as on Instagram (decision 167,
extension 0.141.0).

The parts below name the tabs they were built on. Since decision 127 those are pages of their own, which pop out from
Social Outreach's one row in the side menu, in this order: **Set up** (decision 129: how far the setup has come and
each network's Get ready, with its count on the menu while anything's left); **Needs you** (Waiting for you, with
its count on the menu); **Today**, with a card for each network (the Live tab's status, Start my day and Stop for today, and its bars),
one Heads up, Done today (the old Details' feed), the list, and the team for owners; **People**, one list with a view
for each kind (decision 128: In play, the Pipeline's board; Good fits, Friends, Requests and Sent, the Friends tab's
lists; Talking; Chats; Partners; Clients; and Left alone); **Find people**, a card for each way new people are found,
with the Groups under it; **Results** (the Activity tab, and which openers work); **Playbooks**; and **Settings**
(decision 129: You, each network, This computer with Run now, and for owners and admins Team and Start fresh). The phone's first screen lists the same pages. The old addresses (`?view=waiting`, `?view=activity`, `?view=live`) open what they
became.

- **The activity panel** (`/a/outreach`, the page's first tab): what the extension noted over today, the last 7 days
  or the last 30. People reached, friend requests, likes, comments, chats started, follow-ups and who wrote back; by
  the group each person was found in, and person by person with how far each has come; and the person's own day
  against the daily limits. Owners and admins can see the whole team's (`?who=everyone`).
- **Posts liked and commented on** (the Results tab, `outreach.activity.posts`, the web's `touched-posts.tsx`, the
  phone's `posted.tsx`, their words `TOUCHED_POSTS_WORDS`): each post liked or commented on in the stretch, the latest first, All, Likes or Comments, 50 at a time: whose post, a
  link to it, the group, by hand or by the extension, and who on the team for everyone's. For what the extension did
  on its own it keeps what the post said, the AI's comment it posted, and why the AI picked that post to like
  (`touches.post_text`, `comment_text`, `why`); a comment on a post found in a group shows what that post said. What
  the person wrote themselves is still never kept: their own comments show without the words.
- **Which post gets the like** (decision 33, `like-pick.ts`, the worker's `likes.ts`, the extension's
  `readTheirPosts` and `likeTheirPost`): the extension reads up to 6 of the latest posts on their profile that are
  theirs, what each says and what Facebook says its pictures show ("May be an image of 2 people and dog"), and the AI
  picks one (`outreach.like.pick`): to do with the business first (its offer, line of work or area), else about them
  (family, a pet, a hobby, a trip, a win), else a plain friendly one; never one about a death, an illness, an
  accident, money trouble, politics or religion, or one that's angry or sad, which a list of words also rules out
  whatever the AI says (`neverLike`). None fit: no like, and the friend request goes without, as with no post. One
  they liked already counts without asking. Without the AI (its limit, not set up, busy, or out of reach) the words
  alone pick the first safe post. The feed says why ("Liked a post of Dana's (a photo of their new boat)").
- **Noting what the person does on Facebook**: signed in, the extension notes each friend request, like, comment and
  message the person sends there themselves, with who it was to and the group they found them in, never what they
  wrote. The Live and Activity tabs show the day so far (apps/extension/README.md, "What it notes").
- **Friends** (`/a/outreach?view=friends`): the person's friends against Facebook's 5,000, the friend requests
  they've got in order of how each fits the playbooks in use (with why), the requests they sent that nobody has
  answered, the friends they keep (never suggested for unfriending), and the business's Don't pitch list, each 100 to
  a page and searched by name as it's typed. **Check my friend requests** and **Save my friends list**, above the
  lists, ask the person's computer to save the requests waiting and the friends list from Facebook's pages (below,
  **Asking the extension**); the requests they sent before come in with the download file. The extension notes
  Confirm and Delete as the person presses them; Keep and Don't pitch are set on the tab, and Don't pitch on Today too.
- **Good fits among friends and chats** (decision 46, `checks.ts`, `ops/checks.ts`, the worker's `checks.ts`, the
  extension's `src/jobs/checks.ts`): the Friends tab's **Check my friends** (an ask, `checks`), and the once-a-day
  jobs after Read my chats, have the person's computer read the next of their friends and the people they've chatted
  with, about 40 a day (`CHECKS_PER_DAY`, halved for a week after a warning), every 15 to 30 seconds (a minute or two
  on LinkedIn, 10 at a time, decision 184), in a window of
  its own: HandsFreeOS says who's next (`outreach.checks.next`: friends whose chat the AI read as a likely prospect,
  then friends with any chat, others they've chatted with, friends found in a group, then the rest, the most mutual
  friends first; never anyone on Don't pitch or tagged Friend or family), the extension opens each profile, checks
  it's them, reads what it says about them and their latest posts, follows the link to the business they own or work
  at and reads that too, and sends those lines (`outreach.check.look`), or that Facebook showed someone else. The AI
  reads them with the person's own chat with them (the worker's `outreach.check_people`) and says whether they're a
  good fit for a playbook, might fit, or not, why in up to three lines, who they are in one, and a natural first step
  (`outreach.check.save`); the lines are let go once it has. The Friends tab's **Good fits** list has the good fits
  first, then those who might fit, with the AI's why (its first line, the rest under **More**) and first step; a good fit shows the same why line on the other lists, and its card says how far it has come ("312 of
  1,840 checked · 28 good fits"). Each is read again after 90 days, and one Facebook didn't show after a week. The
  card's **Check everyone again** (`outreach.checks.again`) puts everyone checked back on the list at once, for when
  the AI reads pages better than it did: it sets `again` on each of the person's checks, and the next read clears it.
  They go at the day's pace, and what the AI said stays on show until it answers again. A page linked from their
  profile counts as their business only when the line naming it says they own or founded it; otherwise the AI is
  told it's where they work. Nobody goes in Contacts.
- **Partners** (decision 81, `partners.ts`, `ops/partners.ts`, the worker's `partners.ts`): a playbook whose goal is
  **Find partners** is a partner playbook, and every step for customers leaves it out (`playbooksInUse`,
  `FOR_CUSTOMERS`); its `partnerKinds` say which kinds of partner it looks for (data version 6). HandsFreeOS says who
  the person's computer reads next for the AI's partner check (`outreach.partners.next`: admins of groups of at least
  200 members the AI didn't call not the business's people, the biggest first; then people with at least 1,000
  followers; then businesses, by their intro's words or on Alignable; never anyone on Don't pitch or Never contact,
  anyone found already, anyone sent a customer message in the last 30 days, nor anyone marked Not interested), at most
  half the network's profiles read a day, which the customer checks share. The extension reads each profile and how
  many follow them (`outreach.partner.look`); the AI (the worker's `outreach.check_partners`) says good, maybe or not,
  what kind of partner, who their audience is and how big, why and a first warm-up (`outreach.partner.save`). A good
  or maybe goes on the person's **Partners** list (`outreach.partners`) at Found, and `profiles.partner_found_at` keeps
  them and their twins out of every step for customers from then (`pitchable`); a friend request from them is still
  confirmed. The person marks them (`outreach.partner.mark`): Interested, Call booked, Make partner, Not now, back on
  the list, or not a partner after all, which takes them off the list so they may be pitched again. The person can also
  put anyone on it themselves with **Potential partner** in their person menu (`outreach.partner.potential`, decision
  130). Each person's own,
  like their checks. Today reaches them in a part of its own (`partners`, `partnerToday`): a like first
  (`partner_warm_up`; one moves them to Warming up), the ask a day later (`partner_ask`, at most 3 a day, within the
  first messages the customers' steps left; again 90 days after Not now), up to 2 follow-ups a week apart
  (`partner_follow_up`), the details with the person's partner link after a yes (`partner_details`), and replies owed
  (`partner_reply`). Each is a message of its own kind, drafted by the worker about partnering only
  (`partnerDraftPrompt`), and always waits for an OK of its own, never Approve all; once it goes it moves them along
  (`notePartnerSent`). The AI reads their answer while drafting a reply (`outreach.partner.answer`): a yes makes them
  Interested and drafts the details, not now or no sets them aside. A call booked through the partner link (its ref
  starts `sp-`) moves them to Call booked (`outreach.partner.call`), never a demo, but for someone the person marked
  themselves, for whom it's a demo too (decision 130). The extension (0.64.0) reads up to
  15 candidates a day on Facebook and LinkedIn after checking friends (**Find partners**, its `src/jobs/partners.ts`),
  with how many follow them off the top of their profile, and does Today's partner steps after the customers' of each
  sort (`workLeft`). On the web and the phone, the Partners list is one of People's lists (`?view=partners`, `?show=`
  a stage, `?net=` a network): a chip for each stage with how many are at it, and each row's kind, network,
  audience, when they reached their stage and why they fit, with the marks its stage offers (`partnerMarksFor`).
  Today has a Partners part of its own below the list, each message with an OK of its own; copying a partner's draft
  moves them along as one the extension sent does (`outreach.conversation.note`). Results has the person's own asks,
  yeses, calls and partners made (`ActivityOutput.partners`, left out of the team's), and the morning push counts a
  partner's steps, but not a like the extension gives on its own (`doneOnItsOwn`).
- **Research one person** (decision 46a, `researchShown` and `RESEARCH_WORDS` in `checks.ts`, the ask kind `research`
  in `asks.ts`, the web's `research.tsx`, the extension's `research` in `src/jobs/checks.ts`): a **Research** button
  on each row of the Friends tab (friends, good fits, requests received and sent, kept) and the People tab's pipeline
  (list and board) asks the person's computer (`outreach.ask.make`, `{ kind: 'research', profileId }`, target
  `profile:<id>`) to check that one person next, the same way as above. It counts toward the same day's checks
  (`CHECKS_PER_DAY`): with those used up, the ask ends at once as done, with `result.queued` and the line "That's
  today's 40 checks. Dana goes first when checking carries on tomorrow.", and the row says **First in line
  tomorrow**. `outreach.checks.next` puts anyone with a Research ask since they were last read first (reason
  `asked`), whoever they are to the person (a request, someone found in a group), and lists only them when the
  extension passes `profileId`. The row shows **Research**, then **Researching…** while the ask is open or the AI is
  reading what was sent, then the AI's answer (good fit, might fit or not, with the why). No button for someone on
  Don't pitch or tagged Friend or family (refused with `outreach_research_not_pitched`), nor for someone checked
  already (`outreach_research_done`). Extension 0.27.0 and later (`ASK_KIND_SINCE`).
- **Stages, and the moment to pitch** (decision 47, `stages.ts`, `ops/stages.ts`, the web's `pipeline-view.tsx`, the
  phone's `pipeline.tsx`): the **Pipeline** tab, after Today, on the web and the phone, has everyone the person
  reached (a step noted, a chat with words, a good fit or might fit from the checks, a demo, or a mark) by where they
  stand, worked out each time (`outreach.stages`): a client (decision 91), booked, not a fit, pitched, ready to
  pitch, talking (they wrote), friends, warming up (a like, a comment or a friend request), or found; **All in play**
  lists the ready first, then talking, pitched, friends, warming up, found and booked, each with why, the AI's next
  step and the latest either way. Clients are left out of All in play, as Not a fit is: the **Client** chip lists
  them. The AI's read of a chat now also says whether it's time to offer (`pitch`: ready, not yet, or not interested,
  with why in a line), from the playbook's offer and its conversation's questions. Ready, they go on Today as
  **Pitch**: drafts that answer where the chat left off and offer it with the person's demo link, which the worker
  adds when the AI left it out; copying one, or a pitch the extension sends, moves them on to pitched. A "no" marks
  them not a fit (the AI's mark, undone by its next read that says otherwise), and "Not interested ends outreach for
  good" (the plan): nothing on Today reaches them again but a reply they're owed. The person marks someone **Ready to
  pitch**, **Pitched**, **Not a fit** or **Back in play** on the Pipeline (`outreach.stage.mark`); their own mark is
  never undone by the AI.
- **Facebook's download file** (the Friends tab's **Bring in your Facebook file**): the person picks the zips
  Facebook gives them, the "Download your information" file and the chat backup that holds the newer chats, and their
  browser reads them. Names and dates are sent: their friends and since when, the requests they sent and got,
  the friends they removed, the requests they deleted, their followers and who they follow, and when they last
  messaged each person; and each one-to-one chat's latest 20 messages, for the AI to read. The Friends tab then says "Friends since Mar 2019" and the latest message either way, and a
  sent request shows the day it really went. The extension can get the file too (decision 16): the Friends tab's
  **Let the extension get your file** asks the person's computer, a step at a time, to ask Facebook for it (**Ask
  Facebook**), download it when it's ready (**Download my file**) and get the chat backup (**Get my chat backup**),
  pressing the buttons on Facebook's own download pages in a tab they can see, then to find the zips in Chrome's
  downloads and bring them in the same way (**Bring them in**, read in the extension's offscreen page, since its
  background can't open files).
- **Chats** (`/a/outreach?view=chats`, decision 3): each one-to-one chat in the file, read by the AI from its latest
  20 messages: a short summary, the playbooks' tags that fit, whether they look like a prospect, and a next step. The
  likely prospects first, then the tagged, every chat read, and the ones not read yet; a tag and a name narrow it,
  50 to a page. Who goes in Contacts is the business's setting (Social Outreach → Settings → General, For your team):
  anyone tagged or looking like a prospect (the default), everyone, or only likely prospects. They're added with their tags and a timeline
  line with the summary; someone already in Contacts gets the tags whatever it says.
- **Chats read live** (decision 3, without waiting for the file): the extension sends each one-to-one chat the person
  opens in Messenger in the tab in front of them, panel open or not, or, with **Read my chats** on the Chats tab, opens
  their chats one at a time at a steady pace, up to 150, and stops on any Facebook warning. Each chat's latest 20 messages join the file's, one chat per person
  (`chat-collect.ts`, `outreach.chats.collect`), and are read the same way. A message read again is the same one by who
  wrote it and its words, matched in order with those kept, never by its time (`mergeRecent`): Instagram's messages show
  none, so a read gives them the time the chat's row says, which moves on, and other networks' shift as a page scrolls.
  Kept by time, one message sent once came back with each read (17 Nov 2026; migration 028600 took out the copies).
  What Messenger says under the person's last message ("Sent 33m ago") and its line about an encrypted chat are left
  off (`withoutStatus`, extension 0.147.8): read as words, they made the same message new at each read (migration
  028800 took those copies out). One of the person's with only that line is a picture, sticker or file, kept as such so
  the chat still ends with them. A chat read live keeps its Messenger thread, so the Chats tab can **Open in Messenger**.
- **Groups** (`/a/outreach?view=groups`, step 4): the groups the extension saved, each scored against the playbooks
  in use as **Work these**, **Maybe** or **Skip**, with why: a playbook's words to search for groups, its area or a
  quoted sign in the name, size, and whether the person is in it (`groups.ts`). The tab's buttons ask the person's
  computer: **Save my groups**, **Find groups** (a box of words to search for, starting with the first playbook in
  use's), **Save a group** (a group's link pasted), **Save members of my best groups**, **Find posts**, and each
  group's **Save its members**. Saving a group's members reads its admins and moderators first, to the end of the
  list, which marks the group's admins as read and keeps them as running it for good, then its members with the lines
  under their names. Nobody is added to Contacts. A group's name opens its own page (`&group=`, decision 103): who
  was found there and how each turned out.
- **Groups, theirs first, then new ones** (decision 48, `group-checks.ts`, `ops/group-checks.ts`, the worker's
  `groups.ts`, the extension's `src/jobs/groups-check.ts` and `src/jobs/join.ts`): the Groups tab's **Check my groups**
  (an ask, `group_checks`), and the once-a-day jobs after friend requests, have the person's computer read up to 8
  groups (4 a day on its own) that HandsFreeOS says are next (`outreach.groups.to_check`: the person's own groups
  first, then groups found that fit by name, never one its name skips; none checked in the last 60 days, or a week
  after one couldn't be read). For each it opens the group and reads its latest posts, then its About tab, what it
  says it's for and its rules from the admins, and sends them (`outreach.group.look`). The AI reads them with the
  playbooks in use (the worker's `outreach.check_groups`) and says whether the business's people are there and post,
  which playbook, why in up to three lines, and who's there in one (`outreach.group.check`); the posts are let go,
  the About lines and rules stay on the group for the helpful posts to come (decision 50). The group's fit then
  follows the AI (`checkedGroupFit` in `groups.ts`): its people are there makes it **Work these**, some of them at
  least **Maybe**, not its people **Skip**; Today's friend requests and comments put the groups the person is in
  first, and those the AI called good next. The Groups tab's card says how many people in the groups who fit a
  playbook haven't been reached yet, against a day of friend requests ("1,240 people left to reach: about 62 days of
  friend requests"), each group's row the same, and when it's under a week (`LOW_DAYS`), says so. **Find and join
  more groups** (an ask, `join`), **Ask to join** on a group, and the once-a-day jobs while the person's
  **Groups** pick is **Join more good groups when mine run low** (as it starts, decision 148) and people left are
  low, ask to join up to 3 a day (`JOINS_PER_DAY`, halved for a week after a warning; `outreach.joins.next`): the groups the AI said have
  the business's people, then those that fit well by name not checked yet. With none, the extension searches
  Facebook with the playbook's words, checks the best 3 it finds and asks again. It presses **Join group**; when the
  group asks questions first, the AI answers each from the playbook (the worker's `outreach.join.answer` action),
  and the extension writes them in, ticks that the person agrees to the rules, and submits. A group that asks
  questions to pick from a list is left to the person. Each ask is noted, with the answers given
  (`outreach.join.note`): asked, waiting for the admins, joined, or couldn't, with why; the Groups tab shows it on
  the group's row. One that couldn't is tried again after a week, or when the person asks for it.
- **Today** (`/a/outreach?view=today`, step 5): the person's list for the day, worked
  out each time from what HandsFreeOS knows (`today.ts`, `ops/today.ts`). Friend requests to people from the groups
  who fit a playbook, best first and as many as today's limit has left, only from groups whose admins are read and
  never to anyone who runs a group, is on Don't pitch, is in Contacts, or has had a request; a first message to new
  friends who accepted the person's request, and to any other friend a check found fit whom the person has never
  talked to (decision 155); follow-ups to likely prospects gone quiet (the playbook's pace);
  replies owed; and comments on good group posts (below). With **Like a post first** on (decision 33, each person's
  own setting, on to start), someone's request waits until a day after one of their posts was liked, and the list has
  **Like a post first** for as many as a day's requests; a profile with no post to like goes without. Requests the
  person got from people who fit a playbook well come first, as **Confirm their request** (decision 30). **Reconnect**
  (decision 46): people they've had a conversation with whom the AI found a good fit, once neither side has written
  for a month (`RECONNECT_QUIET_DAYS`), and only as Social Outreach's first message to them (decision 155), with the
  AI's why, who they are and a first step, sharing the first messages' limit with Say hi; its drafts catch up, then
  ask the first message's question (decision 152). **Pitch** (decision 47):
  people whose chat the AI read as ready for the offer, or the person marked ready, until a pitch goes, they're
  booked or not a fit, or the person writes to them again; counted against the follow-ups, and in place of a reply or
  follow-up to them. **Answer their comment** (decision 50): people who commented on the person's helpful post. A
  message has **Draft a message**: three drafts from the AI in the playbook's tone, from what's known
  about the person and the chat so far, to copy and send on Facebook (the worker's `outreach.today.draft` action,
  against the daily AI limit; first looked up on Facebook while their computer is online, below). HandsFreeOS never
  sends: the extension notes the step, which takes it off the list. Each person kept as a profile has a menu, here
  (on the web and the phone) and on the Friends tab, the Chats tab and Waiting for you (`person-menu.tsx`): **Add to Contacts** (customers with the
  same name offered first, **It’s them** or **Add as new**; `outreach.profile.contact`), or **In Contacts** once they
  are; **Mark as client** or **Not a client after all** (decision 91); **Demo booked**; and **Don't pitch** (a switch of its own on the Friends tab, beside **Keep**; both flip at once and send `outreach.friend.set` in the background, flipping back with the reason if it’s refused). Each Friends tab row keeps the name, **Facebook** and the "N mutual" chip on one line. A group whose admins aren't read yet has
  **Save its members** under **Save who runs these groups**.
- **Tidying up friends** (decisions 10, 12 and 17, `tidy.ts`, `ops/tidy.ts`): the Friends tab suggests the sent
  requests nobody answered after the business's wait (2 weeks to start since decision 161, the warm-up's length, a
  setting called "Warm up for, then unfollow or withdraw" in Social Outreach → Settings → General, For your team), and friends to unfriend: only once the download file is in, and only those never kept, not in
  Contacts, not on Don't pitch, with no likely-prospect chat, friends for over six months and with no message or step
  in six months either way. Under the Friends tab's **Tidy up** the person ticks who and presses **Cancel the ticked
  requests** or **Unfriend the ticked**, which asks their computer (`cancel`, `unfriend`): it opens each profile in a
  tab they can see, checks it's them and where things stand, presses **Cancel request** (or **Friends**,
  **Unfriend** and **Confirm**), checks the profile says Add friend after, and notes it (`outreach.friend.end`). It
  goes one person every 20 to 40 seconds, up to 30 cancelled and 20 unfriended a day, does only the ticked people
  still on the lists, and hands any step it can't find to the person (**Carry on**, or **Skip** that person).
- **Facebook's warnings** (decision 25): any warning the extension sees on a page, in the tab in front of the person
  (panel open or not) or one it works in, is noted (`outreach.warning.note`). That day it reads no more chats and cancels or unfriends nobody; for 7 days the daily
  limits are halved, and for 2 friend requests are off the list for today. A red note says so on the Today, Friends
  and Live tabs, the activity panel's day, and the extension's panel, and the asks on Facebook wait for tomorrow.
- **Posts worth a comment** (decisions 18 to 20, `posts.ts`, `ops/posts.ts`): as the person scrolls one of their
  groups in the tab in front of them, panel open or not, the extension sends the posts in its feed that say a playbook's signs (the quoted words, or its words to
  search for groups) or ask for help ("Can anyone recommend…", "Looking for…"), with who wrote them; a skip word
  leaves a post out (`postLook`). Each person keeps their own. The AI checks each one (the worker's
  `outreach.check_posts`): good for the business to comment on, or not, with why. **Find posts**, asked from the
  Groups tab, goes through the groups the person is in that are marked Work these (or Maybe, with none), up to 5 a
  run, in a window of its own, scrolling each feed a screen at a time every 6 to 12
  seconds, 8 screens a group, and stops on any Facebook warning. The good ones from the last week go on Today as
  **Comment on a post**, with the post, a link to it and **Draft a comment** (two drafts), as many as today's
  comment limit has left; **Not for me** puts one aside for good. Commenting on it, which the extension notes, takes
  it off. Who wrote one is kept as a profile from the group, and nobody goes in Contacts.
- **Posts asking for what the business offers, fast** (decision 49, `posts.ts`, the worker's `posts.ts`, the
  extension's `src/jobs/posts.ts` and `src/auto/run.ts`): while the extension works on its own, in the person's
  working hours, every 60 to 120 minutes at random (`WATCH_EVERY_MINUTES`; the first an hour or two after the
  once-a-day Find posts), it opens the same groups Find posts works, up to 5, sorted by new posts
  (`?sorting_setting=CHRONOLOGICAL`), reads two screens of each and sends them (`found`: `watch`), between the day's
  steps and never beside an ask. The AI's check of every post now also says whether it's **strong**: the writer is
  asking, now, for exactly what the business offers, ready to hire or buy; only a good post can be. A strong one
  pushes to the person who found it at once (the worker's `outreach.post.checked`), once a post, when it's fresh:
  posted within a day by what Facebook printed ("12m", "3h", "Yesterday"), or, with nothing that says, found by the
  look (`freshPost`): "Dana Reyes is asking for what you offer", opening Today. On Today, the strong ones come first
  (`asking`), before anything else, with **Asking for what you offer** on the web and a part of their own at the top
  on the phone; the extension comments on them first too. It's each person's **Look for new posts asking for what I
  offer, every hour or two** setting, on to start.
- **Helpful posts, and the people who engage** (decision 50, `helpful.ts`, `ops/helpful.ts`, the worker's
  `helpful.ts`, the extension's `src/jobs/helpful.ts` and `src/facebook/compose.ts`, the web's `helpful-card.tsx`):
  once a day (the once-a-day jobs' last, or **Write a helpful post** on Today, on the web and the phone), the person
  asks for one (`outreach.helpful.ask`): for the best of the groups they're in that fits (the AI's good ones first,
  then by fit, then those with posts kept), never one they posted in during the last week, one a day
  (`HELPFUL_PER_DAY`; one put aside or that couldn't go frees the day). The AI writes it (the worker's
  `outreach.draft_helpful`): from the playbook's offer, audience and tone and what people in the group asked lately
  (the posts kept from it), after reading the group's About lines and rules (kept since decision 48); something
  useful, never selling, no links, under 120 words, ending with a question; or, when the rules don't allow a post
  like it, why, and it's put aside (`outreach.helpful.draft`). Today shows it at the top, with what to do by the
  person's **Helpful posts** setting (`posting`, inside what the business allows): **The extension posts it after
  my OK** (the default): its words to change, and **OK, post it** (`outreach.helpful.ok`, then an ask of kind
  `post`), and their computer opens the group, types it into the box **Write something…** opens, presses **Post**,
  finds it at the top of the newest posts for its link, and notes it (`outreach.helpful.posted`); **I copy it and
  post it myself**: **Copy**, **Open the group** and **I posted it**; **The extension posts it on its own**: the
  runner puts it up once it's written, in the working hours. A group whose admins approve posts first is noted as
  up, waiting for them. **Not this one** puts it aside (`outreach.helpful.skip`). Once a day, the extension reads
  each one up in the last fortnight (found by its first words when its link isn't known): each comment and reply,
  with what it says, and who reacted, from **See who reacted to this** (`outreach.helpful.engaged`); never the
  person. Each is kept as a profile from the group, nobody in Contacts. On Today they're warm leads for a fortnight:
  **Answer their comment** (`warm_lead`, counted against the comments, with two drafts that thank them and add to
  what they said) until the person comments on the post after it; and someone not a friend yet goes first for **Like
  a post first** ("Like one of theirs back") and then a friend request, ahead of anyone from the groups, whatever
  the playbooks say.
- **Finding people by topic on Instagram, LinkedIn and Alignable** (decision 92, extension 0.95.0; `finds.ts`,
  `ops/finds.ts`, `topics.ts`, the worker's `words.ts` and `checks.ts`, the extension's `src/jobs/found-checks.ts`,
  `src/auto/comments.ts`, each network's `post-people.ts`, and Alignable's `customer-search.ts` and `groups.ts`):
  - **Each network's own words.** Each customers' playbook gets **Hashtags on Instagram**, **Words to search
    LinkedIn’s posts with** and **Kinds of business to search for on Alignable**, written once by the AI from who
    it's for and their problem (the worker's `outreach.write_words`, then `outreach.playbook.words`), with whether the
    business **works with clients online**. The builder's Where to look shows each while its network is ticked, with
    the AI's help; the phone shows them a part at a time, with no AI buttons.
  - **Where it looks, once a day.** Each runner does it among its jobs. Instagram looks at 5 of the hashtags in turn,
    about 10 posts each. LinkedIn searches posts with 5 of the phrases in turn. Alignable searches its businesses for 3
    kinds of business in turn, in and near the person's own town (decision 115) unless that playbook works online. Alignable also reads the
    person's own groups first, then finds, checks and joins up to 3 good groups a day while the people found in them
    run low, and reads their members (leaders first, never reached) and their posts.
  - **Who it finds.** For up to 5 good posts a day on Instagram and LinkedIn (`outreach.posts.people_next`), the
    extension reads who commented, and who liked or reacted. Those people, a good post's writer, Alignable's search
    results and its groups' members are each the person's own find (`addon_outreach.finds`, `outreach.finds.save`),
    never in Contacts. Never the person themself: each reader drops their own posts and their own business by the
    account the page shows, and HandsFreeOS leaves out the profile Get ready's check of their own page read
    (`myOwnProfile` in `ops/checks.ts`) from the finds, Today's picks and the checks.
  - **Each is checked by the AI from their own page.** The extension reads each one's page for the AI's found check
    (`outreach.finds.next`, a check marked `via = 'found'`). That's 30 a day on Instagram and Alignable, and up to 30
    inside LinkedIn's 40 profiles read, halved on training wheels or for a week after a warning. Nobody new is checked
    while good fits waiting for their like are 2 days of that network's likes. Nobody new is read while 3 days of checks
    wait (`findsWaitingMost`).
  - **Only a good check puts them on Today**, with why ("Commented on a post under #austinroofing", then what the AI
    saw). A like comes first (a poster's on the post it found), then the follow, invitation or connection request 20
    hours later.
  - **Comments on Instagram and Alignable.** The AI drafts one for each good post. It waits in Waiting for you
    (`sends`, kind `comment`) under the comment hold, then goes on its own (below, "A message goes only through
    `sends`").
  - **Only a 0.95.0 build gets this Today** (`FOUND_BY_TOPIC_SINCE`); an older one keeps the old search pick.
- **Only certain countries, or not them** (decisions 61 and 86, `countries.ts`, `ops/countries.ts`, the worker's
  `countries.ts` and `checks.ts`, the web's `business-settings.tsx`, `country-picker.tsx` and `country-skipped.tsx`):
  Social Outreach → Settings → General has, under For your team, **Which countries to reach**: **Anywhere** (to
  start), **Only these countries** or **Not these countries**, with the countries picked by name (ISO two-letter codes
  underneath, kept in the add-on's settings as `countries`), and under it **When we can't tell where someone lives**:
  **Let them through**, **Ask me** (to start) or **Skip them** (`countries.unsure`). Each person kept as a profile has
  a country, and how it's known, the strongest first: **seen**, a "Lives in" line on their profile, the 2026 Personal
  details card included, or a place in the details under their name ("Florida City, FL", read as "Lives in …");
  **friends**, what a look at their profile and mutual friends came to; **from**, only a "From" line (or "Lived in");
  **guessed**, the AI's guess from their name, posts and groups; or **couldn't tell** (`placesFromLines`,
  `linesCountry`). A "Lives in" always beats a "From", whichever line comes first. Everyone found, in a group, asking
  to be friends, writing a post or engaging, is worked out by the worker's `outreach.guess_countries` while the setting
  skips anyone: the lines under their name first, then the AI, 25 to a question, up to 200 a run
  (`outreach.countries.save`, `keepCountry`). Saving someone to a customer reads their lines too. **A From or a guess
  never skips anyone**: where the setting would skip them, they wait for a look, a check (decision 46) that goes first
  in the day's checks after Research, those asking to be friends first, and never anyone who runs a group
  (`waitsForLook`). The look reads their profile, how many friends they have, and their mutual friends with the
  person (up to 200, `/friends_mutual`, while the setting skips anyone); each mutual friend is matched to a profile
  the business keeps, and the AI weighs where those live, against how the person's own friends are spread, with the
  profile's lines (`whereLines`, `lookedCountry`). It answers a country, a second one when the facts split, whether
  it's sure and why. When a look can't tell (nothing to go on, a "Lives in" the AI's look says is wrong, or an AI not
  sure between two countries the setting treats differently: `countryCantTell`, decision 169), When we can't tell
  decides; an AI not sure but leaning one way decides by its best guess. The setting does one of four
  things with each person (`countryFate`, and `countryFateSql` in `ops/common.ts`, its one copy for queries): reach
  them, wait for a look, ask (the **Not sure where they live** list) or skip. While it skips anyone, Today leaves out
  of everything new anyone it doesn't reach: Confirm their request, Like a post first, friend requests, Say hi, Pitch,
  follow-ups, Reconnect, comments and warm leads (a reply owed still shows); so does the extension, which works from
  Today's list; the Friends tab's good fits leave them out, and so do the Groups tab's people left to reach
  (`countryLetsSql`). The Friends tab's **Not sure where they live** (`outreach.countries.skipped` with `list:
'unsure'`) lists those waiting for a person's call, with why it can't tell (`whyUnsure`), what their profile and
  friends say and the AI's line, and
  **Let through** and **Skip** (`outreach.country.decide`), both for good; **Skipped for country** lists the skipped,
  the latest first, with the same reasons and how many wait for a look, and **Unskip** (`outreach.country.unskip`) lets
  one through from then on whatever the setting says, or puts one a person skipped back under it.
- **Never contact, and Don't pitch on a chat** (the owner's ask of 14 Oct 2026, `contactable` and `neverContactOf`
  in `ops/common.ts`; `20261027003500_outreach_never_contact.sql`): **Never contact**
  is a list of the business's, beside Don't pitch and stronger: nobody here sends them a friend request, a like, a
  comment or a message, not even a reply. It's a switch on each Friends tab row and **Never contact** in the person
  menu (the web's and the phone's), set with `outreach.friend.set`'s `neverContact`, and the Friends tab lists them
  (`?show=never_contact`) with who added each and when. Everything Don't pitch leaves out leaves them out too (they
  aren't `pitchable`), and beyond that their friend requests are never shown under Friend requests to decide (so
  never confirmed), a reply of theirs pushes nobody (`outreach.replies.note`), drafting a message for them is refused
  (`outreach.send.queue`, `outreach_never_contact`) and any waiting or OK'd is skipped when they go on it, a step
  noted to them isn't counted (`outreach_never_contact`), Research is refused, and a chat read never puts them in
  Contacts. Like Don't pitch it covers a profile kept twice under the same name, and only whoever added someone, or an
  owner or admin, takes them off (`outreach_never_contact_not_yours`). Each row of the Chats tab has the same two
  switches as a Friends tab row, **Don't pitch** and **Never contact**, for whoever the chat is with
  (`outreach.chats` says `dontPitch` and `neverContact` for each chat's profile; `ChatMarks` in the web's
  `chats-view.tsx` and the phone's `chats.tsx`, where they need signal), so
  someone the person has chatted with but isn't friends with is decided chat by chat. On the phone, People has the Never contact list itself beside Pipeline and Chats
  (`?view=never_contact`, the phone's `never-contact.tsx`, from `outreach.friends`' `never_contact` view): who's on it,
  who added them and when, and a switch that takes someone off, with signal. On the web that address opens the Friends
  tab's Never contact list. A chat with no profile kept yet
  (one from the file not matched to anyone) has no switches until it's read in Messenger.
- **Looking someone up before drafting** (decision 21): while the person's computer is online and Facebook didn't
  warn them that day, **Draft a message** or **Draft a comment** on Today asks it (a `lookup` ask): it opens the
  person's profile in a window of its own, reads their intro and latest two posts, follows the link in their lines to
  the business they own or work at (`pages`, from `apps/extension/src/facebook/profile.ts`) and reads that page too,
  then closes the window. Those lines go with the draft for the AI to use, kept for nothing else; the drafts come back
  on the ask (its `result`, kept a week with it). Offline, or with **Draft from what HandsFreeOS knows**, Today
  drafts from what HandsFreeOS knows.
- **Phone alerts** (decision 22, `alerts.ts`, `ops/alerts.ts`, the worker's `alerts.ts`): while noting is on, the
  extension looks at the chats on any Facebook page as it changes (Messenger's list, an open chat, a small chat
  window) and tells HandsFreeOS who wrote last in each, never what (`outreach.replies.note`). One that answers a
  message, request or comment of the person's the extension noted is a reply: their phone hears "Dana Reyes wrote
  back", unless they had that tab in front of them, and they're on Today as a reply owed until the person answers. A
  newer message of theirs is a reply again, at most one buzz a quarter hour, and one the daily chat read finds buzzes
  too (decision 150). At the business's hour
  (`morningPushHour`, 8 AM to start, or off; Social Outreach → Settings → General, For your team, in the business's time
  zone) each person who noted a step in the last 14 days and has something on their list hears how much ("6 on your list for today").
  Both are add-on pushes (`pushAddonNotice`), on the person's add-ons switch, and open Today.
- **Which first messages work** (decisions 23 and 164, `openers.ts`, `ops/openers.ts`): a playbook's first message
  has up to three versions in the business's own words (What it says, `script.first`). A first message's drafts take
  the version the person has used least, the AI keeps close to its words and fits it to the person, and copying one
  notes which it was (`outreach.opener.use`). Results' **Which first messages work** card counts, for each, the first
  messages sent with it, who wrote back and who booked a demo; owners and admins see everyone's. The AI styles and
  own openers from before decision 164 stay on the card for their numbers, as ones not in the playbook now.
- **What it says, and Test it** (decision 164, `script.ts`, `playbook-test.ts`): the playbook holds its own words for
  every message the AI writes, each draft is written from them, the rules no playbook changes are shown locked, and
  a Test console plays a chat out with the real draft writer, sending nothing.
- **Honest about you, and comments that are about the post** (decision 165, `about-owner.ts`, `comment-says.ts`,
  core's `account/about-you.ts`): the AI knows of the person it writes as only what they said in **About you**
  (Settings → Account, each person's own and private), and never says they share someone's background without it. A
  comment names something real the post says, in the words people type, or there is no comment. Test it has **Try a
  comment**.
- **The AI sees the post, and the comment research** (decisions 166 and 172, `comment-says.ts`, `comment-research.ts`,
  `ops/comment-research.ts`, the worker's `comment-research.ts`): on Instagram the extension shows the AI the post's
  photo, or a few frames of its video, with the draft's request, and keeps nothing of it. HandsFreeOS staff can run a
  study of how real people comment (Settings → General → **Comment research**, staff only): the starter's extension
  reads about 2,000 public comments over 3 days, keeps their words alone, leaves out what reads like a bot's, and the
  guide made of it goes in every business's warm-up comments on Instagram once staff press Use it. From decision 172
  both are on every network: one Start reads all six, each with its own guide for its warm-up and topic comments.
  From decision 191 a short note on how people write there (emoji, how a line ends, lower case, everyday words) can
  go in that network's messages and replies too, with its own **Use in everyone’s messages**. It shapes how they
  sound, never what they say.
- **An introduction in place of the pitch** (decision 168, `script.ts`, `ops/checks.ts`): a playbook can start with
  an introduction: thanks for connecting, who the person is, and a question about them from their page (decision
  173), as a second text right after it when the person sends a few (decision 175). It says nothing of what the
  business does: that waits until they ask (decision 190). It goes to everyone who connects while every way a playbook
  there may start with starts a chat.
- **Ways to start a chat** (decision 183, `script.ts` `OPEN_WAYS`, `today.ts` `openerTask`): each playbook ticks the
  ways it may start a chat (What it says → Ways to start a chat), none to start, and for each person the AI picks the
  one that fits their pages, posts, network and business best: Direct pitch, Introduction, Value first, Trigger event,
  Compliment first, Ask for their opinion, Social proof, Permission ask, Shared ground or Problem check. Ways that ask
  about the offer go on as the pitch does; ways that start a chat, as an introduction does. Playbooks save themselves
  as they're changed.
- **The networking chat after it** (decisions 173 and 176, `script.ts` `PLAYBOOK_NETWORKING`, `today.ts`
  `networkingReplyTask`): short replies that react to what they said and share the owner's story from the main offer;
  a question only when the chat would stall; one nudge if they stay quiet, then a check-in once a month; a demo offered
  once, only when they ask about the business, and a wrap-up after they've written back twice: one message with the
  networking call and its link to the person's own calendar (the worker's `callLinkFor`), then "if I see anyone
  online looking for what you do in your area, I'll be sure to mention you". Each is a switch in the playbook, all on
  to start.
- **Refer someone you've talked with** (decision 174, `referrals.ts`, `ops/referrals.ts`, the worker's `referrals.ts`):
  when a post the extension read asks for a recommendation, the AI looks among the people who wrote back at least twice
  for one who plainly does that, and writes a comment naming them and a heads-up to them from their playbook. Both wait
  on Today for the person, who comments, sends it and says **I did both**, or **Not this one**. A switch in the
  playbook, on to start.
- **The demo link** (decision 24, `demos.ts`, `ops/demos.ts`, the worker's `demos.ts`): each person's own link to the
  playbook's booking page for someone they reached (**Copy demo link** on Today), with a
  `ref` naming who sent it to whom and nothing else. A booking page keeps the `ref` on the booking
  (`appointment_attendees.link_ref`), and a booking through it counts as that person's demo by itself
  (`outreach.demo.note`, from `appointment.booked`). So does a form that books a time, such as a recruiting page
  sent as the playbook's link: its sheet keeps the `ref` it was opened with, and the time booked on it carries it
  (docs/forms.md, "Booking a time"). **Demo booked** in a person's menu (Today, Friends, Chats,
  Waiting for you) marks one booked some other way (`outreach.demo.mark`, by the profile kept here).
- **Times to meet in the chat** (decision 149, `meeting-times.ts`, `ops/meeting-times.ts`, the worker's `times.ts` and
  `times-check.ts`): when the playbook's link is one of the business's own booking pages, Send the link, its
  follow-up, Offer another time and a reply heading to a call offer three open times on it, with the link for any
  other; a reply where they took one and gave an email or a mobile number confirms it, and the time is booked
  through the person's demo link just before that reply goes.
- **The extension on its own** (decisions 26 to 33, `automation.ts`, `ops/automation.ts`; the extension's
  `src/auto/`): each person picks, on Social Outreach's **Settings** tab (decision 37), whether the extension does their friend requests,
  likes and comments by itself (messages always wait for them), whether it likes a post first, whether it confirms
  requests from people who fit, and their working hours (9 to 5, Monday to Friday, to start, on the business's
  clock). It then goes down their list for today on its own, at random times spread over the hours, or straight away at
  a person's pace once they press **Start my day**; in a tab of the work window beside theirs (decision 171), one step
  per alarm: it opens the profile or post, checks it's the right person and where things stand, presses **Confirm**,
  **Like**, **Add friend**, or writes the AI's first comment draft and sends it, checks it worked, and notes it as its
  own (`touches.auto`). The list only ever holds what today's limits have room for, so it keeps them. It stops for the
  day on any Facebook warning and on **Stop for today**, and works only while Chrome is open, someone is signed in
  and noting is on. Today marks what it does as **Done on its own**, and the morning push
  leaves those out. Once a day, first, it does the jobs that fill that list
  (decision 32, the extension's `src/auto/daily.ts` and `src/jobs/`): it saves the friend requests the person has got
  (`outreach.friends.save`), then the admins and moderators of up to 3 of their Work these groups, read to the end,
  and their members (`outreach.group.save`), then Find posts (`outreach.posts.save`) and Read my chats, up to 60
  (`outreach.chats.collect`). Each reads and saves only, as the same asks from the app do, and a warning stops the
  day.
- **Lists first** (decision 60, `lists.ts`, `ops/lists.ts`, the extension's `src/auto/lists.ts` and
  `src/jobs/people.ts`): before anything else in the person's day, the runner saves their own lists to their end:
  their friends list, the friend requests they've got, and the ones they've sent (it presses **View sent requests**
  on `/friends/requests`, and nothing else). HandsFreeOS keeps when each was last saved to its end, each person's own
  (`addon_outreach.list_saves`, `outreach.lists`, `outreach.lists.saved`). The first time, nothing runs until all
  three are saved: the extension says "Saving your friends list first…", and under **Start my day** the web and the
  phone say the day starts once they're saved (`dayWords` with `outreach.live`'s `lists`). One that goes wrong is
  tried again in a few minutes. After that, the requests either way are saved again each morning before the day (they
  stand for that day's once-a-day friend requests), and the friends list once its last full save is 7 days old
  (`FRIENDS_AGAIN_DAYS`); a refresh that goes wrong waits for tomorrow and never holds the day up. Right after the
  first full save it works out the **Tidy up** suggestions (`outreach.friends.tidy`, decisions 10, 12 and 17) and
  then checks friends for good fits once (decision 46, up to `CHECKS_PER_DAY`), which stands for that day's check;
  from then on the checks run daily with their cap.

  **Groups too** (the owner's decision): after the sent requests it saves the person's groups (Save my groups,
  `src/jobs/groups.ts`), and right after the first full save it checks them (decision 48, `src/jobs/groups-check.ts`,
  up to `GROUP_CHECKS_DAILY`), before Tidy up. The first time, the day waits for both, and either one that goes wrong
  is tried again in a few minutes, as the lists are; the first check stands for that day's group checks. After that
  the groups are saved again once their last save is 7 days old, like the friends list, and checked by the daily
  group checks; neither holds the day up. Kept in `list_saves.groups_at` and `group_checks_at`
  (`20261027002830_outreach_list_saves_groups.sql`), noted with `outreach.lists.saved` (`groups`, `group_checks`).

  **The live checklist** (`preDaySteps`, `PRE_DAY_WORDS`): while the steps before the first day run, the web (Today's
  status strip and the Live view, `pre-day-list.tsx`), the phone's live view (`PreDayPart`) and the extension's
  panel list them in order (Save your friends list, Save friend requests you got, Save friend requests you sent,
  Save your groups, Check your groups, Work out who to unfriend, Check your friends for good fits), each ticked once
  noted, the one under way showing what the extension says it's doing ("Reading your friends… 1,240 friends so far.",
  "3 of 8 groups checked. Reading …"). No new channel: the ticks are `outreach.live`'s `lists`, and the progress is
  the working computer's status line, which the jobs' `job.progress` already sends with each beat. Each beat also
  says which step it's doing (`doing`, the runner's `beforeNow`; `addon_outreach.computers.doing`,
  `20261027003100_outreach_computer_doing.sql`), so the web and the phone show the count under that step and no
  other (`preDayNow`): while the extension does other work, no line shows under a step. While a step runs its count
  is sent and told every `PRE_DAY_LINE_SECONDS` (4) rather than every 20 and 45, so it goes up as it reads. Work out
  who to unfriend is one call to HandsFreeOS, so it has no count. The web and the phone take the first step not done
  as the one under way. It shows only while the day is started, and goes once every step is done.

- **Settings in HandsFreeOS** (decisions 37 to 40 and 73, `/a/outreach?view=settings&part=`, `automation.ts`,
  `ops/automation.ts`, `settings-parts.ts`, the web's `settings-page.tsx`, `settings-view.tsx` and
  `use-autosave.ts`, the extension's `src/hfos/follow.ts`): every setting the extension follows is set here, never in
  the extension, a page for each part, each change saved as it's made. **General** holds the person's own on every
  network: how the AI writes for them, the working hours and how the phone hears about messages waiting (`pushes`).
  **Each network's page** holds On for you, what it does there on its own, Replies, helpful posts and along the way
  (only the switches its runner does, `ticksShownOn`), and on Facebook the three switches the extension used to keep (**Note my steps on Facebook**, **Read chats as I open
  them**, **Look for posts as I scroll a group**). For owners and admins, **For your team** on General holds the
  choices people may pick, where a new person starts (`rules` in the business's Social Outreach settings), and the
  business's other Social Outreach settings (`business-settings.tsx`), which used to be on the Add-ons page: that page
  now only links here (`settings-link.tsx`, or a line saying where they are for people who can't change them); and
  **For your team on** each network's page holds whether the team may use it and its daily limits under the starting
  ones. An owner or admin picks anyone under **Settings for** and changes theirs; the person then sees "Changed by".
  The extension loads them when the person signs in and hears each change within seconds on the same live channel
  the web listens on, while Chrome is open; its panel shows a short summary with **Change in HandsFreeOS**.
- **Autopilot** (decision 151, `autopilot.ts`, `ops/autopilot.ts`, the worker's `autopilot.ts`, the web's and the
  phone's `autopilot-list.tsx`): one switch at the top of General turns everything on its own on every network the
  person works, and an hour before each working day it lists the people it plans to reach for the first time, first on
  Needs you with a push, for them to OK, take off for the day, or mark Don't pitch or Never contact. Nobody on it is
  reached till they're OK'd, and once OK'd the steps after go without asking. Once nobody on it waits, it's one line at
  the bottom of Needs you, with Show (decision 160). Their own picks come back when it's off.
- **Live status and control** (decision 41, `/a/outreach?view=live`, `live.ts`, `ops/live.ts`, `ops/day.ts`, the
  web's `live-view.tsx`, the extension's `src/hfos/live.ts`): the **Live** tab shows what the person's extension is
  doing right now, on which computer, the next step, today's counts against the limits, how many things wait for
  them (Waiting for you's count, linking there), a Facebook warning, and a feed of today's steps, all live. **Start my day** and **Stop for today** there
  keep the person's day in HandsFreeOS (`addon_outreach.days`), and the computer that works follows within seconds
  over the live channel. Each install of the extension is a computer (`addon_outreach.computers`) with a plain name
  ("Chrome on Windows"), renamable and removable on the tab (a fresh install takes its old computer's place, decision
  85); only the one the person used last works, and the others stand by and
  say why. With no word from it for 3 minutes the tab says "Your computer is offline: nothing runs until Chrome is
  open. Last seen 2:14 PM." While it's shown, the tab asks again every minute, so a computer still beating never
  looks offline. A warning stops the day there too and pushes to the person's phone once that day. Owners
  and admins see each person's status, computer, counts and how many wait, never their lines or messages.
- **Waiting for you** (decisions 40, 42 and 72, `/a/outreach?view=waiting`, `waiting.ts`, `waiting-words.ts`,
  `ops/waiting.ts`, `ops/needs.ts`, the web's `waiting-view.tsx`, the worker's `waiting.ts`, the extension's
  `src/hfos/waiting.ts` and `src/panel/needs.ts`): one list of everything waiting for the person, worked out each
  time (`outreach.waiting`), the same as **Needs you** on Today, on the web and the phone. The extension's panel no
  longer lists it (decision 72, replacing the list in the panel that decisions 42 and 59 gave it): it says how many
  things need the person in one line under Next up, with a link to Needs you, and the number is on its icon. **Your computer needs you** (an ask with a step handed to the person, below, with **Carry on**, **Skip** and
  **Stop**); **Replies handed over to you** (each waits for an OK of its own); **Messages to OK**, with **Approve all**,
  which leaves a reply handed over or one to someone who needs the person; **Steps it needs you for**, a step the
  extension couldn't do there and then (a button or box it couldn't find, a different page, the network not taking
  it, a message that didn't go), with **I did it** and **Let it go**, each marked with its profile's network
  (`platform`) and said in that network's words ("Send … a connection request yourself" on Alignable, "Follow …
  yourself" on Instagram, `needTitle`), the person's name the button that opens the person menu (their page on that
  network first, decision 91), beside **Open on <network>** (`needUrlOf`: the link given when it's on their network,
  the post or the chat, else their page there, so every step links; one kept with none, as every network's but
  Facebook's were before 26 October 2026, opens their page when it's read); and **Friend requests to decide**, those from the last
  two weeks that didn't fit a playbook (or fit but are on Don't pitch), with why and **Leave it**; from decision 136,
  with what the AI says of each and **Confirm** and **Delete** on Facebook, LinkedIn and Alignable. Each tab's label
  carries the count. New
  messages and steps reach the phone as the person's **pushes** setting says: one bundled push at most every 2 hours
  in their working hours ("5 messages to OK", the default), or one for each ("LinkedIn message to OK", decision 146);
  a reply handed over pushes at once either way. The extension's Chrome pop-ups follow the same rule on the computer that works. A click opens
  Needs you in HandsFreeOS in a tab (`outreachPath(…, 'waiting')`, at `#needs-you`), never the side panel (decision
  72).
- **Asking the extension** (decision 43, `asks.ts`, `ops/asks.ts`, `addon_outreach.asks`, the web's `asks.tsx`, the
  worker's `asks.ts`, the extension's `src/asks/run.ts` and `src/hfos/asks.ts`): what needs the browser is asked of
  the person's working computer from the app. The buttons on the Friends, Groups, Chats and Today tabs (and the
  phone's Groups and Chats screens) make an ask
  (`outreach.ask.make`), one of eighteen kinds: the file's three steps and bringing it in, friend requests, the
  friends list, groups, a groups search, checking groups, joining groups, putting up a helpful post, group members (the best groups, ones named, or a pasted link), Find posts,
  Read my chats, checking friends for good fits, cancelling and unfriending the ticked, and a look-up before drafting. Asking again while one like it
  is open answers that one. The computer that works hears of it on the live channel (or with its next beat), takes it
  (`outreach.ask.take`), does it with its jobs, one at a time and never beside a step of the runner's, says how it's
  going (`outreach.ask.progress`) and how it ended (`outreach.ask.end`, which waits in the extension with no
  connection). Each shows live under its button and in the Live tab's **Asked of your computer**, with **Stop**
  (`outreach.ask.cancel`). A step it can't find is handed to the person: the tab comes to the front, Chrome pops up,
  their phone hears "Your computer needs you", and Waiting for you lists it, with **Carry on** and, for someone
  ticked, **Skip** (`outreach.ask.reply`), pressed on the web or the phone; the extension hears the answer on the
  live channel, or with its next look every 20 seconds. Its panel says what to do and to press Carry on in
  HandsFreeOS → Needs you, with a link there, and keeps only **Stop** (decision 72). A day with no computer on lets
  an ask go; Chrome closing mid-way ends it as lost; half an hour with no answer stops it. Asks are kept a week.
- **On the phone** (decision 44, `apps/mobile/src/addons/outreach/`, `words.ts`, `views/waiting.ts`): one item
  under More, **Social Outreach**, saying how many messages wait for the person's OK, opens the add-on's own screen:
  **Waiting for you**, **Live**, **Today**, **Pipeline**, **Groups**, **Chats**, **Playbooks** and **Settings**, at the web's own
  addresses (`/a/outreach?view=…`, `/a/outreach/playbooks/<id>`), so every link and push opens there. Waiting for you
  works with no signal: each person's messages waiting for their OK reach their phone alone (`addon_phone_rows`,
  source `sends`, sealed to the person by `private.addon_phone_own_table`, 20261027001800) and leave it once OK'd,
  skipped or sent, so they read them, OK, change, skip and Approve all on a plane; each press waits on the phone and
  goes when it's back online, and its message stays off the list until it has gone. An OK that waited more than 30 minutes asks "Still send?" first; a skip goes whenever,
  but never undoes an OK given after it was pressed; Approve all names what the phone showed and passes over any
  handled elsewhere meanwhile (`partial`). The steps it needs them for and the friend requests to decide come from
  HandsFreeOS, with signal. The Live screen asks again every minute and keeps the last answer "As of 2:14 PM" without
  signal; Start my day and Stop for today wait on the phone too, and show as pressed only while they wait there.
  Like the web, it names an open computer when the one that works is offline, shows the others as standing by, and
  offers no Start my day while a Facebook warning keeps the day stopped. Today OKs and skips its drafts, puts a post aside,
  has each person's menu as the web's (**Add to Contacts**, with the same-named customers offered first, **Demo
  booked** and **Don't pitch**; the phone's `person-menu.tsx`) and, for owners and admins, ends training wheels; Groups and Chats search and page as the web's, and ask the
  person's computer as the web's buttons do (decision 43, the phone's `asks.tsx`): **Save my groups**, **Find
  groups**, **Save members of my best groups**, **Find posts**, a group's **Save its members** and **Read my chats**,
  each with the line of its latest ask; the Live screen lists what was asked (**Asked of your computer**), and Waiting
  for you what needs the person there first (**Your computer needs you**), with **Carry on**, **Skip** and **Stop**
  (`outreach.ask.make`, `.reply`, `.cancel`, online); Playbooks are
  read by everyone and changed a part at a time by owners and admins, each save put on the playbook as it is now so a
  change made meanwhile on the web stays; Settings has the web's menu and parts (decision 73), each part a screen
  pushed over the menu (`?part=` in its address, the manifest's `ui.phone` reading `part` and `net`), with Settings
  for (owners and admins), every change saved as it's made, and no Start fresh; **Where your team gets the
  extension** is checked as the web's box checks it (`extensionLinkProblem`). Activity and Friends have a lot to look through, so they stay on the web (the manifest's `ui.phone`
  `web`), and so do their asks (the file, friend requests, friends, tidying), drafting a message with its look-up,
  and copying an opener; the AI's playbook help came to the phone later (decision 104). What the phone shows, but for Waiting for you's messages, needs
  signal, and says so plainly without it. What waits on the phone with no signal and goes when it's back
  (`apps/mobile/src/changes/commands.ts`): OK, change and Approve all on a message (`outreach.send.approve`, held to
  30 minutes, then "Still send?"); Skip on a message, Start my day and Stop for today, **I did it** and **Let it go**
  on a step, **Leave it** on a friend request, and **Not for me** on a post (`outreach.send.skip`, `.day.start`,
  `.day.stop`, `.need.clear`, `.request.set_aside`, `.post.skip`, as long as it takes). What needs signal there and
  then, and is never queued: saving settings (someone's, `outreach.automation.save`, and the business's,
  `addon.save_settings`), ending training wheels (`outreach.wheels.end`), writing or archiving a playbook
  (`outreach.playbook.save`, `.archive`), asking the computer, Carry on, Skip and Stop (`outreach.ask.make`, `.reply`,
  `.cancel`), and the person menu's Add to Contacts, Mark as client, Demo booked, Don't pitch and Never contact
  (`outreach.profile.contact`, `outreach.client.set`, `outreach.demo.mark`, `outreach.friend.set`, with where they
  stand from `outreach.profile.marks`; its Open items work with none). The words the web and the phone
  both say are core's `words.ts` (`OUTREACH_WORDS`), which the web reads too: its Settings, Waiting for you, Today
  and Live tabs, its Settings pages and the Add-ons page's link to them, the person menu (`OUTREACH_WORDS.person`,
  `sameNamePeople`), and its tabs' names and the labels its Playbooks, Groups and Chats tabs share with the phone. The web's step-by-step playbook builder keeps its own questions, which the phone doesn't ask. The helpers that write phone rows (`addon_phone_upsert` and the seals) run only as their owner: nobody
  signed in may call them.
- **The setup** (decisions 36, 45, 83 and 87, `/a/outreach/setup`, `setup.ts`, `ops/setup.ts`, the web's
  `setup-view.tsx`, `setup-steps.tsx` and `setup-network.tsx`): Social Outreach's onboarding, a step at a time in the
  same card as the main app's, with a list of the steps beside it (folded on a phone). A **main setup** in three
  parts, once per person: **Your business** (the main offer, a playbook, a short video if the business wants one, the
  team's rules, with each network's own daily limits; owners and admins only), **Your computer** (the extension) and
  **You** (your messages, each to change or to have the AI write again with a note; the networks you use; then your
  goal, at the safe pace of all of them, decision 88). Then a **short setup for each network** they turn on,
  Facebook first: Allow it in Chrome (not on Facebook), a playbook for it (only while none runs there), your profile
  there, what it does there, and your first
  day there (`?net=linkedin&step=allow`). Each step ticks from what's true, never from a button pressed, and **Skip
  for now** leaves it to do. The main offer and a playbook are built on their own pages, which come back to the step
  (`back=`, `from=setup`). The install has five steps, each with a picture of Chrome drawn in the app's colours
  (`install-pictures.tsx`), the sign-in ticking by itself, and **Stuck?** folded under them; a network's Allow has
  three. It opens at the first step left, can be left with **Finish later** and picked up from the **Next** line on
  every tab ("Next: Main offer · 5 of 8 done.", with **Carry on** and **Hide**), and **Set up again** on the Settings
  tab opens it at the first step. Someone who never saved their own settings and never started it is sent there from
  the bare Social Outreach page, and the extension opens it in a tab when they sign in (decision 21a); the phone's
  Social Outreach screen says to set it up on a computer until it's finished (`SETUP_WORDS.onPhone`, while
  `finishedAt` is empty, whether or not the web's line was hidden). On a phone or a browser other than Chrome, the
  steps done on a computer say so, with the page's link to copy. The extension downloads from HandsFreeOS itself
  (decision 71): the setup's install step and Settings → Your computer have **Download HandsFreeOS Social** with its
  version, when it was last updated and its size, the same button AI Social Media Content Creator's Settings has, and
  the extension says its version at the top of its panel (decision 189). A business that keeps its own copy pastes its link under **Where your team gets the extension**
  (Settings → General, For your team, on the web; and on the phone), and everyone's download is that one instead.
- **Playbooks** (`/a/outreach?view=playbooks`): what the business is looking for on social media, how it sounds and
  which of its tags to use. Each has a goal, a niche inside the business's main offer with its biggest problem and its
  own proof (decision 62), an offer and link, something useful to send, who it's for, signs to look for and who to
  skip, where to look, the steps it takes and how fast, the tone, sample messages, the openers, the conversation, words
  to avoid, a disclaimer and the tags. The first template is **CRM demos**, then the ready-made **Home buyers and
  sellers** (real estate agents), **Home service estimates** and **Coaching calls** (decision 117); a blank one is
  always there.
- **The playbook builder** (`/a/outreach/playbooks/new`, `/a/outreach/playbooks/<id>`): a playbook asked a step at a
  time, twelve steps from the goal to a summary, each with ideas to tap and room for the business's own words. The
  niche step shows the live main offer, offers its who and its proof to tap, and **Check it fits my main offer**; with
  none live it says where to build one, and carries on without. The offer step starts a new playbook's offer as the
  main offer's outcome in a few words, offers the business's booking pages as the link, and asks for something useful
  to send; the tags step offers its own tags. A new playbook walks every step; changing one opens on the summary, where
  each part has its own Change.
- **AI help on each part of a playbook** (owners and admins): under every part the person writes, **Improve**
  rewrites what's there and **Suggest more** (or **Write it for me**) offers more, from the whole playbook as it
  stands. Words come back three to pick from; list lines to tap in one by one, or a rewritten list to use instead;
  questions with their answers, what each leads to and only the playbook's own tags. Nothing is used until the person
  picks it, and it counts against the business's daily AI limit (`playbook-assist.ts`; the worker's
  `outreach.playbook.assist` action). The AI reads the live main offer with the playbook, so what it writes stays inside
  the offer's who and in line with its outcome and guarantee. The goal, link, steps and pace are choices, not writing,
  so they have none; proof has none either, as a result is real or it isn't there.
- **Whether the niche fits the main offer** (`niche-fit.ts`; the worker's `outreach.playbook.niche_fit` action): the AI
  says **inside** the offer's who, **really a second offer** (it needs another outcome or price), or **outside** it,
  with why in a line. It only says; it never stops a playbook being saved. With no live main offer it says so and the
  AI isn't asked.
- **The conversation**: the questions to work into a chat, each with the answers people give. An answer can add one of
  the playbook's tags, and says what's next: the next question, a question further down, the offer, checking back
  later, or stopping. A question with no answers is answered in the person's own words.
- **Add to Contacts, in the app** (`outreach.profile.contact`): the extension no longer saves a profile or a chat by
  a button (settings part 4). The people the person reaches are kept as profiles by noting; the person menu on Today
  (the web's and the phone's), the Friends tab, the Chats tab and Waiting for you adds one to Contacts with Facebook as the source, or ties them to the
  same-named customer the person picks (`person-menu.tsx`, `same-name.tsx`).
- **Save to their card, on the web** (`outreach.chat.keep`, `chat-keep.tsx`): chats come onto the Chats tab through
  **Read chats as I open them**, **Read my chats** and the file; **Save to their card** on a chat there, or on a reply
  waiting for the person, copies its messages onto the customer's Social card, each with when it was sent. Nobody in
  Contacts yet: the same-named customers are offered first, or they're added. Saved again, only what's new is added.
  Nothing is read on Facebook for it.
- **A Social card on each customer** (`person.panels`, and the phone's customer page): each profile saved for them
  with how they came along (decision 103: where they stand, the groups they were found in, the chat's summary and
  every step), and each chat saved to their card.
- **The Assistant** (Ask HandsFreeOS): it can do everything a person does on the add-on's screens, on the web or the
  phone, as that person. Its 72 tools are the add-on's own operations, each declaring `ai`: the 34 look-ups (Today,
  Waiting for you, the pipeline, friends, chats, groups, helpful posts, partners, the numbers, the settings and the
  team's views for owners and admins) and 38 changes. Those that reach people, change settings, add a customer or
  can't be taken back wait for the person's OK on a card (Approve messages, Start my day, an ask of their computer,
  a playbook, the extension's settings, Add to Contacts, Don't pitch and Never contact, and the rest the test lists);
  the others run on their own, like skipping a message or Stop for today. Its AI buttons are tools too, from the
  worker actions' `ai`: Improve on a playbook's part, the niche check, Draft a message, writing the sample messages and
  one again, more options for a part of the profile, and the video script. Each only drafts or writes the person's
  own suggestions, so they run on their own. What the extension reads off a network and the worker's own work stay
  theirs (below), and so do the actions only the extension asks for (`outreach.profile.check`, `outreach.like.pick`,
  `outreach.join.answer`).

## How it fits together

| Piece                                                    | Where                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest, operations, tables, shapes                     | `packages/core/src/addons/outreach/`                                                                                                                                                                                                                                                |
| What a save takes: lengths, counts, id shapes (no zod)   | `packages/core/src/addons/outreach/limits.ts`                                                                                                                                                                                                                                       |
| Worker half: the AI reading the chats, and its drafts    | `apps/worker/src/addons/outreach/`                                                                                                                                                                                                                                                  |
| What the extension notes, and the panel's shapes         | `packages/core/src/addons/outreach/activity.ts`, `ops/activity.ts`                                                                                                                                                                                                                  |
| The page and its tabs, and the Social card               | `apps/web/src/addons/outreach/`, `/a/outreach`                                                                                                                                                                                                                                      |
| The playbook builder                                     | `apps/web/src/addons/outreach/playbook-builder.tsx`, `/a/outreach/playbooks/…`                                                                                                                                                                                                      |
| Tables and permissions                                   | `supabase/migrations/20261024000100_addon_outreach.sql`, schema `addon_outreach`                                                                                                                                                                                                    |
| Groups and steps noted                                   | `supabase/migrations/20261026000300_outreach_activity.sql`                                                                                                                                                                                                                          |
| Friends, Keep and Don't pitch, and how someone fits      | `friends.ts`, `fit.ts` (no zod) and `ops/friends.ts` in the add-on's folder                                                                                                                                                                                                         |
| Friends and the Don't pitch list                         | `supabase/migrations/20261026000400_outreach_friends.sql`                                                                                                                                                                                                                           |
| Facebook's download file: reading it, and bringing it in | `download-read.ts` (reads the zips, no zod), `download.ts` and `ops/download.ts`                                                                                                                                                                                                    |
| The extension getting the file                           | `apps/extension/src/facebook/fetch.ts`, `src/jobs/file.ts`, `src/jobs/file-in.ts`, `src/offscreen.ts`                                                                                                                                                                               |
| What the file said, by name                              | `supabase/migrations/20261027000300_outreach_facebook_download.sql`                                                                                                                                                                                                                 |
| Chats read live in Messenger                             | `chat-collect.ts`, `supabase/migrations/20261027000600_outreach_chat_reads.sql`                                                                                                                                                                                                     |
| Groups, their people, and the list for today             | `groups.ts`, `today.ts`, `supabase/migrations/20261027000700_outreach_groups.sql`                                                                                                                                                                                                   |
| Tidying up friends, and Facebook's warnings              | `tidy.ts`, `ops/tidy.ts`, `supabase/migrations/20261027000900_outreach_tidy_and_warnings.sql`                                                                                                                                                                                       |
| The buttons pressed to cancel and unfriend               | `apps/extension/src/facebook/tidy.ts`, `src/jobs/tidy.ts`                                                                                                                                                                                                                           |
| Posts worth a comment, and the AI's check of them        | `posts.ts`, `ops/posts.ts`, `supabase/migrations/20261027001000_outreach_group_posts.sql`                                                                                                                                                                                           |
| Posts asking for the offer, fast (decision 49)           | `posts.ts`, `apps/worker/src/addons/outreach/posts.ts`, `apps/extension/src/jobs/posts.ts`, `src/auto/run.ts`, `supabase/migrations/20261027002300_outreach_fast_posts.sql`                                                                                                         |
| Helpful posts, and who engages (decision 50)             | `helpful.ts`, `ops/helpful.ts`, `apps/worker/src/addons/outreach/helpful.ts`, `apps/extension/src/jobs/helpful.ts`, `src/facebook/compose.ts`, `apps/web/src/addons/outreach/helpful-card.tsx`, `supabase/migrations/20261027002400_outreach_helpful_posts.sql`                     |
| Finding posts, and looking people up before drafting     | `apps/extension/src/jobs/posts.ts`, `src/jobs/lookup.ts`, `src/facebook/browse.ts`                                                                                                                                                                                                  |
| Replies, openers and demos                               | `alerts.ts`, `openers.ts`, `demos.ts` and their `ops/`, `supabase/migrations/20261027001100_outreach_replies_openers_demos.sql`                                                                                                                                                     |
| The pushes, and a booking through the demo link          | `apps/worker/src/addons/outreach/alerts.ts`, `demos.ts`; `apps/worker/src/addons/alerts.ts` (`pushAddonNotice`)                                                                                                                                                                     |
| Times to meet in the chat (decision 149)                 | `meeting-times.ts`, `ops/meeting-times.ts`, `apps/worker/src/addons/outreach/times.ts`, `times-check.ts`, `supabase/migrations/20261027022500_outreach_time_offers.sql`                                                                                                             |
| The extension on its own: choices, and the warm-up       | `automation.ts`, `ops/automation.ts`, `supabase/migrations/20261027001200_outreach_automation.sql`                                                                                                                                                                                  |
| Settings in HandsFreeOS, and the business's rules        | `automation.ts`, `ops/automation.ts`, `apps/web/src/addons/outreach/settings-view.tsx`, `business-settings.tsx`, `settings-link.tsx`, `supabase/migrations/20261027001400_outreach_settings_in_app.sql`                                                                             |
| The extension following them live                        | `apps/extension/src/hfos/follow.ts`, `src/panel/status.ts`                                                                                                                                                                                                                          |
| Live status, computers, the day, the feed                | `live.ts`, `ops/live.ts`, `ops/day.ts`, `apps/web/src/addons/outreach/live-view.tsx`, `supabase/migrations/20261027001500_outreach_live.sql`                                                                                                                                        |
| The extension's heartbeat, and following the day         | `apps/extension/src/hfos/live.ts`, `src/hfos/follow.ts`, `src/background.ts`                                                                                                                                                                                                        |
| The warning push, and pruning the feed                   | `apps/worker/src/addons/outreach/live.ts`                                                                                                                                                                                                                                           |
| Messages on their own, and training wheels               | `sends.ts`, `ops/sends.ts`, `supabase/migrations/20261027001300_outreach_sends.sql`                                                                                                                                                                                                 |
| Waiting for you, and steps it needs you for              | `waiting.ts`, `waiting-words.ts` (no zod of its own), `ops/waiting.ts`, `ops/needs.ts`, `supabase/migrations/20261027001600_outreach_waiting.sql`                                                                                                                                   |
| Waiting for you's tab, and its pushes                    | `apps/web/src/addons/outreach/waiting-view.tsx`, `apps/worker/src/addons/outreach/waiting.ts`                                                                                                                                                                                       |
| The icon's number, the panel's line, and the pop-ups     | `apps/extension/src/hfos/waiting.ts`, `src/hfos/needs-you.ts`, `src/panel/needs.ts`, `src/background.ts`                                                                                                                                                                            |
| Lists first, before the day (decision 60)                | `lists.ts`, `ops/lists.ts`, `apps/extension/src/auto/lists.ts`, `src/jobs/people.ts`, `src/jobs/groups.ts`, `src/jobs/groups-check.ts`, the web's `pre-day-list.tsx`, `supabase/migrations/20261027002800_outreach_list_saves.sql`, `20261027002830_outreach_list_saves_groups.sql` |
| The runner, and what it presses                          | `apps/extension/src/auto/plan.ts`, `src/auto/run.ts`, `src/auto/turns.ts`, `src/facebook/auto.ts`, `src/panel/status.ts`, `src/tab.ts`                                                                                                                                              |
| The plan, and the day's rules (decision 195)             | `plan-rules.ts` and `runners.ts` (the day's rules, the extension's own), `plan.ts`, `ops/plan.ts`, `apps/extension/src/hfos/plan.ts`, the web's `plan-view.tsx`, the phone's `plan.tsx`, `supabase/migrations/20261027036200_outreach_plan_days.sql`                                |
| Changes to the plan (decision 195, step 3)               | `plan-changes.ts`, `ops/plan-changes.ts`, `ops/today.ts` (the extension's list), the web's `plan-change.tsx`, `supabase/migrations/20261027036900_outreach_plan_changes.sql`                                                                                                        |
| Stages and the pitch (decision 47)                       | `stages.ts`, `ops/stages.ts`, `apps/web/src/addons/outreach/pipeline-view.tsx`, `apps/mobile/src/addons/outreach/pipeline.tsx`, `supabase/migrations/20261027002100_outreach_stages.sql`                                                                                            |
| The fits among friends and chats (decision 46)           | `checks.ts`, `ops/checks.ts`, `apps/worker/src/addons/outreach/checks.ts`, `apps/extension/src/jobs/checks.ts`, `supabase/migrations/20261027002000_outreach_fit_checks.sql`                                                                                                        |
| Groups, theirs first, then new ones (decisions 48, 148)  | `group-checks.ts`, `ops/group-checks.ts`, `apps/worker/src/addons/outreach/groups.ts`, `apps/extension/src/jobs/groups-check.ts`, `src/jobs/join.ts`, `src/facebook/join.ts`, `supabase/migrations/20261027002200_outreach_group_checks.sql`                                        |
| Finding people by topic (decision 92)                    | `finds.ts`, `ops/finds.ts`, `topics.ts`, `sends.ts` (`commentHoldOn`), `apps/worker/src/addons/outreach/words.ts`, `apps/extension/src/jobs/found-checks.ts`, `src/auto/comments.ts`, `supabase/migrations/20261027014100_outreach_found_by_topic.sql`                              |
| Asking the extension                                     | `asks.ts`, `ops/asks.ts`, `apps/web/src/addons/outreach/asks.tsx`, `apps/worker/src/addons/outreach/asks.ts`, `supabase/migrations/20261027001700_outreach_asks.sql`                                                                                                                |
| Its jobs                                                 | `apps/extension/src/asks/run.ts`, `src/hfos/asks.ts`, `src/jobs/`, `src/offscreen.ts`                                                                                                                                                                                               |
| Reading as the person goes, panel or not                 | `apps/extension/src/facebook/looking.ts`, `src/hfos/looked.ts`, `src/content.ts`                                                                                                                                                                                                    |
| Spotting replies on the page                             | `apps/extension/src/facebook/replies.ts`, `src/hfos/replies.ts`, `src/content.ts`                                                                                                                                                                                                   |
| The phone: its screens, and the words they say           | `apps/mobile/src/addons/outreach/`, `app/app/w/[workspaceId]/(tabs)/(more)/a/outreach/`, `words.ts` (the web's too)                                                                                                                                                                 |
| The phone's copy of Waiting for you                      | `views/waiting.ts`, `../phone-rows.ts`, `supabase/migrations/20261027001800_outreach_on_the_phone.sql`                                                                                                                                                                              |
| The setup, in HandsFreeOS                                | `setup.ts`, `ops/setup.ts`, `apps/web/src/addons/outreach/setup-view.tsx`, `setup-steps.tsx`, `setup-network.tsx`, `install-pictures.tsx`, `extension-link.tsx`, `/a/outreach/setup`                                                                                                |
| The extension's first run, and the setup's table         | `apps/extension/src/hfos/setup.ts`, `supabase/migrations/20261027001900_outreach_setup.sql`                                                                                                                                                                                         |
| How the AI writes, and a message as a few texts          | `voice.ts`, `today.ts` (`checkedDrafts`), `apps/worker/src/addons/outreach/today.ts`, `apps/extension/src/auto/run.ts`, `supabase/migrations/20261027002600_outreach_voice.sql`                                                                                                     |
| The chat so far beside a message waiting                 | `sends.ts` (`recentBubbles`), `ops/common.ts` (`recentOf`), `apps/web/src/addons/outreach/chat-bubbles.tsx`, `apps/mobile/src/addons/outreach/chat-bubbles.tsx`                                                                                                                     |
| Don’t pitch covering a person kept twice                 | `ops/common.ts` (`neverTwins`, `pitchable`), `supabase/migrations/20261027002500_outreach_dont_pitch_twins.sql`                                                                                                                                                                     |
| Start fresh                                              | `apps/web/src/addons/outreach/start-fresh.tsx`, core’s `addon.start_fresh`, `apps/extension/src/hfos/follow.ts` (`forgetOnFreshStart`)                                                                                                                                              |
| Expert comments on posts (decisions 141 and 143)         | `posts.ts` (`POST_CHECK_SYSTEM`, `SEARCH_PARTS`), `topics.ts`, `today.ts` (`TASK.comment`, `withoutStockPraise`), `playbooks.ts` (`facebookSearches`), `apps/extension/src/jobs/posts.ts` (`searchPosts`)                                                                           |
| The extension                                            | `apps/extension`                                                                                                                                                                                                                                                                    |

Operations, all through the kernel:

| Operation                                             | Who               | What                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `outreach.playbook.list`                              | `outreach.use`    | The playbooks, those in use first                                                                                                                                                                                                                                                                                                   |
| `outreach.playbook.save`, `outreach.playbook.archive` | `outreach.manage` | Write one; put one away or bring it back                                                                                                                                                                                                                                                                                            |
| `outreach.playbook.words`                             | the worker        | The AI's words for a customers' playbook (decision 92): fills only a list still empty that it hasn't written, sets works online only while unsaid, never a partner playbook                                                                                                                                                         |
| `outreach.chat.keep`                                  | `outreach.use`    | Save to their card: one of the person's own chats on the Chats tab onto the customer's Social card; refused until they say who (`outreach_chat_who`)                                                                                                                                                                                |
| `outreach.lookup`                                     | `outreach.use`    | Which profiles and chats on a page are saved, who in Contacts has a name, and Keep and Don't pitch (Add to Contacts' same-name check; no longer used by the extension)                                                                                                                                                              |
| `outreach.profile.contact`                            | `outreach.use`    | Add to Contacts: a profile kept here becomes a customer (source Facebook), or is tied to the one named                                                                                                                                                                                                                              |
| `outreach.client.set`                                 | `outreach.use`    | Mark as client, or Not a client after all: the Client tag on their customer in Contacts (added first when they aren't there), and anyone's outreach to them waiting skipped; needs `records.write` too                                                                                                                              |
| `outreach.profile.marks`                              | `outreach.use`    | Where someone stands as their person menu opens: in Contacts, a client and why, a partner, a demo booked, on Don't pitch or Never contact and who put them on, and whether the person may take them off                                                                                                                             |
| `outreach.person`                                     | `outreach.use`    | A customer's profiles and chats, for the Social card                                                                                                                                                                                                                                                                                |
| `outreach.touch.save`                                 | `outreach.use`    | A step the person took on Facebook, as the extension saw it: to whom, and the group they came from                                                                                                                                                                                                                                  |
| `outreach.activity.posts`                             | `outreach.use`    | The posts liked and commented on over a stretch, the latest first, with what the extension's own said; everyone's for owners, admins. Not them: `outreach_activity_everyone`                                                                                                                                                        |
| `outreach.activity`                                   | `outreach.use`    | The panel's numbers over a stretch, with demos, by group and person; everyone's for owners, admins                                                                                                                                                                                                                                  |
| `outreach.friend.note`                                | `outreach.use`    | The person confirmed or deleted a friend request on Facebook                                                                                                                                                                                                                                                                        |
| `outreach.friends.save`                               | `outreach.use`    | The person's friends list or requests, as far as the page loaded, up to 500 at a time; a friend on it now clears the person's need to send them a request                                                                                                                                                                           |
| `outreach.friend.set`                                 | `outreach.use`    | Keep (the person's own), or Don't pitch or Never contact (the business's), for someone; Don't pitch skips the outreach waiting for them (a reply stays), Never contact every message waiting                                                                                                                                        |
| `outreach.friends`                                    | `outreach.use`    | The Friends tab: the counts, and a page of one list searched by name, the requests by fit, the good fits with the AI's check; and how far checking has come                                                                                                                                                                         |
| `outreach.checks.next`                                | `outreach.use`    | Who the person's computer checks next for a good fit, in order, no more than today has room for                                                                                                                                                                                                                                     |
| `outreach.check.look`                                 | `outreach.use`    | What someone's profile and business page said as the computer read it, for the AI; or that Facebook showed someone else                                                                                                                                                                                                             |
| `outreach.check.save`                                 | the worker        | What the AI made of them: good, might fit or not, the playbook, why, who they are and a first step; the lines go                                                                                                                                                                                                                    |
| `outreach.finds.save`                                 | `outreach.use`    | People found by topic (decision 92): who liked or commented on a good post, a search's businesses, a group's members; never the person, the post's writer, anyone known, reached or left alone, or a place outside the business's countries; nobody new while 3 days of checks wait                                                 |
| `outreach.finds.next`                                 | `outreach.use`    | Who of the people found the person's computer checks next, writers first, no more than today's found checks have room for                                                                                                                                                                                                           |
| `outreach.finds.searches`                             | `outreach.use`    | Alignable's searches for today: 3 kinds of business in turn, each with whether its playbook works online                                                                                                                                                                                                                            |
| `outreach.stages`                                     | `outreach.use`    | The Pipeline: everyone the person reached by where they stand, counted by stage, one stage or all in play (never clients or not a fit), by name                                                                                                                                                                                     |
| `outreach.stage.mark`                                 | `outreach.use`    | Ready to pitch, pitched, not a fit, or back in play, for someone the person reached                                                                                                                                                                                                                                                 |
| `outreach.download.save`                              | `outreach.use`    | A part of Facebook's download file as the browser read it; the last matches names and puts it in                                                                                                                                                                                                                                    |
| `outreach.chats.collect`                              | `outreach.use`    | Up to 10 chats read live in Messenger: their latest messages join what's kept, for the AI to read                                                                                                                                                                                                                                   |
| `outreach.groups.save`                                | `outreach.use`    | The groups a page lists, with what it said about each, up to 100 at a time                                                                                                                                                                                                                                                          |
| `outreach.group.save`                                 | `outreach.use`    | A group and up to 500 people from its People tab; its admins page marks its admins as read                                                                                                                                                                                                                                          |
| `outreach.groups`                                     | `outreach.use`    | The Groups tab: the counts, and a page of groups, those bringing results first, then by fit                                                                                                                                                                                                                                         |
| `outreach.groups.to_check`                            | `outreach.use`    | Which groups the person's computer checks next on a network (Facebook's when none is named): their own first, then those that fit by name; none checked lately                                                                                                                                                                      |
| `outreach.group.look`                                 | `outreach.use`    | What a group's About tab, rules and latest posts said as the computer read them, for the AI; the posts go once it has                                                                                                                                                                                                               |
| `outreach.group.check`                                | the worker        | What the AI made of a group: the business's people are there, some, or not, the playbook, why and who's there                                                                                                                                                                                                                       |
| `outreach.joins.next`                                 | `outreach.use`    | Which groups to ask to join on a network (Facebook's when none is named), no more than today has room for, with people left to reach and the setting                                                                                                                                                                                |
| `outreach.join.note`                                  | `outreach.use`    | How an ask to join went: asked, waiting for the admins, joined or couldn't, with the AI's answers to its questions                                                                                                                                                                                                                  |
| `outreach.helpful.ask`                                | `outreach.use`    | Ask the AI for today's helpful post, for a group of theirs that fits: one a day, never the same group twice a week                                                                                                                                                                                                                  |
| `outreach.helpful.draft`                              | the worker        | What the AI wrote, or why the group's rules don't allow it, or that it couldn't                                                                                                                                                                                                                                                     |
| `outreach.helpful.ok`                                 | `outreach.use`    | OK it for their computer to put up, as written or changed; an ask of kind post does it                                                                                                                                                                                                                                              |
| `outreach.helpful.skip`                               | `outreach.use`    | Put it aside: it isn't posted, and the day is free for another                                                                                                                                                                                                                                                                      |
| `outreach.helpful.posted`                             | `outreach.use`    | It's up (by the extension, or the person says so), with its link once known; or it couldn't go, with why                                                                                                                                                                                                                            |
| `outreach.helpful.engaged`                            | `outreach.use`    | Who commented on and reacted to one, as the extension read it: warm leads, nobody in Contacts                                                                                                                                                                                                                                       |
| `outreach.helpful`                                    | `outreach.use`    | Today's helpful post, those up in the last fortnight with who engaged, and the person's posting choice                                                                                                                                                                                                                              |
| `outreach.helpful.next`                               | `outreach.use`    | For their computer: the one to put up (OK'd, or on its own), and those up lately to read                                                                                                                                                                                                                                            |
| `outreach.today`                                      | `outreach.use`    | The person's list for today, and today's steps against the daily limits                                                                                                                                                                                                                                                             |
| `outreach.friends.tidy`                               | `outreach.use`    | Sent requests to cancel and friends to unfriend, with today's counts against their limits                                                                                                                                                                                                                                           |
| `outreach.friend.end`                                 | `outreach.use`    | The extension cancelled a request or unfriended someone for the person                                                                                                                                                                                                                                                              |
| `outreach.warning.note`                               | `outreach.use`    | Facebook warned the person: halves their limits for 7 days, friend requests off their list for 2                                                                                                                                                                                                                                    |
| `outreach.posts.save`                                 | `outreach.use`    | Up to 30 posts from a group's feed: keeps those worth a look for the AI, and says how each stands                                                                                                                                                                                                                                   |
| `outreach.post.check`                                 | the worker        | What the AI made of a kept post: good, not, or couldn't be read, with why; and whether it's strong (decision 49)                                                                                                                                                                                                                    |
| `outreach.posts.people_next`                          | `outreach.use`    | Which good posts to read the likers and commenters of (decision 92): up to 5 a day, one asking for the offer first, then the busiest, then the newest                                                                                                                                                                               |
| `outreach.post.skip`                                  | `outreach.use`    | The person put a post aside: off their list for good. Waits on a phone as long as it takes                                                                                                                                                                                                                                          |
| `outreach.replies.note`                               | `outreach.use`    | Up to 20 chats the extension saw whose last message is theirs: each answering the person's is a reply. Keeps no receipt                                                                                                                                                                                                             |
| `outreach.opener.use`                                 | `outreach.use`    | The person copied a first message: which opener it was drafted with                                                                                                                                                                                                                                                                 |
| `outreach.openers`                                    | `outreach.use`    | Which openers work, ever or in a week or month: sent, replies, demos; everyone's for owners, admins                                                                                                                                                                                                                                 |
| `outreach.demo.mark`                                  | `outreach.use`    | Someone the person reached booked a demo some other way, or not after all; by the profile kept here too                                                                                                                                                                                                                             |
| `outreach.demo.note`                                  | the worker        | A booking through someone's demo link, from core's `appointment.booked`: a demo, once a booking                                                                                                                                                                                                                                     |
| `outreach.times.keep`                                 | the worker        | The open times a drafted message offers on the playbook's booking page, and the booking a reply makes, kept for the message queued from one of its drafts (decision 149)                                                                                                                                                            |
| `outreach.times.settle`                               | the worker        | How the check of an OK'd message's times came out: still open or booked, it goes; a time taken, it's written again with fresh times; not booked, it waits for the person with why                                                                                                                                                   |
| `outreach.automation`                                 | `outreach.use`    | Someone's settings for the extension, inside the business's rules; anyone's for owners and admins                                                                                                                                                                                                                                   |
| `outreach.automation.save`                            | `outreach.use`    | Save someone's settings; anyone's for owners and admins. A choice the business doesn't allow: `not_allowed`                                                                                                                                                                                                                         |
| `outreach.automation.people`                          | `outreach.manage` | Everyone who uses Social Outreach, with what each lets the extension do on its own                                                                                                                                                                                                                                                  |
| `outreach.warm_up.missed`                             | `outreach.use`    | The extension found no post of someone's to like: their friend request goes without                                                                                                                                                                                                                                                 |
| `outreach.request.closed`                             | `outreach.use`    | The extension found no Add friend on someone's Facebook profile: Today never picks them for a friend request, or a like before one, again (decision 156)                                                                                                                                                                            |
| `outreach.send.queue`                                 | `outreach.use`    | A message the extension drafted: it waits for the person's OK, or goes as it is; a reply as Replies says; on Instagram and Alignable a comment on a good post, with its post (decision 92)                                                                                                                                          |
| `outreach.send.approve`                               | `outreach.use`    | OK messages, changed or not; with none named, all waiting (Approve all) but those that wait one at a time (`oneByOne`). `partial` passes over any named that no longer wait, and those one at a time (the phone's Approve all). One of those named among others: `outreach_send_one_by_one`. Waits on a phone 30 minutes, then asks |
| `outreach.send.skip`                                  | `outreach.use`    | Skip a message: not sent, and off the list for today. Waits on a phone as long as it takes; never undoes a later OK: `outreach_send_okd_since`                                                                                                                                                                                      |
| `outreach.send.done`                                  | `outreach.use`    | The extension sent an OK'd message, or couldn't, and why                                                                                                                                                                                                                                                                            |
| `outreach.sends`                                      | `outreach.use`    | The person's messages waiting for their OK, and those OK'd, with their training wheels                                                                                                                                                                                                                                              |
| `outreach.wheels`                                     | `outreach.manage` | Who's on training wheels, and how far each has come                                                                                                                                                                                                                                                                                 |
| `outreach.wheels.end`                                 | `outreach.manage` | End someone's training wheels early                                                                                                                                                                                                                                                                                                 |
| `outreach.live.beat`                                  | `outreach.use`    | The extension's beat: this computer, what it's doing, new feed lines; answers whether it works, the day, and how many asks wait. Keeps no receipt                                                                                                                                                                                   |
| `outreach.day.start`, `outreach.day.stop`             | `outreach.use`    | Start my day or Stop for today, the person's own; an older press never undoes a newer one, and one from another day changes nothing. Start after a warning: `outreach_warned_today`; with nothing on its own: `outreach_sending_off`                                                                                                |
| `outreach.lists`, `outreach.lists.saved`              | `outreach.use`    | When the person's own friends list, requests got and sent, and groups were last saved, and the first group check, Tidy up and friend check after; the extension notes each (Lists first, decision 60)                                                                                                                               |
| `outreach.plan.note`                                  | `outreach.use`    | Where the extension's day is up to on a network, as it changes; kept only from the person's working computer (decision 195). Keeps no receipt                                                                                                                                                                                       |
| `outreach.plan`                                       | `outreach.use`    | The plan on a network: where the day stands, what the person asked for first, what's coming in order with about when, and what's done so far; worked out from the extension's word with its own rules (decision 195)                                                                                                                |
| `outreach.plan.change`                                | `outreach.use`    | Change a row of today's plan: Do now, Skip today, Move to a time today, or Put back. The person's own, kept for the day; every hold and limit stays (decision 195, step 3). Refused with what to do when the row is gone, the order isn't HandsFreeOS's there, or the time can't be kept                                            |
| `outreach.computer.rename`                            | `outreach.use`    | Rename one of the person's computers                                                                                                                                                                                                                                                                                                |
| `outreach.computer.remove`                            | `outreach.use`    | Remove the person's computers, one or every one standing by; never the one that works (`outreach_computer_working`)                                                                                                                                                                                                                 |
| `outreach.live`                                       | `outreach.use`    | The Live tab: the computer that works and what it says, the day, counts, what waits, the warning, today's feed. `waiting: false` leaves the count of what waits out (0), for a page that shows it from `outreach.waiting`: the web's Today cards and Settings ask that way, so six cards don't each count it                        |
| `outreach.live.team`                                  | `outreach.manage` | Each person's status, computer, counts and how many wait; never their lines or messages                                                                                                                                                                                                                                             |
| `outreach.waiting`                                    | `outreach.use`    | Waiting for you: replies handed over, messages to OK, steps it needs them for, requests to decide; asked by the worker too                                                                                                                                                                                                          |
| `outreach.need.note`                                  | `outreach.use`    | The extension couldn't do a step there and then: it waits for the person, unless they let the same go this week                                                                                                                                                                                                                     |
| `outreach.need.clear`                                 | `outreach.use`    | I did it, or Let it go. One the extension couldn't do again after the moment pressed stays                                                                                                                                                                                                                                          |
| `outreach.request.set_aside`                          | `outreach.use`    | Leave it: a friend request off Waiting for you until they ask again                                                                                                                                                                                                                                                                 |
| `outreach.ask.make`                                   | `outreach.use`    | Ask the person's computer to do something on Facebook; one like it open answers that one. No computer: `outreach_no_computer`; warned today: `outreach_warned_today`                                                                                                                                                                |
| `outreach.ask.take`                                   | `outreach.use`    | The working computer takes the oldest ask waiting; lets go of one waiting over a day, and ends as lost one it had under way before                                                                                                                                                                                                  |
| `outreach.ask.progress`                               | `outreach.use`    | How an ask is going; answers whether the person pressed Stop, and their answer to a step handed over. Keeps no receipt. Not taken yet: `outreach_ask_not_taken`                                                                                                                                                                     |
| `outreach.ask.end`                                    | `outreach.use`    | How an ask ended, with a look-up's drafts; waits in the extension with no connection                                                                                                                                                                                                                                                |
| `outreach.ask.reply`                                  | `outreach.use`    | Carry on or Skip, for a step handed to the person                                                                                                                                                                                                                                                                                   |
| `outreach.ask.cancel`                                 | `outreach.use`    | Stop an ask, waiting or under way                                                                                                                                                                                                                                                                                                   |
| `outreach.asks`                                       | `outreach.use`    | The person's own asks, today's and the open ones (a tab's kinds), with their working computer and whether Facebook warned them today                                                                                                                                                                                                |
| `outreach.setup`                                      | `outreach.use`    | The person's own setup: the main steps and each network's, where each stands and what's next, when they finished (`finishedAt`, the phone's line), the extension signed in, playbooks, the link                                                                                                                                     |
| `outreach.setup.save`                                 | `outreach.use`    | The setup started, done, left for later, its line hidden, or the extension signed in                                                                                                                                                                                                                                                |
| `outreach.messages.edit`                              | `outreach.use`    | One of the person's sample messages in their own words (decision 87): kept when the rest are written again, and followed by their real messages of that part. With the playbook's words to avoid in it: `outreach_message_avoid`                                                                                                    |
| `outreach.messages.forget`                            | `outreach.use`    | Something the person told the AI of a part of their messages, let go                                                                                                                                                                                                                                                                |

Permissions: **Use Social Outreach** (`outreach.use`, owners, admins and members) and **Run Social Outreach**
(`outreach.manage`, owners and admins, which needs `outreach.use`).

The extension calls these like the phone app calls core's: `x-hfos-client: extension`, its build in
`x-hfos-app-version` (held to `MIN_EXTENSION_VERSION` on the API, never below `OLDEST_EXTENSION`), and a command id
and moment on every save, so a repeat gets the first answer and the audit log says "via browser extension".

## The owner's decisions

The owner answered the plan's questions on 5 Oct 2026. These are settled: ask before going against one.

1. **Sending is a setting, per person.** (a) They approve each one, the default; (b) likes and reactions happen on
   their own and they send the words; (c) fully hands-off, inside the daily limits. Every mode keeps the limits and
   stops for the day on any Facebook warning. In hands-off, a reply waits for the person unless "answer replies" is
   also on, and those replies follow the AI teammate's rules (`packages/core/src/ai-team/guardrails.ts`). The Chrome
   Web Store won't list an extension that sends without the user confirming, so hands-off lives only in a build
   loaded by hand.
2. **Old friends and chats come in either way:** Facebook's download file (the default), or "Collect from Facebook",
   where the extension scrolls the friends list and chats itself at a steady pace and stops on any warning.
3. **What goes in Contacts is a setting:** everyone, the tagged, or only likely prospects.
4. **The owner tests first,** loading the extension by hand. No store listing yet.
5. **Templates after CRM demos:** real estate agents, home services, then coaches.
6. **Only with the add-on.** The extension connects only to businesses where Social Outreach is on and the person
   has `outreach.use`. HandsFreeOS refuses it elsewhere, and it stops and says so when the add-on is turned off.

The owner answered the next round on 6 Oct 2026 (plan.md, "Next: what you asked for on 6 Oct"). These are settled too:

7. **An activity panel in both places:** the full view on the Social Outreach page, today's numbers in the
   extension's side panel. Requests sent and from which group, likes, comments, chats started, replies. Built.
   Amended by decision 43 (settings part 4): today's numbers are on the Live tab, and the panel says what it's doing.
8. **The extension notes what the person does on Facebook themselves:** Add friend, Like, Comment and Send, with the
   group they found the person in. It replaces "nothing is saved until the person presses a button" for those four
   steps. Built.
9. **Playbooks are asked, not filled in,** and have a conversation where each answer adds a tag and picks what's
   next. Built.
10. **Unfriending is a setting:** suggestions confirmed one by one (the default), or on its own within a daily limit
    in the build loaded by hand.
11. **Don't pitch stops everything:** friend requests, likes, comments and messages. Built: a step the extension
    notes to someone on the list isn't counted, and the Friends tab marks them. Since settings part 4 it's set on the Friends
    tab and Today's person menu, not on a profile in the panel.
12. **Sent requests nobody answers are cancelled after 3 weeks, with the person's OK.** The wait is a setting.
13. **The order:** the playbook builder, then tracking and the activity panel, then friends (requests received, the
    friends list, Keep and Don't pitch). Built, with cancelling and unfriending (decision 17).
14. **Confirm and Delete are noted** as the person presses them on a friend request they've got, like the other steps
    (a question answered the same day): Confirm makes them a friend in HandsFreeOS, and Delete marks the request
    turned down. Built.
15. **Cancelling old requests and unfriending come after the download file import,** which brings when each request
    was sent and when the person last talked to each friend. Until then the extension knows only what it has seen
    since it started noting, too little to cancel or unfriend on.

The owner answered on 9 Oct 2026, asking for it ("can we have the extension take control of the browser and get the
files on its own"), and picked doing it before the chats:

16. **The extension gets Facebook's file for the person.** Once they press its buttons, it presses Facebook's on the
    download pages, in a tab they can see: it asks for the file (Messages, Friends and Followers only, all time,
    JSON, lower media quality), downloads it when it's ready, and gets the chat backup (all time, without media). The person types their password and
    PIN; the extension never does. A step it can't find, it hands to the person and carries on after. It reads the
    zips from Chrome's downloads once the person turns on Allow access to file URLs, and brings them in as the Friends
    tab does. Built, not yet tried on the owner's account.

The owner asked for the next round on 9 Oct 2026 ("lets build 1-5 and cancel old friend requests, unfriending, and
openers on group posts") and answered its questions the same day. These are settled too:

17. **The extension presses Cancel request and Unfriend** once the person ticks who, one at a time, slowly, in a tab
    they can see. Built (the first of three parts).
18. **Openers on group posts:** the panel marks good posts as the person scrolls their groups, and **Find posts**
    scrolls the group feeds itself, slowly, stopping on any warning. Built (the second of three parts). Since settings part 4
    the posts are sent as the person scrolls a group in the tab in front of them, panel open or not, and **Find
    posts** is asked from the Groups tab.
19. **Posts asking for help** are found by the playbook's signs, with the AI checking each one. Built.
20. **A good post goes on Today's list** with two AI comment drafts. The person posts the comment; the extension
    notes it. Built.
21. **Before drafting, the extension looks the person up:** it opens their profile and business page itself, quietly
    in a tab. A page their profile links to counts as their business only when the line naming it says they own or
    founded it ("Owner at…"); otherwise it's told to the AI as where they work, a job. Built.
22. **Phone alerts:** a push when the extension spots a reply, and a morning push at a time that's a setting (8am to
    start). Built (the third of three parts). The morning push counts every network the person works, as Today's
    strip shows them: one network in its own words, more than one named ("on Facebook and Alignable").
23. **Which openers work:** each playbook has two or three AI opener styles and the person's own openers. Drafts
    take turns with them, and a results card shows the replies and demos for each. Built. (Since decision 164 the
    openers are the playbook's first message, up to three versions in the business's own words; the styles are gone.)
24. **The demo link is built now,** so a booking through it counts by itself. The "Demo booked" mark stays too.
    Built.
25. **On a Facebook warning,** the daily limits are halved for 7 days, a red note shows in the panel and on the Today
    tab, friend requests stay off Today for 2 days, and the extension stops for the day. Built.

They come in three parts: cancelling and unfriending with the warnings (17 and 25); then openers on group posts, help
posts and looking people up (18 to 21); then phone alerts, which openers work, and the demo link (22 to 24).

The owner asked on 9 Oct 2026 for the extension to do more on its own, since it stays a build loaded by hand rather
than a store extension, and for more features, and answered the questions the same day. These are settled too:

26. **Sending is a setting, per person** (this replaces decision 1's choices): off, the person does everything (the
    default); (a) friend requests, likes and comments on their own, each message one tap; (b) everything on its own;
    (c) **Approve all** each morning. Choosing (b) starts training wheels. Built: off and the steps of (a) in automation part 1;
    messages in automation part 3 (`packages/core/src/addons/outreach/sends.ts`). With any choice but off, the extension looks
    each person up and drafts their first message, follow-up or reply with the AI, which waits as "I'd send this" in
    the panel (replaced by decision 72: in HandsFreeOS only) and on Today: **Send** (changed or not), **Skip** (off
    the list for today), or **Approve all**. With
    (c) it drafts the day's messages first thing, before the other steps; with (a) after them. With (b), once the
    training wheels are off, a first message or follow-up goes as it is. What's OK'd, the extension sends in
    Messenger, in the chat when HandsFreeOS knows it, else from their profile's **Message**, at a person's pace, and
    notes it as its own; one it couldn't send says why and leaves the list for the day. From extension 0.94.1 it
    types a message only into a chat the page shows is with them, never into another chat window left open from the
    person before, and sends nothing when it can't tell: a chat that links to a profile counts only by their number or
    username, never by a name someone else may share. LinkedIn's and Instagram's sending goes the same way. From
    0.114.1, someone kept by username whose chat window links to them by number (as Facebook's do) has that number
    checked first: the extension opens its profile, and only when Facebook shows it at their username does the
    message go, into the window that links to that number (the owner's report of 30 Oct 2026, when two OK'd messages
    came back "Couldn't find a chat open with them"). From 0.134.1 (the owner's pick, 11 Nov 2026), once a message's last
    text has gone on Facebook, the small chat window it went in is closed by its own Close chat, so the windows its
    messages open don't pile up from page to page (11 were left open when a message couldn't tell which chat was the
    person's); other windows, and Messenger's own chat page, are left as they are. From 0.134.3 that number check
    also covers their window left open from a try that didn't send: their Message only brings it up again, so the one
    window showing their name is checked whether it just opened or was open before (the problem reports of 10 and 11
    Nov 2026, the same person's message failing twice a day apart). From 0.139.1 (the owner's pick, 13 Nov 2026, after
    a message found five windows open with other people and none theirs), every small chat window left open over the
    page is closed before their Message is pressed, and before a like on Facebook (a warm-up's on their profile, or a
    group post's), each by its own Close chat: the chats stay in Messenger, and nothing is deleted. A window with writing
    in its box is left open, as the person may be writing there.
27. **Replies are a setting, per person:** (a) drafts wait for the person; (b) simple replies go on their own and the
    rest are handed over with a push; (c) every reply goes on its own. (b) and (c) start training wheels. Built: the
    AI says whether each reply it drafts is simple; with (b) a simple one goes as it is, with (c) every one does, and
    with (a) each waits. Whatever the choice, a reply to someone who needs the person waits, as the AI teammate
    hands over (decision 1): asking to stop, a refund, a complaint, a legal threat, cancelling, asking for them,
    sounding upset or an emergency; so does one to a chat HandsFreeOS hasn't seen. With (b) or (c), one that waits
    is handed over: their phone hears "Dana Reyes needs you", and why. Replies go only while Sending isn't off. From
    decision 122, so does one to something the business's Knowledge doesn't answer.
28. **When:** on its own in the person's working hours (9 to 5 to start), at random times, plus a **Start my day**
    button. Built, on every network from extension 0.96.0 (decision 95).
29. **Tidying on its own is a setting:** off, cancelling old requests on their own, or cancelling and unfriending on
    their own. Built on every network from extension 0.97.0 (decision 98). Cancel all skips the wait (decision 121).
30. **Friend requests from people who fit a playbook are confirmed on their own;** the rest wait. Built: those who
    fit well. From decision 121 it's one of five choices on Facebook, which can confirm them all or delete some. From
    decision 136 the AI reads each one's profile to say who's good, on Facebook, LinkedIn and Alignable.
31. **It asks to join good groups, up to 3 a day,** and the AI answers the join questions from the playbook. Automation part 5.
32. **Find posts, Read my chats, saving group members and checking friend requests run once a day on their own.**
    Built: first thing in the working day (or after Start my day), before the list, while the extension works on its
    own and **Once a day** is ticked (on to start). From decision 123 (extension 0.112.0) the list takes turns with
    them instead of waiting for them all.
33. **A like on one of their recent posts a day or two before the friend request.** Built: the request waits 20
    hours after the like; a like over 14 days old doesn't count; no post to like, no wait. The post is picked by the
    AI from their latest few, business first, then personal, never a sensitive one ("Which post gets the like").
34. **All the features:** results by group, team sharing, an after-demo workflow, birthday and new-job notes, more
    templates, LinkedIn then Instagram, and a weekly report. Automation parts 2, 6 and 7. Built (automation part 2): **results by group**,
    everyone reached counted under the group they were found in, with who wrote back (in a saved chat, a chat read,
    or a reply the extension saw) and who booked a demo, on the Activity tab and, ever, on the Groups tab, where the
    groups that bring demos, then replies, come first; the extension gives them 3 of the 5 groups it works a run and
    tries others with the rest, and Today puts people from them ahead of others who fit as well. The **weekly
    report**: on Monday at the morning push's hour (8 when that's off), each person who used the extension that week
    gets an email of their friend requests, chats started, replies and demos, their best group and their best
    opener; an owner or admin with a team gets the team's too. It's on to start: Social Outreach → Settings → General (For your team) turns it
    off, and Settings → Account turns off all add-on emails (`packages/core/src/addons/outreach/results.ts`,
    `apps/worker/src/addons/outreach/weekly.ts`).
35. **Automation and features are built side by side,** one PR at a time.
36. **Social Outreach gets an onboarding** like the main app's. Built in HandsFreeOS (decision 45).

**Training wheels** (proposed with the plan; the owner can change it): when someone picks a fully automatic choice
(26b, 27b or 27c), for the first 7 days and until they've OK'd 25 messages, everything it wants to send comes to them
first as "I'd send this", and their daily limits are half. More than 1 edit in 3 of the last 10 keeps it on longer;
owners and admins can end it early; a Facebook warning puts it back on for 7 days. Built (automation part 3, for 26b): choosing
it starts them once (`automation.wheels_from`); each message OK'd counts toward the 25, and whether it was changed
first toward the last 10 (`wheels_ok`, `wheels_edits`); earned, they're off for good (`wheels_done_at`). Owners and
admins see who's on them under Today and can **End now**. They matter only while Sending is (b), or Replies (b) or
(c) with Sending on; automation part 3b added replies.

The order: (1) the runner; (2) results by group and the weekly report; (3) messages and replies on their own; (4)
onboarding, built in HandsFreeOS as the setup (decision 45, settings part 6); (5) tidying on its own and joining
groups; (6) team sharing, after-demo workflow, birthday notes, templates; (7) LinkedIn, then Instagram. (1) to (4) are
built.

From the plan, not contested: it reads only pages the person opens; group admins and moderators are never approached
(as customers: decision 81 lets a partner playbook ask them to partner, each message with the person's OK);
"Not interested" ends outreach for good; drafts mention only what's really on someone's profile or posts; and the
starting daily limits per Facebook account are 20 friend requests, 15 first messages, 20 follow-ups, 30 comments, 70
likes (15 and 40 before decision 161's warm-ups) and 1 post, half that for new or quiet accounts (decision 96).

The owner asked on 10 Oct 2026 for every setting to live in HandsFreeOS, with the extension only doing the work,
showing what's going on and prompting, the app and the phone live too, and answered the questions the same day
(`questions-10-oct-settings.md` in the project's files). These are settled too:

37. **Every setting lives in HandsFreeOS,** on Social Outreach's **Settings** tab: **My settings** and **Business
    settings** (updated by decision 73: a page for General, one for each network, Your computer and Start fresh). The
    extension keeps none of its own: it loads them when the person signs in and follows a change within seconds while
    Chrome is open. Built (settings part 1).
38. **Each person picks their own, inside the business's rules:** the choices owners and admins allow, their daily
    limits (at most the starting ones), and the defaults a new person starts with. A choice the business stops
    allowing steps back to the nearest one it allows. Built.
39. **Owners and admins see and change anyone's settings;** the person sees "Changed by". The extension's panel shows
    a short read-only summary with **Change in HandsFreeOS**. Built.
40. **How the phone hears about messages waiting is a setting:** one push for what's waiting, at most every 2 hours in
    working hours (the default), or one for each. A reply handed over always pushes at once. The choice is kept from
    settings part 1. Built (settings part 3): the bundled push gathers for 10 minutes after the first new message or step, goes at most
    every 2 hours and only in the person's working hours, and only when something is new since the last ("5 messages
    wait for your OK"); one for each pushes each message and step at once. Friend requests aren't pushed: Facebook
    tells people of those itself.
41. **Live status and control in the app:** **Start my day** and **Stop for today** on the web and the phone; only
    the person's most recently active computer works; the app says when it's offline and when it was last seen;
    what it's doing, the next step, today's counts, what waits and warnings, with a feed of today's steps; a Facebook
    warning pushes to the phone; owners and admins see each person's status, counts and how many wait, never their
    messages. Built (settings part 2): a **Live** tab, second after Activity; a beat every minute, offline after 3 minutes
    without one; one warning push a day; the day kept in HandsFreeOS, the newer press winning. Built on the phone too
    (settings part 5), on the same operations.
42. **One Waiting for you list,** the same in the extension, the web and the phone: messages to OK, replies handed
    over, friend requests that didn't fit, and what it needs the person for. On the phone: change, OK, skip and
    Approve all. On the computer: a number on the extension's icon and a Chrome pop-up. Built (settings part 3) for the web (a
    **Waiting for you** tab, third, with its count on the label) and the extension (the list in its panel, after
    **Right now** since settings part 4, the number on its icon, and pop-ups bundled as the phone's pushes are); "what it needs the person for" is a step the
    extension couldn't do there and then. Built on the phone too (settings part 5), on the same operations, its messages kept
    on the phone. The owner confirmed (10 October) that **Approve all** leaves out replies handed over and messages to
    someone who needs the person: each waits for an OK of its own. The list in the extension's panel is replaced by
    decision 72: the list is on the web and the phone only, and the extension keeps the number on its icon, the
    pop-ups (which open it in HandsFreeOS) and a line in its panel saying how many things wait there. Every step
    handed over links to the person's page on its own network, so they can click it and do the step (the owner,
    2026-10-26, after an Alignable connection request showed as Facebook's with no link): it's marked with that
    network and said in its words, its push for each says the network, and a link on another network is never kept.
43. **The extension goes bare bones:** signing in, what it's doing, Waiting for you, Start and Stop. Anything else is
    in the app; what needs the browser is started there and done by the extension. More can be added later. Built
    (settings part 4): the panel keeps signing in with the business picker, **Right now** (what it's doing, the next step, why
    it isn't working when it isn't, a warning, a warning past a daily limit, the settings in a line with **Change in HandsFreeOS**, **Start my day**
    and **Stop for today**, and an ask under way with **Carry on**, **Skip** and **Stop**), **Waiting for you**, and
    **Open HandsFreeOS**; the page outline stays, folded away in its footer. The rest is asked from the app's Friends,
    Groups, Chats and Today tabs (`asks`, **Asking the extension** above), and the phone's Groups and Chats screens
    (settings part 5), and reading as the person goes moved into the Facebook tab itself. Waiting for you in the panel,
    and Carry on and Skip on the ask under way, are replaced by decision 72: the ask keeps only **Stop**, and a step
    handed over says to press Carry on in HandsFreeOS → Needs you.
44. **The whole add-on on the phone,** as one item under More: settings, Waiting for you (which works offline and
    sends when back online), the live view, Today, Groups, Chats, and Playbooks with editing. Built (settings part 5):
    Waiting for you's messages reach phones through records_v1's sealed arm, as rows of `addon_phone_rows` kept to
    their person (`private.addon_phone_own_table`, 20261027001800), with no change to `apps/sync/sync-config.yaml`
    and no copy made again; OK and change wait on the phone 30 minutes before "Still send?", a skip and Start and
    Stop as long as it takes; Activity and Friends open on the web; everything else asks HandsFreeOS, with signal.
    The Groups and Chats screens ask the computer as the web's tabs do (decision 43), with signal.
45. **The onboarding lives in HandsFreeOS** (decision 36), after these: pick playbooks, settings, then "Install the
    extension and sign in", then groups; the phone points to the computer. A first-timer signing in on the extension
    is sent there (21a). Built (settings part 6); the phone's Social Outreach screen says to set it up on a computer
    until it's done (`SETUP_WORDS.onPhone`). Decision 83 put its steps in a new order: a main setup, then one for each
    network.

The owner asked on 11 Oct 2026 for Social Outreach to work the whole way people sell in Facebook groups: find the
fits among the friends and chats they already have, start with the groups they're in and join more when those run
dry, answer posts asking for what they offer quickly, write helpful posts and follow up with the people who engage
with them, and know when someone is ready for the pitch. They answered the questions the same day ("build all of it").
These are settled too:

46. **Find the fits among the person's friends and chats.** The extension opens each friend's profile, and the
    business page it links to, at a person's pace, about 40 a day; the AI reads what they say with the person's chat
    with them, when there is one, and says whether they fit a playbook, why, what they do and a first step. Those who
    fit well and haven't heard from the person in a month go on Today as **Reconnect**, with drafts (a catch-up, then
    the first message's question, since decision 152). Friends with a
    chat go first, then friends from the groups, then the rest. It runs with the once-a-day jobs, and from the
    Friends tab's **Check my friends**. Growth part 1. Built.
    - **46a. Research one person from their row.** The owner asked for a **Research** button on person rows (friends,
      requests received and sent, the pipeline) for anyone not checked yet: it checks that person next, ahead of the
      daily order, reading their profile, posts and business page for the AI. The owner decided it **counts toward
      the same daily check limit**; when the day's checks are used up it says so and they go first tomorrow. Never
      offered for someone on Don't pitch or tagged Friend or family, since they're never checked. Built.
47. **Stages, and the moment to pitch.** Each person reached has a stage, worked out from what HandsFreeOS knows:
    found, warming up, friends, talking, ready to pitch, pitched, booked, or not a fit. The AI's read of a chat says
    when the playbook's questions are answered well enough to pitch; Today then offers **Pitch**, with drafts that
    carry the demo link. Growth part 2. Built: a Pipeline tab on the web and the phone, Pitch on Today, and "Not
    interested ends outreach for good" with Back in play.
48. **Groups: theirs first, then new ones.** The AI checks the groups the person is in, from their About page and
    recent posts, for whether the playbook's people are there and post. Today works the groups they're in first. When
    the groups that fit have fewer people left to reach than a week of friend requests, or the person presses **Find
    more groups**, the extension finds groups and asks to join up to 3 a day, and the AI answers the join questions
    from the playbook on its own (decision 31). Growth part 3. Built: **Check my groups** and the once-a-day check,
    people left to reach on the Groups tab, **Find and join more groups**, **Ask to join**, and the join setting, on
    to start.
49. **Posts asking for what the business offers, fast.** In the person's working hours, the extension looks at the
    top of their best groups every hour or two; a post the AI calls a strong fit pushes to their phone at once and
    goes to the top of Today. Growth part 4. Built: the look at the newest posts while the extension works on its
    own, strong posts with a push when they're fresh, first on Today, and the setting, on to start. From decision
    198 (extension 0.161.0) it looks about every hour and searches Facebook's posts with the hour's keywords too.
50. **Helpful posts in the groups, and the people who engage.** The AI drafts posts that help, from the playbook and
    what people in each group ask about, after reading the group's rules: at most 1 a day (the plan's starting
    limit), and never the same group twice in a week. Who posts it is a setting, per person, inside the business's
    rules: the extension after the person's OK (the default), the person copying it, or the extension on its own.
    Whoever reacts to or comments on one of the person's posts is a warm lead: Today has them to answer, like back and
    friend. Growth part 5. Built: the AI's post on Today on the web and the phone, the three ways to put it up, the
    business allowing them (copying always), and who engaged read once a day for a fortnight.

The order: (1) the fits among friends and chats; (2) stages and the pitch; (3) groups, theirs and new; (4) fast posts;
(5) helpful posts and warm leads. Each is a part of its own, as decision 35 says.

After trying it, the owner sent notes on 11 Oct 2026. Built as below; where a note left a choice open (the voice's
defaults, a few texts on to start), the choice made is said, for the owner to change:

51. **Friends on Don't pitch never show in the Pipeline.** Some still did: Facebook shows one person by number in one
    place and by username in another, so the same friend was kept twice, and only one was on the list. Don't pitch now
    covers a profile kept under the same name on the same network. Built.
52. **See the chat so far when a message waits for an OK,** to know where it's going: its latest messages as chat
    bubbles above it, on Today and Waiting for you on the web, the phone and the extension's panel. Built. The
    extension's panel is replaced by decision 72: no message waits there, so it shows no chat bubbles.
53. **The AI writes plainly:** everyday words a 10-year-old knows, short sentences, relaxed, and never a long dash.
    Each person picks their voice on the Settings tab (and in Facebook's setup, under More choices), with a sample of how a
    message reads: short forms like "u" and "thx", text acronyms like "lol" and "btw", an emoji now and then, all off
    to start. Built.
54. **A greeting after a gap.** When the last message either way was a few days ago or more, the AI opens with a
    greeting that fits ("it's been a while"), as its own text when the person sends a few, and a sorry for the slow
    reply when they wrote last. Built.
55. **A message as a few short texts,** a few seconds apart, the way people text: a greeting, then the point. A
    setting, on to start. Built.
56. **Start fresh.** An owner can erase everything in Social Outreach for the business and start again with its
    setup, on the Settings tab after typing its name: everyone's profiles, friends, chats, groups, playbooks, settings,
    messages waiting and steps noted. Customers in Contacts stay. The rule that nobody deletes a profile, chat or
    playbook stands: they go only with all of the add-on's data, as before. Built, in core for every add-on.
57. **An onboarding like the main app's.** The setup is a page of its own over the app, in the main onboarding's
    frame, with a welcome first that says what's ahead, Finish later at the top, and "carry on where you left off".
    Built; its steps are decision 83's.
58. **Check my groups did nothing.** The computer's extension was a build from before checking groups, which left
    the ask hanging. Each kind of ask now names the build it needs: an older one says to update, with how. Built; the
    extension is 0.25.0.

The owner asked on 12 Oct 2026 for a better design of the add-on and the extension, saw it drawn in the HandsFreeOS
design system ("Social Outreach redesign", a Design canvas), and said to build all of it. That changes where decisions
41 to 44 put things; what they decided stands. Settled too:

59. **Four tabs and the gear, and the panel in HandsFreeOS's look** (the tabs and the gear replaced by decision 127:
    pages in the side menu). Ten tabs were too many, Waiting for you and Today said the same, and every tab carried
    notes and the same orange line about the computer.
    - **Today** opens first (the bare page; `?view=waiting` too): a strip with the computer's state, what it's doing,
      the next step, today's steps against the limits as bars, **Start my day** or **Stop for today**, and
      **Details** for the full day (`?view=live`: the feed, what was asked of it, the team and renaming computers);
      then **Needs you** (decision 42's list, its count on the tab); then the list for today, without a message
      Needs you shows already; **Done today** beside them; an empty list is three next steps with a button each; and
      **How Social Outreach works**, folded away, in place of the notes beside each tab. A drafted message shows as
      the texts it would send, with **Send**, **Edit** and **Skip**.
    - **People**: the Pipeline, a board of Friends, Talking, Ready to pitch, Pitched and Booked for everyone in play
      (found and warming up counted above it), one stage or a search a list; moving someone to another stage is in
      their menu; and Friends and Chats beside it.
    - **Groups**, as it was; why its buttons wait is said once under the tabs, as on People.
    - **Results** (`?view=results`, the old `?view=activity`): the three numbers to watch every day against the
      person's targets, the two rates, the week's review, and the numbers by playbook and offer version (decision
      70); then demos booked, reached, chats started, wrote back and booked, each with how many of the step before
      made it, what was done along the way, by group and by person. The day against the limits moved to Today's strip.
    - **Settings**, the gear: a menu of My settings, Business settings, Playbooks, Your computer and Start fresh;
      where a new person starts is folded to a line until changed. The menu is updated by decision 73: General, each
      network, then Playbooks, Your computer and Start fresh, a page for each; where a new person starts stays
      folded, on General.
    - **On the phone** the same four tabs at the top of one screen, with the gear for Settings (Playbooks and the
      computer in it): Today with the strip, Needs you (offline as before) and the list; People with the Pipeline
      and Chats, Friends on the web; Groups; and Results, the three numbers and the week's review (decision 70), a
      summary with the posts liked and commented on (the
      person's own; a tap opens the post on Facebook), person by person and the team's posts on the web.
    - **The panel** (0.26.0): the business and a state chip in the top bar; the first run's three steps over signing
      in; **Next up** with today's steps as bars and Start or Stop; **Needs you**; **Done today**, the newest steps
      (both from `outreach.live`); and at the foot the settings line, who's signed in, Open HandsFreeOS and
      **Something look wrong on this page? Tell us**. Pushes and pop-ups say Today where they said Waiting for you.
      The panel's **Needs you** is replaced by decision 72: a line under Next up says how many things need the
      person in HandsFreeOS, with a link to Needs you there.

    Built.

60. **Lists first, the first day only.** Before someone can start their day, the system first finishes saving their
    friends list and their friend requests, sent and received; once that's done, the day starts. The first time,
    Start my day waits until all three are saved. After that, the requests are refreshed each morning before the day
    starts, and the friends list once a week. Right after the first full save, it works out the friends to unfriend
    (Tidy up, decisions 10, 12 and 17) and then the good fits among friends (decision 46), once. Built. **Groups
    too:** before the first day it also saves the person's groups, then checks them (decision 48), and the day waits
    for both; a failure is tried again as the lists are. After that the groups are saved again weekly and checked by
    the daily group checks, without holding the day up. While all this runs, the person sees a live checklist of the
    steps (Save your friends list, Save friend requests you got, Save friend requests you sent, Save your groups,
    Check your groups, Work out who to unfriend, Check your friends for good fits), the one under way with its
    progress and each ticked when done, on the web where Start my day is, on the phone's live view and in the
    extension's panel. Built.
61. **Only certain countries, or not them.** A business can reach anyone (to start), only people in the countries
    it picks, or everyone but them. Where someone lives is what their profile shows; when it shows none, the AI
    guesses from their name, posts and groups (the owner's decision), and both are kept, with whether it was seen or
    guessed. Everyone the setting skips is on a list with their country, and **Unskip** lets that person through from
    then on, whatever the setting says. Built: the setting, the countries from checks and the worker's guesses, the
    filter on Today, the good fits and people left to reach, and the Skipped for country list on the Friends tab.
    Not yet on the phone's Business settings, which keeps the setting as saved. Changed by decision 86: a "Lives in"
    beats a "From", a From or a guess waits for a look rather than skipping, and the look weighs mutual friends.

From the main offer's plan (HANDSFREEOS_MAIN_OFFER_IMPLEMENTATION_PLAN.md, Chris, 2026-10-14):

62. **A playbook narrows the main offer.** The business has one main offer, in core (docs/main-offer.md); each
    playbook picks one niche inside its who, with that niche's biggest problem and its own proof, picked from the
    offer's or its own and never invented. The AI says when a niche looks like a second offer. A playbook's offer
    starts as the main offer's outcome in a few words, and it keeps something useful to send someone who never
    answered. Built (data version 3). The new pace came with the plan's step 6 (decision 67), and the short video's
    link and script with step 7 (decision 69).
63. **Get ready for your best results, and it blocks** (the owner's decision: present it as getting the best
    results; the profile is advice since decision 90). Nothing outreach-like happens for a person until four things
    are done: the business's main offer is live, a playbook in use has its niche and the niche's problem (and proof
    when the main offer has any), they've OK'd how their messages read (decision 68), and they've set a monthly goal
    for calls booked and seen what it takes each day. Their profile on each network (every item on its list right
    since the live version, by the AI's check, decision 64, or their own tick) is a Get ready item too, shown with
    what's left and **Do it now**, but it's advice and never holds anything (decision 90). Until the four are done
    Start my day is refused (`outreach_not_ready`, with the first thing left and where it's done, and its `item` and
    `platform` in the refusal's details), Today's list keeps only replies owed to people who wrote first, the
    extension puts up no helpful post on its own, and Today, the phone's Today and the extension's panel show **Get
    ready** in place of the rest. What only reads goes on (decision 60's lists, groups and checks, asks, Read my
    chats, Find posts), and joining groups. A member waits on the business's two and does their own meanwhile. A new
    main offer version asks everyone to look at their profile again, saying what changed. It's worked out each time
    (`outreach.readiness`, `readiness.ts`), never kept as a flag; the person's ticks and goal are on their setup row,
    and the goal's working days in their settings. Its items are setup steps of their own (decision 83): the main
    offer, the playbook, your messages and your goal in the main setup, and your profile in each network's. Built.
    **Your messages** joined with the plan's step 6 (decision 68), so it's five items, four that hold the day and the
    profile; it doesn't wait on a short video (decision 83).
64. **Your profile, read by the extension and checked by the AI.** From Get ready, **Read my profile** asks the
    person's computer (`profile_read`, extension 0.32.0): it opens their own profile in a window of its own, checks
    it's theirs, and reads the picture's and the cover's descriptions, the short bio, the intro's lines, what's
    featured and the latest posts. The worker's AI (`outreach.profile.check`) checks them against the live main offer,
    item by item, and writes three bios (Facebook's short bio, up to 101 characters), a line for the cover and what to
    feature. Only its answer is kept, on the person's setup row; what the page said goes no further (but the parts
    shown side by side, from decision 84: the name, username, line, links and address). An item it says
    is right counts as done, and the person ticks the rest once they've changed them. **Put this one in**
    (`profile_edit`) has their computer press Edit bio, put the bio in, save, and read the profile again for a new
    check; where it can't, it hands the step to them (**Carry on**). The picture, the cover and what's featured stay
    tips: the extension never changes them. A check of an older main offer version counts for nothing, as old ticks
    don't. Built on the web, the phone and the extension; tuned from page outlines, not yet tried on a real account.
65. **Warm up, then ask straight out** (the owner's decisions: direct after they accept; warm up with likes and
    comments first). Before a friend request the extension likes one of their posts, and when the post is about their
    work it leaves a short comment too, counted against the comments' limit (extension 0.33.0). Once they accept,
    the **First message** asks straight out whether they'd be open to the main offer's outcome, and says more info
    follows if so (since decision 152, one short question that says how the business can help instead). No message carries the
    guarantee (the owner, 2026-10-26: "it made them feel disjointed and unnatural"); a reply gives it only when they ask whether there is one, as the price. A personal line goes first only when the look-up found something real that fits.
    The business's own openers can say `{outcome}` and `{guarantee}`, filled from the offer's words in a few words.
    This replaces decision 47's moment to pitch for new friends; its read (`pitch`) stays for chats that started
    another way (Reconnect, the download file, people who wrote first). Built.
66. **The video, then the link.** The AI reads each answer to a step while drafting the reply to it: yes, a
    question, not now or no (`answerOf`; the worker keeps it with `outreach.answer.note`). A reply's sighting carries
    no words, so the extension reads the chat before drafting (`bringInChat`). A yes moves them on: to **Send the
    video** (the playbook's short video with a line selling the call), or with no video yet straight to **Send the
    link** (the demo link, decision 24), and after the video to the link (since decision 154 a yes always goes to the
    link, and videos come from the library). The draft comes back as that step, and the extension queues it so. A question gets a short answer and why a call helps; not now, a check-in a month on; a no
    ends it and marks them not a fit, unless the person marked them themselves. On Today, the web copies the link or
    the video's link alone too. The playbook's video link is written in the plan's step 7; until then a yes gets the
    link. Built.
67. **Follow-ups until they answer, then once a month.** Whoever goes quiet after a step gets 5 to 7 follow-ups (6 to
    start), each so many quiet days after the last message (1, 1, 1, 2, 2, 2 to start: the playbook's pace, data
    version 4), then a **check-in** each month with the playbook's something useful to send. It goes on until they
    answer, say no or are marked not a fit, or the person presses **Stop checking in** (`outreach.conversation.stop`);
    sending them the next step, or answering them, goes on again. No longer only for chats read as a prospect. Each
    person's conversation with each profile is a `follow_ups` row: the step, the follow-ups sent, what's next and
    when, and their answer. A draft copied on Today to send by hand is noted as sent (`outreach.conversation.note`;
    the link marks them pitched); a message the person types themselves puts the next follow-up off about a day. Today
    lists replies, Send the link, Send the video, first messages, follow-ups and check-ins in that order, each
    follow-up saying which of how many it is; the link, the video, follow-ups and check-ins share the follow-ups'
    daily limit. Built on the web, the phone and the extension.
68. **A yes counts, by the offer's version.** A yes is kept as a positive reply, once (`stages.positive_at`).
    Everyone pitched keeps the main offer's version of their first step, and what follows uses its words
    (`follow_ups.offer_version`, `sends.offer_version`). The main offer's page shows how the live version is doing
    (`outreach.offer.versions`, in core's `main_offer.panels` slot): first messages, yeses and calls booked, too new to
    judge before 100 first messages; owners and admins see everyone's, anyone else their own. Get ready's **Your
    messages** shows sample messages the AI writes for the person's playbook in their voice, to someone made up (the
    worker's `outreach.messages.samples`): the first messages, the video, the link, the follow-ups with their days, and
    a check-in. They OK how they read against the live version (`outreach.readiness.messages`), and a new version
    asks again. The phone shows the samples written on the computer and OKs them. Built. Since decision 87 each can be
    changed, or written again with a note, and their real messages follow what they say.
69. **The short video, scripted by the AI** (the owner's decisions: the AI writes the script; one video per
    playbook, each person's own later). On the playbook, under **Short video**, the AI writes the script from the
    live main offer and the playbook's niche (the worker's `outreach.video.script`, `video.ts`): six parts, each with
    what to say and what to show (who it's for and the problem, what it costs them, how it works, proof, why a call
    helps, what to do next), 2 to 4 minutes spoken. **Improve** writes one part again, **Write it again** the whole
    script, and the business changes the words as it likes. Proof comes only from the real results given; with none,
    the script leaves "[your result]" to fill in. Recording tips sit beside it, and the person records it themselves
    and pastes its link (Loom, YouTube or Google Drive: https, with a real host). The playbook keeps both (data
    version 5); a script written for an older main offer version says so. An owner or admin links it. The video is
    optional (decision 83): **Your messages** doesn't wait on it, and the setup's video step has **We don’t use
    one**, kept as the business's choice (`noVideo`). The phone shows
    the script and changes the link; the script is written on the web. Built. Since decision 154 the video goes in the
    business's video library instead of on the playbook, which keeps the script.
70. **The daily numbers** (the main offer plan's step 8; `tracking.ts`, the boards in `design/tracking`; the owner's
    decision: the day's report is on to start). Results leads with the three numbers the video says to watch every
    day: first messages sent, said yes (`stages.positive_at`) and calls booked (`demos`, not taken back), for today,
    the last 7 days or the last 30 (`outreach.tracking`). Each has the person's target from their goal on Get ready's
    Your numbers (`targetFor`: the first messages the goal takes at the worst rate, never past the safe pace of every
    network the person works, added up since decision 88, and the yeses and calls it takes), and the two rates between
    them stand against the usual ones (4 to 8% say yes,
    1 in 3 of them book), "too few to tell yet" under 25 first messages or 3 yeses. Below them, by playbook (the one a
    first message's opener came from, `opener_uses`) and by the main offer's version each person was first pitched
    with (`follow_ups`). Someone counts as messaged from their first chat started or first pitch, whichever came
    first. Owners and admins see everyone's counts, with no targets and no review: each person's answers and
    conversations are their own, so every count comes through `private.outreach_numbers_by_network`, counts only, and the main
    offer page's numbers by version now count the team's yeses too. **The day's report**: at the end of the person's
    working hours on a day they sent something, a push with the day's numbers and how far from the target ("Today:
    14 messages, 2 said yes, 1 booked. 1 more message hits your target."), on their add-ons switch, off in My
    settings (`dayReport`; a screen from before it keeps the one kept). One job a person (`outreach.day_report`),
    armed when they start their day or save their settings and by the morning push, back each working day while they
    note steps. **The week's review**: on Monday at the morning push's hour, for each person who noted a step in the
    last two weeks, the AI reads last week's numbers (Monday to Sunday) and says what to fix first, in the video's
    order (`fixFirst`): too few messages (volume), then fewer than 4% saying yes (the message or the offer), then
    fewer than 1 in 3 booking (the video and the follow-ups), else keep going. Counted against the AI limit; when the
    AI can't write it (the day's limit, the wallet, an answer it can't use), the numbers' own words (`rulesReview`).
    Kept for Results (`addon_outreach.reviews`, each person's own) and pushed, once. **A new main offer**
    (`main_offer.published`) pushes to whoever OK'd their messages against an older version, as Get ready asks them to
    look again. The phone shows the numbers, the review and the breakdowns on Results, and the switch in its settings.
    Built.

The owner asked on 12 Oct 2026 for the extension's zip to be in HandsFreeOS for people to download, with the steps to
install it in Chrome with Developer mode. That replaces "kept wherever the team keeps files, never in HandsFreeOS's
code" (decision 45's install step). Settled too:

71. **HandsFreeOS hands out the extension.** The web app serves the build its own code makes
    (`/downloads/hfos-social.zip`): every deploy zips the extension as it builds, so nobody releases or uploads
    anything by hand, and a deploy always hands out the extension its code has. The setup's install step
    and Settings → Your computer have **Download HandsFreeOS Social** with its version and size, and the steps:
    unzip it to a folder you keep, turn on Developer mode at chrome://extensions, Load unpacked, pin it, sign in on
    Facebook; Chrome's note about developer mode, and how to update. Today's strip links there while no computer has
    signed in. A business's own link (**Where your team gets the extension**) still wins when it gives one. Built.

The owner decided on 16 Oct 2026: "Get rid of the Needs you and chats on the extension. We should only see progress,
activity, stuff like that on the extension. Everything else is shown in the HFOS web app." That replaces the parts of
decisions 42, 43, 52 and 59 that put Needs you, with its chat bubbles, in the extension's panel. Settled too:

72. **The extension shows progress and activity only** (Chris, 16 Oct 2026). The panel keeps signing in, Next up
    (what it's doing or does next, today's steps against the limits, **Start my day** and **Stop for today**), each
    network's line (**Allow on LinkedIn**, its warnings, its runner's line), **Done today**, the settings line, the
    link to HandsFreeOS, and **Copy page outline** and **Save page outline**. Needs you is on the web and the phone
    alone: no message to OK, chat so far, reply, step to do or friend request is listed or answered in the panel.
    - **A line under Next up** while anything waits: "3 things need you in HandsFreeOS" ("1 thing needs you…" for
      one), a link to Needs you on Today (`outreachPath(…, 'waiting')`, at `#needs-you`); nothing when none wait. Its
      count is the icon's, from `outreach.waiting`.
    - **An ask under way** keeps its line and **Stop**. A step it hands the person says what to do, then to press
      Carry on (and Skip, for someone ticked) in HandsFreeOS → Needs you, with a link there; Carry on and Skip are
      pressed on the web or the phone (`outreach.ask.reply`), and the extension hears the answer on the live channel
      or with its next look.
    - **The icon's number and Chrome's pop-ups stay.** A click on a pop-up, or its button, opens Needs you in
      HandsFreeOS in a tab, never the side panel.

    Built in 0.44.0; the extension is 0.63.0 now.

The owner asked on 16 Oct 2026 to "separate the settings per platform: a settings menu with general settings and then
all the platforms, and each one has the settings related to that platform", saw it drawn in the HandsFreeOS design
system ("Social Outreach settings by platform", a Design canvas), and said to build it like the design. That updates
where decisions 37 and 59 put the settings; what they decided stands. Settled too:

73. **Settings, a page for each part** (Chris, 16 Oct 2026). The Settings tab is a menu beside one page at a time
    (`?view=settings&part=`, core's `settings-parts.ts`, the web's `settings-page.tsx`):
    - **The menu:** Settings with **General**; Networks with each network the add-on works, saying **On** or **Off**
      for the person shown, then the networks still to come (Instagram, Alignable, Threads, X and TikTok) as
      **Soon**, which don't open; and More with **Playbooks**, **Your computer** (the person's own) and **Start
      fresh** (an owner's). In a phone's browser it's a list to pick from, above the page. Owners and admins keep
      **Settings for** above every page, and a part keeps whose settings they're looking at. An address naming no
      part, or the old `#mine` and `#business`, opens General.
    - **General** is the person's own on every network: how the AI writes for them, their working hours, and how their
      phone and the extension tell them what waits, with the day's report; **Set up again**; and **Changed by**. For
      owners and admins, **For your team**: the choices people may pick, where a new person starts (folded), where
      the team gets the extension, who from chats goes in Contacts, when friend requests are suggested for
      cancelling, the morning push, the weekly report and the countries it reaches. Who goes in Contacts and when to
      cancel are one setting each for the whole business, on every network, so they're on General, not on Facebook's
      page as the design drew them. Anyone else sees who sets the choices they may pick.
    - **Each network's page**, in that network's words: **On for you** beside its name, which saves at once with its
      line beside it (Chris, 2026-10-16). A network the business doesn't use says so and who can allow it; one that's
      off says so. While it's on: the first time's **Allow** in Chrome (every network but Facebook), its training
      wheels, what it does on its own, replies and helpful posts, along the way, on Facebook the extension's three
      switches, and **Your daily limits on** it, read only: the business's own there, halved while its training
      wheels are on or the person is new there (decision 96, with its "under a year old" switch), with its cap in any 7 days and the kit's other limits (`limitsShownOn`); and
      **Tidy up on its own** (decision 98, `tidyChoiceOn`): Off, the old requests, or on Facebook unfriending too. For owners and admins,
      **For your team on** it: **Your team may use** it (Facebook is always allowed), and its daily limits for each
      person, at most its starting ones.
    - **Every change saves as it's made** (the web's `use-autosave.ts`): no Save button, but the extension's link
      box's own. A click saves at once, and typing after a short pause or on leaving the field; one save at a time
      for each form, with a change made meanwhile in the next. The line under the page's title says changes save as
      they're made, Saving…, Saved, or the server's words when one is refused, and the form goes back to what's kept.
      A change saved elsewhere starts the form again only while nothing of its own waits or saves. The person's
      settings go through `outreach.automation.save` and the business's through `addon.save_settings`, as before.
    - A choice that starts training wheels starts them as soon as it's picked, so it says so before it's picked.

    Built on the web and the phone. The phone has the same menu and parts, each part a screen pushed over the menu
    (`?part=` in its address), and no Start fresh. The setup keeps its own Save and Next buttons.

74. **The extension says what it saw** (Chris, 16 Oct 2026: "build all three"). Testing LinkedIn took a round trip
    for every miss: the person tried, said what went wrong, pasted an outline, and waited for a fix. Now the person's
    computer reports for itself (the extension's `src/jobs/report.ts`, extension 0.48.0; core's problem reports since
    0.49.0, decision 75):
    - **A note of each page a job read** (`outreach.report.save`, table `reports`): the page's kind and its address
      as the outline masks it ({1}, {2}… for people's and groups' parts), whether Chrome showed the page (it draws
      nothing in a window hidden behind another), what the readers found (counts, yes or no, and the network's own
      section names from the outline's headings; never words), a line on what was missing, and the page's outline
      when something was: everything a person wrote is "[2 words]", as in the panel's own outline. Noted: every read
      of the person's own profile; a step handed to the person; an ask that didn't finish; a step of the day
      that didn't go, on any network; and every page of Check LinkedIn. Each person's own (restrictive policy, as `asks`); an ask's
      notes go with it, and the day's steps' after a week (`outreach.live_prune`). Never for the file kinds, whose
      pages are Facebook's own download and password ones.
    - **Check LinkedIn** (`checkup`, on LinkedIn's page in Settings, the person's own): one press opens their profile,
      feed, connections, a people search, a posts search, their messages and one connection's profile, reads each
      without pressing anything, and notes each with its outline. Its window is in front for about a minute, then
      theirs comes back. It stops on any LinkedIn warning. From 0.52.0 it also tries each step (decision 76).
    - **What's blocking, on screen**: the extension says with its beat which networks Chrome lets it on
      (`computers.allowed`). An ask on a network it isn't allowed on waits, and says what to press (Allow on the
      network in the extension's panel, then Allow in Chrome's box); so does that network's page in Settings.

75. **The notes are problem reports on HandsFreeOS's support desk** (Chris, 16 Oct 2026: "it should work for the
    entire extension, all the platforms, future ones included… maybe they also go to the HFOS admin area, so that if I
    wanted to get something done before the morning it can be addressed when I want"; he chose to build it in core).
    From extension 0.49.0 the notes of decision 74 are core's **problem reports** (`app.problem_reports`, migration
    20261027008100), sent with `problem_report.send` with the add-on's id as a label, `extension` as the source and
    the network as the area, so any network the extension works on, and any other add-on's tool, sends to the same
    place. HandsFreeOS's staff with Health read them on the support desk's **Problem reports** page (`/admin/problems`
    on the web, the desk's Problem reports on the phone): open or handled, by area, each with its outline, **Copy
    for Claude** (the phone shares it) and **Mark handled**. The person who sent one reads only their own; they go
    after 30 days, handled or not. The add-on's own `outreach.report.save` is gone; the notes 0.48.0 saved were
    copied across, and its table `reports` was dropped in 20261027014800.

76. **Check LinkedIn tries every step up to its last press** (Chris, 17 Oct 2026: "Lets try to have linkedin do all
    of the actions it needs to do and give feedback on issues instead of one thing at a time"). From extension 0.52.0
    Check LinkedIn still reads the pages of decision 74, and on the way takes each of the extension's LinkedIn steps as
    far as it goes without changing anything (`src/networks/linkedin/tries.ts`), so one press finds every step that
    doesn't work. Nothing is ever saved, posted, sent, liked, connected or withdrawn:
    - **Your headline:** the pencil by your name, the box it opens, its one field named Headline and its one Save; a
      few words written in Headline and its own put back, then the box closed (Dismiss, and Discard if LinkedIn asks).
    - **Posting:** Start a post on the feed opens the composer, with a box to write in and Post; it's closed again with
      nothing written.
    - **Commenting:** on a person's post with a page of its own, from the feed or the posts search: a word written in
      its comment box, so the button that sends it shows, then taken out again.
    - **Connecting:** Connect on the profile of someone in the people search you're not connected with, in the top card
      or under More (pressed again to close it).
    - **Messaging:** Message on one connection's profile opens the conversation, with its box to write in and Send.
      Nothing is written, as LinkedIn shows the other person someone's typing; the conversation is closed again.
    - **Liking:** one of that connection's posts on their activity, and its Like.
    - **Withdrawing:** on Sent invitations, each invitation's Withdraw.
    - **The data file:** on Get a copy of your data, the words each step of asking for it looks for; nothing ticked.

    Each step sends a problem report of its own (job `checkup.<step>`): whether it works, what it found (counts, yes or
    no), what it couldn't find in the extension's words, the names of what it looked among as the outline shows them,
    and the page's outline when it doesn't work. A step with nothing to try on (no connection, no invitation sent)
    says so. A last report (`checkup.summary`) and the ask's line name the steps that don't work. **Put this one in**
    says which of its steps failed the same way. Its window is in front for about three minutes.

    His first Check LinkedIn on 0.52.0 (17 Oct 2026) found posting, commenting, liking and the data file working,
    nobody to connect with or withdraw from, and three faults, which 0.53.0 fixes:
    - **The headline's field had no name.** LinkedIn wraps it in more boxes than the outline shows, and the line above
      it was further up than the extension looked. A field is now named by the nearest line above it however many
      boxes it's in, within the box over the page, passing over what isn't shown and stopping at another field's row.
    - **Message on a profile opened nothing the page could see.** LinkedIn's newer pages draw their older parts in a box
      of their own at the foot of every page (`interop-shadowdom`, and the iframe `interop-iframe` beside it), out of
      the page's own look-ups; its conversations are likely there. The extension now looks there too, opening the box
      as Chrome lets an extension (`src/networks/shadow.ts`), and the outline shows what's inside it ("#shadow-root",
      "#document"). When nothing opens and Message is a link to a page of its own (`/messaging/compose/…`), Check
      LinkedIn opens that page and tries there too; messaging counts as working when either way does.
    - **Someone the search offered Connect to read as a connection.** Their top card said "· 1st" beside the real
      "· 2nd". With Connect there, a "1st" no longer counts.

    A try that opens something (the headline's box, a conversation) now takes the page's outline before it closes it
    again, so its report shows what it saw.

    His Check LinkedIn on 0.53.0 (17 Oct 2026) found every step working but messaging, and the outline inside the
    interop frame showed why: Message on a profile takes the tab to the new conversation's own page
    (`/messaging/thread/new/?recipient=…`), drawn in the interop frame, and its Send stays off till something's
    written, which the extension took for no Send at all. From 0.54.0 a Send that's still off counts for finding the
    box, that page is one the runner writes on (its address names whom it's to, and a different member there stops
    it), the box is typed in with the frame's own page, and the try closes nothing on a conversation's own page.

    On 0.54.0 Message opened its window over the profile instead, in the interop box, and the window links to them by
    member id while his connections list gives only their name in LinkedIn's address. From 0.55.0, on their profile,
    the member id its own Message carries counts too when telling their window.

    On 0.55.0 every step tried worked (17 Oct 2026). Commenting had nothing to try on that time: no person's post on
    his feed or the search had a page of its own. From 0.56.0 it's tried on one of the connection's own posts from
    their activity when the feed and the search have none.

77. **Check Facebook, the same way** (Chris, 17 Oct 2026: "ok lets add a check for facebook"). From extension 0.57.0
    Facebook's page in Settings has **Check Facebook** too (`checkup` on Facebook; `ASK_KIND_SINCE_ON.facebook`, so an
    older build isn't asked it and the button says how to update). One press reads the person's profile, feed, friend
    requests (and, after View sent requests, the ones they've sent), friends, groups and one of them, a people search,
    a groups search, their chats, one friend's profile, the profile of someone they sent a request to, their
    notifications and Download your information, and on the way takes each of the extension's Facebook steps as far as
    it goes without changing anything (`src/networks/facebook/tries.ts`). Nothing is ever saved, posted, sent, liked,
    added, confirmed, cancelled, unfriended or joined:
    - **Your bio:** Edit bio (or Add bio) opens its box; a word written in it and their own put back, its Save found,
      then its Cancel closes it. Nothing is written in a box with no Cancel to close it. From extension 0.93.0, with no
      Edit bio, it's tried on the About tab's editor, and their links and username are tried too (decision 89).
    - **Confirming:** Confirm by the friend requests they've got.
    - **Posting:** Write something… in one of their groups opens the composer, with a box to write in and Post; it's
      closed again, nothing written.
    - **Commenting:** on a person's post from that group (else from their feed), on its own page: a word written in its
      comment box and taken out again, and the button that sends it looked for (Enter sends it without one).
    - **A friend request:** Add friend on the profile of someone from the people search they aren't friends with (the
      first three looked at, one at a time).
    - **Joining:** Join group on a group from the groups search they aren't in.
    - **Liking, unfriending and messaging,** on one friend's profile: one of their posts and its Like; Friends' menu,
      with Unfriend in it, closed again; and, last, as it may open Messenger, Message opening a chat with its box to
      write in, nothing written (Messenger shows the other person someone's typing), a window over the page closed
      again.
    - **Cancelling:** Cancel request on the profile of someone they sent one to.
    - **The file:** on Download your information, its first step (Create export); nothing pressed.

    Each step sends its own problem report as Check LinkedIn's do (job `checkup.<step>`, the outline kept when it
    doesn't work), and the ask's last line names what doesn't work and what had nothing to try on. The two Checks share
    the job's own steps (`src/jobs/checkup.ts`), each network's tries are its own, and every try finds what it needs
    with its step's own functions, so a try fails where the step itself would. Its window is in front for about four
    minutes.

78. **Instagram and Alignable, looked at first** (Chris, 17 Oct 2026: "lets add ... instagram and alignable as
    platforms", and whether a browser of Claude's could look at how those sites are built). They're networks now, in
    Chris's order after LinkedIn (core's `PLATFORMS`, migration 20261027008300), each in its kit's `stage: 'looking'`:
    the plan's "Each starts with a look at a real account and a kit". The look is the person's own Check, not a
    browser of anyone else's: signed out, both sites show little but their sign-in, Instagram's terms forbid
    automated collection, Alignable's robots.txt keeps every robot out of its signed-in pages, and signing in to the
    person's account from a server would put it at risk. So:
    - **Each has its page in Settings:** On for you, Your team may use it (every network allowed to start), what to
      press in Chrome (its site is an optional host permission, asked for once it's turned on), a note of what the
      extension does there for now (`NETWORK_WORDS.looking`), and **Check Instagram** or **Check Alignable**, the
      one ask either takes (`ASK_KINDS_ON`), of extension 0.58.0 or later (`ASK_NETWORK_SINCE`). No choices, limits
      or training wheels show there yet.
    - **It has no day yet:** `outreach.day.start` refuses one (`outreach_network_looking`), and it isn't on Today's
      strip, the network filters, the setup's networks step or a playbook's (`WORKING_PLATFORMS`).
    - **Alignable works from its part 3** (stage 6 of the partners plan, 20 Oct 2026), as LinkedIn did before its
      runner: `stage: 'working'`, so it has a day, a row on Today's strip and the filters, a step in the setup and a
      place on a playbook, its choices and limits in Settings, and its Check and profile as before. Until its runner
      (part 5) every step there is the person's own: Today lists them, they do them on Alignable, and the extension
      notes each (part 2). Start my day there says so (`sendingOffWords`). Instagram follows from its part 12 (below).
    - **Check Instagram's new reads** (extension 0.79.0; the Instagram plan's part 9): it also opens the person's
      followers, a hashtag, a place, their notifications and a chat, so its readers of who follows, hashtag and
      place posts, who engaged and a chat's messages are built from what those outlines show. Its chats in Messages
      are buttons, not links (his Check, 0.62.0), so from 0.80.0 Check opens the first with words by its row.
    - **Instagram's readers** (extension 0.80.0; the Instagram plan's part 10; `src/networks/instagram/read.ts`), as
      Alignable's are, each plain data, each counted in Check's notes and never said: someone's profile (their name
      and username, whether the person follows them by Follow, Follow Back, Following or Requested, whether they follow
      the person by Follow Back or "Follows you", their followers and latest posts); the person's followers in the box
      over /<you>/followers/ (each one's username, name and link, and whether the person follows them back: Follow
      beside them says not); a post (who posted it, by its own link /<name>/p/<code>/, its caption, its likes, its
      comments by who and what, and its place); a hashtag's and a place's posts; notifications (who followed, liked or
      commented, the kind only); Messages (each chat's name, whose its last line is, when, and which box: Primary,
      General or Requests); and a chat (who it's with, its messages as the person's or theirs, its box, and whether
      it's a request waiting for Accept). The profile and the post are built from his outlines of 18 Oct 2026; the
      followers, a hashtag, a place, notifications and a chat from Instagram's usual markup, by its own words, labels,
      roles and link addresses, and they're tuned from his next Check, which opens each: from his Check of 21 Oct 2026
      in 0.84.0 (below, **His Checks of 21 Oct 2026**).
    - **Noting the person's own steps on Instagram** (extension 0.80.0; part 11; `src/networks/instagram/actions.ts`):
      Follow or Follow Back on a profile or a list's row is a follow, kept as a request (`friend_request`) to that
      account, noted once the button says Following or Requested, so one Instagram blocked notes nothing; a post's
      Like (never a comment's) with the post's link; a comment sent from a post's box with something written, to whoever
      posted it or to the one it starts by naming (@name); and a message sent in a chat, with its id from
      /direct/t/<id>/. Each is to the account by its name in Instagram's address, never to the person themselves, and
      nothing anyone wrote is kept.
    - **Instagram works from its part 12** (extension 0.80.0, no migration), as Alignable did before its runner:
      `stage: 'working'` with `runs: RUNS_NOTHING`, so it has a day, a row on Today's strip and the filters, a step in
      the setup and a place on a playbook, its limits in Settings, and every step there is the person's own; Sending
      stays off till its runner (part 14, below). Today says **Follow them** there.
    - **A follow-back counts as accepting** on Instagram: its "friends" are the person's followers. **Save my
      followers** (`friends`, from 0.80.0, `src/jobs/instagram/`) opens their account from Instagram's menu, then their
      followers, reads the box a screen at a time at a person's pace, pressing nothing, and saves everyone it read as
      Instagram's friends list (`outreach.friends.save`). Someone they followed who's among them is a friend, and
      their first message comes as on the other networks ("Followed you back today"). From 0.85.0 it reads only the
      newest, and who followed back is seen on their own accounts too (below, **Instagram's newest followers**).
    - **No follow-back in 3 days: one short message** (the plan's "The steps"; **gone from decision 159**: nobody who
      doesn't follow back is ever messaged, as it lands in their Requests): someone followed 3 or more days ago who
      hasn't followed back and has had no message gets one first message on Today, marked as going to their Requests
      (`TodayItem.requests`, with no demo link): one text with no link, no video and no price, as Instagram passes only
      one till they accept. At most 5 of the day's 10 first messages go there, those sent there today counted (its
      kit's `requestsMessageAfterDays` and `requestsMessagesPerDay`, null on every other network). The AI's draft for
      it follows the rule (`REQUESTS_TASK`; drafts with a link or a second text are dropped, `fitsRequests`), and so
      does one of the business's own openers, or the AI writes it instead. No follow-up or check-in goes in a chat they
      haven't answered or accepted: one waiting in their Requests waits there.
    - **Unfollowing** on Instagram (the plan's question 5) is its tidying (`cancel_request`): people followed more than
      the business's wait ago (3 weeks to start) who didn't follow back, 20 a day at most, never anyone who wrote back,
      a customer, someone kept, or anyone followed before HandsFreeOS saw it. The Friends tab says **Not following you
      back** and **Unfollow the ticked**; the person ticks who, and the extension unfollows them in a tab they can see,
      pressing Following, then Unfollow in its box, each by its own words (`cancel`, from 0.80.0). Nothing is
      unfollowed on its own.
    - **Instagram's asks from part 13** (extension 0.81.0, `ASK_KINDS_ON.instagram`, `ASK_KIND_SINCE_ON`, no
      migration): beside Save my followers, unfollowing and its profile, its followers checked for fits and one
      researched (each account read for the AI: their name, what they do, their bio, how many follow them and what
      Instagram says their latest posts show, 20 a day, its kit's `checksPerDay`), its chats read for the AI, and
      someone looked up before drafting. Read my chats presses each chat's row in the person's messages by the name it
      shows, as its rows aren't links, sends each one-to-one chat as Instagram's with its id from /direct/t/<id>/, and
      notes who wrote last (`outreach.replies.note`), as a tab of the person's does as they go there now; the Requests
      box and group chats are left alone. Instagram's own profile reader now reads someone's bio and their posts'
      descriptions for these.
    - **Instagram's runner from part 14** (extension 0.82.0, `src/auto/instagram.ts`; its kit's `runs`, no migration):
      Instagram works on its own as LinkedIn and Alignable do, so its Sending choices open on its page in Settings
      ("Follows and likes on their own; each message waits for one tap, and you post each comment"). It goes in the
      working hours, or once its day is started (decision 95), while its Sending isn't Off, and stops for the day on
      any Instagram warning ("Action blocked", "Try again later"), there alone; HandsFreeOS halves Instagram's limits
      for a week after one and takes follows off its list for two days, as on every network (`warningOf`,
      `dailyLimitsNow`). Before its first day it saves the newest followers, works out who to unfollow and checks the
      followers once (`LIST_SAVES_ON`, `LIST_MARKS_ON`).
      Then, once a day: the newest followers (a follow-back is its accepting), from 0.85.0 the accounts it followed
      looked at for who follows back, the followers checked (20 accounts), its chats read with who wrote last noted,
      and Find partners with Instagram's search (whoever posted what it shows for creators,
      the accounts it shows for businesses). On Today's list it does the warm-ups (a look at their account and a like on
      one of their recent posts, on that post's own page, and a second while the day's likes have room past the
      warm-ups left; the look alone where it sees no post) and the follows (their account's own Follow, read again to
      see it says Following or Requested). It sends messages once OK'd, typed only into their chat's own box, the one to
      their Requests as one text. **Comments stay by hand:** the plan says "Anything public, and every message, waits
      for an OK to start", the code has no comment that waits for an OK and goes on its own (a comment in a runner's
      `runs.auto` goes as soon as Sending allows it, as LinkedIn's do), and Alignable's public writing is kept by hand for
      the same reason, so `comment` isn't in Instagram's `runs.auto` and Sending's words say so. (Decision 92 changes
      this from extension 0.95.0: the AI drafts a comment for each good post, and it goes through Waiting for you,
      waiting for an OK under a comment hold of its own, then on its own; still never in `runs.auto`.)
      **Unfollowing stays the person's ticks**, as withdrawing old requests does on Facebook, LinkedIn and Alignable:
      the runner works out who before the first day, and never unfollows on its own (until decision 98, from extension
      0.97.0, as the person chooses). Its limits are the plan's, all in its kit already (20
      follows, 30 likes, 10 comments, 10 first messages with at most 5 to Requests, 15 follow-ups, 20 profiles
      checked, 20 unfollows).
    - **Instagram's growing from part 15** (extension 0.83.0; **migration `20261027010100_outreach_engagement_follows`**,
      which only widens `addon_outreach.engagements.kind` with `follow`, always off any helpful post): two more of its
      runner's once-a-day jobs, and two more places Find partners looks.
      - **Hashtags and places.** A playbook has no fields for them, so they come from what it says already, as
        Alignable's town comes from the person's profile (`postLooks` in `posts.ts`, given by `outreach.posts.words`
        where its kit's `hashtags` says so): local hashtags first, a place in its area with its Words to search for
        groups ("Austin" and "plumbing" make #austinplumbing; its signs' quoted words stand in when it has none), the
        words alone or the places alone only when it has no area or no words, three a day in turn. Places are its
        area's own (`placesIn`, as fit reads them): a place's page has an id of Instagram's that no name gives, so the
        extension opens one (two a day at most) only when a hashtag's post was tagged at a place in the area. Each page
        has 4 of its posts opened in turn at a person's pace and read for who posted it, its caption, its likes and its
        place, and the posts are saved as a network's search finds are (no group, `found: 'search'`), kept only when
        they say a playbook's words or ask for help, for the AI's check.
      - **Their authors are warmed up, then followed.** On a follow network, whose comments wait for the person,
        Today lists a like for each good post's author not warmed yet, for the runner to do, as many as tomorrow's
        follows need (as the groups' people's are); a day after the like, their follow comes ("Wrote a post your
        search on Instagram found"), and their post's comment stays the person's to write. (Decision 92 changes both
        for a 0.95.0 build: an author is followed only after the AI's check of their own account says good, the like
        goes on the post it found, and the post's comment is drafted and goes through Waiting for you.)
      - **Warm leads from the notifications** (`helpful`, as Alignable's): who started following the person, and who
        liked or commented on their posts, sent through `outreach.engaged.save` (never what anyone wrote). Someone who
        followed is followed back at once, as they made the first move ("Followed you on Instagram"), unless the
        notification's own button says the person follows them already; being among the saved followers doesn't count
        as being followed back on a follow network. Someone who liked or commented gets a like back, then a follow.
      - **Find partners** also reads the hashtag of each creator search's words, and once a run the accounts Instagram
        suggests to the person (`/explore/people/`), beside its search's own.
      - Its once-a-day choice's words say so ("Once a day, first: save my newest followers, and read my messages and
        notifications"). No ask is added: Instagram runs on its own, so Today shows no Find posts there, as on LinkedIn.
    - **Instagram's newest followers** (Chris, 21 Oct 2026, extension 0.85.0, no migration). Save my followers read
      his followers a screen at a time, 8 to 15 seconds apart, as Instagram blocks accounts that scroll fast, and saved
      about 200 in 11 minutes: 10,000 would take 9 to 10 hours. The pace stays. His design:
      - **The first save reads only the newest 200** (a few minutes from 0.89.0): new followers are the warmest leads. (0.85.0
        read 300; the owner, 22 Oct 2026: 200 is plenty, from 0.86.0.)
      - **Each later save, and the runner's once a day, reads only those new since the last.** It stops once it
        reaches the followers saved before, usually within a minute, and at 200 all the same, so a burst of new
        followers still ends. From 0.89.0 HandsFreeOS says where: each screen is saved as it's read, and a screen whose
        followers `outreach.friends.save` had already (none added, none newly a follower) ends it, so a new install or
        another computer stops there too. (0.85.0 to 0.88.0 kept the newest at the last save on the computer, in
        `hfos.followersRead`: a new install started over from the top.) A save stopped part way keeps what it read.
      - **It reads with its window in front, a screen at a time to the box's end** (0.89.0). Instagram draws more of
        the box only as it's scrolled on screen, and Chrome draws nothing in a window hidden behind another: Chris's
        save of 23 Oct 2026 read 87 in twelve minutes. Each screen, still 8 to 15 seconds apart, goes to the box's
        end, which keeps every row it drew, so the newest 200 take a few minutes. From 0.109.0 it comes in front only
        while the person is away from their computer (decision 120).
      - **A partial list never marks anyone gone.** `outreach.friends.save` only adds and updates the people it's given
        (nothing in core takes a list for whole), so a capped or incremental save leaves everyone it didn't read as
        they were: followers stay followers, and a follow still waiting keeps when it went. The reader of the box reads
        up to 400 rows now: at 200, a read never got past the first 200 the box drew.
      - **Follow-backs are seen on the person's own account** (`outreach.follow_backs.next`,
        `src/jobs/instagram/follow-backs.ts`), not the list of followers: those the person followed at least a day ago
        who are still waiting (`request_sent`, with a follow noted), not looked at in the last 20 hours, the longest
        since a look first, at most 30 a day (its kit's `followBackLooksPerDay`, halved for a week after a warning),
        at the checks' pace in its own window, pressing nothing, after Save my followers and as the runner's
        once-a-day job after the newest followers. "Follows you" or Follow Back is saved as a list of one among the
        followers (`friends`), the same accepting the list gives: "Followed you back" on Today, then the first
        message, and off the unfollow list. Following or Requested is saved as a follow still waiting (`sent`), which
        keeps `since` (so the one message to their Requests after 3 days and the unfollow list after 3 weeks go by when
        they were followed) and moves `seen_at`, which is when they were last looked at. Follow (no longer followed) is
        noted as ended already (`outreach.friend.end`, not counted). So follow-backs, the Requests message and the
        unfollow list no longer need the whole list of followers. It also finds those who followed the person before
        being followed back by them (a warm lead's "Followed you"), whom no newest followers show.
      - **The looks don't count against `checksPerDay`** (20 profiles a day on Instagram): that's the accounts read for
        the AI, its good-fit checks and its partner check, and sharing it would leave those fewer each day. A look reads
        one account the person follows already, sends nothing on and presses nothing; it has its own 30, counted on the
        computer across Save my followers and the runner (`hfos.followBacks`).
      - The words say it: "Save your newest followers" before the first day, "It's saving your newest followers first",
        and the once-a-day choice's note says it looks at the accounts they followed for who followed back.
    - **Alignable's Read my chats, every conversation** (extension 0.85.0). His first Read my chats on Alignable (21 Oct
      2026, 15:36 to 15:38 UTC) sent 1 chat of the 8 with messages (Messages had 16 conversations; Check's `chats: 16`,
      `chatsPreview: 8`). The one sent was the conversation Messages opened on: its two messages, the last his, as the
      inbox's outline showed it, and no other was saved (`file_chats`). The run's 2 minutes 17 seconds match a press of
      each of the other 7 rows, each waited on twice for its conversation, which never opened. Its rows have
      no button or link in them, and the press went to the row's outermost part (`conversationInSidebar`), which no part
      inside it hears. The "no messages yet" skip was right (8 rows show a line under the name), and the list needed no
      scrolling. Now a row is pressed on its name, the line a person's pointer lands on, with the press's down and up
      before its click, so it reaches whichever part of the row Alignable listens on; a conversation its row didn't
      open isn't kept as read, the run's line says how many, and the page goes to HandsFreeOS once with its outline.
    - **Its asks from part 4** (extension 0.73.0, `ASK_KINDS_ON.alignable`): its connections saved from My Network,
      all of them past Ally's picks; the connection requests they've got from its Requests; connections checked for
      fits and one researched, each business's page read for the AI (30 a day, its kit's `checksPerDay`); and a
      business looked up before drafting. Reading its chats waited for a reader built from a chat with messages in it,
      which Check Alignable opens from Messages' side from 0.73.0; it's built from his Check of 21 Oct 2026 (below,
      **Read my chats on Alignable**).
    - **Read my chats on Alignable** (extension 0.84.0, `chats` in `ASK_KINDS_ON.alignable` from 0.84.0 in
      `ASK_KIND_SINCE_ON`, no migration), as Instagram's part 13 is: its chat reader is built from the owner's Check
      of 21 Oct 2026, whose outlines showed an open conversation's messages each a `rel-card-message` between its
      header (`channel-header-loaded`) and its box (`full-view-write-message`). Theirs starts its row with their
      picture in a link to their business (`/biz/businesses/<id>`), then who and when, then the card; the person's own
      has who and when, the card, then a picture alone. The reader keeps each message as the person's or theirs, what
      it says and when, the latest 20, and who wrote last, as Instagram's chat reader keeps them, never more. **Read
      my chats** (`src/jobs/alignable/chats.ts`) presses each conversation's row down Messages' side by the name it
      shows (its rows aren't links), at a person's pace, sends each one with messages in it as Alignable's, keyed by
      Alignable's id for the business (the key its conversations open by), and notes who wrote last
      (`outreach.replies.note`), as a tab of the person's does as they go there now. Its runner reads them once a day,
      right after the connections are checked, as Instagram's does.
    - **Its town's posts and forum questions** (extension 0.74.0, the `posts` ask, **Find posts in your town** on
      Today): the extension finds the person's town from their own profile's address, opens its page and reads a few
      screens of it, and saves each post and question as one found on the network (no group, `found: 'find'`), for
      the AI's check as LinkedIn's search finds are. The good ones come onto Today with a draft, and their writers
      get a connect step after a warm-up. Answers to the ones asking for what the business offers (`strong`) are at
      most 2 a day there (its kit's `forumAnswersPerDay`), inside the day's comments, and Settings shows the line.
      Each is still the person's OK: they post it on Alignable, and the extension notes it. (From decision 92 and
      extension 0.95.0 the extension posts it once OK'd, and a forum answer still waits for an OK every time; a
      writer is connected with only after the AI's check of their business page says good.)
    - **Recommend, by hand only** (the plan's question 8; extension 0.75.0): Today suggests one business a day to
      recommend there (`recommend`, its kit's `recommends`), a partner of the person's or a customer they've done
      work for (a paid invoice or a job done), never one they've recommended and never one on Never contact. A
      different one each day, so one they'd rather not waits. They write it on Alignable, and the extension notes it
      when the recommendation's page sends what's written (a touch of kind `recommend`, once a business). Don't pitch
      holds back the outreach, never a recommendation. Check Alignable opens a recommendation's page from 0.75.0 too,
      so its noticer is checked against Alignable's own form.
    - **Recommendations on Get ready** (the plan's "at least 5"; extension 0.76.0): reading their own profile counts
      the recommendations it shows (none beside Alignable's own ask for one, `/biz/word_of_mouth`), and the AI's check
      writes a short note asking happy customers for one (`recommendNote`). Get ready shows "2 of 5 on your profile"
      and the note to copy into Alignable's Ask for Recommendations, which it opens. It's a tip: it doesn't hold the
      list back.
    - **Its runner from part 5** (extension 0.77.0, `src/auto/alignable.ts`; its kit's `runs`): Alignable works on its
      own as LinkedIn does, so its Sending choices open on its page in Settings. It goes in the working hours, or once
      its day is started (decision 95), while its Sending isn't Off, and stops for the day on an Alignable warning,
      there alone. Before its first day it saves the connections and the connection requests they've got, then checks
      the connections once. Then, once a day: the requests, the connections checked (30 business pages), Find partners,
      and the town's posts (so Today's Find posts card goes). Find partners searches its businesses (`/biz/search`) and
      reads those found for the partner check; businesses alone, as it has no creators (`PARTNER_SEARCH_KINDS_ON`). On
      Today's list it does the warm-ups (a look at their business page and a like on a recent post of theirs, or the
      look alone when there's none) and the connection requests (their page's own Connect, by Alignable's id for the
      business, then their page again to see it went; from extension 0.94.0, never to a business whose page shows its
      own Remove Connection, `/biz/connections/<their id>`: that's "you’re connected already", kept as one of the
      person's connections with `outreach.friends.save`, never handed to them). It sends messages once OK'd, typed only
      into that conversation's box. **Comments and forum answers stay by hand:** each waits for the person's OK, as it's
      public writing (the plan's question 9), so `comment` isn't in its `runs.auto`, and Sending's choices say so.
      (Decision 92 changes this from extension 0.95.0: comments go through Waiting for you, waiting for an OK under a
      comment hold of their own, then on their own; a forum answer still waits for an OK every time.) **Recommendations
      stay by hand only.** Withdrawing old requests stays the person's too: no reader of the requests they've sent is
      built, as their markup isn't known, so nothing works out which to withdraw. A reply is drafted from what
      HandsFreeOS knows: from 0.84.0, their conversation as the day's Read my chats last brought it in.
    - **Warm leads from Alignable's notifications** (the plan's "whoever likes, comments on or recommends you";
      extension 0.78.0, a migration: `engagements.helpful_id` may be empty and `kind` takes `recommend`): the
      extension reads Notifications once a day for who liked or commented on the person's posts and answers and who
      recommended them, and sends them (`outreach.engaged.save`), one row a person and kind, kept to the latest. Each
      is a warm lead on Today ("Recommended you on Alignable"): a like of theirs back, then a connection request. A
      comment off any helpful post isn't answered from Today, as there's no post to open.
    - **A forum question asking for what the business offers** pushes as a strong post does (decision 49), saying
      "On Alignable." and opening Today on Alignable (`?net=alignable`, on the phone too).
    - **Nothing goes on its own where the extension doesn't work the network** (`runsOnItsOwn`, its kit's
      `runs.auto`; none now, Instagram's runner coming last, in its part 14), even once it has a day: its Sending is off whatever was
      picked (`withinRules`), so nothing is drafted to wait for a sender that isn't there, and its page in Settings
      says every step there is the person's own (`noRunnerWords`), with no Replies, no helpful post where it has none
      (`helpfulOn`), and no switches along the way till its runner reads them. An Alignable chat opens at `/biz/conversations?with_business_id=`, by the
      other business's id, and Today's groups to read admins of are the list's own network's.
    - **In the extension** one reader serves both (`src/networks/looking/`), from each network's site
      (`src/networks/instagram/site.ts`, `src/networks/alignable/site.ts`): its addresses, its own words, its
      warnings and the buttons it looks for. As the person goes its script reads only warnings, and notes none of
      their steps. Check reads the network's main pages one at a time, at a person's pace, with its window in front,
      sends a problem report of each with its outline (names and words hidden), and looks for each step's button
      without pressing it: on Instagram the bio's box and Submit (on its own profile's form), Follow and Message (on
      someone's account), Like and the box to comment in (on one of their posts); on Alignable Connect, Message,
      Recommend, Like and a box to comment in, on each page it opens till each is found. Check Alignable follows
      Alignable's own menus by their words (its network, messages, the forum, its communities and the rest), never to
      anything that signs out, pays, invites, deletes or changes settings, since its signed-in addresses aren't
      published.
    - **What his first Checks found** (0.58.0, 17 Oct 2026), and what 0.59.0 does about it:
      - **Instagram:** the bio, Message and Like were found. Follow wasn't: the account was one he follows, and its
        Following was read by the arrow beside it ("Down chevron icon"), so a control's own words now come before its
        picture's label (`nameOf`), and Check looks for Follow on the accounts Instagram suggests (`/explore/people/`,
        three at most) when the first is followed already. The box to comment in had no Post: Instagram shows it only
        once something's written, so a word is written and taken out again, as Check Facebook's comment does. And
        Message now opens its chat, finds its box, writes nothing (Instagram shows the other person when someone's
        writing) and closes it again, as Check Facebook's does.
      - **Alignable:** alignable.com/ was its public home page though he was signed in, with a button into
        alignable.com/biz, which its robots.txt keeps every robot out of beside its dashboard, claims and onboarding.
        Every word of its menus was hidden, and the job chose its menu's places by those words, so it opened none.
        Check now starts at /biz, chooses the places its menus lead to in the tab, on their real words
        (`placeOpening`: never its public home page, its company's pages, signing out, paying or deleting), and opens
        the public home page only when /biz's menus have nothing worth a look. Words it may use are kept in outlines
        now, so the next Check shows its menus.
    - **His second Checks** (0.59.0): Alignable found all five steps' buttons, on a business's page, from /biz and
      the places its menus lead to (its network, events, groups, conversations and notifications). Instagram found
      the bio, Message (its chat opened over the page and closed) and Follow (on an account it suggests), but the post
      it opened was a reel, which opens in the reels player (/reels/<code>/) with no box to comment in till Comment is
      pressed. 0.60.0 takes the reels player for a post's page and opens a photo's post before a reel.
    - **His third Check Instagram** (0.60.0) found four of five: the comment box showed Post, but the word set in it
      by hand didn't stay, as Instagram redraws the box once it has the focus. 0.61.0 writes there as typing does
      (Chrome's insertText, after the redraw), as Check Facebook's comment does.
    - **His fourth Checks** (0.62.0, 18 Oct 2026): LinkedIn's nine steps all work, its About among them; Alignable's
      five; Instagram's four of five again. The word did go in Instagram's comment box and Post showed, but Instagram
      draws the box again once something's written in it, so the box Check had found read empty, and the word stayed
      in the new one. 0.63.0 looks at the box as it is each time, empties that one, and types only into a box that has
      the focus. His Alignable profile's outline showed its parts (About Us with its own page, the Elevator Pitch's
      button, My Ideal Customer and the ideal partner, the services), but its details' page was read before it had
      drawn anything. 0.63.0 reads that profile as the AI's check would, opens the Elevator Pitch and My Ideal Customer
      and closes them with nothing written, and reads About Us's page and his details' once each has drawn its boxes.
    - **His Checks of 21 Oct 2026** (0.83.0; every step works on both), and what 0.84.0 does about what they read:
      - **Alignable's chat:** its reader of an open conversation's messages is built from his outlines (above, **Read
        my chats on Alignable**), and its Read my chats asked from 0.84.0.
      - **Instagram's followers:** /<you>/followers/ showed his account without the box of followers over it, and its
        counts aren't links to the list now (`href="#"`). Save my followers and Check press his own account's count of
        followers once, as a person does, when the box doesn't show from the address, and read it there.
      - **Its notifications:** 30 people, every one under Instagram's "Suggested for you", each with Follow, below a
        month of Meta's own notifications: nobody had followed, liked or commented, so none was right. The reader now
        leaves out whatever is under that heading, as an account's name there can say "replied".
      - **A chat:** each message is an article, their picture (a link to them) beside the last of a run of theirs and
        none beside the person's, a post one shares linking to whoever posted it, and the header a link to them with
        their name in a heading. Who it's with leaves out the accounts a shared post links to; whose each message is
        goes by their picture, then the side it sits on; a shared post has no words to keep but still says who wrote
        last (`ChatOpen.last`).
      - **A post's likes:** its bar is Like, its count ("36.5K"), Comment, its count, and so on, each wrapped in boxes
        the outline leaves out, so the count is now the control after its Like, in page order.
      - **A hashtag:** #smallbusiness's page sent the tab to Instagram's search for it
        (/explore/search/keyword/?q=#smallbusiness), and its grid of posts is read as the hashtag's now, for Check and
        the day's look at hashtags.
      - **A place:** no post he'd read was tagged at one, so Check opened /explore/locations/, which is no list of
        places now but an account named "explore". Check opens up to two of the hashtag's posts for one tagged at a
        place instead, as the day's look does, so a place's page is still to be outlined.
      - **His own account:** it has no posts ("0 posts", with Instagram's own box for sharing a first photo) and no bio:
        the bio's section holds a one-word line in the place someone else's account shows what they do, a link and
        Threads. The name was read from that line; it's the line under the username now, beside the counts, as on
        someone else's account. The "New" button among the highlights was read as one, by its icon's title; it isn't.
    - **Each moves to `working`** once its readers and steps are built from what its Check sends back, as LinkedIn's
      were from his (0.46.0 to 0.56.0).

79. **Finding customers on Instagram and Alignable** (Chris, 17 Oct 2026: "go with your recommendations except for
    the instagram profile"; HANDSFREEOS_INSTAGRAM_ALIGNABLE_IMPLEMENTATION_PLAN.md, its decisions 1 to 10). Fix
    LinkedIn's gaps first (people found by post search get invitations; each network's Settings show only the
    switches its runner does). Alignable first, then Instagram. On Instagram: Chris's personal account, optimized as
    his LinkedIn is; the first message once they follow back or answer, else one short message with no link after 3
    days; unfollow those who didn't follow back within 3 weeks, 20 a day at most; the AI drafts posts and the person
    puts them up. On Alignable: each playbook says customers, referral partners or both; Recommend only by hand;
    forum answers after an OK each time. The plan's starting limits.
80. **Optimize your profile, on every network** (Chris, 17 Oct 2026: "need to have an AI and automated optimize
    feature for all platforms"). Decision 64 grows from Facebook's bio and LinkedIn's headline to every part of the
    profile a person writes, on every network, Instagram and Alignable among them: the AI checks each part against
    the main offer and writes it again at the network's own length; the person sees each as it is and as written,
    and **Put them all in** (or **Put this one in**) is their OK, as their profile is public; the extension writes
    each in, hands over what a site won't let it, and reads the profile again. Pictures and covers stay tips. It's
    checked again when the main offer changes and once a month, and a new check only suggests.
    - **Built in 0.62.0:**
      - **LinkedIn:** the AI writes the whole About (at most 2,000 characters; LinkedIn takes 2,600) beside the
        headlines. The person can change either, and **Put them all in** puts the picked headline and the About in
        with one press. Check LinkedIn tries the About's pencil too.
      - **Instagram:** its own list (a photo, a name that says what you do, the bio, the link, highlights and posts).
        The extension reads the account's own page and its form, and puts the bio in on the form, or hands that to the
        person. The AI writes a name for the person to put in, as Instagram changes names only in its app or Accounts
        Center (from extension 0.94.0 it goes in by itself there, decision 89).
      - **Alignable:** its own list, ticked by the person for now. Check Alignable opens the profile's pages and its
        edit form, so its reader and writer get built from what it sends. 0.63.0 reads the profile (About Us, the
        ideal customer and partner, the services) and opens its editors; the AI's check and the writer follow.
      - **Nothing in [brackets] goes in.** That's how the AI marks what it can't know, and the screen asks for it to be
        filled in first.
      - **Each network's page of Settings has Your profile,** with Get ready's sheet, so a network still looked at has
        it too.
      - **An About needs 0.62.0 or later**; an older build says to update first.

81. **Partners: reaching customers through someone else's audience** (Chris, 18 Oct 2026: "identify people with large
    followings of our target audience, or admins and moderators of fb groups and ask them if they'd be interested in a
    partnership"; HANDSFREEOS_PARTNERS_IMPLEMENTATION_PLAN.md, its decisions 1 to 15). A playbook whose goal is
    **Find partners** looks for group admins and moderators, creators and businesses whose audience is the
    playbook's, the AI judging fit first and size second. It warms them up, then asks only whether they're open to a
    partnership, and every partner message waits for the person's OK. Someone asked to partner is never pitched as a
    customer, but someone the person marked a potential partner may be offered a demo (decision 130). A partner earns a share of each payment their clients make in HandsFreeOS in their first 12 months,
    paid by HandsFreeOS once a month for payments at least 30 days old, from the business's card through Stripe, with
    Stripe's fees the business's and $25 the smallest payout unless the business sets a lower one; US partners
    first (the plan's decisions 16 to 18), then the countries the business reaches (decision 118). Each partner has their own page. Alignable's referral swap stays beside
    the commission. Social Outreach finds and asks; partners, commissions and payouts are core's, as money is: **Make
    partner** on the Partners list takes Manage partners (`partners.manage`), since it promises the business's money,
    and makes the contact a partner in core too (`partner.add`), with a link of their own. Group admins and moderators are still never approached
    as customers; this is the one way they're approached, as Chris asked. **Searches** (the plan's stage 4, Chris, 19
    Oct 2026): Find partners also searches each network with the partner playbooks' own words, their signs' quoted
    words and their words to search for groups. Post search finds creators, whoever wrote the posts, and people search
    finds businesses with the same customers. Two searches a day on a network, the same words for the same kind once
    a week, none while three days of reads wait. Who they find is kept to read for the partner check
    (`partner_leads`, `outreach.partner.leads`), nobody added to Contacts, and let go once the AI has answered.
82. **A code from your email, typed in HandsFreeOS** (Chris, 20 Oct 2026: "Alignable sends email verification codes
    to verify profile updates. So we need a feature to send a notification to the user to go check that code in their
    email and input it in HFOS so the extension can enter it in"). Where a network asks for a code it emailed (Alignable
    does before About Us changes), the extension asks HandsFreeOS for it: the ask goes to **code** (Needs you), Chrome
    pops up, and the person's phone says **Look in your email**. They type the code under the ask's line on the web or
    the phone (`outreach.ask.code`), the live channel tells their computer at once, and it puts the code in. The code is
    theirs alone, on the database too (`ask_codes`, nobody else reads it, owners included), handed to their computer
    once and deleted as it's taken, never in a push, an event, the audit or a receipt, and never handed over after 30
    minutes (`ASK_CODE_MINUTES`); the daily prune clears what's left. A code that didn't work asks for the newest one,
    which pushes again. Check never presses an Edit that emails a code (0.70.0). Its first use is Alignable's About Us,
    from Get ready (extension 0.71.0): read, written by the AI whole, and put in past the code.

    **The code's notification stays up** (Chris, 20 Oct 2026: "the notification about entering the alignable code …
    takes us to a screen that allows us to enter it and if we go away from it … there should be a notification button
    … next to the Ask HandsFreeOS button … that notification should remain active for the 30 minutes that the code is
    active until someone enters the code. also if the code is not entered in 30 minutes the system should then prompt
    the user to have the extension try again"). Waiting on a code raises an add-on alert for the person alone
    (critical, pushed at any hour, never emailed, due in 30 minutes), on Home and under the phone's **bell** beside
    Ask HandsFreeOS, which counts the add-ons' alerts still open and lists them; each opens the code's own screen
    (`?view=code&ask=`), its box ready to type in. It goes once the code's typed or the ask moves on or ends. With no
    code in 30 minutes the extension hands the step over (`askCodeRanOutWords`) instead of failing it: the
    notification becomes "Alignable's code ran out", and the step's Carry on reads **Try again**, which opens the
    profile again and presses Edit, so the network emails a new code (extension 0.72.0).

83. **A main setup, then a short one for each network** (Chris, 21 Oct 2026: "an easy to use and follow onboarding
    for the social outreach add on"). The old setup had too many steps, a hard extension install, no clear next
    thing to do and too much reading, for owners and their team alike. It also ended before anything could work: Get
    ready was a list of links, Sending stayed off, nothing started a day, and it covered Facebook only. Chris decided:
    - **What goes in:** "everything needed to have the system being to start working and know what it should be
      doing should be in the onboarding". So the setup covers Get ready's items (decision 63), the team's rules, the
      extension, what it does on each network, and the first day there.
    - **The split:** "ok then we may need to have an overall onboarding and then have a short onboarding for each
      social media platform they turn on". The **main setup** has three parts: Your business (`offer`, `playbook`,
      `video`, `rules`; owners and admins), Your computer (`extension`) and You (`messages`, `networks`, `numbers`:
      the networks before the goal since decision 88).
      Owners have 8 steps and members 4; a member sees the business's part as done or waiting on an owner, and their
      messages wait on it. Each network turned on (in the networks step, or later with **Set up {network}** on its
      page in Settings) gets its own: `allow` (not Facebook), `playbook` (only while no playbook runs there),
      `profile`, `choices` and `start` (`NETWORK_STEPS`, `networkSteps`).
    - **Sending:** "They pick, we suggest". What it does on a network is three cards with nothing picked and the usual
      one marked **Most people start here**; Save waits for a pick. Decision 26's off stays until they pick.
    - **The short video is optional:** "ok just want to make sure its not required because some owners may not want
      one". **Your messages** no longer waits on a linked video (decision 69), and the video step has **We don’t use
      one** (`noVideo`). Members never wait on it. Since decision 154 it's done once the video library has a video.

    Every step ticks from what's true (`setupStepStates`, `networkStepStates`): Get ready's items for that network
    (`readinessFor`), the extension signed in (`extension_at`), their own settings saved (`settings_at`), the team's
    rules kept or changed (`rulesKept`, which **Keep these** saves), a playbook in use with its video or `noVideo`,
    the network allowed on the working computer, that network's Sending not off, and a day started there. **Skip for
    now** leaves a step to do. It opens at the first step not done, the main setup's then each network's, passing
    over a step waiting on someone else (`setupOpenAt`, `setupNext`). Groups have no step: decision 60's lists-first
    reads them before a network's first day, and its Start says so. Start names the first thing in the way with **Do
    it now** (`startBlocker`), and a refusal shows in the server's words with its fix (`startFix`). The install has
    five steps with drawn pictures and **Stuck?**; a network's Allow has three. No migration: `reached` is no longer
    written and an old one is still read (`SETUP_REACHED`), and an old `?step=` opens its new step (`readSetupStop`).
    Designed on the canvas "Social Outreach setup" (https://claude.ai/artifact/5hcaEL1hSTAUjKUn8JrSdU). Built.

84. **Check my profile: the whole profile, as a person** (Chris, 22 Oct 2026: "we need to make sure the check my
    profile feature has the ability to update the entire profiles including names, usernames, and images as well as
    links, adding other socials if applicable, bios etc. For example my current instagram account isn't related to
    my business but i don't want to make it my business page because i want to be seen as a person not a brand or
    company so we need to be able to make the changes necessary to do that and also recognize through AI when that
    needs to be done or when a profile isn't matching well or clashes in some way"). Decisions 64 and 80 checked each
    part on its own; now:
    - **How it comes across** (`look`): every network's check also judges the whole profile as a stranger sees it, as
      a person who does this work (`person`, the only one that's right), a personal account with nothing about the
      work, a company or brand more than a person, or too little to tell, and lists what clashes, with the work or
      with the person's other profiles (`unlike`: their name, username, line or link). It stays their own account,
      as a person, never a business page. The AI has the business's name, their other profiles as their last checks
      read them, and their notes (`ProfileContext`). The look advises: Get ready still goes by decision 63's items.
    - **Every part** (`PARTS_ON`, profile-parts.ts): beside the bio, the About and the checklist, the username, the
      name and the links, each as it is and as written, with who does it (`PART_HOW_ON`): the person's computer puts
      it in (`auto`: the bio, the About, LinkedIn's name in its intro's box, and from decision 89 Facebook's username
      and links from extension 0.93.0, and its name and Instagram's username and name from 0.94.0), opens the page
      where it's changed and hands the step over with what to paste (`steps`: LinkedIn's address and links until
      decision 99; names and usernames in Accounts Center on Facebook and Instagram, and Facebook's links, were here
      until decision 89), says
      it's only in the network's app (`app`: Instagram's links), or it's theirs to do (`tip`). **Put these in** is
      their OK for the ones ticked, one `profile_edit` (name, username and links from extension 0.87.0,
      `PROFILE_PARTS_SINCE`).
    - **Pictures:** "leave rule". The extension still never changes a picture (decision 64). The AI judges the photo,
      and the cover is made from its line, drawn in the app at the network's size (`COVER_SIZE_ON`) to download; the
      steps say where to put each in.
    - **Usernames ask first:** "ok". A new one shows what changes (old links stop working, searches miss the old one,
      the network limits changes) before it's picked. Each is held to the network's rules (`USERNAME_RULES_ON`), and
      checked free on the person's computer (`username_check`, a new kind of ask, migration 20261027010600): each
      address opened and read for whether anyone's there (extension `networks/there.ts`), nothing pressed. A taken one
      offers the rest, and their own to type and check. Nothing changes unless they pick one.
    - **Show me more, with a note** (Chris: "is there a way to try more if we don't like the ones suggested and maybe
      give feedback?"): three more of a username, name, bio or cover line (the About again, whole), unlike what was
      written before, following the chips and words they gave (`MORE_CHIPS`, `outreach.profile.more`). The note is kept
      (`notes`) and the next check follows it too; the ones before stay to go back to (`earlier`).
    - **Links** come from what's known, never guessed (`linksToAdd`): a booking link of a playbook running there, the
      business's website, and their own other profiles as their checks read them; one that doesn't read as them yet
      is held back.
    - **Side by side** (`profileMatch`, Settings → General): each network's name, username, line and link, what's
      unlike the rest marked, and **Fix it on** each.
    - **Once a month** (decision 80's promise, not built till now): a check over 30 days old says so beside **Read my
      profile** (`checkDue`). It asked nothing of their computer on its own until decision 99, which reads it on the
      1st.

    Kept with each check, the person's own: the parts compared (`seen`), the names and usernames to use (each free,
    taken or not known), the notes and what came before. A new check keeps the notes, what came before, and what
    their computer found of a username (`carriedOver`). A check from before this shows the checklist as it did. No
    data version: it's all in the setup row's jsonb. Designed on the canvas "Social Outreach profile check"
    (https://claude.ai/artifact/1t3H7FWim3zds5WWBDz9LN). Built; the new editors follow the pages' words, and haven't
    been tried on a real account.

    After Chris read every network on 23 Oct 2026 ("Facebook didn't work"; Instagram "recognized it wasnt a personal
    profile style name ... but it didn't really recognize that the business wasn't really related to the right
    business based on the offer or playbook"; side by side showed "only LinkedIn and Instagram ... even though it
    shows that Alignable worked"):
    - **Facebook's October 2026 profile** (extension 0.90.0, from the page outline his read sent): Edit profile is a
      link now ("Edit"), not a button, so every read since 16 Oct had taken his profile for someone else's. It's read
      by that link; the bio is the line above the details row (there's no Edit bio); the Personal details, Work and
      Education cards stand for the Intro, and the Links card gives the links. With no Edit bio, a new bio was the
      person's to put in, until decision 89 found the About tab's editor.
    - **The work, weighed** (`look.work`): same, other or none, against the main offer and the playbooks that run on
      the network, which the check now has, with the person's own name. A profile about another business, brand or
      line of work is never right, even as a person, and its first clash says what it's about instead. Names and
      usernames come from their own name, never with a blank like "[First name]"; one with a blank isn't kept.
    - **Side by side** shows every network the person has on, Alignable's too (it has no username), and one not read
      yet says so, with a link to read it.
    - **His second reads** (0.90.0, the same day) worked on Facebook too, and found two things of ours: October
      2026's profile describes neither the photo nor the cover, which the check took for none, and links kept
      Facebook's own tracking tag (`?fbclid=…`), which it took for a strange address. A photo Facebook didn't
      describe is there, and right with nothing against it; a cover it didn't describe is to check by hand. Every
      link loses the network's tag (`withoutTracking`).
    - **The names the business goes by** (Chris: "other users will be using it for their business so we need to know
      what the name of the business we should be looking for in either the offer or playbook"; he picked the main
      offer). His checks kept saying his profiles named "Go Biz Help, not HandsFreeOS", though Go Biz Help is his
      company and HandsFreeOS what it sells. The main offer now keeps the names the business goes by (docs/main-offer.md,
      `main_offer.save_names`), and the check takes every one as the business's, under `<business>`. With none saved
      it's the business's name in HandsFreeOS, as before.

85. **One extension, one computer, every network from install** (Chris, 23 Oct 2026: "why when i first install the
    Social Outreach extension i have to allow on LinkedIn, Instagram, and Alignable but not on Facebook? Also everytime
    i install it creates a new "computer" even though it's the same computer and browser", then "build both as well as
    making all the platforms built in"). His Live tab listed Chrome on Mac 1 to 31, one for each time he put the
    extension in. Chrome makes a hand-loaded extension's id from its folder and empties its storage when it's removed,
    so each install made a new install id, and HandsFreeOS a new computer. From extension 0.88.0:
    - **Every network from install.** LinkedIn's, Instagram's and Alignable's sites are the manifest's host
      permissions, as Facebook's are, no longer optional ones asked for with **Allow on <network>**. Each one's script
      is still registered only while it's on in HandsFreeOS (a network that's off runs nothing), and nothing is
      web-accessible. **Allow on <network>** stays for a person who takes a site back under the extension's Site
      access in Chrome; the setup's Allow step ticks itself once the extension says Chrome lets it there, and the
      settings say there's nothing to allow (`SETTINGS_WORDS.builtIn`). This undoes the rule of the networks plan's
      "New sites, asked for when turned on": the extension is loaded by hand, so an update asks nobody, and a store
      build would ask once, at install.
    - **Its own id.** The manifest carries the extension's key, so its id is gdgihcnpgggcaijdhnfnkfcfmhpmailc from any
      folder. The private half isn't kept: nothing is packed with it. Moving to it changes the id once (a new
      install, signed out), which the next part covers.
    - **A fresh install takes its old computer's place** (`replacedComputer`). A new install id is `fresh` until its
      first beat is answered; a beat from a fresh id HandsFreeOS doesn't know takes over the person's most recently
      seen computer whose name is the same plain name, numbered or not ("Chrome on Mac", "Chrome on Mac 30"), keeping
      its row, name, feed and whether it works, rather than making another. One they renamed is never taken: renaming
      is how to keep two computers of the same kind apart. A build before 0.88.0 never says fresh.
    - **Remove the ones you don't use** (`outreach.computer.remove`, risk 1, migration 20261027010700): on the Live
      tab and Settings → Your computer, **Remove** beside each one standing by, and **Remove the N standing by** once
      asked to confirm. Never the one that works (`outreach_computer_working`, which says to open the panel on the
      computer used now first); one still running comes back as new at its next beat. A person deletes only their
      own (a restrictive policy, as for reading them); their feed lines go with them and an ask one took keeps no
      computer. The phone shows the others and doesn't remove them.
86. **Where people live: Lives in first, and their friends as evidence** (Chris, 24 Oct 2026: "it picked up where
    they were from instead of where they live", and "look at mutual friends … if they're connected to a lot of other
    americans … then we should accept them"). Changes decision 61. DrTricia Coacht Herreira lives in Florida City and
    is from Trinidad and Tobago, and was skipped as Trinidad and Tobago: the extension didn't read the 2026 Personal
    details card, nor "Florida City, FL" under her name, and a "From" counted as much as a "Lives in". Frank Sinclair
    lives in Colorado Springs, sent a friend request, and was skipped as the United Kingdom on the AI's guess from his
    name, with 59 mutual friends. Built, with extension 0.92.0 (`HANDSFREEOS_OUTREACH_COUNTRY_CHECK_IMPLEMENTATION_PLAN.md`
    has the decisions):
    - **Reading it right.** A profile's Personal details, Work and Education cards are read on anyone's 2026 profile,
      and a place in the details under the name is where they live. "Lives in" beats "From" wherever each was read;
      "Lived in" counts as From. The AI's word never makes a country seen.
    - **A From or a guess never skips anyone.** They wait for a look first, a full check that counts toward the day's
      40, those asking to be friends first.
    - **Their friends as evidence.** The look reads their mutual friends with the person and their friend count; the
      AI weighs where the mutual friends live, against how the person's own friends are spread. No fixed number.
    - **When we can't tell**, a setting: Let them through, Ask me (to start) or Skip them. It covers only a name to go
      on, the AI not sure, and a profile and friends that disagree where the setting cares. Ask me puts them on the
      Not sure list for a person's Let through or Skip.
    - **Everyone skipped before** (migration 20261027012100, applied once this code is running): a country seen until then could have been a From line, so
      each counts as From and waits for a look where the setting would skip it. Someone whose profile says they live in
      the countries reached is reached without a look; a later check of them can still find their friends elsewhere.

87. **Your messages: change one, or tell the AI what's not quite right** (Chris, 25 Oct 2026: "need to be able to edit
    and give feedback on specific messages when doing the onboarding in the social outreach tool"). Decision 68's
    samples could only be written again whole, or OK'd. Now each one in Your messages, in the setup and in Get ready's
    sheet, has two buttons under it:
    - **Change** puts it in the person's own words (`outreach.messages.edit`). Theirs is marked **Your words**, and stays
      as they wrote it when the rest are written again (`MessageSamples.mine`, `withMineKept`). One with the playbook's
      words to avoid in it is refused, naming the word and where to change it (`outreach_message_avoid`).
    - **Not quite right?** opens chips for its part (`MESSAGE_CHIPS`: Shorter, More casual, Warmer…) and a box for their
      own words; **Write it again** has the AI write that one again, unlike it and the rest, following what they said
      (the worker's `outreach.messages.rewrite`). The note is kept for every message of that part
      (`setup.message_notes`, the latest 6 of each, migration 20261027012300), shown over the part as **You told the
      AI**, each with an × to forget it (`outreach.messages.forget`).
    - **Their real messages follow both** (`ownWordsFor`). A draft on Today is told what they said of its part
      (`<owner_notes>`) and the ones of it they wrote themselves, to keep close to (`<owner_example>`): either first
      message for a first message; the video, the link and the check-in their own; and a follow-up after the first
      message the one of its number. A follow-up after the video or the link follows the notes alone, since the samples'
      follow-ups come after the first message. A first message to someone's Requests on Instagram follows the notes but
      not what they wrote, as it's one short text with no link. The offer's words still win over theirs, the business's
      own openers still go as written (decision 23), and replies follow neither.
    - **Write them again** follows the notes too, and keeps theirs. Samples written for an earlier main offer are
      written again whole before one is written again alone (`outreach_messages_older`). The phone marks which are in
      their own words; changing them is on the computer, like writing them.

    The same day Chris asked "also the team rules only include facebook?": the setup's Team rules showed Facebook's
    daily limits alone, under "On Facebook, a day". Each network the business uses now has its own row, in its own
    words ("15 invitations to connect" on LinkedIn, "20 follows" on Instagram), with the limits everyone's day keeps
    (`networkLimitsNow` with `businessLimitsOn`), as Change them already set them. Built.

88. **Your networks before your goal, and the goal counts them all** (Chris, 26 Oct 2026: "shouldn't we determine
    the platforms we will use so that it doesn't warn about facebook only if it's going to use multiple platforms and
    also it would know it could spread out the number of messages so it wouldn't be an issue"). The setup asked for
    the goal before the networks, and Your numbers held any goal to one Facebook account's 15 first messages a day,
    so 20 calls a month on Facebook and LinkedIn still read "more than one Facebook account can reach".
    - **The networks come first:** You is now `messages`, `networks`, `numbers` (`SETUP_STEPS`). While the goal is
      left, the networks step says it's next ("Next: your goal, then set up Facebook and LinkedIn.") and its button
      is **Save and carry on**; once it's set, **Save and set up Facebook** as before.
    - **One goal, every network's pace added up** (`numbersPace`), as the main offer plan's answer 2 had it ("each
      with its own safe pace, so the targets add up across them as they come"): each network the person works, inside
      what the business allows, brings its own first messages a day (the business's limit there, under the network's
      starting one; never halved, as the goal is for a usual month). `outreach.readiness` gives the sum as `numbers.canSend`,
      each network's share as `numbers.networks`, and the networks the business allows that they don't work yet as
      `numbers.more`. Someone who works none is counted on Facebook, as it's on to start.
    - **The verdict names them** (`numbersVerdict`): one network says it as before ("Facebook’s safe pace is 15
      first messages a day…", or LinkedIn's); several add up, each with its share ("Your safe pace is 30 first
      messages a day: 15 on Facebook and 15 on LinkedIn."). Past the pace, **What helps** starts with turning on a
      network the business allows (`numbersHelpsOn`). With no networks from an API before it, screens say
      Facebook's alone.
    - **Results' targets count the same** (`goalOf`): a day's first messages target is never past every network's
      pace together, matching Results' "By network", where every network's messages count toward the one goal.
      Built.

89. **Your bio, name, username and links, put in for you on Facebook, and your username and name on Instagram**
    (Chris, 26 Oct 2026: "the social outreach add on should be able to change my facebook bio but it's asking me to
    do it", "it should also be able to change my facebook username", "should also be able to add or change links",
    and "should be able to change usernames as well. I changed it here", with a link to Accounts Center's username
    page for his Facebook profile). Changes decision 84's split on Facebook and Instagram. From extension 0.93.0
    **Put these in** has the person's computer put the bio, the username and the links in itself
    (`PART_HOW_ON.facebook`: `bio`, `username` and `links` are `auto`). Asked the same day "1. Your name too? 2.
    Instagram's username, name and bio too? 3. May I read the extension's page-layout reports?", he answered "1a 2a
    3a": yes to all. So from extension 0.94.0 the name goes in by itself too (`PART_HOW_ON.facebook.name`), and so do
    Instagram's username and name (`PART_HOW_ON.instagram`: `username` and `name` are `auto`; its bio already was, and
    its links stay in its phone app, `app`). 0.93.0 shipped the bio, the username and the links alone, so decision 90
    could go out without waiting for the rest. The problem reports' page outlines of his own pages may be read to
    build from, for their structure only (tags, roles, and Facebook's and Instagram's own words), never copied into the
    repo. Pictures stay theirs (decision 64).
    - **The bio:** October 2026's profile has no Edit bio (decision 84, extension 0.90.0), so the extension follows
      Edit profile's link to the About tab's editor. There it finds the bio's own Edit by Facebook's words (Edit bio,
      Add bio, or the Bio row's own Edit: the first button after the title "Bio", with at most one line of words
      between them, so never one past another row's title and words). It writes the bio only in the one box that
      opens once that box is the bio's, by its name or the bio it holds (else it closes it with its Cancel and hands
      the step over), presses that box's Save, and checks the bio shows under its title. A profile that still has
      Edit bio has it pressed, as before.
    - **The links:** the Links card's Edit links opens Contact and basic info. For each link to add that isn't there
      yet, it presses Facebook's add for a website, types the address, presses Save and checks it shows. Links are
      only added: one already there stays, as `linksToAdd` leaves it out (until decision 99, for a link the person
      switched on).
    - **The username:** on Accounts Center's username page for their Facebook profile (the profile's number from Edit
      profile's link; without it, Profiles, then the Facebook one), and only that profile's page, never Instagram's, the
      Username box is cleared and the new one typed. Done is pressed only once Facebook allows it, and after it
      Facebook's Change username or Confirm, once, only in the box on top and only when that box has nowhere to type; a
      box after Done it doesn't know is handed to the person, and from 0.94.0 so is an offer to change the Instagram
      profile's too (ticked on the page, or in a box after Done). Then their profile is read again for its new address.
      It still asks first (decision 84). A password or code box, or Facebook's "Confirm it's you" with ways to pick,
      waits for the person: they answer it there and press Continue, then Carry on in HandsFreeOS. The extension never
      types a password or a code, and reads no warning on Accounts Center while Facebook asks for one, as that isn't
      decision 25's warning; any other warning there stops it before anything else is read. When Facebook says the
      username isn't available or can't change yet, the ask ends saying so, and what to do: pick another under
      Settings → Facebook, or try again in a few days. Nothing is guessed.
    - **The name** (answer 1a, from extension 0.94.0): on Accounts Center's name page for their Facebook profile
      (`/profiles/<number>/name/`, found as the username's is, and only that profile's page, never Instagram's). The
      name goes in as its boxes take it, each found by its label: the first word in First name, the rest in Last name,
      and Middle name left empty (`splitName`), so the name shown is the one picked. It presses Review change once
      Facebook allows it, keeps the order the name is shown in as it is, and presses Done (or Save changes) only once
      Facebook allows it, then its Change name or Confirm on the same terms as the username's. The same waits as the
      username's: a password, a code or "Confirm it's you" waits for the person, never typed. A box after Done it
      doesn't know, or an offer to change the Instagram profile's name too (ticked on the page, or in a box after Done),
      is handed over. When Facebook refuses the name (its name standards, a change too recent, "You can't change your
      name right now", "try again in N days"), the ask ends saying so, and what to do; once the name is saved, or the
      boxes hold it already, Facebook's word on the next change isn't a refusal. Then their profile is read again
      for the new name, in whichever order Facebook shows it; one Facebook is still looking at isn't said to be in. A
      name Facebook wouldn't take is refused before it's asked (`nameProblem`: a first and last name, in letters, with
      spaces, apostrophes, hyphens or dots between; rule `outreach_profile_edit_refused`), and the AI's names for
      Facebook are held to it too: it's told the standards, a Name whose names all fail them isn't called right
      (`nameOff`), and Show me more says so, and what to change, rather than to try again (rule
      `outreach_name_not_taken`). Facebook lets a name change once in 60 days, which the words say. Put these in is the
      person's OK, as for the bio (decision 80); only a username asks first.
    - **Instagram's username and name** (answer 2a, from extension 0.94.0) go in the same way, on Accounts Center's
      username and name pages for their Instagram profile, never Facebook's, in Instagram's own window: Instagram's
      Accounts Center (`https://accountscenter.instagram.com/*`) joined the extension's host permissions in 0.94.0,
      granted with nothing asked when the build is reloaded. It isn't counted in whether Chrome lets the extension on
      Instagram, so someone who keeps the extension to some sites still has Instagram on; while Chrome keeps it off that
      Accounts Center, the username and name are handed over, saying to allow it under the extension's Site access. Its
      profile is only the Profiles row that says Instagram and shows the account signed in on instagram.com, never
      another Instagram row, and a username is typed only while the Username box holds that account's username or the
      new one. Its name is one Name box. Done is pressed only once Instagram allows it, with the same waits (Instagram's
      "Verify your account" among them) and the same box after Done, and Instagram's own refusals (a username taken or
      not allowed, a name changed twice in 14 days) end the ask saying so and what to do, never read as an Instagram
      warning; one that says "Try again later" leaves the name for another day. Instagram's own "Try Again Later" box,
      saying nothing of a username or a name, is its warning there as on its own pages (decision 25), and stops it for
      the day. Then their Instagram profile is read again: the new username in its address, the new name on it; stopped
      before that, nothing is said to be in. When the extension can't tell which row under Profiles is theirs, the step
      is handed over, saying which account to press there and what to put in. Its bio goes in on its Edit profile form,
      as since 0.62.0, and from 0.94.0 is said to be in only once the form shows it after Submit; its links stay in its
      phone app.
    - **Only what shows is said to be in.** The profile is read again at the end, and a part that went in but doesn't
      show there yet (the bio, a link, the new name, the new username in its address) is left out of "… is in." The
      end names it, with where to check it.
    - **Found by the network's words, never guessed.** A step it can't find is handed to the person, saying where to
      press on the page it's on (Carry on), and its problem report carries that page's outline. Each stops on the
      network's warning (decision 25), and acts only for an ask the person made in HandsFreeOS: Put these in is their
      OK, as their profile is public (decision 80). It presses only what the extension's README lists under
      "Pressing on your own profile only for Put these in" and the Accounts Center rule: the bio's Edit and its box's
      Save, Add a website and its box's Save, Done by Username with the network's Change username or Confirm after
      it, and Review change and Done (or Save changes) by the name, with Change name or Confirm after it; never a box
      that offers to change the other network's profile too. It never presses Add a social link, and never removes
      or changes a link that's there (from decision 99, only one the person switched on).
    - **Check Facebook tries them** up to their last press, never pressing it (decision 77): the bio by its new path,
      the add for a link and its box, and the Username box and Done, a word typed in each and theirs put back. Each
      page's outline is sent, so the owner's first Check tunes them from his own pages.
    - **An older extension hands them over as before.** Each build carries its own copy of core, so one before 0.93.0
      opens Accounts Center or the profile and hands Facebook's username and links over, and one before 0.94.0
      Facebook's name and Instagram's username and name. The screens say so for its computer (`PART_AUTO_SINCE_ON`,
      `partHowFor`): each of those reads **You put it in** until it's updated. No new refusal for an older build:
      `PROFILE_PARTS_SINCE` stays 0.87.0. On the Live tab Facebook's `profile_edit` is now **Update your profile**, as
      on LinkedIn and Instagram, since it's more than the bio.

    Built from the outline of his own profile (made up in the extension's `test/fixtures/own-profile-2026-10.html`).
    The About tab's editor, Contact and basic info, and Accounts Center's username and name pages on Facebook and
    Instagram follow Meta's usual words, not yet tried on his account.

90. **Start my day doesn't wait on your profile, and says what it does wait on** (Chris, 26 Oct 2026, with a picture
    of the setup's Start your day on Facebook, its Start greyed out under "2 things left to change on your Facebook
    profile": "should still be able to start the day even if all the profile things on the platforms are not done"
    and "and if there is something else preventing the day from starting it should tell the user what it is").
    Changes decision 63 for the profile only.
    - **The profile is advice, on every network** (`ADVICE_ITEMS`, `blocksStart`, `holdingCount`, `adviceLeft` in
      `readiness.ts`). It's still a Get ready item and a step of each network's setup, shown with what's left and
      **Do it now**, but it never holds Start my day, Today's list, a helpful post or the runner. The main offer, the
      playbook, your messages and your goal still do. Get ready counts only those, and says under the profile "You
      can start now and finish it later." once nothing else holds the day (`profileLater`), or that the day doesn't
      wait on it while something else does (`profileNoHold`).
    - **The setup's Start works with the profile left** (`startBlocker` skips it, `startAdvice` says what's left of
      it beside an enabled Start). A Facebook warning today greys Start with its own words.
    - **What holds a day is said beside every Start:** the setup's, each row of Today's strip and Details on the web,
      and the phone's strip and Details (`notReadyWords`: the first thing left, by name, and where it's done). A
      refused Start keeps its words beside the button with **Do it now** where there's a screen that fixes it
      (`startFix`, from the refusal's rule and details), on the web and the phone, rather than a toast that goes.
      `outreach_not_ready`, `outreach_network_off` and `outreach_sending_off` carry details (`item`, `platform`,
      `allowed`), and an owner or admin is sent to Social Outreach → Settings → General where a member is told to ask
      one. There's still no refusal for no computer, outside working hours or limits reached: the day starts and
      waits, and Today's and Live's lines already say why.
    - **The extension's panel** follows from extension 0.94.0: its Get ready counts only what holds the day, with the
      profile as advice (`holdingCount`, `adviceLeft`), and once nothing does, Start my day shows with what's left of
      the profile beside it. 0.93.0's panel still counted the profile in Get ready's number, and showed nothing of it
      beside Start my day.

91. **Tap a name for everything about them, and mark people as clients** (Chris, 26 Oct 2026: "i should be able to
    click their names and select dont contact, don't pitch, etc" and "also should be able to mark people as clients",
    after his earlier "it should provide a link to their profile so i can just click it and request"). Builds on the
    person menu (decision 44) and the links to someone's page on their own network.
    - **Every name opens the person menu**, on Today, Waiting for you, the Pipeline, the Friends and Chats tabs and the
      phone's screens alike (`personMenuItems` in `person-menu.ts`): **Open on Facebook** (their page on their
      network, `openPageWords`) first, **Open in Messenger** second when their chat is known, then the Pipeline's
      moves on its board, **Add to Contacts** or **In Contacts**, **Mark as client**, **Demo booked**, **Don't pitch**
      and **Never contact**, each as where they stand says (`outreach.profile.marks`, asked as it opens). The Open
      items work with no signal; the rest need it. A card's own Open button stays. A partner gets no Client or Demo
      booked, and a row with its own Don't pitch and Never contact switches (the Friends tab) keeps them there.
    - **A client is core's rule, worked out and never kept** (owner question 1, built with its default: yes). Core's
      `personIsClient` (`crm/clients.ts`) counts a customer tagged **Client**, in any capitals, beside a won lead, a
      job underway or done, a visit they came to, a plan and a paid bill, so Contacts' Leads and Clients, its Client
      badge and Search's agree; `CONTACTS_CLIENT_CAUSES` takes the tag out again in one place. Social Outreach counts
      anyone Contacts counts (`OUTREACH_CLIENT_CAUSES`; `['tagged']` goes by the tag alone), on every profile of that
      customer on any network, and any profile kept under the same name on the same network, as Don't pitch's twins
      are (decision 51).
    - **Mark as client** (`outreach.client.set`; Social Outreach and Add and edit customers) adds them to Contacts
      when they aren't there (same-named customers offered first, as Add to Contacts does), puts the Client tag on
      their customer through core's `record.set_tags` (the business's own tag of that name, or one made once), and
      skips anyone's outreach to them waiting for an OK, or OK'd and not sent: first messages, Reconnect, pitches,
      videos, follow-ups and check-ins (`CLIENT_SKIPPED_KINDS`). Replies and a partner's messages stay. It puts nobody
      on Don't pitch or Never contact, and changes no demo, mark, chat, friend or partner. Without Add and edit
      customers it's refused (`outreach_client_needs_contacts`), saying to ask an owner.
    - **A client gets replies, never outreach.** Today leaves them out of every outreach step (`inPlay`); a reply
      they're owed still shows, and their fitting friend request is still confirmed (`openToMe`:
      saying yes is no pitch, as for a partner in decision 81). The worker drafts their replies as replies, with no
      demo or video link, and their yes never turns into a pitch. `outreach.send.queue` refuses outreach to them
      (`outreach_client`), saying why they're one and what to change.
    - **The Pipeline's Client stage** comes ahead of Booked and Not a fit, with why ("A client in Contacts: they paid
      a bill", or "Same name as a client in Contacts"), no next step and no moves. It's left out of All in play and
      its count (`counts.client` beside it), with a Client chip on both apps and a "Clients N" link beside Not a fit's
      on the web's board.
    - **Not a client after all** takes only the Client tag off; what was skipped stays skipped. When Contacts still
      counts them a client for another reason (`because`), the menu says that reason instead of offering the switch,
      and where to change it.
    - **Don't pitch skips outreach waiting too** (owner question 2: yes). Putting someone on Don't pitch now skips
      anyone's outreach to them waiting for an OK, as Mark as client does, never a reply. Never contact still skips
      every message. Taking someone off either list stays with whoever put them on, or an owner or admin
      (`mayTakeOff`); the menu says who put them on to everyone else.
    - **An accepted request clears the need to send it.** When the person's friends (or connections) list shows
      someone, their own handed-over friend request to them is done (`outreach.friends.save`, which tells
      `outreach.need.cleared`), however it was sent; a need noted after that look stays.
    - **What each item does shows on hover** (Chris, 30 Oct 2026: "what does make them yours do? lets add an explainer
      when we hover for like 2 seconds or whatever the industry standard is"). Every item that can be pressed says what
      it does in a sentence or two (`PersonMenuItem.hint`, from `OUTREACH_WORDS.person.hints`, the Pipeline's moves by
      `StageMark`, and `OWNER_WORDS.giveHint` for Give them to and Make them yours); a line never has one, since it
      says it already. The web shows it beside the item once the pointer rests 0.7 seconds (`HINT_DELAY_MS`), the
      common tooltip wait: 2 seconds reads as broken, and under half a second flashes while the pointer passes. The
      next item's shows straight away while the pointer moves along, the keyboard landing on an item shows it too, and
      a screen reader reads it with the item (`components/ui/tooltip.tsx`, Radix Tooltip); a touch never shows it. The
      phone shows it under a button that's held (press and hold, Android's way for a tooltip), says "Press and hold a
      button to see what it does." under the items, and gives it to VoiceOver and TalkBack as the button's hint.
      Holding it again, pressing any item or closing hides it.

    No migration: the tag is core's, and the rest is worked out each time.

92. **Finding people by topic on Instagram, LinkedIn and Alignable** (Chris, 27 Oct 2026: "instagram should also use
    tags… linkedin could probably do a similar thing", "Alignable definitely has a search feature and also it should
    use the groups as a resource especially if we are looking for business owners in a certain niche or location",
    then his answers "1a 2a 3a 4a 5a 6a 7a 8a 9: check town and if online business check anywhere 10a 11b").
    Extension 0.95.0, data version 8, migration `20261027014100`. Changes decisions 46 and 78, and LinkedIn's "The
    post's writer is someone to connect with".
    - **The AI writes each customer playbook's words, once** (1a): **Hashtags on Instagram**, **Words to search
      LinkedIn’s posts with** and **Kinds of business to search for on Alignable**, from its niche, ideal client and
      their problem, plus whether the business **works with clients online**. They show in the playbook to change; the
      AI never writes over the person's own, and `wordsWritten` (server-only) remembers what it wrote, so a list the
      person empties stays empty and that network looks at nothing for it. Until the AI has written, Instagram and
      LinkedIn use the old made-up words and Alignable doesn't search. Partner playbooks get none, and partner searches
      (decision 81) keep their words. Found while building: it writes only for the networks somebody in the business
      works (their own choice, or the business's starting one, inside the networks it allows), so a Facebook-only
      business spends no AI on them, and turning a network on asks for its words then. From decision 141 Facebook has
      its own list too (**Words to search Facebook’s posts with**), so a Facebook-only business gets that one written. From decision 123 the morning's
      first list saved asks too, as days start on their own with nothing pressed.
    - **Where it looks:** Instagram 5 hashtags a day in turn, about 10 posts each (2a; places stay 4); LinkedIn 5
      phrases a day in turn; Alignable 3 kinds of business a day in the person's own town and those within 25 miles
      (decision 115), or anywhere when that playbook works online (9), and the person's own groups, then groups it finds by niche and area (10a).
    - **Who it finds** (`finds`, each person's own): writers of posts the AI calls good, who liked or reacted to them
      and who commented (3a, read only from good posts), Alignable search results and group members. From decision
      123 also the writer of a post that isn't good when the writer fits a playbook, found by the search. Never the person,
      a friend or connection, a customer or client, Don't pitch or Never contact, or a place outside the business's
      countries. What a commenter said goes once the AI reads it, or after 14 days.
    - **Each one is checked by the AI from their own page before anything else** (4a): a check marked `via = 'found'`,
      30 a day on Instagram and Alignable, and on LinkedIn up to 30 inside its settled 40 profile reads, halved on
      training wheels or for a week after a warning (our reading of 7a). Only a good check puts them on Today on these
      three networks; Facebook keeps its word match. Reconnect, the Friends tab and Check everyone again go by who the
      person knows now, never by `via`.
    - **The warm-up is a like on every network, and a poster's is the post it found** (5a, 8a). On LinkedIn a comment
      no longer stands in for it. Anyone the old pick already warmed up still gets their request, as long as it was
      before the person switched (`foundByTopicSince`: the first beat of a computer of theirs working on 0.95.0, kept
      as `computers.found_by_topic_at`, or their first find on that network if sooner). A like or comment since never
      counts, found or not.
    - **Comments on Instagram and Alignable** (6a, 10a) are drafted by the AI and go through `sends` (kind `comment`)
      into Waiting for you, with OK, change, skip and Approve all on the web and the phone. They wait for an OK while
      that network's training wheels are on, and under their own hold for the first 7 days of comments on that network
      and until the person has OK'd 25 there (the owner's card, 27 Oct 2026: "Comments only"; no limit halves for it),
      then go on their own. As built, the hold is the same under every Sending but Off, not only (a): one small
      function (`commentHoldOn`), worked out from the person's sends, so another choice changes it alone; Sending's
      words and Waiting for you say how long it lasts. Answers to posts asking for exactly what the business offers
      still wait for an OK every time (decision 79) and stay out of Approve all; every other comment follows 6a. A
      skipped comment's post is skipped, and a writer has one comment open at a time. LinkedIn's stayed on their own
      until decision 102, which holds them the same way from 0.99.0.
    - **Alignable joins up to 3 good groups a day** (10a), with Facebook's group pipeline made network-aware: its
      switch starts on, joins only while the people found in groups run low, leaders are read first and never reached.
      The person's own groups are read first, before any search or join. Alignable asks no questions before a join, so
      a join never waits on the AI's answers. A group's members are reached once its leaders were read, or a week after
      the person joined it, so a reader drawn from guessed markup never holds them back for good.
    - **Only a 0.95.0 build gets the new Today** (the found people and comment sends); an older one keeps the old
      search pick, so nothing is sent the wrong way.
    - **What it costs in AI, roughly** (from the business's own balance, at the rate card's Sonnet 5 lines: $3 a
      million tokens in and $15 out, the model's thinking counted as out). A found check is about 1.5¢, a post check
      about 1¢, a comment draft or a group check about 2¢, and a playbook's words about 5¢, once. A person working all
      three networks to their limits (up to 90 found checks, about 50 more Instagram post checks, 4 group checks and up
      to 30 comment drafts) spends about $2.50 a day, over half of it on the found checks. That's rough: pages, posts
      and the model's thinking vary. A business's daily AI limit, $10 to start, covers about 4 such people; at the
      limit the rest waits 6 hours.

    Built in one pull request, in this order: the migration, the playbook's data version 8, the words writer, the kit
    and Alignable's groups by network, finds and found checks, Today, comments through `sends`, then the extension
    (0.95.0) and the screens. Instagram's Likes box, LinkedIn's newer reactions box, every Alignable group page, the
    person's groups and Alignable's search for groups were read from guessed markup till Chris's Check Instagram,
    Check LinkedIn and Check Alignable of 28 Oct 2026, which found them working but for one: LinkedIn's box of who
    reacted opened and drew nobody, as another window had gone over the Check's and LinkedIn draws its rows only on
    screen. From 0.95.1 a Check's window comes back in front for its next page or step when another goes over it, and
    LinkedIn's Who reacted reads each post with its window in front; a box that drew nobody is closed again, and noted
    with whether its window was behind another.

93. **Two people with the same name are two chats** (Chris, 28 Oct 2026, "build it first", on the list of what was
    left). A chat read in the person's browser joins the chat kept with its number. Failing that, it joins one kept
    under the same name only when that is the same person:
    - their profiles agree, when both are known;
    - with no profile to go by, a kept chat under another number is someone else's, unless the messages just read
      are ones it kept (Facebook gives a chat a new number when it's encrypted);
    - a chat with no number yet, from the file, is theirs by name.

    Anyone else with that name gets a chat of their own: the key of its row is the name, then `#t:`, then the chat's
    number (`SAME_NAME` in `ops/chats.ts`). A file that comes in later never takes away the profile that a chat's own
    link named. A name alone can't tell two people apart, so only a chat with no link gets its profile from the
    file's names.

    Facebook's file still joins two same-named people's chats from inside the file into one, because it carries
    names only. Chats that were joined before this change stay joined. Each person's next read goes to their own
    chat when their profile shows on it.

94. **Old extension builds are refused** (Chris, 28 Oct 2026, "A. yes"). After the wrong-chat fix (0.94.1), the API
    takes no extension build older than it: an older one gets an ask to update (426), and the extension says to update
    it. `OLDEST_EXTENSION` in `packages/core/src/mobile.ts` sets that, in the code, so the owner sets nothing. The
    API's `MIN_EXTENSION_VERSION` can only raise it.

95. **Every network starts on its own at the working hours' start** (Chris, 28 Oct 2026: "we shouldn't have to start
    the day for each platform manually, they should just start at the time selected in our settings. so for me
    10am"; then, of the choices put to them, spread out as Facebook is, and Today saying when each starts). From
    extension 0.96.0 LinkedIn, Instagram and Alignable go as Facebook does (decision 28):
    - **On their own in the working hours,** the person's, the same on every network, on the business's clock: each
      starts at a random time in the hours' first minutes and spreads its steps over them (`networkDay` and
      `gapAfter` in `apps/extension/src/auto/plan.ts`).
    - **Start my day still starts one early,** straight away at a person's pace, hours or not. In the hours, a
      network going on its own has Stop for today in its place, as one started does, on the web, the phone and the
      extension's panel (0.96.1), and Start all and Stop all count it as going (`dayGoing` in `live.ts`; the owner, 28 Oct 2026: "why are they still
      saying Start My day?").
    - **Stop for today holds it for the rest of the business's day,** till the working hours of a later one. A press
      from another day changes nothing.
    - **Before the hours, Today says when.** Beside Start my day, on the web and the phone, a network whose day
      nobody pressed says "Starts on its own at 10:00 AM." ("tomorrow at", or the day, after the hours), and "Going
      on its own until 6:00 PM." in them (`todayWords` and `ownDayWords` in `live.ts`; `outreach.live` gives the
      `hours`). The extension's line for it says the same, and that Start my day starts it now
      (`networkWaitWords`).

96. **Half the daily limits on a network new to the person** (Chris, 28 Oct 2026, "all of your picks": 24a). Each
    network gets used to someone slowly:
    - **Half for their first 2 weeks there,** from their first step there taken or noted (`network_starts`, written
      with the step by `outreach.touch.save`; an earlier one noted later moves it back). Before any step, half.
      People already going when it came in started at their first step then, so nobody started over.
    - **2 weeks more for an account under a year old,** a switch on each network's page in Settings, "My Facebook
      account is under a year old", as the extension can't see an account's age (`young` in each network's choices).
    - **Halved the same way as training wheels** (`automationOf`'s `slower`): every limit Today, Start my day, tidying,
      checks and Live use, on that network alone. Today and the network's settings page say so and until when, in the
      network's name (`freshWords`); `outreach.today` and `outreach.automation` give the `fresh` state.
97. **No new friend requests while too many wait, or near the cap** (Chris, 28 Oct 2026, "all of your picks": 25).
    On a network whose requests wait for an answer (not Instagram's follows):
    - **None while 200 or more of the person's wait** (`REQUESTS_WAITING_MOST`), as networks watch accounts with
      many. They start again under 200. Tidy up's old requests bring the count down.
    - **None once their friends there come within 100 of its cap** (`FRIENDS_CAP_ROOM`): 4,900 on Facebook.
    - **Today says why and what to do** (`requestsHeldWords`, `requestsHeld` on `outreach.today`), on the web and the
      phone, and leaves the requests and the likes before them off the list, as after a warning. From decision 121 it
      offers Cancel all beneath, since requests read off a network's sent list count from when they were first seen
      and so take the whole wait to reach Old friend requests.
98. **Tidying up on its own** (Chris, 28 Oct 2026, "all of your picks": 1a and 12; decision 29's setting). Each
    network's once-a-day jobs tidy up as the person picks under that network in Settings, **Tidy up on its own**
    (`tidy` in its choices; Facebook's in `networks.facebook`): **Off** (only the ones they tick), the old requests
    (to start), or on Facebook the old requests and friends to unfriend.
    - **Old requests** nobody answered in the business's wait (2 weeks to start since decision 161, on General): Facebook cancels them,
      LinkedIn and Alignable withdraw them, Instagram unfollows who didn't follow back (never anyone who wrote back, or
      a customer). Up to 20 a day (`OWN_TIDY_LIMITS`), the oldest first.
    - **Friends to unfriend, on Facebook,** only those the AI found aren't a fit and the person never chatted with
      (no chat in the file, no reply, no message noted), up to 10 a day.
    - **Inside the day's limits:** each within what's left of the network's tidy limit after the ones ticked,
      halved while a limit is (a warning, training wheels, a new network), and none on a day the network warned them.
      HandsFreeOS picks who (`own` on `outreach.friends.tidy`); the extension does it with the same job as the ticks,
      right after the day's requests (on Instagram after who followed back), and hands nobody to the person: a step
      it can't do, it passes over.
    - **Alignable's withdraw is new** (pick 12): ticked too, as **Withdraw old connection requests** on the Friends
      tab (the `cancel` ask, from 0.97.0), on each business's own page, among its own buttons. No Check has shown
      Alignable's markup for a request that waits, so a page it can't work is noted with its outline (decision 74)
      for the next Check; not yet tried on the owner's account.

99. **Every part of your profile put in for you, and read on its own on the 1st** (Chris, 28 Oct 2026, "all of your
    picks": 15a, 16a and 17a, after "nothing should be handed for the user to do, the extension should be able to do
    it all"). From extension 0.98.0 (`EVERY_PART_SINCE`) the person's computer puts in what was still theirs, or opened
    for them (`PART_HOW_ON`):
    - **The work:** where the work isn't right, the AI writes their position at the business (`workDraft`: a title
      like Owner, the first name the business goes by, never another's, and a line on what they do for whom). On
      Facebook it's a workplace under About, Work and education (Add a workplace, with "I currently work here"
      ticked). On LinkedIn it's a current position under Experience, on LinkedIn's own form, with the month they
      started, which LinkedIn asks for and the person types (**When did you start?**, `parseSince`); LinkedIn's
      "notify your network" is left off.
    - **What's featured** (answer 15a): the AI picks their best post from those read, by its number (`featurePost`,
      never one made up). Facebook features no posts, so it's pinned (the post's ⋯ menu, Pin post; one pinned already
      is left as it is). On LinkedIn it's featured on top of the profile, and while Featured isn't right the booking
      link of a playbook running there is added under Featured too (Add a link).
    - **LinkedIn's address and links** go in by themselves: the custom address on its public profile settings, and
      each website in Contact info (Add website).
    - **Alignable's Elevator Pitch, ideal customer and partner, and services:** the AI writes three pitches to pick
      from, at most 150 characters each, a few words each for My Ideal Customer and the ideal partner (`idealDraft`),
      and up to three services not listed yet (`services`). Each goes in on their own Alignable profile, and a code
      Alignable emails is typed in HandsFreeOS, as for About Us (decision 82).
    - **Facebook's links to take off or change** (answer 16a): the AI lists a link there that's about another
      business, an old job or nothing to do with their work (`linkChanges`), to take off, or to change to one that's
      known to be theirs (a playbook's booking link, the business's website, given it as `<links_to_use>`). Never one of
      those, and only a link that's there. Each shows with why under **Links there to change**, switched off: nothing
      is taken off unless the person switches it on and presses Put these in. A change is the old one taken off, then
      the new one added. This lifts decision 89's "never removes or changes a link that's there" for those alone.
    - **Read on its own on the 1st** (answer 17a): a once-a-day job, last on every network (`profile`), reads the
      person's profile once the latest read is from before this month's 1st by the computer's clock, or there's none
      (`profileReadDue`); a computer off on the 1st reads it the first day it works that month. The AI checks it as Read
      my profile does, the check marked `own`. Nothing is put in and nothing handed over: what it suggests waits in Get
      ready ("Read on its own Nov 1. Nothing changed on your profile…"), and Today says how many changes wait
      (`profileOwn`, `ownSuggestions`), with **Look at them**. A read the person asks for, or Put these in, clears it.
    - **Put these in is the person's OK,** as before (decision 80). One `profile_edit` carries every part (`work`,
      `featured`, `ideal`, `services`, `linkChanges`), each refused before it's asked where the network hasn't it, or
      LinkedIn's start month is missing (rule `outreach_profile_edit_refused`). It's asked only of a 0.98.0 build or
      later; an older one is asked to update (`hasEveryPart`, rule `outreach_extension_too_old`), and its screens show
      the new parts as **Yours to do** and LinkedIn's address and links as **You put it in** (`PART_AUTO_SINCE_ON`,
      `partHowFor`). On the Live tab Alignable's `profile_edit` is **Update your profile** now.
    - **Found by the network's words, never guessed.** Each form is filled field by field by its label (the
      extension's `networks/fill.ts`); a field it can't find leaves the part unwritten and hands it over (decision 74)
      with where to press and what to put in (`EVERY_PART_STEPS`) and its page's outline. Only what shows after is
      said to be in, and the end names what doesn't show yet. The read on its own hands nothing over.

    Built from Facebook's, LinkedIn's and Alignable's usual words, not yet tried on the owner's account: the first
    Check after it tunes them from his pages.

100.  **Later, from anyone's person menu** (Chris, 28 Oct 2026, "all of your picks": 30a). **Later** takes someone off
      the person's Today for 2 weeks (`LATER_DAYS`); then they're back on it by themselves. **Take off Later** puts them
      back now. The menu says until when ("On Later until Nov 11"), and the Assistant can do it (`outreach_later`).
      - **Each person's own.** It's kept on their stage (`stages.later_until`, migration 20261027015500); a teammate's
        Today and their messages to that someone are left as they are.
      - **What it hides:** Today's steps for them (`inPlay`, with `notLater`), the found and group picks, and a
        partner's details, follow-ups, asks and warm-ups (`listOf` in `ops/partners.ts`).
      - **What still shows:** a reply they're owed, a partner's reply, and their friend request to confirm, as a
        client's do (decision 91).
      - **What it skips:** the person's own messages to them that wait for an OK, all but replies
        (`LATER_SKIPPED_KINDS`). Nothing skipped comes back with Take off Later.
      - One command, `outreach.later.set` (risk 0), on the web's and the phone's person menu; `outreach.profile.marks`
        gives `laterUntil`.
101.  **A push when someone accepts** (Chris, 28 Oct 2026, "all of your picks": 31a). The phone gets a push when someone
      accepts the person's friend request, accepts their invitation on LinkedIn or Alignable, or follows them back on
      Instagram.
      - **Off to start,** with a switch under the phone's alerts in Social Outreach's settings, on the web and the phone
        (**When someone accepts**, `automation.accepted_push`).
      - **Worked out from the friends list the extension saves** (`outreach.friends.save`, list `friends`): someone on
        it whose request from the person was last seen waiting accepted it (`requestsAccepted`). Each save that finds
        any says so once (`outreach.friend.accepted`), and the worker sends one push for them all (`acceptedPushWords`:
        "Dana Reyes accepted your friend request", or on LinkedIn "3 people accepted your invitations to connect"),
        opening Today.
102.  **LinkedIn's comments wait for an OK at first** (Chris, 28 Oct 2026, "all of your picks": 32). From extension
      0.99.0 (`LINKEDIN_COMMENTS_WAIT_SINCE`) a comment on a good post on LinkedIn goes as Instagram's and Alignable's
      do (decision 92): the AI drafts it from the post (a helpful answer, with no pitch and no link), it waits in
      Waiting for you under the comment hold (the first 7 days and 25 OK'd) and the training wheels, and then goes on
      its own (`commentsWait: 'hold'`; the runner's `./comments.ts`).
      - **Never a step of its own any more:** LinkedIn's runner likes and sends invitations on its own (`runs.auto`),
        and drafts and sends comments as messages.
      - **An older build gets no comments on LinkedIn:** Today leaves them off its list (`commentSendsOn`), and
        `outreach.send.queue` refuses one (rule `outreach_comment_network`), as an older runner would send an OK'd
        comment as a message.
103.  **How someone came along, on their page and their group's** (Chris, 28 Oct 2026, "all of your picks": 20 and
      21). A customer's **Social** panel (the web's `person.panels`, the phone's `PersonPanel` in
      `apps/mobile/src/addons/registry.ts`) has, for each profile saved for them, where they stand and why, the AI's
      next step, the groups they were found in, the chat's summary and every step either way, the latest first
      (`outreach.person`'s `journey`, `./journey.ts`). Each group has its own page (`?view=groups&group=`, on the web
      and the phone): who was found there, its admins and moderators marked, and how each turned out, the furthest
      first, then who's still to reach (`outreach.group.people`).
      - **Each person's own, as the pipeline:** where someone stands and the chat are the person's; the steps are too,
        but an owner's or admin's are everyone's, a teammate's named, as Results' are (`seesEveryone`).
      - **The 50 latest steps** (`JOURNEY_STEPS_MOST`), with how many older ones are left out.
104.  **The rest of the settings on the phone** (Chris, 28 Oct 2026, "all of your picks": 22; and before that, "all the
      settings and prompts should be available on the phone app as well"). What the phone used to send to the web or
      the computer now works there the way the web's does, all of it needing signal:
      - **Countries:** General → For your team has Anywhere, Only these countries or Not these countries, with a
        picker and When we can't tell; Only these countries with none picked waits to save and says why. **Not sure
        where they live** and **Skipped for country** open from there on their own screen (`?view=countries&show=`),
        with Let through, Skip, Undo and Unskip (`outreach.country.decide`, `.unskip`, `outreach.countries.skipped`).
        The web keeps them on its Friends tab, which stays on the web.
      - **The AI's help on a playbook's parts:** Improve, Suggest more, Write it for me and Suggest questions, in the
        part's sheet, saved with the sheet's Save.
      - **The video's script and the sample messages:** Write the script, Write it again and Improve on each part;
        under Get ready, Write samples, Change, Not quite right?, Forget on a kept note, and They read right
        (`outreach.messages.edit`, `.forget`). The AI's writing is the worker's add-on actions, as on the web.
      - **Your computers,** on the Live screen: rename one, or remove one that isn't working, or all those standing by
        (`outreach.computer.rename`, `.remove`).
      - **Still on the web:** niche, problem and proof have no part on the phone, so no AI help there; sample
        messages and own openers are changed one a line, as before.
105.  **A lead in your pipeline for whoever wants a demo** (Chris, 28 Oct 2026, "all of your picks": 2a). Once someone
      the person reached wants a demo or has answered the playbook's questions, they go in Contacts and a lead goes in
      the main pipeline's first stage (core's `lead.create`, as the system), titled "Dana Reyes (Facebook)", its
      source the network and the group they were found in ("Facebook · Round Rock Contractors"), assigned to whoever
      reached them, with a line on the lead's timeline. A customer's Social panel, on the web and the phone, says where
      the lead is now and opens it.
      - **What counts,** as Today's Pitch reads it: the AI's read of their chat says they're ready for the offer, they
        said yes to the step before the link (the video, or the first message when the playbooks have no video; a yes
        to the opener alone doesn't count while there's a video), the person marked them ready, or a demo was booked
        or marked. Each asks for the lead (`outreach.lead.wanted`); the worker has `outreach.lead.open` look again
        (`apps/worker/src/addons/outreach/leads.ts`).
      - **Once a profile** (`profiles.lead_id`, `lead_at`): a lead won, lost or deleted is never opened again. A customer
        with an open lead keeps it, with the line on it; one booked through the demo link is the booking's customer.
      - **None** for Never contact, Don't pitch, a partner or a client, for a deleted customer, for someone whoever
        reached them no longer works here, or when the business has no pipeline with an open stage.
106.  **After a demo** (Chris, 28 Oct 2026, "all of your picks": 3a, and F3's recommended "Wait for you"). "Also a
      short reminder in the social chat the day before. After a no-show, the AI drafts 'want to pick another time?' in
      the chat, and it waits for your OK. After the demo, the lead moves on and you mark it won or lost."
      - **Remind them of the demo** (`demo_reminder`): a Today message the day before a demo booked through the
        person's link, on the business's calendar, unless the person wrote to them since the day before. The AI writes
        one or two lines with the day and time, no pitch and no link. It goes on its own with Sending (c) once training
        wheels are off, as any message does.
      - **Offer another time** (`rebook`): after a no-show in the last 14 days (the booking or its attendee marked no
        show), a kind message asking whether they'd like another time, with the link to book again. It always waits
        for the person's OK, one at a time, as a partner's does (`goesAsItIs`, `REBOOK_NEEDS_YOU`). Gone once they book
        again or write, the person writes to them, or it's skipped.
      - Both count against the follow-ups and come first in them; someone owed a reply gets the reply instead. Neither
        moves their conversation on (`noteSent`). Older builds of the extension draft and send them unchanged: what's
        different is all in HandsFreeOS.
      - **Won or lost**: a lead Social Outreach opens is marked won or lost by hand (core's `lead.wait_for_outcome`,
        `app.leads.won_by_hand`, 20261027015700), so Automations' "Move deals along for you" never takes the done
        visit for a win. Once they come to the demo, the worker moves the lead on past the stage for a visit booked
        (`outreach.demo.held`, on `appointment.completed`), and the customer's Social card, on the web and the phone,
        asks Won or Lost (`outreach.demo.outcome`). Lost asks why, and marks them not a fit with it; a demo marked by
        hand asks the same.
107.  **Whose each group and person is** (Chris, 28 Oct 2026, "all of your picks": 4a). "Each group belongs to the
      teammate who works it first, and each person to whoever reached them first. Owners can move either."
      - **A group** is the teammate's who first took a step from it, asked to join it (any ask but one that couldn't go)
        or put a helpful post up there (`groups.owner_user_id`, `owned_at`, 20261027015800). **A person** is the
        teammate's who first took a step to them (any noted, the extension's own included) or booked their demo through
        their link, or marked it booked (`profiles.owner_user_id`). The first wins (`claimGroup`, `claimProfile`).
        Filled once from what was kept: the earliest step, join or helpful post, and the earliest step or demo.
      - **Another teammate's Today leaves them out** (`notOthers`, in `inPlay`): nobody from a group someone else
        works is friended, warmed up or offered from it, nor are its posts commented on; no helpful post is picked
        there and no join asked, unless the person names the group; nobody someone else reached is friended, warmed
        up, messaged, pitched or followed up, nor asked to partner. Still theirs to do: a reply they're owed, a friend
        request to confirm, a follow back, an answer to a comment on their own post, and a booked demo's reminder and
        another time (`inPlayAnyOwner`).
      - **`outreach.send.queue` refuses outreach** to someone else's person (`outreach_someone_elses`, `heldForOthers`):
        everything but a reply, a partner's reply and the demo's two messages.
      - **An owner or admin moves either** (`outreach.owner.move`, risk 1, `outreach.manage`): **Move to** on a group's
        page, and **Give them to {teammate}** or **Make them yours** on the person menu, on the web and the phone. The
        teammate before stops: their outreach to the person waiting for an OK, or OK'd and not sent, is skipped, never a
        reply. Only to someone who uses Social Outreach (`outreach_owner_not_on_team`).
      - **A teammate who no longer uses Social Outreach holds nothing:** their groups and people go to the next to work
        them. A group's page says who works it, and a customer's Social panel and the person menu who reached them
        first.
108.  **Birthdays and new jobs** (Chris, 28 Oct 2026, "all of your picks": 5a). "Only for people you've chatted with or
      who fit a playbook. The AI drafts the note and it waits for your OK."
      - **Read once a day on the person's computer** (extension 0.100.0, `src/jobs/occasions.ts`), after tidying:
        Facebook's Birthdays page for whose birthday it is today (`readBirthdays`), and a few screens of LinkedIn's
        Catch up for birthdays and new jobs (`readCatchUp`), the new job in LinkedIn's words. Instagram and Alignable
        show neither. Nothing is pressed or written there, and a warning stops it. Check Facebook and Check LinkedIn
        open both pages too.
      - **Kept only for people already kept** (`outreach.occasions.save`, risk 0, `addon_outreach.occasions`,
        20261027015900): nobody new is added, and a kind the network doesn't show is left. Each person's own, by the
        business's day.
      - **Today offers a note** (`birthday`, **Wish them a happy birthday**; `new_job`, **Congratulate them**) only to
        someone the person has chatted with or the AI found a good fit, and who is in play for them: never a client,
        Don't pitch, Never contact, Not a fit, Later or another teammate's person. A birthday on the day only, a new job
        for 14 days (`NEW_JOB_DAYS`). Both count against the follow-ups, after a demo's messages, birthdays first. Gone
        once the person writes to them, or skips the note.
      - **The AI writes one or two warm lines** with nothing about the business: no pitch, offer, price, link or ask;
        the playbook gives only its voice (`todayDraftPrompt`). A draft with a link or a web address is dropped
        (`fitsOccasion`). A note never moves their conversation on (`noteSent`).
      - **It always waits for the person's OK**, whatever Sending says, and **Approve all** leaves it (`goesAsItIs`,
        `OCCASION_WORDS.needsYou`). There's no setting to turn notes off: **Skip** takes one away.
109.  **A weekly helpful post on Instagram and Alignable** (Chris, 28 Oct 2026, "all of your picks": 9a). "Once a week
      each. On Instagram the AI writes the caption and says what picture to take, and you post it from your phone. On
      Alignable the extension posts it after your OK."
      - **One a week on each, on the person's own account** (`HELPFUL_EVERY_DAYS`, 7; Facebook and LinkedIn stay one a
        day). The week is the business's six days before today and today: asked again inside it, the one there is
        comes back, or once it's up `outreach_helpful_week` says how many days till the next one.
      - **Asked for once a day by the extension** (0.101.0, `weekly_post` after who engaged, `src/jobs/weekly-post.ts`):
        the AI writes one only when the week's is done with, and the line says so otherwise.
      - **Instagram's is a caption and the picture to take** (`INSTAGRAM_HELPFUL_SYSTEM`, the `picture` column,
        20261027016000): under 100 words, up to 3 of the playbook's hashtags at the end, and one photo the person can
        take today. An answer without the picture is dropped. Today's card shows the picture under the words. It's
        always copied and posted from the phone (`HELPFUL_MODES_ON`): no OK (`outreach_helpful_phone`), and
        **I posted it** notes it up.
      - **Alignable's goes on their own profile after their OK** (`ALIGNABLE_HELPFUL_SYSTEM`): never on its own, so a
        posting choice of On its own counts as After my OK there (`helpfulHowOn`), and Settings offers only Copy and
        After my OK. Their OK sends their computer a `post` ask (0.101.0), which writes it in the box on their home
        page and presses its own Post (`src/networks/alignable/compose.ts`, guessed from Alignable's words and looked
        for by Check Alignable, `post`). Who engaged comes from their notifications, as before.
110.  **Accounts like yours on Instagram** (Chris, 28 Oct 2026, "all of your picks": 10a). "The AI picks up to 5
      accounts (a chamber, a venue, a partner) from your playbook. You can add or remove them in Settings. It reads
      their recent commenters and some followers each day."
      - **Up to 5 kept, the business's** (`LIKE_YOURS_MOST`, `addon_outreach.like_yours`, 20261027016100): each by its
        username, kept by the AI with why, or added by an owner or admin in **Settings → Instagram → Accounts like
        yours** on the web and the phone (`outreach.like_yours.add` and `.remove`, `outreach.manage`, with the
        Assistant). A sixth is refused (`outreach_like_yours_full`), and so is a username Instagram wouldn't take
        (`outreach_like_yours_username`). A removed one stays removed until a person adds it again.
      - **The AI picks from what a search found**: while fewer than 5 are kept and none were looked for this week,
        `outreach.like_yours.next` gives up to 4 searches made from the customers' playbooks that run on Instagram
        (`likeYoursSearches`: the area's chamber of commerce, its events, a kind of business with the same customers
        and the niche there; the niche alone without an area). The extension sends the accounts each showed, never the
        person's own (`outreach.like_yours.found`), and the worker asks the AI to pick the best for the room left
        (`LIKE_YOURS_PICK_SYSTEM`, `src/addons/outreach/like-yours.ts`). What it didn't pick is passed over for good.
      - **One kept account read a day** (0.102.0, `like_yours` after the hashtags, `src/jobs/instagram/like-yours.ts`),
        the one read longest ago: its latest 3 posts go for the AI's check as found by it (`found: 'account'`, words
        `@username`), and their likers and commenters are read by `post_people` whatever the AI says of the post
        (`peopleReadOf`); the account itself is never a find. Then its followers' box, opened by its count of
        followers (`openTheirFollowers`, never on the person's own account), and up to 25 of them
        (`LIKE_YOURS_FOLLOWERS`) as finds who follow it (`how: 'follows'`, "Follows @austinchamber on Instagram"),
        never the person or anyone they follow already. Each find gets the AI's found check before any like or follow,
        as every find does. Nothing is followed, liked or written there, and a warning stops it.
111.  **Their story liked as a warm-up on Instagram** (Chris, 28 Oct 2026, "all of your picks": 11a). "It views their
      latest story and likes it a day before following, up to 20 a day."
      - **Read on their account** (0.103.0, `InstagramProfile.story`, `src/networks/instagram/read.ts`): a link to
        their story (/stories/<name>/), or the ring Instagram draws round their picture (a `canvas` beside it, as the
        owner's Check outlined it round a post's writer). Never a highlight's ring, in its own list under the bio.
      - **Liked on its own page, as one of the warm-up's likes** (`src/auto/instagram.ts` `likeStory`): after their
        latest posts are read on their account, the runner opens /stories/<name>/, presses View story where Instagram
        asks first, watches it 3 to 5 seconds, presses the viewer's own Like (the one beside its box to reply in) while
        it says Like, and closes it (`likeTheirStory`, `hfos-like-story`). It counts as one of the warm-up's 1 or 2
        likes, so a post of theirs is liked beside it only while the day's likes have room. It's noted as a `like` with
        the story's own address, so the follow waits a day as it does after a post's like.
      - **Up to 20 a day** (the kit's `storyLikesPerDay`, Instagram's alone), counted on the computer
        (`done.story_like`); past them, only posts are liked. A story that couldn't be liked (gone, or no Like) is
        passed over for their posts, and its page is noted with its outline once a day (`warm_up.story`).
      - **Check Instagram** looks at the story of the account it opens, when it shows one (`story`): it presses View
        story, finds the viewer's Like without pressing it, and closes it.
112.  **Events near you on Alignable** (Chris, 28 Oct 2026, "all of your picks": 13a). "Once a week it reads events
      near you, and their hosts and attendees go to the AI to check. It never signs you up."
      - **Once a week, each person's own** (`EVENTS_EVERY_DAYS`, `addon_outreach.event_reads`, 20261027017100):
        `outreach.events.next` says it's due the first time and then on the same day of the business's week after the
        last read, with the addresses of the events read lately (up to 60, `EVENTS_KEPT_MOST`), which are never read
        again. `outreach.events.read` notes the read, even one with nothing new, so a town with no events isn't
        opened again till next week.
      - **Their town's events** (0.104.0, `events` after the week's helpful post and before the businesses found are
        checked, `src/jobs/alignable/events.ts`): the town their business page's address names, at /<town-st>/events,
        then its own group's /groups/<town-st>/events, till one lists any (guesses till the owner's next Check
        Alignable). Up to 5 events not read before (`EVENTS_READ_MOST`) are opened in turn at a person's pace. With
        no town known it says so and what to check.
      - **Each event's hosts and guests are found people** (`how: 'event'`, "Hosting or going to the Alignable event
        “Spring Business Mixer” in Austin, TX"): those under its hosts' heading or marked Host, and those under its
        guests' (Attendees, Who's going), never anyone else on the page (`eventPage`,
        `src/networks/alignable/read.ts`) and never the person's own business. Each gets the AI's found check before
        anything is done for them, and an event is stronger than following an account like yours, weaker than a
        group (`FIND_HOWS`).
      - **Nothing on an event is pressed**, so they're never signed up: no RSVP, Going, Interested or Share. Check
        Alignable opens their town's events and the first event's page after its groups, and presses nothing there.
113.  **Your followers on Facebook, checked like friends** (Chris, 28 Oct 2026, "all of your picks": 18a). "Once a
      week it reads your followers, the AI checks each one like a friend, and the fits go on Today for a friend
      request."
      - **Once a week, each person's own** (`FOLLOWERS_EVERY_DAYS`, `addon_outreach.followers` and
        `addon_outreach.follower_reads`, 20261027017200): `outreach.followers.next` says it's due the first time and
        then on the same day of the business's week after the last read. `outreach.followers.save` keeps each follower
        as a profile with no customer and as theirs (`seen_at`), in parts of up to 100; the last part notes the read
        done, so a list stopped part-way is read again next time. Nobody goes in Contacts.
      - **The list** (0.105.0, `followers` after the chats and before the day's checks, `src/jobs/followers.ts`): their
        own /me/followers, which Facebook sends on to their profile's Followers tab (a guess till the owner's next
        Check Facebook), read a screen at a time up to 300 (`FOLLOWERS_READ_MOST`). Nothing is pressed. Check
        Facebook opens it after their friends.
      - **Each follower who isn't a friend is checked like a friend** (`outreach.checks.next`'s `follower`, after the
        friends), inside the day's 40, and only while they're still someone to reach: not asked either way, not in
        Contacts, not left alone. The look says it's of a follower (`checks.via` `follower`) and counts with the
        friends' checks; the AI is asked as for a friend, told "Follows the owner on Facebook, though they aren't
        friends". A follower who becomes a friend is one of theirs at once; till then they're never on the Friends
        tab's fits or Reconnect. Someone not seen on the list for three weeks (`FOLLOWERS_KEPT_DAYS`) isn't counted
        as a follower any more.
      - **A good fit goes on Today for a friend request** ("Follows you on Facebook", with what the AI saw), ahead of
        the groups' people as they made the first move. With Like a post first on, a like of one of their posts comes
        first and the request a day after, as anyone's does.
114.  **Staying active in your groups on Facebook** (Chris, 28 Oct 2026, "all of your picks": 19a). "Each day it
      likes 3 to 5 recent posts in your groups and replies to 1. The AI writes the reply, and replies wait for your OK
      at first."
      - **Where** (`outreach.active.next`): up to 3 of the person's groups marked Work these or Maybe that no teammate
        works (`ACTIVE_GROUPS`), Work these first, a different few each day. Nothing before they're ready, nor with
        Sending off.
      - **The likes** (0.106.0, `active` after finding posts, `src/jobs/active.ts`): 3 to 5 a day in all
        (`likesToday`, the same number all day), less any liked in a group already today, within the day's likes.
        Each group's newest posts are read (up to 10), and the likes go on recent ones (`recentPost`: within 3 days,
        or undated at the top), spread over the groups, at a person's pace: never one of the person's own, one liked
        already, or one about sad news (`neverLike`). Each is noted as a like of theirs. It stops on any warning.
      - **One reply a day** (`outreach.active.reply`): the recent posts there that ask something (`asksSomething`: a
        question mark or a call for help) are offered, and the first that isn't the person's own, answered or put
        aside, another teammate's person's, or one worth the AI's check for a comment (those stay comments, decision 20) is kept (`posts.found` `active`, `posts.reply_at`, 20261027017300). One a day; nobody goes in Contacts.
      - **On Today** ("Answer a question in your group", "Asked in Austin Small Business Owners"): for 3 days, within
        the day's comments, and only to a build that posts it (`GROUP_REPLIES_SINCE`, 0.106.0); an older one would
        send an OK'd reply as a message.
      - **The AI writes it** (`group_reply`): a friendly answer under 40 words, nothing about the business unless they
        asked, no pitch and no link; with nothing useful to add, no draft.
      - **It waits for the person's OK at first** (`sends` kind `group_reply`, with its post): under the comments'
        hold on Facebook, till they've OK'd 25 there and a week has gone by, then it goes on its own with any Sending
        but Off. The runner posts it under the question on its page (`src/auto/comments.ts`) and notes it as a
        comment. A skip puts the post aside.
115.  **Alignable's search in the towns near yours** (Chris, 28 Oct 2026, "all of your picks": 33a). "Towns within 25
      miles, closest first."
      - **The towns** (`outreach.finds.towns`, `towns.ts`): the person's computer sends their own town as Alignable
        writes it in their business page's address ("austin-tx"), and gets back the towns within 25 miles of it
        (`NEAR_MILES`), as the crow flies, the closest first, up to 100 (`NEAR_TOWNS_MOST`), and today's one of them.
        Where each town is comes from the US Census Bureau's 2023 Gazetteer of places (public domain), kept server
        side (`us-towns.ts`, made by `node scripts/us-towns.mjs`): every city, town, village, borough and
        census-designated place, a consolidated city by its own name ("nashville-tn"). Saint and St, Fort and Ft,
        Mount and Mt are one town (`townKey`). Alignable's own nearby-community pages couldn't be checked, so it
        doesn't lean on them. A town outside the US has none near it, and its searches stay in it as before.
      - **What a local search keeps** (0.107.0, `src/jobs/alignable/customer-search.ts`): the businesses in the
        person's own town or any town near it, the closest first (`inTowns`, `townOrder`); never their own.
      - **One more town a day:** the day's first local search goes again in today's town (`today`), each in turn from
        the closest, counted from the person's first day on Alignable (`network_starts`), so a week covers the 7
        closest. Its finds carry that town as their place. A HandsFreeOS too old to answer leaves the search in the
        person's own town. No migration.
116.  **More from finding people by topic** (Chris, 28 Oct 2026, "all of your picks": 34a). "It likes a commenter's
      comment as the warm-up before following. It reads up to 3 screens of a Likes box, and Alignable likers. The 30
      found checks a day becomes a business setting from 10 to 100. Activity shows which hashtags brought replies.
      Finds never checked are tidied away after 14 days. Facebook group members get the AI's check too."
      - **A commenter's comment liked first** (0.108.0): someone found by their comment on a good post (`finds.how`
        `commented`) gets their warm-up on that comment, on the post's own page, as a writer's goes on their post
        (Today's item carries the post and `likeComment`; "Like their comment on the post it found", then "You liked
        their comment on the post it found" on the friend request). The runner asks for their comment first
        (`hfos-their-comment`: found again by who wrote it, what it says, whether it's liked) and only then presses its
        own Like (`hfos-like-comment`), never the post's or another comment's, and never one about grief, illness or
        trouble (`neverLike`). On Instagram its View all comments is pressed once when theirs isn't shown; on LinkedIn
        "Load more comments" never is; on Alignable it's their answer's Like. None there, or none to press: their
        latest is liked in its place as anyone's, and the page is noted with its outline once a day
        (`warm_up.comment`). It's noted as a like, with the comment's own link where the network gives one. The comment
        Like's markup on each network is read from guessed markup till the owner's next Check.
      - **Up to 3 screens of a Likes or reactions box:** Instagram's Likes box scrolled twice past its first screen
        (`LIKES_SCROLLS`, about 45 people); LinkedIn's reactions box scrolled, else its own Show more results pressed,
        twice (`REACTORS_MOST` 45).
      - **Who liked and answered on Alignable** (`post_people`, `src/jobs/alignable/post-people.ts`): once a day after
        the groups' posts, 5 good posts a day (`postPeoplePerDay`), each on its own page: its answers read, then its box
        of who liked it opened by its count, up to 3 screens of it read and closed again. Each business goes to the
        AI's check from its own page before any like or connection. The likers box is read from guessed markup till
        the owner's next Check Alignable.
      - **Found checks a day is the business's** (`foundChecksPerDay`, `FOUND_CHECKS`: 10 to 100, starting at 30;
        Social Outreach → Settings → For your team on the web, a stepper on the phone): for each person, on each
        network that checks people found, halved on training wheels and for a week after a warning, and LinkedIn's
        inside its 40 profiles read a day.
      - **Which words brought replies** (Activity's `topics`): the people found under each hashtag, phrase or search,
        with how many got a request, a warm-up, a chat, a reply and a demo, those with demos and replies first, on the
        web's Activity and the phone's Results.
      - **Finds never checked go after 14 days** (`FIND_FRESH_DAYS`, the worker's daily tidy): someone found by topic
        and never checked, not found again since, is deleted; past then they're never checked or offered anyway.
      - **Facebook group members get the AI's check** (`checks.via` `member`, 20261027017400): members (not admins) of
        the business's groups whose admins have been read, in no group a teammate works, who aren't the person's
        friends, are checked like friends, last of all, the best fits by the lines under their name first
        (`membersNext`, up to 500 weighed). Today's friend requests from the groups go by what the AI made of them: a
        good fit first, a bad one left out.
      - **The 500 weighed are the people seen in a group most recently** (Chris's yes to the speed audit's choice 12,
        24 Nov 2026), in the check and on Today alike, so the people the AI checks are the people Today weighs. It was
        the first 500 in the database's own order, the same ones each day: with more than 500 to weigh, the rest
        waited until those were used up, however well they fit.
117.  **Ready-made playbooks** (Chris, 28 Oct 2026, "all of your picks": 6a). "Ready-made playbooks you pick in the
      playbook builder (questions, openers and search words), real estate agents first, then home services, then
      coaches."
      - **Three more templates after CRM demos** (`PLAYBOOK_TEMPLATES` in `packages/core/src/addons/outreach/playbooks.ts`,
        in this order): **Home buyers and sellers** for real estate agents (a consultation; Facebook, Instagram and
        LinkedIn), **Home service estimates** for home service businesses (a free estimate; Facebook, Instagram and
        Alignable, answering "can anyone recommend" posts too), and **Coaching calls** for coaches (a discovery call;
        Facebook, Instagram and LinkedIn, worked online). They show wherever a new playbook starts: the web's New
        playbook box, the setup's playbook step and the phone's new playbook sheet.
      - **What each comes with:** its niche, problem and who it's for, signs and who to skip, words for groups, the
        tone, three openers, a conversation of 4 or 5 questions whose answers tag people and lead on, words to avoid
        and its tags, and the words its networks look with: hashtags for Instagram, phrases for LinkedIn's post search
        and kinds of business for Alignable, on the networks it runs on. The area, the link and any disclaimer are
        left for the person.
      - **Its words are the person's from the start:** a list that isn't empty is never written by the AI
        (`wordsDue`), so they stay as the template has them till the person changes them. A network the person adds
        later, with its list empty, gets the AI's words as any playbook's does.
      - **Written for anywhere:** no town in them, so the person adds local hashtags themselves. The real estate one
        never describes who a home or a neighborhood suits (fair housing: "family-friendly", "safe neighborhood" and
        the like are in its words to avoid); the coaching one leaves alone anyone in a crisis or asking for medical
        help. No migration: a playbook's template is plain text.

118.  **Partners from the countries you reach** (Chris, 28 Oct 2026, "all of your picks": 26a). "Partners come from
      the same countries you reach (Settings, Countries)." Before, finding partners left the country setting out, and
      payouts were for US partners only (the partners plan's decision 18, "later").
      - **The partner check says where they live,** as the customer checks do (`PARTNER_SCHEMA`'s `country`,
        `otherCountry`, `countrySure` and `countryWhy`), and `outreach.partner.save` keeps it on their profile the
        same way (`lookedCountry`). Without an answer, what their page says is kept (`linesCountry`).
      - **Who's read:** `outreach.partners.next` leaves out anyone the setting skips (`countryFateSql` is `skip`).
        Someone whose country isn't known yet is read, and the check is the look. **Who's warmed up and asked** on
        Today: only someone the setting lets through (`countryLetsSql`). A partner's reply, and someone who said yes,
        is answered wherever they are.
      - **Paying them:** Stripe pays a US platform's Express accounts in the US, Canada, the UK, the EEA and
        Switzerland (`PAYOUT_COUNTRIES`; Iceland's accounts only take Stripe's recipient agreement, which can't be paid
        across borders, so it's left out). Before Stripe's form opens, the partner's page asks **Where's your bank?**
        and their account is made there (`partner_payout_accounts.country`, migration 20261027017500, additive). Until
        Stripe's form is done they can pick another (a new account takes the old one's place); after, the country
        stays, since Stripe can't move an account. A country Stripe can't pay is told so, with who to ask.
      - **Stripe's fee for a bank outside the US** is 0.25% more on that payout (`CROSS_BORDER_FEE_BP`), on the
        payout fee's own line as the rest is the business's (decision 16 of the partners plan). Stripe pays them in
        their own currency. **No 1099** for an account outside the US (`taxFormsDue`), and no tax form fee.
      - **The business sees where their bank is** on the partner's page, web and phone ("Their bank is in Canada.").
      - **Affiliates** (HandsFreeOS's own sellers) stay in the US: not part of this pick.

119.  **Drafts name each of someone's businesses** (Chris, 29 Oct 2026, "Build it"). "They are also a photographer
      which was also their page as well as the solar. So it should be able to identify both and mention them smartly."
      An Instagram draft named only someone's solar work, though their page was a photographer's too: the reader
      dropped the bio's links, so the @mention of the other business and the website never reached the AI, and the
      check's one line about them named the first business only.
      - **What Instagram's reader keeps** (`profileOn` in `src/networks/instagram/read.ts`, 0.109.0): each line of the
        bio on its own (they came glued together), with the @mentions in it ("Solar with @…"), then the words of up to
        3 of its links off Instagram as "Link: …", their website often being where a second business shows
        (`isBioLink` in `urls.ts`: through `l.instagram.com`, never their Threads badge). Up to 8 bio lines, as before.
        The check reads 8 of their latest posts' lines, not 4 (`POST_LINES`).
      - **On the other networks:** Facebook's check and look-up read 4 of their latest posts, and the business's, not 2
        (`POSTS_READ`); LinkedIn's read 6 lines of their About, not 3 (`ABOUT_LINES`). Alignable's read was already
        their whole business page.
      - **The check names each** (`CHECK_SYSTEM`, `FOUND_CHECK_SYSTEM`, and `about` in `CHECK_SCHEMA`): when their bio,
        links or posts show more than one business or line of work, its line about them names each ("Sells solar, and
        photographs weddings"), never only the first. That line is one of a draft's facts.
      - **A draft mentions each naturally** (`DRAFT_RULES` in `today.ts`, every network): when a message says what they
        do and the facts show more than one, it never writes as if one were all they do. It mentions each briefly, or
        leads with the one that fits the message best and nods to the other. Nothing is invented: only what the facts
        say. No migration.

120.  **The work window waits till the person is away** (Chris, 29 Oct 2026, "When I'm away"). "The extension is
      bringing the window its working with to the front and center of the computer. interrupting everything the user
      is currently doing. is there a way it could work in the background instead of making that window the focus?"
      Chrome draws nothing in a window that's covered or minimized, and some reads only load what's drawn (Instagram's
      boxes of followers and likes, LinkedIn's box of who reacted, a profile's sections), so those reads brought their
      window in front (from 0.89.0). Chrome can't make a window see-through, so in front or not drawn are the only two.
      - **Only once they're away** (`src/away.ts`, 0.109.0): a read that needs the screen comes in front once Chrome
        says no key was pressed and the mouse didn't move for 2 minutes (`chrome.idle`, the new `idle` permission,
        which shows no warning). A locked screen isn't away for this, and nor is one that stayed dark when the window
        came in front, till the person has been back.
      - **It steps back the moment they're back:** a key or the mouse gives them their window again at once
        (`onBack`). What was being read goes on unseen till its next page or step, which then waits again. If they
        weren't in Chrome, the work window is just put behind, so nothing of Chrome's comes over their other app. Only
        one network's window is in front at a time.
      - **The runners pass over what waits** (`PutOff` in `src/auto/on-screen.ts`): a once-a-day job whose read met the
        screen while the person was there is put off (`NotAway`), never kept as done, and tried again once they're
        away, or 10 minutes on. Likes, follows, requests and messages go on unseen meanwhile, and the day's last line
        names what waits. Instagram's first day waits for its followers to be saved, which needs the screen. LinkedIn's
        helpful post is asked for as ever, and who engaged with it is read as a job of its own (`engaged`).
      - **An ask waits too,** saying so on its line in HandsFreeOS ("Waiting till you've been away from your computer
        for 2 minutes…"), and Stop ends it. **A Check comes in front right away,** as the person pressed it to watch,
        and **a step handed to the person** still comes to the front in its tab. Facebook's runner had nothing that
        comes in front.
      - **Its window opens beside theirs,** at the right of the person's window and the same height, without taking
        their attention, not in the middle of the screen.
121.  **Cancel all, and the friend requests the person gets** (Chris, 29 Oct 2026, "Build it"). "need a way to remove
      all friend requests that have not been answered and be able to exclude ones the add on extension created. Need
      to be able to have the AI accept any received friend requests that would match the playbook or deny them all or
      accept them all". Today had said no new requests go while 207 waited, and pointed to Old friend requests, which
      was empty: the requests read off Facebook's sent list count from when they were first seen (`friends.since`), so
      none had waited the 3 weeks.
      - **Cancel all,** under Old friend requests in Tidy up on the Friends tab, and under Today's note
        (`outreach.friends.cancel_all`, the Assistant's too, on a Confirm card): every sent request waiting there when
        it's pressed, however new, is marked (`friends.cancel_at`), with a box ticked to start that leaves out the ones
        the extension sent (`touches` of kind `friend_request` and `auto`). On Facebook it's **Cancel all**, on
        LinkedIn and Alignable **Withdraw all**; none on Instagram, whose follows wait for nobody.
      - **The extension cancels them on its own,** the oldest first, inside what's left of the day's tidy limit (30 a
        day on Facebook), whatever the person picked for tidying on its own: the oldest at once (the command's `first`,
        an ask of kind `cancel`, when the computer can take one), the rest with the once-a-day jobs (`own.cancel` on
        `outreach.friends.tidy`, whose `mode` says at least `cancel` so a build before 0.110.0 cancels them too).
        Tidy up shows how many are left with **Stop**, which clears the marks; the ones left wait as usual. A mark
        counts while the request it was put on waits (`cancel_at >= since`): one sent again later starts afresh.
      - **The requests the person gets, on Facebook,** go as they pick on Facebook's page in Settings
        (`requestsChoiceOn`, in place of the Confirm tick): leave them all to me; confirm who fits a playbook and leave
        the rest (decision 30, to start); confirm who fits and delete the rest; confirm them all; or delete them all.
        Kept as `confirmRequests` (off for the first) and `networks.facebook.requests`.
      - **Confirming goes through the day** as Today's `confirm` items, as before: everyone's when they confirm them
        all, nobody's when they delete them all. **Deleting goes once a day,** up to 30 (`DECLINES_PER_DAY`, halved
        when the limits are), counting any the person deleted themselves: HandsFreeOS picks who (`own.decline`), and
        the extension presses Respond, then Delete request on their profile (from 0.110.0) and notes it as their
        answer (`outreach.friend.note`), even while noting is off.
      - **It never deletes** someone in Contacts, kept, chatted with (a chat in the file, a reply, a message noted), a
        partner, or anyone on Don't pitch, and never answers anyone on Never contact. For not fitting, only with a
        playbook in use: with none, nobody fits, so nobody is deleted. Those it never deletes wait in Waiting for you.
        From decision 136 who fits is the AI's read of their profile, not the lines Facebook's list showed, and it's
        the same on LinkedIn and Alignable.
      - **From 0.110.1 a request the person sent is cancelled from Sent requests** (the owner's report of 29 Oct 2026,
        where a profile's Cancel request couldn't be found and each one came to Needs you; the owner's words: "it
        should be trying to unfriend them from https://www.facebook.com/friends/requests click sent friend requests
        and then it can click them"). The extension opens the friend requests, presses View sent requests, finds each
        one's row by the link to their profile, scrolling for it, and presses the Cancel request beside them; only
        someone the whole list doesn't show has their profile opened, to see where things stand. The ticked ones,
        Cancel all's and tidying on its own all go this way, and Check Facebook tries it there.
122.  **The AI knows what the business's Knowledge says** (Chris, 29 Oct 2026, "Wait for me"). "is the ai in the
      social outreach tool connected to the business’ ai knowledge base the ai teammate uses? if not it should be so
      that common questions and business information is known by that ai". It wasn't: what it wrote read the playbook,
      the main offer, what's known of the person and the chat, but none of Knowledge (side menu), which the AI
      Teammate and the Sales Coach answer from.
      - **Every message, comment and helpful post that speaks for the business reads it** (`knows.ts` in core, the
        worker's `addons/outreach/knows.ts`): openers, reconnects, pitches, videos, follow-ups, check-ins, replies,
        warm leads, comments, replies in groups, a partner's messages and the weekly helpful posts. It's told the
        business profile in a few lines (`briefFromProfile`: what it does, its services, area, hours and policies) and
        its published short answers and facts, and for a reply or a comment the longer items that match what they
        wrote, found as the teammate finds them (`findKnowledge`). A birthday, a new job, a demo's reminder and a
        rebook don't need it.
      - **It says nothing about the business that none of them says,** in their words: the playbook, the offer, the
        profile or Knowledge. The playbook's tone still decides how it reads. The profile's words to avoid are left out
        like the playbook's. A price from the profile or Knowledge goes only when they ask and the profile allows it
        (AI may quote prices); the main offer's price goes as before, when they ask.
      - **A reply to something none of it answers waits for the person,** whatever Replies says (decision 27): the AI
        names what wasn't answered (`unanswered`), its drafts say the person will check and answer the rest, and the
        reply is handed over under Waiting for you with "Knowledge has no answer to …" (`KNOWS_WORDS.needsYou`).
        Today's drafts on the web say so too, with how to fix it: answer it, or add it under Knowledge so the AI knows
        next time. The extension hands it on with the reply (`unanswered` on `outreach.send.queue`) from **0.111.0**;
        a build before it holds only what Replies holds.
      - **Knowledge is the business's own,** so each business fills its own (Knowledge → Website scans its site).
        With none, most questions wait. No migration.
123.  **The first hour does more than read** (Chris, 29 Oct 2026, on extension 0.111.0, then "Both" on the card). "I don't understand why the
      activity for basically everything on all the platforms except likes on facebook are empty? It's been working for
      an hour (at least it should) and all it has done is 4 likes on facebook and nothing else on any of the
      platforms?" The day's own records showed four causes, and these fix them. The second and third change decisions
      32 and 92, as Chris chose.
      - **The AI writes the search words when the day starts on its own** (a bug). Decision 92's words writer
        (`outreach.write_words`) ran when a playbook was saved, a network turned on or the day started. Since decision
        95 a day starts with nothing pressed, so a playbook from before decision 92 never got its words: Instagram
        looked at the old made-up hashtags, LinkedIn at the old phrases, and Alignable searched for nobody. The
        morning's first list the extension saves (`outreach.lists.saved`) asks for them too, once, for a customers'
        playbook with none, on the networks somebody works.
      - **A writer who fits is found even when their post isn't one to comment on.** The AI checks a post for whether
        it's worth a comment, so a business owner's ad about their own work was "not good", and its writer never
        found: on Instagram every post the hashtags showed was. The post check now also says whether the writer
        themselves is someone a playbook is for (`fits`: an owner of such a business posting about their own work, even
        an ad, fits; a competitor or anything a playbook says to skip never does). A writer who fits is found by the
        search that showed the post (`searched`, "Found by your Instagram search for “…”"), the post kept, and checked
        from their own page as anyone found is (decision 92's 4a). Only while the finds waiting for a check are under
        the cap, as anyone a search shows; a good post's writer is found as before. No migration.
      - **The list takes turns with the morning's reading** (extension **0.112.0**). Every network did all of its
        once-a-day reading (decision 32) and its saves before the day (decision 60) before the first step on its list,
        and on Facebook that took over an hour, so the day's likes, requests and three messages Chris had OK'd waited.
        Now, while reading is left, a part of it and a step on the list go by turns, at a person's pace (`listTurn`,
        `readLast` in the runner's state, on all four networks). A day's first go reads. The first full save of the
        person's lists and the first check of their groups still hold the whole day (`holdsTheDay`), as the list can't
        be worked out without them. A read put off till the person is away (decision 120) counts as the reading's turn.
        With nothing on the list, the reading goes on. Once it's done, the day's steps spread out as before (decision
        28).
      - **LinkedIn's post search gets each post's link from its menu** (extension **0.112.0**, a bug). It saved no
        posts from 27 Oct 2026: Chris's Check LinkedIn that day showed its newer search page links no post (six posts
        read, the time plain words, every link to a writer or a hashtag), and a post with no link can't be kept. Now,
        for each person's post with none, up to 8 a screen, the extension presses the post's menu, then **Copy link to
        post**, and catches the link on the page before it reaches the person's clipboard; nothing is pressed unless
        the page catches copies, and no post's menu twice. When two posts in a row give no link, it stops and notes the
        page with its outline, the menu open (decision 74), once a search. Check LinkedIn does it for one post. No
        migration.

124.  **Messages talk about a business in plain words** (Chris, 29 Oct 2026). "the ai uses the business name too much
      it's robotic when you say a whole business name every time you message someone." A reply named someone's
      business by its run-together page name.
      - **What every message is told** (`BUSINESS_NAMES` in `voice.ts`, in `DRAFT_RULES` on every network, and in the
        sample messages and their rewrites in Your messages): say what a business does in plain words ("your
        photography", "the solar side"), and "I" or "we" for the person's own. A business's name goes in at most once
        in a whole chat, only where it reads naturally, and a handle or a name run together never. Decision 119's
        mention of each business still holds, in those plain words. No migration, and no new extension.
      - **The phone's Change box stays above the keyboard** (a bug). Changing a message waiting for OK put the keyboard
        over the words being typed. That sheet, and the phone's other outreach sheets with a box to type in (renaming a
        computer, a new playbook, a playbook's section), now lift by the keyboard's height (`useKeyboardHeight`).

125.  **Each network's messages kept open and read every minute, and a reply drafted first** (Chris, 29 Oct 2026,
      "Every minute" on the card; extension **0.113.0**). "is the social outreach tool supposed to reply to people as
      well? … i think the system should keep a page of each platform open at all times and check for messages sent to
      use each minute locally so that we can reply quickly." A prospect's Instagram reply was seen an hour late, by the
      once-a-day chats read, and its draft then waited behind the day's steps (drafts came after every step unless
      Approve all was on).
      - **The messages kept open** (`src/auto/watch.ts`). While Chrome is open, someone's signed in, this is the
        computer that works and noting is on, a window of the extension's own, minimized, holds one tab for each
        network that's on and works on its own (not Off) and wasn't warned today: Messenger, LinkedIn's messaging,
        Instagram's messages and Alignable's. Every minute each page is read where it stands, never pressed, scrolled
        or typed in. On Facebook, LinkedIn and Instagram its script says who wrote last (`hfos-replies-now`, decision
        22's readers), sent as that network's `outreach.replies.note`, so the phone hears who wrote back. Alignable's
        list doesn't say who wrote last, so a conversation whose last line changed has Alignable's runner read its chats
        again at their next turn (only the changed ones are opened). A page is loaded afresh every 20 minutes
        (Alignable's every 5), and when it went elsewhere or doesn't answer, at most every 5 minutes. A tab the person
        closes stays closed for an hour, and every tab does when they close the window. The phone's push names the
        network they wrote on (`replyPushWords`; it said Facebook for every network). No migration.
      - **A reply is drafted next** (`plan.ts`). A reply (`reply`, `partner_reply`) now comes first on every network's
        list, before the messages OK'd and the steps, Approve all or not. When `outreach.replies.note` keeps a reply as
        new, from the window above or any tab of the person's, that network's runner goes at once rather than at its
        next step's time (`onReplied`), and while the morning's reading is left the list has the next turn (`replied` in
        the runner's state, `listTurn`). Someone who writes back again the same day has their reply drafted again,
        though it was tried. The Replies choice still decides whether it waits for an OK, and the network's day and
        limits still decide whether the runner works at all: a reply seen outside the working hours buzzes the phone
        and is drafted when the day starts. (From 0.117.0 it's drafted at once, hours or not: decision 133.)
126.  **The day's first messages, nearly guaranteed** (Chris, 29 Oct 2026, "1a 2a 3c 4a 5a 6a 7a 8a 9a" on
      questions-29-oct-goal.md; extension **0.114.0**). "the system needs to understand that its main purpose is to
      send out new messages to good leads/candidates. It needs to almost guarantee it will reach its goal of messages
      each day. … if it for any reason feels like it hasn't found enough people to message … then it should notify the
      user what platform it won't be able to meet its goal and tell it why and suggest other searching methods." In
      three days it had sent 12 first messages against about 55 a day: nobody had accepted a request since 20 Oct, it
      checked 40 people a day, 197 old Facebook requests held new ones, and five messages waited for an OK.
      - **The goal** (1a, 2a; `goal.ts`). First messages only, each network its own: its first-message limit as it
        stands, half while the person is new there. Today's list carries it (`goal`): sent, on the list (those waiting
        for an OK count as found, 8a), how many short, good fits ready ahead, and why it's short, the first that holds:
        not ready; under 1 in 10 of the week's checks fit (once 20 were checked); still checking people they know; new
        requests held; under 1 in 5 of the last 14 days' requests accepted (once 10 were sent); too few found to fill
        the day's requests; or first messages waiting on accepts. Messages still go only to friends and connections
        (3c): the lever is more requests to more good fits.
      - **More checks and searches while short** (4a, 5a, 6a). A network that's ready and has under 2 days of its
        first messages ready (or of its requests, while they aren't held) checks up to its kit's `checksMost` a day
        (Facebook and LinkedIn 150, Instagram and Alignable 60, halved while new or warned), its found checks double,
        the people of good posts triple, it joins groups though people left to reach aren't low, and "maybe" fits fill
        whatever the good fits leave on Reconnect and the requests. The extension checks a batch at a time, the next
        35 to 60 minutes later (`again`, `afterDaily`); once the day's reading is done and the list still says more,
        it finds people again up to twice, 90 minutes apart, each round with the next search words (`round` on
        `outreach.posts.words`, `outreach.finds.searches`, `outreach.joins.next`).
      - **Telling the person** (7a, 8a; the worker's `goal.ts`). Half an hour into the working day one push says how
        many messages wait for their OK and which networks won't reach the day's, for a reason that won't fix itself
        as the day goes, with why; at midday, the same for anything new. Today shows the note with two or three things
        to try, each a button (`goalTryPlace`): widen the niche, add a playbook, join groups or add search words,
        finish the profile, turn on another network. The day's report names the networks that fell short.
      - **Cancel all faster** (9a; `cancelMostNow`). 60 a day on Facebook while 100 or more requests wait, back to 30
        after. No migration.

127.  **Social Outreach, rearranged, part 1** (Chris, 29 Oct 2026, "all of your picks" on the redesign's 13 choices).
      "right now we can do everything we need to and see everything we need to see but it’s hard to know where
      everything is likely because we have been building on top of an already existing design/system and now the
      design doesn’t fit the full picture." It replaces decision 59's four tabs and the gear, and decision 73's
      Playbooks in Settings' menu. It ships in three parts, each live before the next; this is the first. Nothing is
      taken away: only where things live changes.
      - **A page for each thing the person comes to do, in the side menu's pop-out** (the owner's rule of 9 Oct 2026:
        one row for an add-on, its pages popping out from it): Needs you, Today, People, Groups, Results, Playbooks and
        Settings, each its own address under `/a/outreach/` (`OUTREACH_PAGES` in core's `pages.ts`; the web's
        `address.ts`). Settings' page key is `gear`, as `settings` would put the page in Settings search. Each page has
        its name and what it's for at the top. The bare address opens Today, or the setup for a first-timer. An old
        address (`?view=…`, as pushes, emails, the extension and old phones still open) goes to the page its view
        became, with the rest of its query: `waiting` and `code` to Needs you, `live` to Today, `activity` to Results,
        and a Settings part into its path (`/settings/linkedin`). On the phone, the add-on's first screen lists the same
        pages in the same order, each with what it's for (`home.tsx`), and each opens as its own screen. Back from one
        comes to that list, even when a link opened it (the bell, a notification), and Back from the list to More's
        list (`first-screen.ts`: before 3 Nov 2026 Back from Needs you opened by the bell went Home, and More opened
        Needs you again).
      - **Needs you is its own page,** first in the menu, with its count on the menu: on its page in the pop-out, and
        on the add-on's row while that's closed (the web registry's `navCount`, which any add-on can declare; this
        one's is `menu-count.tsx`, asking `outreach.waiting` for the counts alone). It's never narrowed to a network,
        so nothing that waits is hidden. Today says how many things need the person, with the way there; the
        extension's link to Today's `#needs-you` opens it. On the phone it's `?view=waiting`, and works with no signal
        as before.
      - **Today is for watching it work:** one **Heads up** card for what to know (a warning, training wheels, half
        limits on a new account, requests held with Cancel all, profile ideas waiting), a card for each network with
        its own Start my day or Stop for today, its warning line and its own bars, then the list. The Details page
        (`?view=live`) folds in: **Done today**, beside the list, has every step today on every network, newest first
        (its first 8, then the rest in place), and owners and admins see each person's extension below (**Your
        team**). What was asked of the computer moves to Settings → Your computer, beside the computers. The phone's
        Today has the same; its Settings → Your computer still opens the computer's whole day.
      - **Playbooks are a page of their own,** out of Settings' menu, on the web and the phone. Which openers work
        stays on it for now.
      - **One network picker at the top of the page,** on Today (the networks the person works) and People's lists
        (All networks, or one), in place of the filter beside each list. The pick is kept for the business (the cookie
        `outreach-net-<business id>`), so the next page opens on it; an address's own `?net=` wins. Pressing a
        network's name on Today's cards keeps it too.
      - Part 2 makes People one list with views and a panel for each person, and adds Find people; part 3 regroups
        Settings with a Team page, adds the Set up page, moves which openers work to Results, and puts Run now on Your
        computer. No migration, and no command changed.

128.  **Social Outreach, rearranged, part 2: People and Find people** (Chris, 29 Oct 2026, the same picks). Decision 127's
      second part, on the web and the phone together. No migration, and no command changed; one query is new.
      - **People is one list with a view for each kind,** in this order: In play, Good fits, Talking, Friends,
        Requests, Sent, Chats, Partners, Clients and Left alone (`PEOPLE_VIEWS` in core's `people-views.ts`). Each
        view is one of the lists HandsFreeOS already keeps, so its people, buttons and addresses are that list's own:
        In play is the Pipeline's board (`/people`), Talking and Clients its stages, the friends lists the Friends
        tab's (`/people/friends?show=…`), Chats and Partners their own. The row of views replaces the Friends tab's
        own row; each view shows its count where the list shown knows it (`peopleCountsOf`: a friends list knows
        every friends list's, the Pipeline its stages').
      - **Left alone** gathers whoever outreach leaves be, each with who put them on and how to take them off:
        Don't pitch, Never contact, Not a fit (the Pipeline's Lost), Keep, and **Skipped for country**
        (`/people/skipped`, which was a list opened from General). When the business reaches anywhere and nobody is
        skipped, that list says so and where the setting is. Left alone opens on Don't pitch.
      - **Not sure where they live** moves to Needs you, at the end, with Let through and Skip on each person; on the
        phone it's a card there saying how many wait, opening the list. An old address to it
        (`?view=countries&show=unsure`) opens Needs you.
      - **The person panel:** the name's menu (decision 91) opens as a panel from the right on the web, and on the
        phone the same sheet grows: the menu's actions first, as before, then everything about them from
        `outreach.profile.marks` (which now carries their journey, intro and mutual friends): why they fit, the AI's
        next step, their lead, the chat so far with who wrote last, the groups they were found in (each opening its
        page), and every step, the latest 6 until Show all.
      - **Find people** (`/find`, in place of Groups in the menu): a card for each way Social Outreach finds new people,
        on the networks it's on (`FIND_WAYS` in core's `find-page.ts`): Groups, Good posts, Searches, Accounts like
        yours, Events near you, Your followers and Partners. Each card says what that way found for the person in the
        last 7 days and how many the AI's check called a good fit (`outreach.finds.week`, new, reading
        `addon_outreach.finds` joined to the checks, followers and group members checked, and partners found), and
        opens where it's changed: Groups opens the groups (now `/find/groups`; `/groups` and `?view=groups` go there),
        Searches shows the words from the playbooks in use and opens them, Partners the Partners list. Accounts like
        yours (decision 110) moves here from Settings → Instagram, which now says where they went. Find posts, on a
        network the extension doesn't work on its own, and Facebook's download file (**Old friends and chats**) move
        here from Today and Friends. The network picker narrows the cards.
      - **On the phone,** People's views are a row that scrolls at the top of each list, with Left alone's row under
        it; a view replaces the screen. The friends lists come to the phone (`?view=friends&show=…`), each row with
        the person's name opening the sheet, how they fit, since when, the group they were found in, and a friend's
        Keep switch; so does Find people (`?view=find`), with Accounts like yours on it, and Results person by person,
        the latest first, each step with when. Only the old Activity stays on the web (`ui.phone.web`).
      - The words for the rows (`friendSinceWords`, `FRIEND_EMPTY`, `activityStepsOf`, the panel's) are core's, so the
        web and the phone say the same.

129.  **Social Outreach, rearranged, part 3: Settings, Set up and Run now** (Chris, 29 Oct 2026, the same picks).
      Decision 127's last part, on the web and the phone together. No migration, and no command or query changed.
      - **Settings in four groups:** **You** (the person's own settings, which was General), **Networks** (one page
        for each), **This computer** (Your computer and its computers), and for owners and admins **Owners**: Team and
        Start fresh (`SETTINGS_PART_KEYS` and `SETTINGS_WORDS.menu` in core's `settings-parts.ts`). Groups with nothing in them aren't shown.
      - **Team** (`/settings/team`, the phone's `?part=team`) gathers what owners and admins set for everyone, which
        was spread over General and each network's page: **Your people**, each with their training wheels ("4 of 25
        OK’d · 3 days to go") and End now, and Their settings, which opens that person's You with a bar saying whose
        they are and Back to yours (in place of the Settings for picker); then **For your team** (what people may pick,
        the defaults, the countries, the extension's link and the business's settings); then each network's say for
        the team, all on one page. You and each network's page say what moved there, with a button to it.
      - **Set up is a page** (`/set-up`, the phone's `?view=setup`), first in the menu while anything's left and the
        reminder isn't hidden (`setUpInMenu` in core's `set-up-page.ts`), with "6 of 9" beside it (`setupDoneOf`:
        every step but the optional ones, each network's counted; the web registry's `navRow`, which any add-on can
        declare, lets a page's row decide whether it shows). It has the next step with Carry on, every step where it
        stands, Set up again, and **Get ready** on each network the person works, which was a card on Today. Today
        keeps one line while something holds the day or advice is left (`todayReadyWords`), opening Set up. Once
        it's gone from the menu, Settings → You opens it. The setup itself stays at `/setup`.
      - **Which openers work moves to Results,** after its cards, with **Works best so far** on the one with the most
        replies for what was sent once two in the playbook now have had at least 5 sends (`bestOpenerOf`, `FAIR_TRY`).
        The phone's Results has it too.
      - **Run now:** the jobs a person can ask the computer for, which were buttons on Friends, Chats and Groups, are
        a **Run now** menu at the top of People and Find people, on the network picked (`RUN_NOW_ON` in core's
        `run-now.ts`), and all of them, network by network, on Settings → Your computer (`RUN_NOW_ALL`), above what was
        asked. Group search and Save a group by its link stay on Groups. On the phone, Your computer has every job.

130.  **Marking someone a potential partner** (Chris, 30 Oct 2026, "1a 2a 3a 4a 5b 6a 7a 8a"). "need to be able to mark
      people as potential partners, this should then change the messages to be more in the realm of trying to start a
      potential partnership vs a pitch to demo although it can still lead to a demo." Migration
      `20261027020500_outreach_marked_partners`: `partners.marked_at` and `checks.partner_hint`.
      - **Potential partner** in anyone's person menu (decision 91), on the web and the phone, once their marks come
        (`outreach.partner.potential`, risk 1, the Assistant's `outreach_potential_partner` on a Confirm card). It puts
        them on the person's own Partners list at Found, marked (`marked_at`), with `partner_found_at` set, and sets
        aside the customer messages waiting for anyone's OK for them (`CUSTOMER_SEND_KINDS`). Never for the person
        themselves, nor anyone on Don't pitch or Never contact or a twin of one (`notNever`), and the menu doesn't
        offer it while they're on either. Someone already on the list is only marked.
      - **The AI reads them first:** the next Find partners read (`outreach.partners.next`) puts the marked ones before
        any it found, then `outreach.partner.look` and the worker's check (`PARTNER_MARKED_ASK`) say what kind of
        partner they are and who listens to them, so the messages fit. The mark wins: an AI "not" stays maybe, and the
        stage never moves. Until it has read them, the kind is guessed from what's known (runs a group, followers).
      - **The same steps as anyone found:** a like first, the ask a day later, even when they already chat, and the
        marked ones go first within the same 3 asks a day (`partnerToday`, which says "You marked them" as the why).
      - **It can still lead to a demo:** the details and replies for someone marked carry `PARTNER_DEMO_TASK` (when
        they show interest or ask how it works, the call can also be a quick demo, partnering first) and a link to the
        partner playbook's calendar, or else any playbook's. A call booked through it is Call booked on the Partners
        list and a demo (`demos`, how `link`), with a lead as decision 105 says.
      - **Not a partner after all** in the same menu takes them off the list and back on customer messages where they
        were, and sets aside their waiting partner messages (`offTheList`, as the Partners list's own mark does). Not
        for someone made a partner, who's changed on the Partners list.
      - **The AI suggests some:** when a customer check thinks someone looks more like a partner (an agency or
        consultant serving the business's customers, a coach or creator with a following of them, a group's admin),
        it says why in one line (`partner`, kept as `checks.partner_hint`). Their card on Today and their person menu
        say so, with a **Potential partner** button. The person decides.

131.  **Each person kept by their network's own id** (Chris, 30 Oct 2026, extension 0.115.0). "if other platforms use
      profile ids we should use those as well because they don’t change but usernames and names do." Facebook's number
      is decision 26's 0.114.1 note. No migration: `profiles.platform_id` was there from the start.
      - **Kept from a check:** `outreach.check.look` takes `seen`, who the page showed with every key it gave. When the
        page showed the key someone is kept by, the other one is kept too (`keysSeen`): LinkedIn's member id from the
        profile's top card, Alignable's business id and its address in its town. Never from a page that wasn't theirs
        (`missing`), and never a key another profile here has: those two stay as they are.
      - **Gone by first:** Today's items carry `platformId`. LinkedIn's runner goes by the member id when both links
        have the same kind of it (`sameMember`; Sales Navigator's "ACwAA…" and LinkedIn's "ACoAA…" differ, so those go
        by the name in the address), takes a kept conversation linking by that id as theirs without a look at their
        profile, and opens their profile by id once when the name in their kept address shows someone else or nobody.
        Alignable's runner goes straight to the conversation by the business id kept.
      - **Instagram stays by the name in an account's address:** its links show no id. Reading one from the page's
        code was left out, as it also holds the person's own; its chats are kept by their own key.
132.  **Retry, and Retry all, spaced out like a person** (Chris, 30 Oct 2026, extension 0.116.0). "need a retry button,
      when it does retry it shouldn't all send at the same time it should space them out."
      - **Where:** on Steps it needs you for (web, phone, and the Assistant's `outreach_retry_messages`, on a Confirm
        card), each message or comment that didn't go has **Retry**; with two or more listed, **Retry all**. Steps that
        aren't a send (a friend request, a like) come back on the list on their own another day, so they have none
        (decision 145 gives every step Retry).
      - **What it does:** `outreach.send.retry` makes a new send, OK'd as it was, and marks the step done; one that
        can't go again is handed back as a new step. A new send, not the old one again, as the extension tries each
        send once a day by its own id. A comment's post, set aside when it didn't go, goes back on the list unless the
        person set it aside since. One with a newer message to them waiting already, or that went since, is passed
        over and said.
      - **Spaced out:** the oldest goes first, now; each next one waits 3 to 7 minutes after the one before, at random
        (`sends.not_before`, migration 20261027020600, `RETRY_GAP_MINUTES`). Till its time its person is off Today's
        list, and Today says when the next may go on that network (`retryAt`), so a runner with nothing else to do
        looks again then. Each runner still does one thing at a time at its network's pace, so they never go at once.
      - **Fewer false alarms first** (the owner's sends of 30 Oct 2026, on 0.114.0): LinkedIn and Alignable said
        "didn't take the message" of messages that were in the conversation, as LinkedIn drew the box afresh and
        Alignable left the writing in it. A message went once the box empties or once what was typed shows once more
        in the conversation (`timesShown`), and what's left in the box is taken out. On LinkedIn's newer messaging,
        the new conversation Message opens loads in the interop frame, so it waits up to 15 seconds for the box, and
        takes the box as theirs by the card over it linking to them, as the address may name them by the other kind of
        member id: only a card or an id of the same kind naming someone else stops it.

133.  **Replies seen by name, and answered any time** (Chris, 30 Oct 2026, extension **0.117.0**). A prospect's Instagram
      reply got no draft: it was seen only when Chris opened the chat. "check to make sure we don't have this
      issue with the other platforms as well." Then: "it should always be checking for new messages and always respond
      in real time it just shouldn't send out new messages if it's not in the working time."
      - **Why it was missed.** Instagram's list of chats is buttons that link to no chat (the owner's Checks of 21 and
        28 Oct: none of 15 rows did), and decision 22's reader kept only a row with a chat's id, so from 0.113.0 the
        messages page kept open (decision 125) never saw a reply on Instagram: one waited for the once-a-day chats
        read, or for the person to open the chat. LinkedIn's newer list links to no conversation either (the owner's
        Check LinkedIn of 29 Oct), so there only the conversation open on the page was seen. Facebook's list links each
        chat by its number, and Alignable's is compared line by line (decision 125), so those were never short.
      - **By name** (`networks/instagram/replies.ts`, `networks/linkedin/replies.ts`, `listedRows`). A row whose last
        line is theirs goes by the name it shows, with no chat id or profile, never what they wrote: never "You: …", a
        reaction, Instagram's "Active 2h ago" or "Seen", an InMail, an ad, LinkedIn itself or a group. HandsFreeOS
        (`outreach.replies.note`) takes one only when exactly one person the person messaged on that network goes by
        it (their name, the name in their address, or the name their chat is kept under), and keeps the reply with the
        chat the person's message went in, so the runner opens it to read before it drafts. Two of that name: neither.
        No migration.
      - **Answered any time** (`answersAnyTime`, `ANSWERING`, `lookOutsideAt` in `src/auto/plan.ts`). Outside the
        working hours, with nothing pressed, each network's runner still drafts a reply to someone who wrote back, at
        once, and sends one the person OK'd (or that goes on its own as Replies says). Nothing new goes: no first
        message, follow-up, reconnect, like or request, OK'd or not, till the hours start. While a reply waits for an
        OK it looks again every 2 minutes, and a message tried again (decision 132) wakes it at its turn, since a reply
        tried again goes any time too; else it sleeps till the hours. Stop for today, a warning, noting off and an
        ask in line still stop it, as in the hours.

134.  **The AI reads where the conversation is** (Chris, 30 Oct 2026). "Social Outreach AI needs to be aware of the
      context of the conversation that has been had. This person said they don’t need a crm and I sent a message back
      saying if that changes let me know and now the ai is trying to still pitch them again." The draft in the
      screenshot was a reply written hours before, to their message before the chat moved on: it was still waiting for
      an OK beside the chat as it is now, and a newer reply was never drafted while it waited (one open send a person
      and kind).
      Migration `20261027020700_outreach_drafts_the_chat_moves`: the person may delete their own drafts never OK'd.
      - **A draft goes once the chat moves on:** when a read of a chat (`outreach.chats.collect`) shows a last message
        none of those kept, by who wrote it and its words (`movedOn`, never by the times a read gave it), a draft for
        them still waiting for an OK is deleted (`DRAFTS_THE_CHAT_MOVES`: an answer, a nudge, the next step, a first
        message), and the next look drafts again from the chat as it is now, or not at all when the person answered
        them. A page read again as it was, or scrolled up, changes nothing. An OK'd draft stays theirs to send, and a
        demo's reminder, another time after a no-show and a birthday or new-job note stay: they're about a day.
      - **Never pitched after a no:** a reply, a follow-up or a check-in to someone who said no or not now (their
        answer kept for the conversation, their chat read as `not_interested`, or marked not a fit) is told so, with
        why, and carries no link and none of the playbook's conversation questions (`declinedLine`), until a chat read
        says they came round (`ready`) or they say yes, which drafts the next step as before.
      - **The whole chat, not the last line:** a reply's task says to read the whole chat first and answer where it is
        now; the rules say never to ask what the chat already answered, nor bring back what they turned down. A chat
        that has come to a close gets one short, warm sign-off at most, with no question, pitch or link.
      - **A closed chat gets no reply and no follow-up:** a chat's read gives no next step once the chat has come to a
        close (they said no or not now, the owner said that's fine, and their last message only signs off), and says
        what to answer when there is something. Today lists no reply for a chat read as `not_interested` with no next
        step (`closedChat`), and no follow-up in a chat read as `not_interested`.
      - **A reply the extension saw is answered by hand too:** it leaves Today once their chat, read after it was seen,
        ends with the person's own message, or reads as come to a close. Before, only a message the extension noted
        took it off.

135.  **Sends that couldn't find where to write, found** (Chris, 30 Oct 2026, extension **0.117.1**). "still getting
      failed messages being sent. investigate why and fix". On 0.117.0, every LinkedIn message through Message on a
      profile said "couldn't find the box to write in" (none had gone in six days), and Instagram messages to some
      followers said "couldn't find Message on their account".
      - **LinkedIn's new conversation, looked at as it turns up** (`writeMessage`, `messageBoxFor` in
        `src/networks/linkedin/auto.ts`). Message on a profile now takes the tab to the new conversation's page
        (/messaging/thread/new/?recipient=…, drawn in the interop frame) only once LinkedIn has loaded its messaging,
        which can be after the runner's pause, more so in a window behind another. The look kept the profile's address
        it began with, so it never took that page's box for theirs. Now each look goes by the address as it is then,
        and waits up to 15 seconds after a Message that's a link. Owner's outlines of 30 Oct 2026.
      - **Theirs by whom Message named.** When they've written before, the page shows their past messages over the box
        instead of a card about them. Their profile's Message is a link naming whom it's to (`recipient`), and the new
        conversation's address names the same: a box on a page whose address names whom the Message the runner pressed
        named is theirs (`openMessage` says the link, the runner passes it with the message as `opened`), whatever way
        LinkedIn writes it, and that, not an id read off their profile, says who it's to. A card linking to someone
        else still stops it.
      - **Followed back on Instagram first** (Chris: "Follow back, then message"; `followBack` in
        `src/auto/instagram.ts`). Instagram shows Message only on accounts the person follows, and followers count as
        friends there, so a follower not followed back had only Follow Back. When their account shows no Message and
        they follow the person, the runner presses Follow Back, checks it says Following, notes it as a follow (it
        counts toward the day's follows), then presses Message. Someone who doesn't follow the person isn't followed,
        and a private account (Requested) waits for them, each with its reason.
      - **Alignable's new Messages page** (extension **0.117.2**; `chatHeader` and `MESSAGE_SEND` in
        `src/networks/alignable/read.ts`). Since midday on 30 Oct 2026, Alignable draws a conversation's header with no
        test id of its own and its Send as `messaging-send-desktop`, so every Alignable message said "Alignable showed a
        different conversation". The conversation's header is now the first header on the way up from its box to write
        in, never Messages' list's nor the site's menu, and either Send counts. No migration.

136.  **The AI decides the friend requests the person gets** (Chris, 30 Oct 2026, "1a 2a 3a 4a 5c" on
      questions-30-oct-requests.md, extension **0.118.0**). "we still need that feature that decides if we should
      accept the friend requests or not and does it based on the playbooks etc". Friend requests to decide showed 36
      with only Open and Leave it: who fit was a keyword match on the lines Facebook's list showed (decision 30), which
      never read anyone's profile, so almost nobody fit, and LinkedIn's and Alignable's were never answered at all.
      Migration `20261027020900_outreach_request_answers`: a check `via` of `request`, the AI's answer on the check
      (`request_answer`, `request_why`), the person's press on the request (`friends.answer`, `answer_at`), and
      `private.outreach_request_reads`, through which the team view counts a colleague's requests (a check is its
      person's own), never with why.
      - **The AI reads each one** (1a, `REQUEST_CHECK_SYSTEM`, `requestCheckPrompt`): someone who sent a request the
        person hasn't answered, set aside or pressed on is next to check right after a Research press (`checks.next`'s
        reason `request`, `asksMe`), and once more if they were checked before without it. The worker asks the usual
        read and what to do with their request, with the mutual friends and where the business reaches (`reachesWords`):
        **Confirm** a likely customer or partner, or a real person with 10 or more mutual friends
        (`REQUEST_MUTUAL_YES`) who isn't a clear no; **Delete** a clear no (fake or spammy, sells the same, a playbook
        says to leave them, lives outside where the business reaches), or nothing pointing to them with fewer than 10
        mutual friends; **Not sure** when it's close. Its line on why is kept beside it. Not while the person confirms
        or deletes them all (`readsRequests`), when what it says changes nothing.
      - **The five choices, renamed and powered by it** (3a, `REQUEST_MODES`, `requestAnswerOf`): leave them all to
        me; **let the AI confirm the good ones, and leave the rest to me** (as it starts); **let the AI decide**:
        confirm the good ones and delete the rest; confirm them all; delete them all. Its Confirm goes on Today as
        **Confirm their request** with its why, its Delete with the day's deletes (decision 121) only under "let the AI
        decide" and only with a playbook in use, and its Not sure (and a Delete it may not do) waits for the person.
        Before it has read someone, a keyword fit still confirms, as decision 30 had it.
      - **Not sure waits with why, and Confirm and Delete** (2a): Friend requests to decide says "The AI says delete:
        …", "The AI isn't sure: …", or that it hasn't read or couldn't read their profile, and adds **Confirm** and
        **Delete** beside Leave it, on the web and the phone, the one the AI said standing out
        (`outreach.request.answer`, risk 2, the Assistant's on a Confirm card, refused for anyone on Never contact). A
        press goes first whatever the person picked, even under "leave them all to me": Confirm on Today ("You pressed
        Confirm"), Delete with the day's deletes, even someone kept. One the AI would delete but never deletes says
        why (`REQUEST_KEPT`).
      - **The waiting ones first** (4a): the 36 already waiting are read before anyone else but those the person
        pressed Research on, the most mutual friends first, in the day's room for checks; a new one waits off the list
        a day for its read (`REQUEST_READ_DAYS`), then shows saying the AI hasn't read it. With no playbook in use
        nothing waits off the list.
      - **On every network that has requests** (5c, `answersRequests`): Facebook as before; **LinkedIn**, where the
        runner opens the sender's profile and presses Accept in its top card (`answerInvitation`), and ignores one
        with Ignore (under More when it's there, and the box's own Ignore when LinkedIn asks) with the day's deletes
        (`jobs/linkedin/ignore.ts`); **Alignable**, where it finds the business's row on My Network's Requests and
        presses Accept, or Decline or Ignore (`networks/alignable/answer.ts`, `jobs/alignable/answer.ts`). Both note each answer as
        Facebook's do. Instagram's follows wait for nobody. LinkedIn's and Alignable's start confirming on their own
        under the same choice, so the AI's yeses there go once 0.118.0 runs.
137.  **First messages: one short question that makes them curious** (Chris, 30 Oct 2026: "i want the first message to
      the contacts to be more straight forward but bring about curiosity", with "If i had something that could make you
      more money while saving you time in your [insert niche] business would you be interested", the niche photography
      or roofing). This replaces decision 65's first message, which asked whether they'd be open to the outcome, said
      more info would follow, and put a line about them first. No migration, and no new extension. Since decision 152
      the question opens "Hey" and their first name and names what the offer is, and Reconnect asks it too.
      - **The shape** (`FIRST_MESSAGE_SHAPE`, `FIRST_MESSAGE_EXAMPLE` in `conversation.ts`): one question, under 30
        words, in the owner's words: the owner has something that could make them more money while saving them time,
        in their kind of business, and would they be interested. Nothing goes before or after it: no greeting, no line
        about them, no promise of more info, and never what the thing is, its name, a link or the price. It says only
        what the offer really does (Chris asked the same day about businesses that sell SEO or credit repair): an offer
        that doesn't make money or save time says what it does get them ("bring more customers to your roofing business
        from Google", "help raise your credit score"), and one for people rather than businesses leaves out "in your …
        business".
      - **Their kind of business** (`THEIR_KIND` in `today.ts`) comes from what's known of them, as they'd say it
        (roofing, real estate, photography): the one the offer fits best when they run more than one, their line of
        work when they work for someone else ("as a realtor"), and "your business" when nothing shows it. Never guessed
        from the playbook.
      - **Every first message:** Today's drafts (`TASK.opener`), the one text to someone's Requests on Instagram
        (`REQUESTS_TASK`), and Your messages' first samples, written or written again. A first message is one text,
        whatever the person's voice says about splitting. Replies, follow-ups, Reconnect and partners' messages are as
        before.
      - **Openers still take turns** (decision 23): a playbook's AI style now only words the question ("Say it could
        make them more money while saving them time"), never adds a line, and the ready-made playbooks' styles, the
        suggestions and the AI's playbook help are written that way. A playbook saved before keeps its styles; one that
        asks for a line about them is followed only as far as one short question allows. The business's own openers
        still go as written, and the person's own first message in Your messages is still kept close to.
138.  **Every job gets its turn, and full speed when the person says** (Chris, 31 Oct 2026, "Fix it all, full speed
      Monday", extension **0.119.0**). "Why didn't we reach any of the goals", with Friday 30 Oct's numbers: Facebook 1
      of 10 requests, 0 of 20 likes, 0 of 7 comments; LinkedIn nothing; Instagram 1 of 10 follows; Alignable 0 of 7
      requests. And: "unless it needs to be in order such as the like then the request all of the tasks should be
      independent… comments work even if likes don't or messages work even if comments don't". No migration.
      - **Jobs take turns** (`inTurns`, `laneOf` in `src/auto/plan.ts`). Replies, the messages the person OK'd and
        what waits on the person still go first. The rest is a line per job (confirming requests, friend requests,
        warm-up likes, comments, partners, messages to write), and the job tried least today goes next, ties in the old
        order. A warm-up like still comes before its own friend request; nothing else waits on another job, so a
        network whose likes keep failing still sends its requests, comments and messages.
      - **A failed warm-up counts** (`warmUpLeft` in `ops/today.ts`). A like that couldn't be done marks their request
        ready (`outreach.warm_up.missed`), but wasn't counted against the day's likes, so Today kept adding new
        warm-ups ahead of the ready requests all day (Facebook tried 45 against 20 likes). Today's warm-ups now leave
        room for those missed today.
      - **Facebook's new Like** (`likeStateOf`, `LIKE_HOOK` in `networks/facebook/posts.ts`). Since 30 Oct, Like is
        "React with Like to …'s post", marked `data-ad-rendering-role="like_button"`, and posts scrolled past are swapped
        for stand-ins (`data-virtualized`). The runner reads either label, presses only a Like it can tell isn't
        pressed, and, when the post it picked was swapped out, scrolls back from the top a screen at a time to find it
        again (`pickedAgain`). Owner's outlines of 31 Oct 2026.
      - **LinkedIn's Copy link to post, caught more ways** (`catchCopiesIn` in `networks/copies.ts`,
        `postLinkIn` and `toastLinks` in `networks/linkedin/post-links.ts`): in every frame of the tab, through the
        clipboard's own writing and a copy event's data, and from the post link in the "Link copied" note LinkedIn shows.
      - **Alignable members from the group's Directory** (`membersPage` in `networks/alignable/read.ts`): Alignable
        moved a group's members to /biz/groups/<group>/members.
      - **Comments on owners' own posts** (`POST_CHECK_SYSTEM` in `posts.ts`, `COMMENT_RULES` and `TASK.comment` in
        `today.ts`). The post check only passed posts asking for help or inviting replies, so none of 175 posts since
        23 Oct passed. A post by someone a playbook is for, about their own work (a job finished, a win, a tip, a photo
        of their work, even promoting their own business), now passes too, and its comment says something genuine and
        specific about what they shared, with nothing about the business: no pitch, no link.
      - **Full speed on a network** (`fullSpeed` in each network's choices, `halvedNow` in `automation.ts`): a switch
        under Your limits on each network's page in Settings, on the web and the phone, gives the person's full daily
        limits there at once, without the half limits for their first weeks (decision 96) or for training wheels.
        Training wheels still make every message wait for an OK, and a warning from the network still halves the limits
        for a week. Off to start; the owner turns it on per network.
      - **LinkedIn's short links followed** (`postUrlOfShort` in `src/jobs/linkedin/short-links.ts`, `withLinks` in
        `jobs/linkedin/posts.ts`). Copy link to post now gives `https://lnkd.in/p/<code>`. The extension's background
        follows it (no cookies) to the post's own address; one that leads nowhere is dropped and said on the job.
        The extension asks for `https://lnkd.in/*` for this.
      - **Facebook group posts' links filled in** (`pointAtTimes` in `networks/facebook/browse.ts`, `readPointed` in
        `jobs/posts.ts`). A group feed's time links say only `?…` until the mouse goes over them; the runner points at
        each visible one, waits `POINT_MS`, then reads the feed. Owner's check of 31 Oct 2026.
139.  **Every day, with new messages on working days only** (Chris, 31 Oct 2026, "it can still do everything all week
      everyday of the week but the days it's limited sending new messages are the days i put in the settings which are
      currently m-f", answered "1a 2a 3a"; extension **0.119.0**, with decision 138). No migration.
      - **Keep working on other days** (`WorkingHours.everyDay`, `worksEveryDay`, `workHours` in `automation.ts`), a
        switch under Working hours, on the web and the phone, on to start (a setting saved before has none, which counts
        as on). Kept in `automation.every_day` since migration `20261027034100_outreach_keep_working_on_other_days` (22
        Nov 2026: until then a save dropped it, so turning it off didn't stick); the settings read it back only when
        it's off, and hours sent without it keep the kept one. On, each network works every day in the same start and
        end hours: `workHours` gives all seven days to `workWindow`, `nextInHours`, `networkDay`, `nextStart` and the
        waiting words. Off, it's the ticked days only, as before.
      - **New messages wait for a ticked day** (`WORK_DAY_KINDS`, `newMessagesWait` in `automation.ts`): first
        messages, Reconnect, follow-ups, check-ins and partner asks and their follow-ups. Today says so on a day off
        (`newMessagesWait`, `W.newMessagesWait`) and `workLeft` in `src/auto/plan.ts` leaves those drafts and sends for
        the next ticked day. Likes, friend requests, comments, confirming requests and replies go on. So do the pitch or
        video after a yes, demo reminders and rebooking (the conversation is already going), and birthday and new job
        notes (they belong to their day).
      - **The daily first-message goal still counts ticked days only** (`readiness.ts` reads `hours.days`).
140.  **Everything it does, counted, and a ticker of what it's doing now** (Chris, 31 Oct 2026: "we should have a
      counter of all the activities it's done that day, week, month. showing each platform and all together… also a
      live activity feed that shows what it's doing that very second kind of like a ticker you see at the bottom of a
      tv screen", answered "all of your picks"; extension **0.120.0**, migration `20261027021500_outreach_tallies`).
      The picks:
      - **Everything, in groups** (`TALLY_GROUPS`, `TALLY_KINDS` and `tallyLabel` in `tallies.ts`): Reached out
        (requests, likes, comments, messages, recommendations, requests accepted, posts put up), Looked at (profiles,
        posts, chats, new people found, people read from the person's lists, birthdays and news, events), Groups
        (looked at, joined, members read, the person's groups read), Tidied up (old requests cancelled, friends removed,
        requests turned down) and Written by the AI (messages and comments drafted). Each group opens to its lines, in
        each network's own words. Requests, likes, comments, messages, profiles and posts show even at 0.
      - **Only what it does on its own.** Each save that says the extension did something adds to the person's count
        for the business's day, network and kind (`tally` in `ops/tallies.ts`), in the save's own transaction, so a
        refused save counts nothing and older builds count too. What the person did themselves isn't counted:
        `outreach.touch.save` and `outreach.friend.note` count only with `auto` (the extension's confirms, tidying and
        answers say so from 0.120.0), and a helpful post only when the extension put it up. A message counts once, when
        its touch is saved, never again at `outreach.send.done`.
      - **Today, this week from Monday, this month from the 1st** (`countPeriodStart`), on the business's calendar.
      - **At the top of Today**, on the web and the phone (`counters.tsx` in each), with Today, This week and This
        month, All networks and a tab for each network worked or counted, going up live: the web asks again each time
        the person's computer says something and every minute; the phone every 15 seconds while Today is the screen in
        view (`COUNTS_ASK_SECONDS`). It was every 5, as often as the ticker; Chris's yes to the speed audit's choice 7
        on 24 Nov 2026 ("They refresh every 15 to 30 seconds, not every 5") made it 15. The ticker's own pace stayed.
      - **The ticker along the bottom of every Social Outreach page** (`ticker.tsx` on the web; the route's layout on
        the phone): a Live dot, what the computer is doing now, then today's newest 12 steps going past like a TV's news
        line (`tickerOf`, `outreach.ticker`, a lighter read than `outreach.live`). It holds still while pointed at,
        focused or tapped, has Pause, and stands still for reduced motion, where the steps scroll by hand. The setup's
        own full-screen steps don't have it.
      - **The phone asks only from the screen in view** (the speed audit, 24 Nov 2026). Its screens stay alive under
        another screen and on a tab that isn't picked, and from there the ticker, the counters, the live answers and
        the asks went on asking, about 34 times a minute, and the ticker went on telling the computer it was watched.
        Now a route says whether it's the one in view (`RouteInView` in the phone's `src/lib/in-view.tsx`), and
        `useLiveAnswer` passes its rounds over until it is, asking at once on the way back if a round's time went by.
        The ticker says it's watched only then too, so the computer goes back to its slower pace a minute and a half
        after the person looks elsewhere.
      - **About 5 seconds while a ticker is on screen, about a minute otherwise.** A ticker says so every minute
        (`outreach.live.watch`, `computers.watched_until` for 90 seconds). Meanwhile each beat's answer says `watched`
        and the extension sends a line alone every 4 seconds (`WATCHED_LINE_SECONDS`) instead of every 20, and the
        server passes it on as often instead of every 45. The first watch tells the extension at once
        (`outreach.live.watched`), so it speeds up without waiting for its minute's beat. A line alone told for a
        ticker goes out as `outreach_line`, not `outreach_computer`, so Set up isn't drawn again every few seconds and
        the person's other computers don't beat for it.
      - **Owners and admins see the team's**, all together and person by person (`everyone`, refused to anyone else
        with `outreach_counts_everyone`); counts hold no names, so the database lets managers read everyone's rows and
        each person write only their own. Each person's ticker shows only their own computer.
      - **From zero on the day it goes live**: nothing is worked out from before. A stretch that began earlier says
        "Counted since Oct 31." (`countedSinceWords`). Counts are kept 400 days (`TALLY_KEEP_DAYS`, the worker's
        nightly prune).

141.  **Comments that sound like an expert, on posts that fit the playbook** (Chris, 1 Nov 2026: "the comments that
      the social outreach extension is suggesting are very robotic and don’t make me sound like an expert in my field.
      the posts we respond to should be related to the playbook so it should be searching for posts using keywords and
      phrases related. also when it shows the suggested comment it should show a more option to show the whole post
      instead of cutting it off"), answered "1a 2a 3b 4b 5b"; extension **0.121.0**, data version **9**, no migration.
      What was wrong, from the live counts of the 5 days before: every comment waiting was on Instagram or LinkedIn,
      on a post found by search, and the hashtags that found the most "good" posts were the trades' own
      (#electriciansofinstagram, #roofingcontractor), while "too many leads" found none. The post check called a job
      photo by someone the playbook is for good, the comment ask said to praise it "as a friendly local would", and
      the AI's words were written for who the playbook is for, not its topic. The picks:
      - **Only posts about the playbook's topic get comments** (1a). The post check (`POST_CHECK_SYSTEM` in `posts.ts`)
        calls a post good only when it's about a playbook's problem, what the offer helps with, or running and growing
        that kind of business: asking for help or a recommendation the offer answers, struggling with or complaining
        about the problem, asking how others handle it, or a tip on it. A post that only shows the writer's work (a job
        done, a photo, a win, an ad) isn't, however well they fit: the check says `fits` instead, so the writer is
        still found, liked and followed (decision 123), with no comment. The check is told each playbook's niche and
        problem as well as its offer and who it's for.
      - **The AI's words are written again, around the topic** (2a). `FIND_WORDS_SYSTEM` (`topics.ts`) writes the
        hashtags and phrases for the problem the business solves, what it helps with and running that kind of
        business, never posts that only show the work; at most three local hashtags; the business-owner hashtags that
        are about anything (#smallbusiness, #entrepreneur and the like) are dropped as noise. Data version 9
        (`upgradePlaybookDetails`) lets go of the Instagram and LinkedIn lists the AI wrote before, even ones the person
        changed since, as the owner chose; a list the person emptied stays empty, their own words stay, and
        Alignable's kinds of business stay. The worker's data step 9 queues the business's words write at once, so the
        new words come in minutes, at the usual cost of one AI ask per playbook.
      - **Comments sound like a peer who knows the field** (3b). The comment ask (`TASK.comment`, `COMMENT_RULES` in
        `today.ts`) is the owner's public comment "as someone who knows this field well talking to a peer": one
        specific, useful point that builds on the post (a tip, what works, a common mistake, a rule of thumb) from what
        the business knows and the playbook. When they asked for help with what the business does, it may say in a few
        words that it's what they do, with no hard pitch and no link unless they asked (never a link where comments
        wait to be posted). Never open with praise or thanks, never repeat the post back, never sound like a fan, a
        brand or an ad, and never invent experience, numbers or results. Under 50 words, and Instagram's 30. A draft
        that still opens with a sentence of stock praise ("Great post!", "Love this, Sam!", "So true.") has it taken
        off (`withoutStockPraise`), and a draft with nothing left after it isn't offered. Comments already waiting stay
        until they're OK'd or skipped, and good posts leave Today after 7 days.
      - **No Comments part in Your messages** (4b): the voice is in the ask, the same for every business.
      - **Facebook searches its posts with the playbook's phrases** (5b). A customers' playbook on Facebook has a new
        list, **Words to search Facebook’s posts with** (`facebookSearches`, `FIND_WORDS_PARTS.facebook`, 8 to 12
        phrases of up to 4 words, like "missed calls" or "anyone use a CRM"), written by the AI with the others and the
        person's to change on the web and the phone; every ready-made playbook (CRM demos too) has its own. Each day the
        extension's Find posts, after the groups (or with none), searches Facebook's posts with 5 of them in turn,
        recent posts first, three screens each (`searchPosts` in `src/jobs/posts.ts`), and sends them in no group,
        found by search, with the phrase (`PostsSaveInput` lets Facebook have no group only then). A post found with a
        playbook's own phrase goes to the AI's check whatever its words say; one older than a week is left out. Unlike
        LinkedIn, Facebook's search never falls back on the signs' words: no phrases, no search. Today says "On
        Facebook" for such a post, and the comment ask says they posted it on Facebook.
      - **More on a post cut short.** Today shows a post's first 280 characters (`TODAY_POST_MOST`) and Waiting for you
        a comment's first 200 (`SEND_POST_MOST`), as before; when that cuts it short, **More** right after the words
        shows the whole post in place (all of it HandsFreeOS kept, up to `POST_TEXT_MOST`), and **Less** folds it back,
        on the web and the phone (`post-quote.tsx` in each). Both answers carry the whole post as `postWhole` beside
        `post`, only when `post` was cut (`postParts` in `sends.ts`), so phones from before it show the start alone, as
        they did. An answer to a comment on the person's own post (`warm_lead`) does the same with the comment.

142.  **When a step doesn't go, the AI helper looks, and the report says why** (Chris, 1 Nov 2026: "it failed to like a
      post and send a connection request. anytime that happens it should send a report of the outline of the page and
      preferably a screenshot in the admin section as a failure report of some kind so we can investigate and fix",
      then "build/copy the claude extension into social outreach so it can handle it on its own. the ai usage will
      just get charged to the hfos customer", "not just clears the way because sometimes it could just be a layout
      difference between what is there and what the extension expected. so if that’s the case it should identify that
      and then put that in the report", "sometimes things are in a different place for different seemingly
      inconsistent reasons so the extension needs to be able to handle the buttons/layout being different in a number
      of different ways", and "forget the screenshot"), answered "all your picks" (1b 2a 3b); extension **0.122.0**,
      migration `20261027021700_problem_reports_helper_and_learned_ways.sql`. Every step that didn't go already sent a
      problem report with the page's outline (decisions 74 and 75); what was missing was why, and anything that could
      fix it on the spot. No screenshots: the helper works from a view of the page, as the outline does.
      - **The helper's view** (`src/networks/helper-view.ts`): the page as numbered lines, what's on top first (a box,
        a menu), then the page, its top bar left out: each control's kind, the network's own words on it, and where a
        link goes, masked as the outline masks it. Everything a person wrote is "[2 words]", and the person the step is
        for is "(their name)": their name never leaves the computer. At most 24,000 characters.
      - **It looks a move at a time** (`src/auto/helper.ts`, the worker's `outreach.helper.look`, core's
        `addons/outreach/helper.ts`). The AI says what it sees (`in_the_way`, `moved`, `refused`, `warning`,
        `unclear`), in a sentence of the network's words, and one move: click, scroll, Escape, wait, or press. At most 8
        moves a step and 80 looks a day on a computer, every network together; each look is the add-on's AI use,
        charged to the business like any other, and without the AI (its limit, the balance, busy) the step is reported
        as before. Core checks every move against the view before the tab takes it: a click only clears the way, never
        on anything that takes a step or changes something (`NEVER_CLEAR`: Like, Send, Message, Remove, Follow, Post,
        Pay and the like), never a link to another page; a press is the step's own button alone (`HELPER_BUTTONS`,
        `mayPress`), never one for someone else (a name that isn't theirs on it), never off the network.
      - **Where it presses** (2a). Inside a step, once the runner checked the page is the person's: Facebook's Add
        friend and Confirm, LinkedIn's Connect (and the invitation box sent as it is, as before) and Accept,
        Instagram's Follow, and Alignable's Connect (also when their page still shows Connect after the press). The
        step's own check then says whether it went, and the report says **Done by the AI helper**. Never a message, a
        comment or a removal, and never a like: the runner can't tell the helper which post the AI picked, so a like
        that didn't go gets its look (`look`) and is reported, never pressed. Anywhere else (a different page, a step
        handed over) the helper only clears the way and says; when it cleared something, a step on Today's list is
        tried once more, never a message (it could go twice), and one that goes then is **Fixed itself**.
      - **The report says why** (1b). A step that didn't go sends the runner's own words as its note (their name as
        "(their name)") with the outline and what the helper did: what it sorted it as, what it said, its moves, how it
        ended (`app.problem_reports.helper`, `ProblemHelper`). Admin → Problem reports shows a badge on each ("Layout
        changed · Done by the AI helper"), the helper's findings on the report and in Copy for Claude, and the last 7
        days by step ("12 reports, 3 open · 4 in the way, 2 layout changed"), on the web and the phone. A step handed to
        the person keeps its report's id (`addon_outreach.needs.report_id`), and HandsFreeOS staff who read the reports
        (`platform.health.read`) see **See what it saw** on its Needs you card, on the web and the phone; the business
        never does.
      - **Learned ways** (3b). When the helper pressed the step's button and the step went, how it found it is kept
        across every business (`platform.learned_ways`): the button's tag, role and the network's words on it, the part
        of the page it's in, and the menu it was under. Once a way has worked twice it's trusted, and every computer
        tries the trusted ways for a step before asking the AI, pressing only when exactly one thing on the page fits.
        A trusted way that pressed but didn't make the step go counts as failed. Staff see each way, how often it
        worked and for how many businesses, on Admin → Problem reports → **Learned ways**, and **Set aside** one so no
        computer tries it again (`learned_way.set_removed`), or bring it back. One that hasn't worked in 90 days goes.
        New ways sit beside the extension's own readers, never in place of them: the runner's own way is always tried
        first.

143.  **Comments from the owner's own field, never the poster's trade** (Chris, 1 Nov 2026: "the social outreach
      comments are behaving like I'm an expert in their field not mine. Like saying what to do if a breaker flips
      multiple times or what to do when trying to find a stud, it shouldn't be making these types of comments it should
      be making marketing or automation or ai or crm expert comments since that's what my field is", then "so the
      types of posts the comments for my field would be is when a business owner or someone is speak or asking about
      ai or automations or crms etc"), answered "1a but keep in mind this is for my business another customer using
      social outreach would be commenting to different types of posts, 2a, 3a"; data version **10**, no migration, no
      new extension. What was wrong: every post still waiting for a comment had been called good before decision 141
      went live (all 72 posts checked after it were not good), and decision 141's comment ask said "as someone who
      knows this field", with no word of whose, so with a playbook for roofers or electricians the AI wrote as one of
      them. The picks:
      - **Only posts about the owner's own field get a comment** (1a), each business's own: what it does and what its
        offer helps with, never the trade of who a playbook is for. The post check (`POST_CHECK_SYSTEM`) says a
        playbook's niche and who it's for say whose posts to look at, never the owner's field; a post about the
        writer's own trade or work (how to do it, a tip for their customers, a job done, a photo, a win, an ad) isn't
        good, however well they fit, and says `fits` instead, so they're still found, liked and followed (decision
        123). Running a business counts only where the post is about the owner's field, so "running and growing that
        kind of business" is gone from the check.
      - **The field comes from the business profile and the offer** (2a): nothing new to fill in. The post check is
        now told the business profile (`<business_profile>`, `briefFromProfile`, read by `businessKnows`), as a draft
        already was (decision 122), beside each playbook's offer and problem. The AI's search words (`FIND_WORDS_SYSTEM`
        in `topics.ts`) are written around the topic in that field too, for words written from now on; words already
        written stay.
      - **Comments from that field, or none** (`TASK.comment`, `COMMENT_RULES`): the owner's public comment is "from
        the owner's own field", never advice about the writer's own trade or work (how to do it, their tools, their
        materials, their customers' questions) unless it's the owner's field too. When the owner's field has nothing
        real to add, the AI writes no drafts, and the extension passes the post by for the day ("the AI had nothing to
        say on it"). The rest of decision 141's voice stays.
      - **The posts an older check called good are checked again** (3a). `sendOldGoodBack` (the worker's
        `posts.ts`) sends back to the AI's check every good post checked before the new check went live
        (`FIELD_CHECK_SINCE`) that a comment could still go on (seen in the last week, not skipped, no comment drafted
        or posted), and queues the check at once: about one AI ask a post. A business with the add-on on never runs a
        data step, so the next posts saved and the day's start do it (data step 10 is it for a reinstall), and Today
        offers no post checked before then meanwhile. Those about the owner's field stay good; the rest leave Today. A
        comment already waiting stays until it's OK'd or skipped.

144.  **Comments that take a stand, and offer a demo when they want help** (Chris, 2 Nov 2026, showing their own comment on
      a post asking for someone to do automations the right way: "You've got it all wrong, you need a crm where you
      don't need to create automations in the first place because it does it for you. I can show you a demo if you're
      interested.", and "these are the style comments i'm referring to. doesn't always have to be this but you should
      understand what i mean"), answered "1a 2a 3a"; no data version, no migration, no new extension. Decision 141's
      peer tip read like every other polite reply under a post. The picks:
      - **A clear stand from the owner's field** (2a, `TASK.comment`, `COMMENT_RULES`): often a bold take on what most
        people get wrong or do the hard way, and how the owner's way does it instead; sometimes one specific tip, a
        rule of thumb or a common mistake. It challenges the usual way, never the person: never calling them wrong,
        talking down to them or making fun of them. Since decision 202 the starting words answer what the post asks
        instead, as the bold take bent every comment back to the offer. Decision 143 stands: the owner's own field, never the poster's
        trade, and no drafts when that field has nothing real to add.
      - **The angle is each business's own offer**: a comment is now told the main offer's angle (`ANGLE_KINDS` in
        `today.ts`): its line, its outcome and how it works, never its price, its guarantee or its results, which a
        comment in public doesn't say. Nothing is written for HandsFreeOS alone; another business's comments take its
        own offer's stand.
      - **An offer to show them only when they want the help** (1a): when the post asks for help with what the business
        does, or is looking for someone to do it, the comment ends with a short, easy offer to show them, such as "I
        can show you a demo if you're interested" (3a). On every other post it offers and pitches nothing.
      - **No link in any comment** (3a): no link, no web address and no price, on Facebook too, where a link once went
        when they asked for one. The playbook's link no longer reaches a comment's prompt. Those who say yes go on in
        the chat, where the conversation's messages carry the link as before.

145.  **Retry all on every step, and once on its own after each update** (Chris, 1 Nov 2026, with Steps it needs you
      for showing six Alignable "didn’t take the request" and a LinkedIn invite: "any failures we should have a retry
      all option because we should be fixing those issues after updates"), answered "yes on picks"; extension
      **0.123.0**, migration `20261027021800_outreach_need_retry.sql`. Since decision 200 a step Today's list takes
      back goes again on its own, so Retry is left for a message or comment that may have gone, and steps handed over
      before then.
      - **Retry on any step** (`outreach.need.retry`; the Assistant's `outreach_retry_steps`, on a Confirm card). Each
        step there that can be tried again has **Retry**, and with two or more, **Retry all** tops the group, on the web
        and the phone (`needRetryable`). A message or comment that didn't go goes again through its send, as decision
        132 says. Any other step (a friend or connection request, a confirm, a like before a request, a comment the
        extension writes itself) goes back on Today's list on its network for the extension's next go
        (`addon_outreach.needs.retry_at`), first of its kind and within the day's limits, with the rest of that limit
        after it (`withRetried`). One to someone on Don't pitch since, or a request while new ones are held (decision
        97), isn't offered. `outreach.send.retry` stays for phones from before it.
      - **Off Steps it needs you for meanwhile.** A step put back doesn't show or count there for 3 days at most
        (`NEED_RETRY_DAYS`, `private.outreach_needs_counted`). Done, it's cleared as any step is. Found done already
        (connected, invited, asked, friends already), the extension clears it. Anything else hands it back, quietly, as
        the person heard of it before. Neither within 3 days, it waits for them again on its own.
      - **Tried once more for each time it's put back.** Its item carries `retry` (the step and when), and the
        extension's key for it does too, so it goes though the extension tried it today.
      - **Once on its own after each update.** The first go of a new version for a business presses Retry all for it
        (`retryAfterUpdate`), so what failed before a fix is tried with the fix. Not messages and comments that didn't
        go (`sends: false`): one that went after all would go twice, so those wait for the person's Retry.
      - **Fewer false failures, and better reports.** A step found done already is no failure: it sends no problem
        report and isn't handed over (`skip`). Facebook's "couldn't tell where things stand" is handed over and the AI
        helper looks first, as a profile whose buttons it can't read is likely a new layout. When the helper didn't
        look at all, the report says why (`notLooked`): the computer's 80 looks used, the page unread, the AI not asked
        (with HandsFreeOS's words: its limit, the balance, busy), or HandsFreeOS not answering. Alignable's Connect
        reads their page as the press left it before opening it again; still theirs and still showing Connect, the
        helper looks there, while a box asking one more thing still shows.

146.  **Pushes you can read at a glance** (Chris, 2 Nov 2026, with a screenshot of two pushes cut off on the lock
      screen, "Abundant LifeX3 Solutions…" and "Nevin Labib: the extension…": "the mobile notifications we getting are
      kind of hard to understand at a quick glance"), answered "1b 2b 3a"; extension **0.123.1** for the pop-ups, no
      migration. The title started with the name, so the phone cut it before it said what happened; a message didn't
      say its network; the words said "on Today" though a tap opens Needs you; and a step showed the extension's own
      reason. The picks, in core's `waiting-words.ts`, so the phone's pushes and Chrome's pop-ups say the same:
      - **The network and what happened make the title, short enough never to be cut** (1b): "LinkedIn message to OK",
        "Facebook comment to OK", "Alignable step for you", "Instagram reply needs you"; with no network known,
        "Message to OK". Who it is goes in the body: "To Dana Reyes.", "On Dana Reyes’s post.", "From Dana Reyes: they
        sound upset, so the AI’s answer waits for you." The bundled push follows: "5 messages to OK", "2 steps for you".
      - **No words of the message in the push** (2b): just who it's to and its network.
      - **A step says what to do, in its network's words** (3a, `needTitle`): "Send Dana Reyes an invitation to
        connect yourself, or let it go." The extension's reason stays on Needs you.
      - **Every push ends with what a tap does** ("Tap to OK, change or skip it.", "Tap to open it."), so none names a
        page; the pop-ups say "Click to…" (`PushOn`).
147.  **Alignable's monthly connection limit pauses its connection requests till the 1st** (Chris, 2 Nov 2026, after
      the AI helper's reports showed it pressing Not now on a box after Connect: "oh it says i’ve reached my monthly
      connection limit in alignable", "it asks me to upgrade"), answered "Pause requests till next month"; extension
      **0.124.0**, migration `20261027021900_outreach_request_pauses.sql`.
      - **The extension sees it.** Alignable's page read keeps its words when they say the person reached their
        monthly limit of connection requests (`monthlyLimitOn`, the extension's `limit`). Connect looks for it before
        Alignable's warnings, after the press and when their page opens again, and tells HandsFreeOS
        (`outreach.requests.pause`, the extension's alone).
      - **New connection requests wait till the 1st of next month**, the business's day (`pauseEndsOn`,
        `addon_outreach.request_pauses`), and so do the likes before them and requests tried again, as decision 97
        holds them; the day's goal and the searching for more to ask count it too (`goalStock`). Hit again within a
        week of the last pause ending, it waits a week instead (`PAUSE_AGAIN_DAYS`): a limit counted over the last
        30 days, not by the calendar month, doesn't cost a whole month.
      - **Never a warning.** Likes, comments, messages and the rest of Alignable's day go on; nothing is halved, no
        training wheels, no push, and the AI helper doesn't look. The step that hit it says so on the panel and in its
        report; one tried again goes back to the person, as any that didn't go.
      - **One line on Today, on the web and the phone** (`requestsHeld.why` `limit`, `requestsHeldWords`): "No new
        connection requests on Alignable till Dec 1: Alignable says you’ve reached your monthly limit. Likes, comments
        and messages go on. Upgraded on Alignable? Start them again." With **Start again**
        (`outreach.requests.start_again`; the Assistant's `outreach_start_requests_again`, on a Confirm card), which
        ends it now; still at the limit, the next Connect pauses them again.
      - Any network's own monthly limit could use the same pause; only Alignable's is read today.

148.  **Only the groups I'm in** (Chris, 3 Nov 2026: "I want a setting in the social outreach tool to stop it from
      joining more groups in the different platforms and focus on connecting with the members of the groups we are
      already in"), answered "1a 2a 3a 4a"; extension **0.125.0**, migration
      `20261027022200_outreach_members_depth.sql`.
      - **A pick of two, in place of the Join switch** (`GROUP_MODES`, `groupModeOf`, kept as `joinGroups`), on each
        network where groups are the person's to work (`joinsGroups`: Facebook, decision 48, and Alignable,
        decision 92), under **Groups** on that network's page in Settings, on the web and the phone
        (`groupsChoiceOn`): **Join more good groups when mine run low**, as it starts and always worked, or **Only the
        groups I'm in**. Each person picks their own, on each network (answer 3a). Instagram has no groups and
        LinkedIn's are too quiet, so neither shows it.
      - **Only the groups I'm in stops looking outside them** (`onlyMyGroups`), not just the joining:
        - nothing is joined or searched for on its own (`outreach.joins.next`'s `onItsOwn`, as the switch off did);
        - the AI reads no group they aren't in (`outreach.groups.to_check`), so nothing is spent checking groups
          they'd never work;
        - the day's friend requests go only to people found in groups they're in, on Facebook by the words they show
          and on Alignable by the AI's check of each (`outreach.today`, `foundGood`'s `onlyMine`);
        - people left to reach, and the days of friend requests on the Groups page, count only those groups
          (`peopleLeft`'s `onlyMine`, `prospectsWords`);
        - the day's goal never says to join more groups: it says to add search words instead (`goalTries`).
      - **Their own press still joins** (answer 4a): **Find and join more groups** and a group's **Ask to join** work
        as they always did, under either pick. A group joined that way is one of their own from then on.
      - **A group's members are read further down each day** (answer 2a, `MEMBER_DEPTH_MOST` 40 screens,
        `my_groups.members_depth`): the once-a-day read of a group's member list scrolls past the screens the last read
        covered, at a quicker pace since it saves nothing, then reads its own ten screens (five on Alignable) and
        notes where it got to (`outreach.group.save`'s `readTo`). A list that ran out, or one read as deep as it goes,
        starts at the top again; one stopped part way leaves the depth as it was. This runs under either pick, so a
        big group is worked right through instead of its first screens over and over.
      - A business's owner setting it for the whole team was offered and left out (answer 3a): each person picks.

149.  **Times to meet in the chat, instead of only the booking link** (Chris, 3 Nov 2026: "since we are using a HFOS
      calendar can't the ai in the social outreach tool suggest times instead of just sending a booking calendar"),
      answered "1a 2a 3a 4a", with "make sure it's natural and not robotic" and the owner's own examples: "tomorrow at
      11 ct", "this friday at noon ct", "tues 3pm ct", "wednesday 10am ct". No new extension, migration
      `20261027022500_outreach_time_offers.sql`.
      - **Only when the playbook's link is one of the business's own booking pages** (`bookingPageOf`:
        `/book/<site>/<calendar>` or `/book/c/<id>`, on any host), on, public, taking bookings, and able to book in a
        chat (`bookableInChat`): no deposit or price first, no ZIP code or customer's address, no question that must
        be answered. Any other link (Calendly, a website, a form that books a time) goes as before.
      - **Where the times go** (1a): Send the link, the follow-up after the link, Offer another time after a no-show,
        and a reply when the chat is heading to a call offer three open times in one natural sentence, with the link
        kept for any other time ("or grab any time that works for you here"). Never to a client, someone who said no
        or not now, or a first message to their Requests (`TIME_KINDS`, `timesLines`, `TIMES_SAY`).
      - **Which, and how they read** (4a): one on each of the next three days with open times from tomorrow, spread
        out (around 11, 3 and noon, `pickTimes`), in their time zone when a "Lives in" on their profile shows it, else
        the calendar's (`zoneFromLines`), always with the zone said the way people text it: "tomorrow at 11am ct",
        "friday at noon ct", "tuesday the 17th at 3pm ct" (`sayTime`). The AI may word them its own way but never
        changes the day or the time.
      - **Whose times** (3a): the person's own when they're free on that calendar, and the booking is made with them
        (`appointment.book_online`'s `withUserId`); anyone's on it otherwise.
      - **When they take one** (2a): a reply reads the calendar's open times for the next 8 days (`openLines`: every
        one up to 96 a day, a busier day spread across it with the times offered always kept, so a time still open is
        never called taken) and says which they took (`TodayDraftAnswer.time`). A time it says they took that isn't
        open makes the reply wait for the person. Without an email or a mobile number in what they wrote, it
        says the time works and asks for the best email for the invite. With one (`contactIn`), it confirms the time,
        and the booking waits with that reply: a reply that books goes on its own only on "Every reply goes on its own";
        on the other two Replies choices it waits for the person's OK. A time no longer open gets "that one just got
        taken" and the nearest open ones. A yes that takes a time stays a reply: it isn't turned into Send the link.
      - **Checked again just before it goes** (`addon_outreach.time_offers`, `outreach.times.keep`, the worker's
        `outreach.times.check`, `outreach.times.settle`). The draft keeps the times it offers (only drafts that name
        them) or the booking it makes; the message queued from one of its drafts takes them, matched by its words, so
        the extension needed no change. Once it's OK'd, on its own or by the person, it waits off Today's list while the
        worker checks: still open, it goes; a booking, it's made first (through the person's demo link, so it counts
        as their demo and gets the day-before reminder, decisions 24 and 106; once only, by the offer's id); a time
        taken meanwhile, the message is written again with fresh times (twice at most, `TIME_REDRAFTS_MOST`), and one
        the person had OK'd comes back to them to look over (`TIME_WORDS.rewritten`); refused for another reason, it
        comes back to them with why (`TIME_WORDS.notBooked`). Either way it pushes as a reply handed over does.
      - **On the web's Today**, a reply that books says so under its drafts ("Sending this books them in for tomorrow
        at 11am ct.") and books as the person copies it (`outreach.times.book`; the Assistant's `outreach_book_time`,
        on a Confirm card). One just taken says so, to draft again.
      - Not yet: a form that books a time as the playbook's link. Its message carries the form's link as before, and
        the form's own page offers its times.

150.  **Every reply caught, in every chat the tool started** (Chris, 3 Nov 2026: "i feel like some messages on the
      different platforms being we are receiving aren't being recognized. need to make sure we are being thorough on
      checking received messages especially if they were conversations initiated by the social outreach tool"),
      answered "1a 2a 3a 4a 5a"; extension **0.126.0**, no migration. A check of the live data found every reply
      caught in the end, but late or quietly: a second message never buzzed, most Facebook list replies couldn't be
      tied to anyone, a reply the daily chat read found told nobody, LinkedIn's chats were hardly read, and every reply
      draft said HandsFreeOS hadn't seen what they wrote.
      - **A newer message counts every time** (answer 1a). Each chat's last line, as the list or the open chat shows
        it, is kept on the computer as a short fingerprint (`withNewer`, `lineHash`, `hfos.replyLines`, a week at
        most), never its words and never sent. One that changed goes at once, marked `newer`, and HandsFreeOS keeps it
        as a reply again (`keepReply`), buzzes the phone and has the runner draft it, at most once per person every 15
        minutes (`NEWER_QUIET_MS`). Inside that time a draft for them still waiting for an OK goes, so the next look
        writes it again from the chat as it is (`redraft`, no buzz).
      - **Facebook list replies are matched by the chat number a chat read kept** (answer 2a): `file_chats.thread_key`
        as well as the number a step kept, and when neither is known, by the name, when only one person reached on
        that network goes by it (as Instagram's and LinkedIn's already were). A number that's someone else's chat, or
        a profile that's someone the person didn't reach, is never anyone by name.
      - **A reply the daily chat read finds is treated like the watch's** (answer 3a): `outreach.chats.collect` keeps
        it, buzzes the phone (`outreach.reply.seen`) and answers with `replied`, so the extension has that network's
        runner draft it next (`heardReplies`). So do Instagram's and Alignable's chats jobs' sightings.
      - **LinkedIn's Read my chats presses each row** (answer 4a): the newer list links to no conversation, so its rows
        come with the page (`rows`, `listedRows`), and the job presses each one not read lately by its name
        (`pressRow`, `hfos-open-chat` with `name`), reads the conversation it opened by that conversation's id, and
        scrolls the list from its last row (`lastRow`).
      - **A reply is drafted for anyone in a conversation the tool started any way** (answer 5a): after a message, a
        friend or connection request, or a comment (`REPLY_STARTS`), as well as likely prospects. Today's chat path
        takes a chat read whose last message is theirs, after such a step. A personal chat the tool never touched stays
        alone, and Never contact, Lost and Don't pitch stay as they were.
      - **A reply drafted from a sighting keeps its chat** (a bug, fixed with these): `outreach.send.queue` takes the
        person's latest chat with them when the draft names none, so a reply no longer says "HandsFreeOS hasn't seen
        what they wrote" when the runner had just read it, and can go on its own when Replies says so.

151.  **Autopilot, with a daily OK on who it reaches** (Chris, 3 Nov 2026: "need a feature where the ai goes on full
      autopilot for the social outreach tool all it does is ask if the people it plans to reach out to that day are
      ok, this way if the user is confident in the ai but not sure if everyone is set to not pitch or don't contact
      are set the way they want they can just approve the people"), answered "1a (but to clarify this is a new
      autopilot setting that just requests approval on who to send a new message to or not) full autopilot would just
      send it without asking / 2a 3a 4a 5a 6a 7a"; migration `20261027022600_outreach_autopilot.sql`, no extension
      release. A setting of its own beside **Everything on its own**, which stays as it was and sends without asking
      (core's `autopilot.ts`, `ops/autopilot.ts`, the worker's `autopilot.ts`).
      - **What it turns on** (1a, `AUTOPILOT_PICKS`, `autopilotOver`): on every network the person works, Sending and
        Replies go on their own (Everything), helpful posts go up on their own where the network takes it, and the AI
        decides the requests they get: it confirms the good ones and deletes the rest (`fits_delete`). The steps that wait for their own OK under
        any other choice (a partner's messages and replies, birthday and new-job notes, another time after a no-show,
        Alignable forum answers) go on their own too, for people OK'd. A reply where someone needs the person (asking
        to stop, a refund, a complaint, upset) still comes to them. Their own picks are kept underneath
        (`keepOwnPicks`): the network pages show Autopilot's picks, greyed with "Autopilot picks this while it's on",
        and turning it off puts theirs back as they were.
      - **Who's on the day's list** (2a): the people it plans to reach today who aren't OK'd yet, at their first like,
        friend or connection request, comment or message; on the first day, the people it was talking to already too.
        Once OK'd (`addon_outreach.autopilot_people`, one row a person and profile), the steps after go without asking
        again. Someone who reached the person first (a reply, a partner's reply, an answer to their comment, confirming
        their request) is answered without it (`AUTOPILOT_ANSWERS`). Everyone else on Today, and every message drafted
        for them, waits (`outreach.today`'s `reach`, `okdAmong`; `outreach.send.queue` holds the draft "they aren't on
        a list you OK'd yet").
      - **When** (3a): an hour before the working hours start, on each day the extension works
        (`AUTOPILOT_EARLY_MINUTES`, `autopilotTimes`), the worker's `outreach.autopilot_list` makes the day's list
        (`outreach.autopilot.plan`, the system's alone) and one push says how many wait. Nobody on it is reached till
        they OK it. In the middle of the hours, while any still wait, `outreach.autopilot_reminder` pushes once more.
        Whoever they don't get to is on the next day's list. Turned on during the day, today's list is made at once,
        with no push.
      - **Found later** (4a): anyone found after the day's list was made waits for the next day's, so it asks once a
        day (`autopilot_listed_on`).
      - **Spares** (5a, `autopilotSpares`): a fifth past each daily limit, at least 2, last on the list under "If you
        take anyone off, these go instead". OK'd, a spare goes only once the day's limit has room, so it takes the
        place of anyone taken off.
      - **Training wheels stay** (6a): someone new still OKs each message until they've earned it, and the switch says
        so. The comments-only hold (decision 92's 13) stays too.
      - **Where** (7a): one switch at the top of Settings → General ("You"), for every network, on the web and the phone
        (`AutopilotPart`; since decision 170 each network's own, under How hands-off?); one list first on Needs you, grouped by network, each name opening the person menu for Don't
        pitch or Never contact, each row with **Not today** (or **Put back**), and **OK all** (or **OK everyone else**
        once anyone's taken off) at the top (`outreach.autopilot`, `outreach.autopilot.answer`; the Assistant's
        `outreach_autopilot_list` and `outreach_autopilot_answer`, on a Confirm card). Owners and admins allow it or
        not under For your team (`rules.autopilotAllowed`, allowed to start); not allowed, the switch is hidden and a
        save that turns it on is refused (`outreach_autopilot_not_allowed`).
      - **Not today** leaves them off till the next day's list, where they're asked about again. Never contact, set
        from the list, keeps them off for good, as anywhere.
      - The extension needs nothing new: it reads Today again within the hour while it waits (`IDLE_MS`), so an OK
        given after the day started is worked that hour. A chat with nobody kept for it yet waits for the person.
152.  **First messages say how the business can help, and Reconnect asks it too** (Chris, 4 Nov 2026: "the social
      outreach tool seemed to still be using the old method of seeing how their business was doing and starting a
      conversation, what should be doing is saying how we can help them", with "Hey, if I could get you more deals
      while also saving you time for your [insert business niche] business using my easy to use crm software would you
      be interested?"). The old way was Reconnect's ("asks how they are or how their work is going. Don't pitch yet"),
      which decision 137 left out, and the check's first step ("Ask how the new shop is going") going into every
      draft. He picked 1b (Reconnect too, as "the catch up message and then immediately … I was wondering if i could
      get you more deals…"), 2a (name what it is: "feels more straightforward") and 3b ("Hey [first name],"). This
      replaces decision 137's question. No migration, and no new extension.
      - **The first message** (`FIRST_MESSAGE_SHAPE`, `FIRST_MESSAGE_EXAMPLE` in `conversation.ts`): one question,
        under 35 words, in the owner's words: "Hey" and their first name (just "Hey," when their name isn't a
        person's), if the owner could get them what the offer really does, for their kind of business, using what the
        offer is, would they be interested. "Hey Sam, if I could get you more deals while also saving you time for your
        roofing business using my easy to use CRM software, would you be interested?" What it is comes from the offer,
        in a few plain words ("my roof inspections", "my credit repair program"), never its brand name, how it works, a
        link or the price; an offer that doesn't bring deals or save time says what it does get them, and one for
        people rather than businesses leaves out "for your … business", as decision 137 said. Nothing else goes before
        or after it. Their kind of business is still `THEIR_KIND`. Every first message: Today's drafts, the one text to
        someone's Requests on Instagram, and Your messages' first samples, still as one text.
      - **Reconnect** (`TASK.reconnect` in `today.ts`, `RECONNECT_QUESTION_SHAPE`): a short, warm catch-up that greets
        them by first name, says it's been a while and hopes they and their work are doing well, from their pages or
        the chat ("Hey Mike, it's been a while! Hope the new shop is keeping you busy."), then right after it the same
        question opening "I was wondering if I could …". The catch-up asks nothing of its own, so the question is the
        message's only one, as every draft asks at most one. Two texts when the person sends a few
        (Settings → General, "Send a message as a few short texts"), else one message; the greeting is the catch-up's,
        never a text of its own. Its drafts are told the main offer now, and the message goes with the offer's version.
        It starts the conversation at the first message (`noteSent`) for someone in none yet, so a yes gets the video or
        the link and silence gets the follow-ups, as after any first message; someone mid-conversation keeps theirs.
      - **Not to someone who said no** (decision 134): marked not a fit, answered no or not now, or their chat read as
        not interested, Reconnect only catches up, as before (`RECONNECT_CATCH_UP`), with nothing that pitches, and
        starts no conversation (`turnedDown`).
      - **The check's first step** (`firstStepFact`) still goes into Reconnect's catch-up and the other drafts, never a
        first message. The ready-made CRM playbook's first style is now "Say it could get them more deals while saving
        them time"; a playbook saved before keeps its styles, which only word the question. The AI's playbook help
        suggests openers in the new shape, and the main offer builder's preview reads "Hey Sam, if I could get you … for
        your business, would you be interested?". The business's own openers still go as written.
153.  **The step after a yes asks for a demo, the owner's way** (Chris, 4 Nov 2026: "start scheduling a demo call by
      saying something like let's schedule a time where i can demo it for you so you can see what it's about, if you
      don't like it no pressure how's that sound?"; picked 1a, the times in the same message). **Send the link** (and
      Your messages' link sample) now asks for a time to show them in those words (`DEMO_ASK_EXAMPLE`,
      `DEMO_ASK_SHAPE` in `conversation.ts`): "demo it for you" when the offer can be shown, like software, otherwise a
      quick call to walk them through it, and never the plan, numbers or results they'd get from the call, which it
      used to promise. With open times (decision 149) they go in just before "how's that sound?" ("I have tomorrow at
      11 ct or this friday at noon ct, how's that sound?"), then the link for any other time; with none, the link. A
      playbook with no video already goes from a yes straight to this step, as Chris's does; the video step stays for a
      playbook that has one. No migration, and no new extension. Since decision 154 there's no video step at all.
154.  **A video library the AI sends from** (Chris, 4 Nov 2026: "with follow ups if they don't book or miss the booking
      we can send different videos. we should have a video link library each with a description of what they are so
      the ai knows what to send and when based on the conversation"; picked 1a 2a 3a). `video-library.ts`.
      - **One library for the whole business** (1a): Social Outreach → Settings → **Videos**, under Owners, on the web
        and the phone, for owners and admins. Each video is a name, a link (Loom, YouTube or Google Drive: https with
        a real host, as the playbook's link was) and what it shows and when it helps, which is what the AI picks it
        by. Up to 20, each link once. Kept with the business's Social Outreach settings (`videos`), saved through
        `addon.save_settings` as the rest of them are; each video has its own Save, and Remove saves at once. No
        migration.
      - **Where the AI may send one** (2a): a follow-up after the demo ask (the link step) when they haven't booked,
        another time after a missed demo (decision 106), and a reply, when a video answers what they asked. Never to a
        client, someone who turned the offer down (decision 134) or a message to their Requests. The draft is told the
        videos they haven't had (`videoLines`), and the AI puts in at most one, only where it fits, with its link as
        written. What was sent them (their sent messages and the person's side of the chat) is read for each video's
        link, so one never goes twice; a draft with two videos, or one they've had, is dropped (`fitsVideos`).
      - **The old video step is gone** (3a): a yes to the first message gets the demo ask straight away (decision 153;
        `stepAfterYes`), Today no longer lists Send the video, and Your messages has no video sample (old samples
        still show theirs). Someone already sent a video gets the link after a yes, as before. A playbook's short
        video moves into the library: until the library is first saved, it reads as the playbooks' videos, by playbook
        name, each said to be "the short video on how it works and how others got results" (`libraryOf`); any save
        keeps it as the library's own. The playbook keeps its script writer (decision 69); where its link box was, it
        points to Settings → Videos. The setup's video step (decision 83) is done once the library has a video, or the
        business says it doesn't use one, and opens Videos.
155.  **Reconnect's catch-up only for a conversation had, as Social Outreach's first message** (Chris, 4 Nov 2026:
      "the social outreach is doing the catchup message with people ive never talked to and/or just recently became
      friends on connected with. this is not right"). Reconnect took anyone known whom a check found fit once nobody
      had written in a month, and never having written counted, so since decision 152's "it's been a while" opening
      it reached friends never messaged, people whose request was confirmed (decision 136; a confirm isn't a step
      noted, so Say hi never took them), connections made by hand, and even people who'd just accepted the extension's
      request, on the day they did, before Say hi's wait. He picked 1 ("people who we've had a conversation with but
      it's been over a month since the last message and its the social out reach ai first message to them"), 2a and
      3a. No migration, and no new extension.
      - **Reconnect** (`reconnectReady` in `ops/checks.ts`): only someone the person has had a conversation with, a
        chat kept with them in which they wrote (`talkedWith` in `ops/common.ts`), quiet a month as before, and only
        when Social Outreach never wrote to them, a draft of anyone's sent or a message the extension sent on its own
        (`outreachWrote`). Someone further along gets the conversation's own steps instead.
      - **Say hi for everyone never talked to** (2a, `sayHiReady`): besides new friends who accepted the person's
        request (decision 65, within a month, with no check needed), any friend or connection a check found fit, or
        might, with no chat, no message from anyone and no conversation started: whose request the person or the AI
        confirmed, connected with on the network by hand, or friends a while. Each waits the playbook's days after
        becoming friends (`pace.messageAfterDays`), shares the first messages' limit, and comes after the new accepts,
        the good fits before the maybes. Today says how: "Accepted your request …", "You accepted their friend request
        …", or "A friend you haven't talked to yet" (`SAY_HI_WHY`, no day said, since when a friendship first seen began
        isn't known), then the check's why. The first message's task now reads "They and the owner haven't talked yet,
        so this is the owner's first message to them", on every network, and Reconnect's "They've chatted with the
        owner before". The day's goal counts both (`goalStock`).
      - **Catch-ups already drafted** (3a, `dropStaleCatchUps` in `ops/sends.ts`): one for someone Reconnect no longer
        takes goes as the person's next draft is queued: still waiting for an OK, it's deleted (the policy decision 134
        added lets the person delete their own); OK'd, it's skipped. Never-talked-to people then get Say hi.
156.  **Someone with no Add friend is never picked for a friend request again** (Chris, 4 Nov 2026, "Stop picking
      them" on the card "What should happen to Facebook people with no Add friend button?"). Some Facebook profiles show
      only Message, Follow, Search and Facebook's menu: the person takes requests only from friends of friends, or only
      lets people follow them. Extension 0.126.3 passes a request to one over quietly (`noAddFriend` in
      `networks/facebook/profile.ts`), with nothing handed over. Now it also tells HandsFreeOS
      (`outreach.request.closed`, which sets `profiles.request_closed_at`), and Today never picks them for a friend
      request, or a like before one, again, so they stop taking a spot on the list. Every pick for a request leaves them
      out (`requestable` in `ops/common.ts`, inside `stillToReach` for those found by topic and followers, and in the
      warm leads', searched posts', groups' and group checks' picks), so the AI no longer checks them for one either.
      They can still be messaged, answered and followed up as before. Not told (HandsFreeOS out of reach), the request
      is still passed over, and the next pass that meets them tells it again.
157.  **Nothing mentions a group the owner and they are both in** (Chris, 5 Nov 2026: "the social outreach tool is
      mentioning the group we are both in in the messages, don't let it do that as it could cause getting removed from
      the groups", then "have the system rewrite all of it's pending messages when done"). A draft for someone found in
      one of the person's groups was told "Found in the group …", and the check's notes could say it too, with nothing
      saying to keep quiet about it. He picked 1a, 2a and 3a. One migration (`20261027023400`: a column, and decision
      134's delete policy widened to the person's own OK'd messages not yet sent), and no new extension.
      - **The AI isn't told** (`withoutGroupLines` in `no-groups.ts`): a draft's facts and their pages lose every line
        that names one of their groups, the one they were found in, any they're seen in and the person's own, or that
        says they're in one ("Found in the group …", decision 116's "In …, one of the owner's groups"). A comment or a
        reply in a group is told its post is in a group, never which.
      - **The AI is told not to** (`NO_GROUPS`, in `todayDraftSystem`): never name a group, say "the group" or "our
        group", say they're both in one, or say the owner found or saw them in one. Every customer message, comment and
        reply in a group, on every network (1a). A partner's messages (decision 81) still speak of the group someone
        runs, as that's why the owner writes (2a, `todayDraftSystem(platform, { partner: true })`).
      - **A draft that does anyway goes** (`namesAGroup`): one naming one of their groups, by its name or a part of it
        between separators with three words or more (two of 15 characters), so a name as plain as a line of work
        ("Real Estate") never counts, or saying they share one ("saw you in the … group", "fellow member", "our
        group"). Group fitness, a group rate and the like aren't groups. When every draft did, the AI writes again
        once, told what to leave out (`noGroupsAgain`); when that fails too, there's nothing to send this time.
      - **Every message drafted before is written again** (3a): each message the extension queues keeps the version of
        the rules it was drafted under (`sends.rules_version`, `RULES_VERSION` in `sends.ts`). One drafted under older
        rules, waiting for an OK or OK'd and not yet sent, is never listed, OK'd or sent (`draftedNow`; Today's
        `sendsToday` has it as not drafted), and goes as the person's next draft is queued (`rewriteOlder` in
        `ops/sends.ts`), so Today lists them again and the extension writes them afresh. A failed one tried again keeps
        its version, so it's written again too. Raise `RULES_VERSION` when another change to what the AI writes should
        reach the messages already drafted.

158.  **Posts keep their paragraphs** (Chris, 11 Nov 2026, with a picture of his helpful post in a roofing group:
      "posts should have line spacing instead of being all jumbled up like this"). The AI wrote short paragraphs with a
      blank line between them, as `helpfulSystem` asks, and the kept post had them; Chrome's insertText with the whole
      post lost every line break in Facebook's box (Lexical), so it went up as one block, "…just wait.Turns out…".
      He picked 1a, 2a and 3a ("your picks"). Extension 0.134.2, no migration.
      - **Pasted, as a person would** (`putPostIn` in `apps/extension/src/networks/post-text.ts`): a post with line
        breaks goes into the box as a paste, which keeps each paragraph and the blank lines (1a). A plain box, or one
        that takes no paste, is typed in as before.
      - **Every post the extension puts up** (2a): a helpful post in a Facebook group, on LinkedIn and on Alignable,
        and the Content Creator's posts on a profile, a Page, LinkedIn and Instagram.
      - **Comments and messages are typed as before** (3a): they're one paragraph, and Enter would send them.
      - **A run-together post is found again:** posts are compared with no spaces or line breaks at all (`foundPost`,
        LinkedIn's `startsLike`, Alignable's `linkToIt`), so one put up before 0.134.2 is found by the next daily read
        in its fortnight, and who commented and reacted become warm leads.
      - **LinkedIn's blank lines** (Chris, 16 Nov 2026, with a picture of his Content Creator post on LinkedIn: "this
        linked in post didn't have any line breaks"). LinkedIn's box takes pasted words a line to a paragraph but drops
        the blank lines, as a ProseMirror box does. From extension 0.141.5 a box that shows the words but none of their
        blank lines is emptied and gets them pasted again as a web page gives them (HTML, an empty paragraph for each
        blank line), which it keeps (`lostBlankLines` and `postHtml`). Boxes that kept them get one paste, as before.
        Chris, 18 Nov 2026: "linkedin is still not adding line breaks to the posts". LinkedIn's real box (Tiptap)
        throws a pasted web page's copy away, as its page lets no script but its own read pasted HTML, so the plain
        words went back in. From extension 0.147.12 such a box is emptied and the words typed in as Chrome types
        them, which kept each blank line in LinkedIn's own box (`typeAgain`).
159.  **Never a message to someone who doesn't follow back on Instagram** (Chris, 11 Nov 2026: "the social outreach
      tool add people to message that have not followed us back on instagram", then "again we never message people
      that don't follow us because it doesn't go to their inbox and them following us is the trigger to inbox them").
      Instagram listed one short first message, to their Requests, for anyone followed 3 or more days before who hadn't
      followed back (part 12's "No follow-back in 3 days"); 7 went in the 2 weeks before, 6 on their own. The trigger
      to message on each network is now the same: on Instagram their follow-back, on Facebook, LinkedIn and Alignable
      their accepting the request. No migration and no extension update.
      - **Today lists no message to their Requests** (`ops/today.ts`): the block and the kit's `requestsMessagesPerDay`
        are gone, and `requestsMessageAfterDays` became `follows`, which only says a network is a follow network.
      - **`outreach.send.queue` refuses one** (`outreach_not_following`): on a follow network, any message (never a
        comment under their post) to someone who doesn't follow the person back and never wrote to them (no reply
        seen, no message of theirs in a chat kept, `notFollowingBack`). So an older build, Autopilot or a draft from
        before can't send one.
      - **Those drafted before go** (`dropNotFollowing`, as each draft is queued, as decision 155's catch-ups did): one
        waiting for an OK is taken off, and one OK'd is skipped.
      - **Who doesn't follow back is unfollowed** after the business's wait, as before (decision 98). Warming them up
        in the meantime is the owner's next ask, in its own part.

160.  **Autopilot's day's list shrinks to a line at the bottom once it's answered** (Chris, 11 Nov 2026: "after ok’ing
      the people to contact in the social outreach it should go away instead of staying at the top"; asked where it
      goes, he picked "Shrink to a line at the bottom"). After **OK all** the list stayed first on Needs you, every row
      marked OK'd, under "You’ve OK’d everyone on today’s list".
      - **First only while someone waits** (`autopilotPlace` in core's `autopilot.ts`): the whole list stays first on
        Needs you while anyone on it waits for the OK, as decision 151 has it.
      - **Otherwise one line at the bottom** of Needs you, on the web and the phone (`autopilotLine`): "Today’s list:
        12 OK’d, 2 not today" once it's answered, with **Show** to open the list right there and **Put back** anyone
        left Not today (who then waits again, so the list goes back to the top). The notes that sat at the top while
        nothing waited are this line too: when the day's list comes, that it's being made, and that nobody's new today.
      - The OK's toast still says how many it OK'd. Nothing changes on the server: the same `outreach.autopilot`,
        read the same way. No migration, no extension release.

161.  **Warm them up while they decide, then unfollow or withdraw** (Chris, 11 Nov 2026: "like and comment on 2-3 of
      their posts every other day for 2 weeks and if they still haven't followed us then unfollow them and remove them
      from the list", on every network, with comments that "congratulate them, praise them or show interest" and don't
      read as AI). He picked 1b, 2b, 3a, 4a, 5a and 6b ("your picks"), then made the visits random: "every other day
      feels robotic just make it random and it can like 1-2 posts and comment on one". Extension 0.135.0, **migration
      `20261027026100_outreach_keep_warm`**. Shared words and numbers in core's `addons/outreach/keep-warm.ts`, the
      server's in `ops/keep-warm.ts`.
      - **A visit every few days, at random**: from the day the request goes (a follow on Instagram) till they accept
        it or the wait ends, Today lists a `warm_up` with `keepWarm` (`visitsDue`) a random 1 to 3 business days after
        the last of the request, a fresh start and their last visit (a like on their page, or a visit with nothing to
        like, `warm_up.missed`): `VISIT_GAP_DAYS`, picked from who they are and the day it counts from, so it holds
        all day and changes from visit to visit. The extension looks at their page and likes 1 or 2 of their newest
        posts (`visitLikes`, at random, one only when the day's likes are short) that nothing rules out (`neverLike`)
        and that aren't liked already (`visitPicks`). No request after a visit. Listed only while the person's working computer runs 0.135.0 or later (`KEEP_WARM_SINCE`), and
        their warm-ups are on. The day's likes go to visits first; the likes before new requests get what's left.
      - **One comment a visit** (1b, 3a): the first post a visit liked is kept as a good post (`posts.warm_up`,
        `keepWarmPost`, at most one a visit, `WARM_POST_GAP_HOURS`) and goes on Today as any comment does, counted against the day's comments.
        It follows that network's comments: Facebook's go on their own, and Instagram's, LinkedIn's and Alignable's wait
        for the person's OK till 25 are OK'd and a week has gone by (decision 102); Autopilot's on its own. The AI
        writes it from the post alone as a person would (`WARM_COMMENT_TASK`, `todayDraftSystem`'s `warm`): 3 to 12
        words that congratulate, praise one real thing or show interest, no pitch, link or hashtag, at most one emoji,
        never words used in the person's last 8 comments, and nothing at all for a post with nothing real to react to
        or a sad one.
      - **Higher limits** (2b): Instagram 80 likes and 35 comments a day (from 30 and 10), Facebook 70 and 30 (from 40
        and 15), still halved for new accounts and for a week after a warning. LinkedIn and Alignable as they were.
      - **Then unfollow or withdraw on its own** (4a): once the wait is over, the tidying unfollows them on Instagram or
        withdraws the request elsewhere (Cancel on Facebook), 20 a day as decision 98 does (its tidying is on its own
        to start; one set to Off leaves them on the list to tick). Withdrawn that way, the end is kept
        (`friend_ends.after_warm_up`) and nothing reaches them again (`warmUpEnded` in every pick's `openToMe`): no
        follow, request, like, comment or message, unless they follow back, accept or write first. In People they're Not a fit, "Didn't follow back" (`noAnswerWhy`), and **Back in
        play** takes them back (`clearWarmUpEnd`). One Cancel all took sooner had no warm-up to end.
      - **One setting** (5a): "Warm up for, then unfollow or withdraw" on General (`cancelRequestsAfterWeeks`, same key),
        for every network, 2 weeks to start (`CANCEL_AFTER_WEEKS`); a business that kept the old 3 went to 2.
      - **Everyone already waiting started a fresh wait** (6b): the migration set `friends.warm_up_from` on every
        request waiting then, and a wait runs from the later of it and `since`, so each got a whole one. Their first
        visits are spread over the next 3 days, as the gap counts from it.
162.  **The backup AI answers what Claude sends back empty** (Chris, 13 Nov 2026, from the problem check's card: "Use
      the backup AI"). Claude sometimes answers with nothing at all, no words written, in about a second (3 Facebook
      drafts in a day ended "The AI couldn’t write that just now", and about 8% of profile checks a day "The AI
      couldn’t read them"), and asking it again with the same words rarely helps. A draft (`today.ts`) and a profile
      check (`checks.ts`) are asked again once (`askedTwice` in the worker's `ai/ask.ts`), and on that second try, when
      Claude declines or writes nothing, OpenAI answers the same request (`backupWhenDeclined`,
      `FallbackProvider.backupAfterDecline`). Only while Claude is answering: never while the backup answers everything
      already, nor while the switch in /admin is on Always Claude. Its tokens are recorded and charged as OpenAI's. No
      migration, nothing in the extension.
      - **When the backup can't answer either** (29 Nov 2026): from 17 Nov OpenAI was out of credit, and its error came
        in the stream, read as a busy AI. Claude declined one person's check twice, the backup failed "busy", and the
        check job waited and asked about that same person again every few seconds, so the 1,266 checks behind them
        waited 10 days. Now a backup that fails after Claude declined leaves Claude's decline as the answer
        (`askStructured`): that one check is "The AI couldn’t read them", tried again in a week, a draft "couldn’t write
        that just now", and the rest go on. OpenAI's out of credit, however it comes, is never a busy AI to wait for
        (`outOfCredit` in `packages/ai/src/openai.ts`).
163.  **Threads and X: find posts on the topic every hour and comment, warm up the good fits, and pitch only when
      asked** (Chris, 13 Nov 2026: "I want to add Threads and X to the social media outreach and social media content
      creator add ons. these should search often for new posts related to our niche and comment on them as the main
      activity, it should also like and comment on ideal customer profiles as well, it should not try to pitch unless
      the posts is specifically asking for people who offer what we offer"). He answered "1a, 2a (every hour), 3b, 4a
      5a 6a 7a 8a" for Social Outreach (the Content Creator's picks, 9a 10b 11a, are in its plan). Both are follow
      networks, built as Instagram's kit was (the plan's "The networks after LinkedIn"), but with no messages yet:
      - **Built now, then tuned** (1a): both kits are built from the sites' usual buttons, words and roles, with
        **Check Threads** and **Check X** for the person to press once, so the readers are tuned from what their own
        account shows; the AI helper (decision 142) and the problem reports catch the rest.
      - **A search every hour** (2a, "every hour"): in the working hours, each network's runner searches its posts with
        the playbook's own phrases in turn, newest first, and sends the posts under 2 days old for the AI's post check
        (decision 141's: only posts about the business's topic get a comment). The AI writes each customers' playbook a
        list for each, **Words to search Threads with** and **Words to search X with**, the person's to change, like
        Facebook's.
      - **Daily limits** (3b): 30 comments and 80 likes a day on each, halved for a new account and for a week after a
        warning, as everywhere (decision 96).
      - **Comments wait for an OK at first** (4a): as on Instagram and LinkedIn (decision 102), till 25 are OK'd and a
        week has gone by; Autopilot's go on their own.
      - **A pitch only when a post asks for someone who offers it** (5a), on **every** network: decision 144's offer to
        show them ("I can show you a demo if you're interested") ends a comment only when the post asks for someone who
        offers what the business offers, or for a recommendation of one ("anyone know a good CRM?"). A post that only
        asks for help with the topic gets a stand or a tip from the owner's field, with no offer.
      - **The good fits get the warm-up** (6a): who wrote a good post, and who replied to it, are checked by the AI as
        on Instagram (decision 92); the good fits get decision 161's visits, a random 1 to 3 days apart, 1 or 2 likes
        and one comment a visit, for the warm-up's wait.
      - **A follow, and unfollowed after the wait** (7a): good fits are followed (their follow is the request, as on
        Instagram), and unfollowed on their own once the wait ends without a follow-back. **No messages there yet**:
        nothing is ever written to anyone in their messages on Threads or X; that comes in a part of its own (Threads'
        came in decision 167).
      - **Replies to the person's comments** (8a): each hourly look also reads the person's notifications for replies
        to their comments; a reply goes on Needs you with an answer the AI drafted, which waits for an OK (Autopilot's
        too), and the phone gets a push when someone says yes to a demo.
      - **How it's built** (extension 0.137.0, migration 026800): core's kits (`NETWORKS.threads`, `NETWORKS.x`:
        `follows`, no `messages`, `postSearch` every 60 minutes for posts under 48 hours, `commentsWait: 'hold'`), the
        playbook's two lists (`threadsSearches`, `xSearches`, which the AI fills from the playbook's offer: phrases of
        1 to 4 words someone asking for help would write), and in the extension one reader and set of presses for both
        (`src/networks/follows/`), their jobs and asks (`src/jobs/follows/`) and their runners (`src/auto/follows.ts`).
        The hourly search, its replies read and the once-a-day jobs go while the network's **Every hour: search …**
        choice (`collect`) is on; the warm-up's like goes while **Like one or two of their posts before following
        them** is. The settings, Today's cards and the counters show both as every other network, and Settings →
        Team lets owners allow them or not (`rules.networksAllowed`).
      - **Their profile's checklist** (13 Nov 2026, after the owner's Threads settings page didn't load): each has its
        own words in `READY_WORDS.profile.on` and `PROFILE_CHECK_WORDS_ON` (Threads' name comes from Instagram; X's
        header is its cover, made at 1500 by 500). Nothing goes in for them yet, so the bios are there to copy. An item
        a network has no words for falls back to Facebook's, then a plain name, so a page never breaks on one again.

164.  **The playbook is what the AI follows, and a Test console shows it** (Chris, 13 Nov 2026: "i went to make changes
      to my playbook in the social outreach add on and I noticed it has the old methods in there and isn't currently
      following the playbook as written ... the system should follow the playbook also we should have a test console
      to understand the first messages it will send depending on different information and then how the rest of the
      conversation will go"). What was wrong: the newer ways (decisions 152 to 155, 144, 161 and 163) lived in code,
      while the playbook still showed opener styles that added a compliment or named the group, the old CRM
      questions went into every reply, and a follow-up was fed the check's "first step" ("ask how business is
      going"). He answered "1a 2a 3(use the stuff in the offer and the stuff for social content if there is any) 4a
      5a 6c 7a":
      - **What it says** (`script.ts`, `details.script`): a playbook holds its own words for every message the AI
        writes, grouped by when it goes: the first message and Reconnect; when they say yes, ask something, say not
        now or say no; follow-ups and the monthly check-in; the reminder and a missed booking; comments, warm-up
        comments, replies on the person's posts and answers in their groups; birthdays and new jobs. A part nobody
        changed follows the **starting words** (`startingScript`, by the playbook's goal), which are the owner's
        latest way, so a playbook saved before needs nothing. A save keeps only the parts that differ
        (`scriptToSave`), and **Back to the starting words** drops a part again.
      - **Close to the words, fitted to each person** (1a): the first message and the ask after a yes are the message
        itself (`asMessage`): the same ask, in the same order, at about the same length, with small changes so no
        two people get the very same text. Every other part says how the message goes (`asHow`). Words in
        [brackets] are filled in for each person (`SCRIPT_BLANKS`, `FILL_BLANKS`): [first name], [their kind of
        business], [what your offer gets them], [what your offer is], [open times] and [booking link].
      - **Up to three first messages that take turns** (2a): `script.first` holds one to three versions; a draft takes
        the one the person has used least (decision 23's turns), and Results shows which gets more replies. The AI
        opener styles are gone, and nothing is sent as written any more. A business's own openers from before become
        its first messages when the playbook is read (`openerAsFirst`: `{first name}` and `{outcome}` in today's
        brackets; one with `{guarantee}` is let go).
      - **Replies answer from the main offer and its lists** (3): the template's old CRM questions are gone. A reply,
        the ask after a yes, a follow-up, a check-in, a comment and an answer to a comment are told the main offer's
        lists for content under `<content_lists>` (`draftListsLines`: what makes it different, benefits, problems,
        questions with answers, before and after, the story, myths, and what never to say), to answer from in a
        sentence or two. A playbook's own questions are still there (**Questions it may ask**, optional) and are
        asked only when they fit.
      - **The rules no playbook changes are shown, locked** (4a, `LOCKED_RULES`): never names a group, never
        messages before they accept or follow back, the price and guarantee only when asked, no pitch after a no,
        nothing made up, never says it's AI, a comment offers only when a post asks, notes and warm-ups say nothing
        of the business, the words to avoid, and never a pitch to a client. Each is held in code as before; the
        playbook's words rank above everything else a draft is told and below these (`FOLLOW_SCRIPT`).
      - **Drafts not sent yet are written again** (5a): `RULES_VERSION` is 2. **Your messages** samples written
        before are read as none (`samplesNow`, `SAMPLES_RULES`) without holding the day, and are written from the
        playbook when asked. There the first message and the message after a yes can't be put in a person's own
        words any more (`playbookWorded`, rule `outreach_message_playbook`): they're the playbook's, changed under
        What it says; **Not quite right?** notes still apply, and follow-ups and the check-in can still be the
        person's own.
      - **Test it** (6c and 7a, `playbook-test.ts`, the worker's `outreach.playbook.test`): on each playbook's card,
        in the builder (with what's on screen, saved or not) and on the phone. The person makes someone up (name,
        what they do, what their page says, the network, how they know them), sees the first message, then plays the
        chat out: types their reply, taps a quick one (Yes, What is it?, How much?, Not now, No), lets them go quiet,
        or has the AI play them as someone interested, skeptical, busy or not interested. Each move shows the
        message that would go, what the AI read in the reply, and what happens next and when. It uses the same
        writer as Today's drafts (`writeDrafts`), with the real main offer, Knowledge, videos and open times.
        Nothing is sent, kept or booked, and each message counts against the daily AI limit.
      - **The step ticks are real** (`takesStep`, `stepOfItem`): on each network a step is done only while a playbook
        in use there has it ticked. Send friend requests holds requests and the like before one; Warm up holds the
        visits while they decide; Send a first message holds first messages and Reconnect; Follow up holds
        follow-ups and check-ins; Comment on posts holds comments and answers in groups; Post in groups holds the
        helpful post (rule `outreach_helpful_step_off`). Replies, the ask after a yes, a booking's reminders,
        birthday and new-job notes and requests to confirm always go. With no playbook in use on a network, nothing
        is held on that account.
      - **How it's built** (migration 027100, no extension change): `script.ts` (parts, starting words, the editors'
        state, what a draft is told), `today.ts` (`taskFor` writes every customer draft's task from the script;
        `firstStepFact` feeds the check's first step to Reconnect only), `conversation.ts` (samples from the script),
        `playbook-test.ts` in core (the moves, what each adds to the chat, the words) and in the worker (the action),
        the web's `ScriptStep` in the builder and `playbook-test.tsx`, and the phone's `playbook-script.tsx` and
        `playbook-test.tsx`. The migration gives a playbook started from the CRM demos template its first message
        and takes out its old opener styles and CRM questions.
      - **The Assistant does it too**: `outreach_playbooks` gives each playbook's words in full (`says`: its own
        where it changed them, the starting words where it didn't) and the locked rules (`rules`);
        `outreach_save_playbook` changes what it says a part at a time (`changes.script`: the parts given are laid
        over the ones saved, `withScriptChanges`); and `outreach_test_playbook` runs Test it, on a saved playbook or
        on changes not saved yet. Your messages shows a sample for each version of the first message
        (`SAMPLES_MOST.first` is 3).
165.  **The AI never claims to be one of them unless you said so, and a comment is about its post** (Chris, 14 Nov
      2026, on three warm-up comments waiting for his OK on Instagram. Under a Hispanic Heritage Month post, "Five
      days in and still waiting, same 😂": "i love this comment and the playfulness definitely keep the personality,
      but im not hispanic lol", "now for someone who is this is great", "so maybe we need a personal info section".
      Under a reel, "That caption got me, so real": "this comment feels like a bot, it’s not about the post at all it
      just feels like some generic ai or automated comment you see all over the internet, not good". And "That
      countryside setting looks so charming": "using not very popular words like charming ... a man would say
      something more like, that’s nice! or looks dope!"). What was wrong: every message and comment is written as
      the owner, and the AI was told the business, the offer and how the owner writes, but nothing of the owner as a
      person, and no rule kept it from filling that in. It is also given only a post's words (its caption, or what
      the network says its picture shows), never the picture or the video, and wrote something anyway when the
      words leaned on what it couldn't see. He answered "your picks 1-4" and "your pick for 5":
      - **About you** (1a and 2a; `app.user_about`, migration 027200, `user_about.set` and `user_about.get`,
        `ABOUT_YOU_WORDS`): one box on Settings → Account, on the web and the phone, in the person's own words,
        with what's worth saying beside it (where they're from, heritage, family, faith, hobbies and teams, past
        jobs). It is the person's alone: no teammate reads it, an owner included, the worker reads it only for the
        people of the business it is scoped to and only to write as that person, the phone never keeps a copy
        (it reads and saves with signal), its event and audit row say that it changed and never what it says, and
        a deleted account keeps none of it. It is core's, not Social Outreach's, so any AI that writes as a person
        can read it: for now that is outreach's messages and comments.
      - **Only when they bring it up** (3a; `ABOUT_OWNER_RULE`, `<about_owner>` in `todayDraftPrompt`): the AI may
        speak as one of them ("same") only where About you says so and the other person's own post or message
        brings it up. It never brings up the owner's own life first. With nothing in About you it keeps the warmth
        and the humor and reacts as a friendly outsider ("Five days in and no gifts yet? Somebody fix that 😂").
        Prompts that aren't given About you (a helpful post, sample messages, a video script, the like's short
        comment, and the Content Creator's posts) carry `OWNER_LIFE_UNKNOWN` (core's `writing.ts`): nothing of the
        owner's life but what they're given.
      - **A comment is about the post, or there is none** (`comment-says.ts`): the AI is told it has only the post's
        words (`POST_WORDS_ONLY`), gives back the post's own words its comment is about (`COMMENT_ABOUT_ASK`, the
        answer's `about`), and writes nothing when the words aren't enough. The checks behind it (`realComments`,
        in the worker's `writeDrafts`; `warmComment` for a like's): a warm-up comment whose `about` isn't in the post
        goes (`aboutInPost`); so does one that fits under any post or talks about the caption (`saysNothing`: "So
        real", "Love this", "That caption got me"), one in a brochure's words (`brochureWords`: charming, stunning,
        lovely...), and, with nothing in About you, a warm-up comment that makes the owner one of them
        (`claimsTheSame`: "same", "me too", "as a fellow", "been there"). With none left there is no comment: the
        like still went, and the next visit picks another post. An expert comment speaks from the owner's field, so
        it needn't point at the post's words and may say "we've been there" of the business.
      - **The words people type** (`COMMENT_PLAIN_WORDS`): nice, cool, dope, clean, solid, big, congrats, let's go.
      - **Locked, and written again**: two more of `LOCKED_RULES` show on every playbook, and `RULES_VERSION` is 3,
        so a message or comment waiting for an OK, or OK'd and not sent, is written again under these.
      - **Try a comment** (`playbook-test.ts`, move `comment`): at the foot of Test it, on the web and the phone.
        Paste what a post says or tap an example (someone's own heritage, a caption that leans on its video, a win,
        a question for an expert comment), pick warm-up or expert and the network, and see the comment that would
        wait for an OK with the post's words it is about, or that there'd be none and why. It says whether About
        you is filled in. Same writer and checks as a real comment; nothing is posted or kept.
      - **The Assistant does it too**: `get_settings` (my_account) reads About you for the person asking,
        `update_my_account` (`aboutYou`) saves it whole on a card that says only they see it, and
        `outreach_test_playbook` takes the move `comment`.
      - **The picture and the research** (4a and 5a) are decision 166.
166.  **The AI looks at the post before it comments, and HandsFreeOS studies how real people comment** (Chris, 14 Nov
      2026, the rest of decision 165: "this comment feels like a bot, it’s not about the post at all", and "this isn’t
      something every user needs its just something we need to do for now to improve comments have the extension do
      some extensive research on comments all all different types of posts on social internet and recognize the
      patterns, be aware some comments may be bots as well so try to avoid adding those to the context to learn
      from". His picks: 4a, the AI looks at the photo, or a frame of the video, before it comments; 5a, about 2,000
      comments over 3 days, mixed into the extension's normal day). Extension 0.140.0, migration 027300.
      - **The look** (4a; the extension's `networks/post-look.ts` and `auto/post-look.ts`, core's `PostLook`): with
        the post's own page open for its comment, the tab finds the post's own picture or video (the biggest drawn
        in the post's part of the page, never a face beside a name or a tile that opens another post). A photo is
        fetched by the background from the network's own picture servers, with no cookies, and made a small JPEG
        (768 wide). A video gives up to 3 frames drawn from the page's own player (now, two fifths and four fifths
        through, then put back), or its cover when the player can't be read. They go with the draft's request
        (`hfos-draft`'s `look`) and are kept nowhere: not on the computer, not in HandsFreeOS, not in an event or a
        log. **Instagram only** for now (`PICTURE_HOSTS`, `looksAtPosts`; every network from decision 172): elsewhere,
        and for a comment written from the web or the phone, the AI has the post's words alone as before.
      - **What the AI is told of it** (`postSeen`, `COMMENT_SAW_ASK`): that it sees the post's picture, or frames of
        its video in order, in place of `POST_WORDS_ONLY`; that a comment may be about what's seen; and to say what
        it saw that the comment is about (the answer's `saw`). `realComments` then keeps a warm-up comment that is
        about the post's words (`aboutInPost`) or, when a look was shown, about something it says it saw
        (`sawSomething`). Every other check of decision 165 stays. Whatever of the look doesn't work gives none, and
        the comment is written from the words: a look never stops a comment.
      - **The research is HandsFreeOS's own** (5a; core's `comment-research.ts`, `ops/comment-research.ts`): only
        HandsFreeOS staff who may change what the AI is told (`platform.ai.manage`) see its card, in Social Outreach
        → Settings → General → **Comment research**, on the web, and only they start one, stop one or use what it
        found. The database holds the same (a restrictive policy on `addon_outreach.comment_research` and
        `comment_samples`), so a teammate who isn't staff reads no row. Only the browser of whoever started it
        reads for it: for everyone else `outreach.comment_research.next` answers that there's none, and their
        extension does nothing and says nothing. One at a time.
      - **What it reads** (the extension's `jobs/instagram/comment-research.ts`, the once-a-day job
        `comment_research`): public posts under everyday hashtags of 17 kinds (`RESEARCH_TOPICS`: food, workouts,
        trips, pets, family, cars, sports, home projects, small business, homes for sale, style, outdoors, music,
        funny, big days, community, trades; none about the business), 2 hashtags a batch, 5 posts a hashtag, each
        post's View more comments pressed once and nothing else pressed or written. A third of the 2,000 a day
        (`researchRoom`), in batches 35 to 60 minutes apart, at a person's pace, with its window in front only while
        the person is away from their computer (decision 120), and it stops for the day on any Instagram warning.
        Instagram only (`RESEARCH_PLATFORMS`; every network from decision 172).
      - **What's kept is a comment's words alone** (`sortComment`, in the browser first and again in
        `outreach.comment_research.save`): never who wrote it, the post, its caption or its address; @names, links,
        emails and phone numbers are taken out of the words; never the post writer's own comments, nor the
        person's. Left out: a comment that reads like a bot's or an advert's (`looksLikeBot`: "DM me", "link in
        bio", "check my page", promos, giveaways, crypto and the like), one with no words or emoji, one not in
        English letters, and, when it's summed up, a long comment pasted under 3 or more posts (`isCopied`). Kept
        with the kind of post it was under and how many times it was seen (`comment_samples`), never past the
        2,000.
      - **Summed up** (the worker's `comment-research.ts`, job `outreach.sum_comment_research`): when it's full,
        when its 3 days end, or when staff stop it with 100 or more kept (fewer is only stopped). Code counts how
        the comments are written (`commentStats`: how long, how many are 5 words or fewer, with an emoji, only
        emoji, end with "!", ask something, end with a full stop, start lower-case, the most-said whole comments
        and words, and how often each of decision 165's brochure words really turns up). One AI pass reads up to
        40 comments a kind as quoted data and gives the patterns and real examples by kind of post;
        `checkedFindings` drops a pattern that reads like an order or names someone, and any example that isn't a
        comment really kept under that kind. With no answer from the AI the counts alone are kept.
      - **Nothing changes in anyone's comments until staff press Use in everyone’s comments**
        (`outreach.comment_research.use`, risk 2): the card shows the findings and the guide made of them
        (`commentGuide`, at most 2,400 characters) first. Used, it is the one guide for that network
        (`platform.comment_guides`, read and written only through its definers), and every business's **warm-up**
        comments on Instagram carry it (`commentGuideBlock`, `<how_people_comment>`, quoted as data: how real
        comments sound, never words to copy, never an instruction). Expert comments, likes' short comments,
        messages and other networks don't. **Take it out** stops it at once. A new guide takes the old one's place.
      - **Not the Assistant's** (`notForTheAssistant`): the two the extension calls are its own, and the four on
        the card are HandsFreeOS staff's study, not something a business does. The card's items are in the
        Assistant's checklist as `never`.

167.  **Threads messages as Instagram does: once they follow back** (Chris, 15 Nov 2026: "ok once we finish making
      sure the built actions work i want threads to work like instagram where if they follow back then we can message
      them and we warm up for 2 weeks and then unfollow if they don’t follow back"). The follow, decision 161's
      warm-up and the unfollow after the wait (decision 163's 6a and 7a) were there; only messages were missing.
      Threads has had messages on the web since May 2026: its list at `/messages/`, a chat at
      `/messages/t/<number>/`, and Message on a profile beside its Follow, which shows once they follow the person
      (or they follow each other on Instagram). He picked 1a 2a 3a. Extension 0.141.0, no migration.
      - **The first message is Instagram's** (1a): the AI writes an opener from their profile, which goes as the
        Sending choice says (waits for an OK, or goes on its own), then follow-ups in turn, and answers to whoever
        writes back, as on every network. **Never to someone who doesn't follow back** (decision 159):
        `outreach.send.queue` refuses one on Threads too, as a follow network.
      - **Instagram's limits** (2a): 10 first messages and 15 follow-ups a day (`followNetwork({ messages: true })`),
        halved for a new account and for a week after a warning. X keeps none (0 and 0): nothing is written in
        anyone's messages there.
      - **Good fits who follow already** (3a): decision 155's catch-up lists a first message to someone who follows
        the person and a check found a good fit, as on Instagram, with nothing new in Today.
      - **Only in their own chat** (the extension's `networks/follows/chats.ts`): opened by its number when it's
        kept, else by Message on their profile; typed only in that chat's own box (whose header links to them) while
        it's empty, sent with Send or else Enter; whatever was typed is taken out again when it isn't still their
        chat's box or it didn't go.
      - **Replies read every minute** (`auto/watch.ts`, decision 125): Threads' `/messages/` is kept open beside
        the other networks', and who wrote last goes to HandsFreeOS (`outreach.replies.note`) as Threads'. A reply
        is drafted next and goes any time of day (decision 133). **Read my chats** (`chats`, an ask and the runner's
        once-a-day job while Collect is on, 60 a day) sends each chat's latest messages for the AI's Chats tab.
      - **How it's built:** core's kit (`NETWORKS.threads.messages`, `MESSAGE_PLATFORMS`, the `chats` ask from
        0.141.0 in `ASK_KIND_SINCE_ON`, a chat's address in `network-words.ts`); in the extension the readers and
        presses (`networks/follows/chats.ts`, the spec's `messages`), the chats job (`jobs/follows/chats.ts`) and the
        runner's drafts and sends (`auto/follows.ts`, as `auto/instagram.ts` does them). **Check Threads** opens the
        person's messages and the newest chat, and looks for its box and who it's with; it never types in a chat,
        as the other person would see someone typing. The readers were built from Threads' code and Messenger's
        usual markup before anyone's Check outlined them, so the first Check Threads tunes them.

168.  **A playbook can start with an introduction in place of the pitch** (Chris, 15 Nov 2026: "need to add an
      introduction option that instead of doing the pitch we send an introduction after they accept our friend ship
      or sent a request or follow saying thanks for connecting and who we are and what we offer and if they are ever
      interested to reach out or something like that"). He answered "your picks", which were 1a 2b 3b 4a 5a:
      - **The choice is each playbook's** (1a; `details.opens`, `PLAYBOOK_OPENS`, `opensWithIntro`): What it says →
        **How the first message goes**: **Pitch** (the first message's question, then follow-ups, as before) or
        **Introduction**, on the web and the phone. A playbook saved before reads as Pitch, and a save that leaves
        `opens` out keeps what's saved (`PLAYBOOK_KEPT_KEYS`), so an old phone can't undo it. With Introduction, the
        **Introduction** part (`script.intro`, one version) is the first message (`firstMessagesOf`, which
        `openersOf` and Test it read), and the first message's versions show as **Your pitch**, since Reconnect still
        asks it after its catch-up.
      - **The starting words** (4a; `STARTING_INTRO`): "Hey [first name], thanks for connecting! I’m [your first
        name] with [your business name]. We help [their kind of business] businesses get [what your offer gets them]
        with [what your offer is]. If you’re ever interested, just reach out!" Two more blanks: [your first name], the
        first word of the person's name on their HandsFreeOS account (`<owner_name>`, given only when the task has
        the blank), and [your business name], from `<business>`. The AI keeps close to the words (`introTask`,
        `asMessage`), asks nothing they don't, and adds no link. Someone connected more than Say hi's 30 days and
        never talked to (`connectedLately`) gets a friendly hello in place of the thanks for connecting.
      - **Nothing follows it but the monthly check-in** (2b; `follow_ups.step` `intro`, `checkInsOnly`): a sent
        introduction starts its conversation with the follow-ups counted as done (`noteSent`, told by the draft's
        opener kind, or by `opener_uses` when it was noted by hand), so the next thing is the check-in 30 days on,
        then once a month, with no ask (`taskFor`'s check-in says nothing was asked). Their reply is answered as any
        reply and then waits for the check-in again, never restarting follow-ups. A yes still gets the ask for a time
        (`stepAfterYes`); not now and no work as before.
      - **Everyone who connects** (3b; `sayHiReady`'s `intro`, `connectedToMe`, `introsOnly`): Say hi takes, besides
        the person's accepted requests and the friends a check found fit, anyone who connected with the person
        themselves in the last 30 days (a request the person or the AI confirmed, or a follow) whom no check found
        not a fit. Clients, Don't pitch and anyone talked to before stay out as always (`pitchable`, `inPlay`). It
        does so only while every playbook in use on that network starts with an introduction, so nobody a check
        never found fit is pitched by another playbook. Instagram and every follow network still wait for a
        follow-back (decision 159). The daily goal's stock counts them the same way (`goalStock`).
      - **Drafts waiting are written again** (5a; `dropOtherOpening` in `outreach.send.queue`): a first message
        drafted the other way from how its playbook starts now goes if it waits for an OK, and is skipped if it was
        OK'd and not sent, so Today lists the person again and the next draft is the new way.
      - **Results counts it apart** (`OPENER_KINDS.intro`, `opener_uses.kind` `intro`): Which first messages work
        shows the introduction as its own row, with its replies and demos.
      - **Test it and Your messages**: the Test console starts with the introduction (labelled Introduction) and
        shows the check-in next; Your messages' samples show the introduction as the first message and no
        follow-ups.
      - **How it's built** (migration 027700, no extension change: the extension sends the opener the worker gave
        it): `script.ts` (the part, the choice, the blanks), `playbooks.ts` (`opens`), `openers.ts`,
        `conversation.ts` and `ops/conversation.ts` (the step), `today.ts` and `ops/today.ts` (the task, Say hi),
        `ops/checks.ts`, `ops/sends.ts`, `playbook-test.ts` in core and the worker, the worker's `today.ts`,
        `samples.ts` and the stand-in model, the web's builder and Playbooks list, and the phone's playbook screens.
        The migration lets `follow_ups.step` and `opener_uses.kind` be `intro`.
      - **The Assistant does it too**: `outreach_playbooks` gives `says.intro` and `details.opens`, and
        `outreach_save_playbook` takes `changes.opens` and `changes.script.intro`.

169.  **Not sure where they live holds only the people it really can't place** (Chris, 15 Nov 2026: "it says there
      are 1676 people it doesn’t know where they live but when i go to look at them it shows the country under their
      name. i don’t get it", then "Best guess decides"). Changes decision 86. With Only the United States and Ask me,
      the list held 1,695 people: about 1,260 the AI gave a best guess for but marked not sure (870 of them the United
      States), about 350 with nothing to go on, 47 whose "Lives in" the AI agreed with but who it also named where
      they're from (Karla Rodriguez, "Lives in Brookings, South Dakota; originally from Honduras", and DrTricia from
      decision 86 again), and about 40 torn between two countries. Each row showed the guess under a green "Worked out
      from their profile and friends", and never why they were there. Built:
      - **The best guess decides** (`countryCantTell`, and `countryFateSql`): an AI not sure but leaning one way
        reaches or skips by its guess, like a sure one. When we can't tell covers only nothing to go on, a "Lives in"
        the AI's look says is wrong (it thinks they live elsewhere), and an AI not sure between two countries the
        setting treats differently. A sure AI decides whatever second country it named: that was mostly "most of the
        owner's friends are in the United States", which says nothing about them.
      - **Where they're from never counts against where they live** (`lookedCountry`): beside a "Lives in" the AI
        agrees with, its second country isn't kept. Migration `20261027027800_outreach_lives_in_alt.sql` lets go of
        every one kept before, since which the AI agreed with isn't known. The look's prompts (`checks.ts`,
        `partners.ts`) now say a second country is only one they might live in: never where they're from, and never
        just because the owner's friends live there.
      - **Each row says why** (`whyUnsure`, `countryUnsureWhy`), in bold at its top, on the Not sure list and for
        anyone When we can't tell skips: "Nothing on their profile or from their mutual friends says where they
        live.", "Their profile says they live in United States, but the AI thinks it’s Nigeria.", or "It could be
        Australia or United States, and the AI isn’t sure which." A look the AI wasn't sure of is tagged **Best
        guess, not sure** in grey (`countryTag`), never as worked out. The list's note and the setting's say the same.

170.  **Each network's page says what it's really doing, and How hands-off? picks its choices** (Chris, 16 Nov 2026:
      "let’s do this redesign for all of the platforms and the different settings pages", after the mockups of
      Settings → Threads, then "1a 2a 3a"). The owner couldn't find Sending: it was "What it does on its own", greyed
      under Autopilot, beside long lists. Part 1 (the network pages) and part 2 (You, Team, Your computer and the
      problem lines, repeats folded) both built; part 2 is app pages only, with no new extension:
      - **A status card at the top** (`network-status.ts`, `networkStatus`), on the web and the phone, the same words
        from one place: **Running** ("Today so far: 3 friend requests and 12 likes."), **Waiting on you** (no
        computer, signed out, Chrome hasn't let it on the network, offline in the working hours, Autopilot's people or
        Needs you's items there, with "The rest keeps running."), **Stuck**, **Stopped for today** (a warning, or Stop
        for today pressed), **Resting** (outside the working hours, or Start my day not pressed) and **Yours** (I do it
        myself, or a network it doesn't work on its own). A button goes where there's something to do (Review, OK the
        people, Your computer, Open Today), and See what happened opens Today on that network. Today's network cards
        carry the same chip, and a stuck network's line.
      - **Stuck** (`stuckOn`; the owner's default, `STUCK_FAILURES` 3 and `STUCK_QUIET_MINUTES` 60): the network's
        newest feed lines are the same failure 3 times in a row, nothing else went there in the hour, and the first of
        them is an hour old. The extension tells failed lines apart from 0.142.0 (`failed`, a new kind of step:
        migration `20261027027900_outreach_failed_steps.sql`).
      - **How hands-off?** (1a, `hands-off.ts`): four buttons, safest first, in place of the Sending, Replies and
        helpful posts lists: **I do it myself** (sending Off, replies drafted), **I OK each message** (Steps, or
        Messages first each morning, which stays a switch under it), **Autopilot**, and **All on its own** (Everything,
        replies on their own, posts after an OK going up on their own where the network takes it). Each is a set of the
        choices kept since the start (`withHandsOff`), so the extension, the Assistant and old screens read them as
        before; choices that match none read as **Your own mix** (`handsOffOf` null), their picks under More settings.
        A level the business doesn't allow can't be pressed and says who can allow it.
      - **Autopilot is each network's own** (2a; changes decision 151's 7a): Facebook's is still the `autopilot`
        column, every other network's `networks.<network>.autopilot`, a network that never said following Facebook's.
        `withinRules` says each one (`autopilotSaid`); a save from an old screen that leaves a network's out keeps what
        was saved (`ownAutopilotKept`); the day's list (`outreach.autopilot`, the worker's `autopilot.ts`) is made for
        the networks it's on for (`autopilotNetworks`). Picking a level as Autopilot goes off sends `picked`, so the save
        keeps those picks over the person's own from before Autopilot (`keepOwnPicks`). Settings → You has **How
        hands-off, on every network**, which sets them all at once (`withHandsOffEverywhere`) and says when they differ.
      - **The rest of the page**: What it does as short switches with one-line helpers (`firstSentence`), Facebook's
        While you use Facebook switches, Daily limits in a line with Show every limit and Go full speed, the profile,
        and **More settings**, folded, for the rest (replies, helpful posts, how it answers requests, unfriending, young
        accounts, Check, set up again, and the team's say for an owner).
      - **"Check you're signed in" only on a sign-in page** (3a, extension 0.142.0): a page that didn't show a menu, a
        profile or a list says what it didn't show and to ask again in a few minutes, or that it tries again on its own;
        only a page that really asked the person to sign in, or sent the window somewhere else, still says to check.
      - **Settings → You, Team and Your computer** (part 2, `settings-pages.ts`, the web's and the phone's words and
        rules from one place): each setting a row that says how it stands, with **Change** for the ones that need more
        room, so the page reads at a glance. **You**: How hands-off, on every network, with each level and the networks
        at it under it (`handsOffGroups`); How the AI writes as switches; **Working hours** in a few words ("Mon–Fri,
        9 AM–5 PM", `hoursLine`), opened by Change or by an hours problem; **Alerts** (what waits for you as one pick,
        the day's numbers and someone accepting as switches); Your profiles (Open) and Set up. **Team**: Your people
        with the networks each works (`outreach.automation.people` says them, `networks`) and a Training wheels chip;
        one **Networks** list in place of a card for each network, each row its most a day for each person
        (`teamLimitsLine`), the team's switch or Always on, and Limits; **What people may pick** (How hands-off they may
        go, `levelsAllowed`, and Where a new person starts, each behind Change); **For the whole business** as short
        picks (countries and the extension's link behind Change); and More settings, folded, for people found by topic
        checked a day. **Your computer**: one card for the computer that works (working, offline or signed out, a chip,
        the extension's version and when it was seen, Rename, then the one blue download button of decision 189 with
        How to install it folded), the others standing by folded under it; **Run a job now** folded by network, one open at a time; and **Asked lately**, where asks that ended
        the same way (the network, the kind, what about, how it ended and its line) fold under the newest as "The same,
        3 more times since 9:12 AM" (`foldAsks`). One still going never folds, so its Stop and Carry on stay to hand.

171.  **One work window, a tab for each network, closed the moment its work is done** (Chris, 16 Nov 2026: "the
      extension keeps a lot of tabs and windows open, we should have it try to limit it to only what it needs", then
      "your picks": 1a, 2a and 3; extension **0.147.0**, no migration). With every network and Content Creator on, it
      could have about 19 windows open: a runner window for each network, kept between steps when the next was under 5
      minutes away (most networks' steps are 2 to 8 minutes apart, so open all day), another for each ask beside it,
      one per network for Content Creator, and windows nothing remembered after Chrome restarted the background or a
      new build loaded.
      - **One work window** (1a, `src/opened.ts`): every `WorkTab` placed `window` (each runner's, each ask's that
        isn't in the person's own window, and Content Creator's reads and posts) opens a tab of the one work window,
        beside the person's as before, opening it when it isn't open (one at a time, so two networks starting at once
        never open two). Its tab is the one shown while no other network's page is read in front; a read that needs
        the screen still brings the window in front with its tab (decision 120). The messages window stays as it was
        (decision 125). So two windows at most.
      - **Closed the moment its work is done** (2a): a runner's tab closes at the end of each go (`tick`), not after a
        gap over 5 minutes (`KEEP_WINDOW_MS` is gone); Content Creator's after each thing it does (`researchTick`), not
        once nothing waits; an ask's at its end, as before. Every step opens its own page anyway. The window closes with
        its last tab. A runner and an ask on one network still take turns (decision 43), so they share the network's
        moment rather than one tab: the runner's tab is closed by the time its go ends.
      - **Nothing left open** (3): closing a work tab closes the tabs and pop-ups its pages opened, and theirs
        (`closeWorkTab`, by Chrome's opener); a work window left holding only network pages its own opened closes too.
        A tab of the person's in it keeps it open, and the next work opens a window of its own. Each window and tab is
        kept in Chrome's storage with a mark for this run of Chrome and the extension (`hfos.run`, in session storage),
        so a background Chrome stopped while idle finds its work window again. A new run (Chrome started, a new build
        loaded) first closes what an earlier one left (`ready`, `leftovers`): a window it kept that still holds a tab
        it opened, or one at the size it opens its own at (1100 wide, up to 900 tall: what builds before 0.147.0 left,
        the messages window too), only when every tab in it is a network's page and the person isn't in it. A runner
        takes over a tab only when this run opened it (`isOurs`), never one of the person's that came to have its
        number after Chrome started again. Tabs in the person's own window (getting their file, cancelling old
        requests) stay as they were: they may need to finish those.

172.  **The comment research, and the look at a post, on every network** (Chris, 16 Nov 2026: "i just noticed the
      comment research on is on instagram, it should be on all the platforms we have built", then "1a 2a 3b 4a").
      Decision 166 was Instagram's alone; now it's every network built: Instagram, Facebook, LinkedIn, Alignable,
      Threads and X. Extension 0.144.0, migration `20261027028200_comment_research_every_network.sql` (it only widens
      the two checks that said Instagram).
      - **One Start, six researches, six guides** (1a): **Start the research** starts one on every network not reading
        (`outreach.comment_research.start` with no network; one network's, with `platform`, for Run it again), each
        about 2,000 comments over 3 days (`RESEARCH_TARGET`, `RESEARCH_DAYS`), one at a time a network. The card has a
        row per network (`networks`), each summed up on its own, with its own **Use in everyone’s comments** and
        **Stop using it** (**Stop using it in comments** from decision 191): a network's guide reaches only that
        network's comments (`comment_guide_in_use(platform)`). A network a research reads for needs extension
        0.144.0 (Instagram's 0.140.0, and Facebook's and LinkedIn's 0.151.1 from decision 191: `RESEARCH_SINCE`).
      - **What each reads** (2a, `researchSearches`): everyday kinds of post on Facebook, Threads and X through
        search words (`RESEARCH_TOPICS`' `words`: dinner, my dog, road trip and so on), as each network ranks them;
        Instagram keeps its hashtags; LinkedIn reads work kinds (`WORK_TOPICS`: new jobs, wins, tips, hiring, events,
        asking for a recommendation, running a business, community); Alignable reads the posts in the person's
        town's group and in the groups they're in (`ALIGNABLE_TOPICS`), as it has no search. None is about the
        business. The AI that sums one up is told which network it read (`commentResearchSystem`).
      - **The extension** (one driver, `jobs/comment-research.ts` `readCommentsFor`; each network's reader in its
        own `comment-research.ts`): a once-a-day job (`comment_research`) on every runner, before the profile read,
        asked for without a word once its turn comes (`researchRuns`), nothing for anyone who didn't start one. A
        post read once for a research isn't read again (`seenPosts`, kept as short numbers made from the addresses,
        never the addresses). Only comments are read: Facebook's and LinkedIn's box of who reacted is never opened
        (`hfos-engaged` with `reactions: false`), LinkedIn's post links come from Copy link to post caught on the
        page, and nothing is written. Every rule of decision 166 on what's kept stays.
      - **A network's guide in its topic comments too** (3b): `commentGuideBlock` goes in warm-up comments and in
        comments on posts found by topic (expert comments), where it shapes how the comment sounds and never what
        it says, which is still what the comment's task asks.
      - **The look on every network** (4a, `PICTURE_HOSTS`): the post's own part of its page as a comment there goes
        (Facebook's and LinkedIn's `lookStep`, Alignable's and Threads' and X's `theirPostPart`), and each network's
        own picture servers (Meta's for Facebook and Threads, `licdn.com`, `twimg.com`, Alignable's own addresses),
        which the manifest lists. Facebook's comment on a good post opens the post before the AI writes. Warm-up
        comments are still written by the like picker. Kept nowhere, as before.

173.  **The introduction starts a networking chat** (Chris, 16 Nov 2026: "i want to adjust the introduction method
      where after it introduces, it asks them a question about their business, not trying to pitch just to get them
      to talk, but if there is a clear opportunity to say we can fix an issue they mentioned … then mention, and also
      if it makes sense to ask would they like to schedule demo no pressure i just like people to see whats out there
      for them", "Basically it should try to have a networking conversation … if I know of anyone in their area (or
      if they are nationwide) that needs what they do i'll make sure to mention them, and maybe if the time never
      makes sense to jump on a demo call maybe offer a networking call where i can learn a bit more about them (i'm
      making it about them so they don't feel like they are being pitched)", "these should be options in the
      playbook and turn it on for me"). The answers: 1 in Chris's own words, 2a, 3a, 4a, 5 in Chris's own words. Changes decision 168's 2b:
      - **The introduction ends with a question about them** (Chris's 1: "people like talking about themselves so if
        there is anything from their profile we can pick up specifically then we should try to do that so it doesn't
        look like a generic message"; `STARTING_INTRO`, the blank [a question about them]): "… We help [their kind of
        business] businesses get [what your offer gets them] with [what your offer is]. [a question about them]".
        `FILL_BLANKS` says it's one easy question about them as a person, from something specific on their pages, in
        the facts or the chat (a trip, a milestone, a post, how they got started), never about the offer and never a
        yes-or-no one, and their line of work only when nothing stands out. A playbook with its own introduction keeps
        it.
      - **One nudge, then the monthly check-in** (2a; `introSent`, the part **Nudge after the introduction**): a sent
        introduction starts its conversation one follow-up short of the playbook's, so one nudge goes at the last
        follow-up's gap (2 days to start), then a check-in once a month. Today lists it as "Introduction sent, no
        answer yet · one nudge". After a reply it's check-ins only, as before.
      - **Replies stay about them** (`networkingReplyTask`, for a reply on step `intro`): warm, interested, one easy
        question back, never a pitch. It may offer, each once in the whole chat and one at most in a message, only
        while its switch is on: a **demo** (3a: only when they name a problem the business fixes, with a line that the
        owner can help; part **Offering a demo**, "Would you be open to a quick demo sometime? No pressure, I just like
        people to see what’s out there for them."), a **networking call** (3a: when a demo doesn't fit or they passed
        on it, once they've gone back and forth a bit; part **Offering a networking call**, "Would you be up for a
        quick networking call sometime? I’d love to learn a bit more about you and what you do."), and **sending
        people their way** (4a: once they've said what they do and where; part **Sending people their way**, "If I
        come across anyone in [their area] who needs [what they do], I’ll send them your way.", "anywhere" for
        someone nationwide). A question about the offer is answered from the playbook's words, then back to them.
      - **Only a yes to a demo or a call is a yes** (`ANSWER_AFTER_INTRO_ASK`, the draft's `took`, `answerOf`,
        `tookOf`, `outreach.answer.note`'s `took`): a friendly answer to the question about them is no yes. A yes to a
        demo gets the ask for a time on the playbook's link, as before; a yes to a call gets the part **When they say
        yes to a call** ("Great! I have [open times], do any of those work? Or grab any time that works for you here:
        [booking link]") with its own open times.
      - **The call books on the person's own calendar** (Chris's 5: "use the chris's calendar for the networking call and
        the demo calendar if it's a demo"; the worker's `callLinkFor`, `follow_ups.call`): the oldest calendar the
        person owns that's on, public and isn't the playbook's demo page, on the business's booking site. For the
        owner that's Chris’s calendar, so nothing needed setting up; each teammate's calls go on their own. The link
        has no demo ref, the follow-up after it and a reply that books a time use that calendar, and a time booked
        from it never counts as a demo (`times-check.ts` leaves out `linkRef`). With no calendar of their own, the
        call's ask goes with no link.
      - **Switches in the playbook** (`details.networking`, `PLAYBOOK_NETWORKING`, kept in `PLAYBOOK_KEPT_KEYS`):
        What it says → **The networking chat** → In the chat after it: **Offer a demo when it fits** (when they ask,
        since decision 176), **Offer a
        networking call**, **Offer to send people their way**, on the web and the phone, with the chat's five parts
        under them. All on to start and for a playbook saved before them, so the owner's CRM demos has them on with
        nothing changed. They show, and do anything, only for a playbook that starts with an introduction
        (`partShown`, `networkingOf`).
      - **Test it** shows the nudge (labelled Nudge) and then the check-in, offers no times in the chat's replies, and a
        yes to a call gets the call's ask with that calendar's times. The Assistant reads and changes it all
        (`outreach_playbooks`, `outreach_save_playbook`'s `networking` and the new parts).
      - **How it's built** (migration 028100 adds `follow_ups.call`; no extension change): `script.ts`,
        `playbooks.ts`, `conversation.ts` and `ops/conversation.ts`, `today.ts` and `ops/today.ts`,
        `playbook-test.ts` in core and the worker, the worker's `today.ts`, `times.ts`, `times-check.ts` and the
        stand-in model, the web's builder and the phone's playbook screens.
      - **Next** (the owner's 6a to 9a, its own part): referring the people the owner has really talked with on posts asking
        for a recommendation.

174.  **Refer the people you've really talked with on posts asking for a recommendation** (Chris, 16 Nov 2026: "we
      need to build the skill of referring these people on relevant posts, only the ones that we've had a decent
      conversation with"). The answers: 6a, 7a, 8a, 9a. It goes with decision 173's "I'll send people your way":
      - **The posts are those already read** (6a; `posts.asks`, `POST_CHECK_SYSTEM`, `checkedPostAsks`): the post check
        of the posts from the person's groups, Find posts and the post searches (decisions 18 to 20, 49, 141) now also
        says what a post asks people to recommend someone for ("a roofer in Boise"), whatever else it makes of the
        post, so a post that's no lead and no comment can still be one to refer on. Up to 120 characters, null for a
        post that asks for nothing.
      - **Only someone you've had a real chat with** (7a; `REFER_REPLIES`, the worker's `findReferralJob`): someone the
        post's reader talked with who wrote back at least twice (two `replies` rows), not marked not a fit by the
        person themselves (`stages.mark` lost, `marked_by` person), not on Don't pitch or Never contact, not the post's
        writer, and not referred in the last 30 days unless that one was put aside (`REFER_EVERY_DAYS`). A no to the
        demo doesn't count against them. The most recent 40 talks are the AI's to pick from.
      - **The AI picks one, or nobody** (`REFER_PICK_SYSTEM`, `referPickPrompt`): only someone who plainly does what the
        post asks for, where it's asked (or anywhere, for someone nationwide or online); a close trade isn't the same
        trade, and when it's unsure it picks nobody. It gives why in a short line.
      - **A comment naming them and a heads-up to them** (8a; `REFER_WRITE_SYSTEM`, `referWritePrompt`, the parts
        **Referring them on a post** and **The heads-up to them**): written from the referred person's playbook (the one
        their first message came from), honest that the owner has talked with them, never that they've hired or worked
        with them, saying nothing of the owner's own business and never naming the group (decision 157). The heads-up
        gets the post's link in place of [post link]. A draft that names a group, leaves a blank or runs past 1,000
        characters is thrown out. Starting words: "You should reach out to [their name]! They do [what they do] in
        [their area], and I’ve really enjoyed getting to know them." and "Hey [first name], someone was just asking for
        [what they need], so I mentioned you. Here’s the post if you want to jump in: [post link]". Tagging is the
        person's: Today says to type @ and their name, where the network lets them.
      - **Both wait for your OK on Today, even under Autopilot** (9a; `outreach.referrals`, `outreach.referral.done`,
        `outreach.referral.skip`): **Refer someone you’ve talked with** on Today, the web's and the phone's, shows the
        post and what it asks for, who and why, the comment and the heads-up (to change and copy on the web, to hold
        and copy on the phone), **Open the post** and **Open their chat**, then **I did both**, which notes it with the
        words as they were sent, or **Not this one**, which puts it aside for good. It's the person's own: nobody else
        on the team sees it. The phone hears of each once ("You could refer …"). At most 3 new a day, from posts seen in
        the last week; one a post.
      - **A switch in the playbook** (`details.refer`, `PLAYBOOK_REFER`, kept in `PLAYBOOK_KEPT_KEYS`; `refersOf`):
        What it says → **Referring people you’ve talked with** → **Refer them on posts**, on the web and the phone, with
        the two parts under it. On to start and for a playbook saved before it, so the owner's has it on with nothing
        changed. Someone whose playbook has it off is never referred. `LOCKED_RULES` says who may be referred.
      - **How it's built** (migration 028300 adds `posts.asks` and the table `addon_outreach.referrals`, each person's
        own; no extension change): `referrals.ts` and `ops/referrals.ts`, `posts.ts`, `script.ts` and `playbooks.ts` in
        core; the worker's `referrals.ts` (job `outreach.find_referral`, queued once a post by `outreach.post.checked`
        with `asks`) and the stand-in model; the web's `referral-card.tsx` and the phone's `referrals.tsx`. The
        Assistant lists them, notes one done and puts one aside (`outreach_referrals`, `outreach_referral_done`,
        `outreach_skip_referral`).
      - **Next**: the extension posting the comment and sending the heads-up itself: decision 185.

175.  **The introduction's question goes as its own message, right after it** (Chris, 17 Nov 2026: "the introduction
      message from the outreach playbook says it should ask a question and I don’t see the question in the messages
      it’s asking me to ok. also the question should be in a second message right after the introduction so it’s not
      all in one"). Builds on decision 173's 1:
      - **Why some had no question**: the 11 introductions waiting since the morning of 16 Nov were written before
        decision 173 went live, with decision 168's words ("If you're ever interested, just reach out!"). Every one
        written since asked a question, in the same text as the introduction.
      - **Two texts** (`introTask`'s `two`, `voiceLines`; the worker's `writeDrafts`, core's `introTexts`): when the
        person sends a message as a few texts (Settings, How the AI writes for you, on to start and on for the owner),
        the AI writes the introduction with no question in it, a blank line, then the question alone, and the
        extension sends them a few seconds apart, as every message of a few texts goes. A draft that comes back as one
        text has its last sentence moved to a text of its own when it's a question of three words or more; one of
        more than two texts keeps its last alone and joins the rest. Today shows the two texts to copy in turn. For
        someone who sends each message as one text it stays one message, the question last, and to someone's
        Requests on Instagram it's one text, as every first message there is.
      - **It always asks** (`introTask`): the question the playbook's words ask, or, when a playbook's own
        introduction asks none, one about them from their page. A draft that asks nothing goes while another asks
        (the worker's `asksThem`).
      - **Written again** (`RULES_VERSION` 4): every message still waiting for an OK, or OK'd and not sent, is written
        again the next time the extension queues one, so the introductions already waiting ask the question, as two
        texts.
      - **How it's built** (no migration, no extension change): `today.ts`, `voice.ts`, `sends.ts` and the words of
        `script.ts` in core; the worker's `today.ts` and the stand-in model.

176.  **The networking chat is short, and relates to what they say** (Chris, 18 Nov 2026, after testing it: "it's
      asking to many questions and trying to make the conversation go on to long. Also doesnt relate to what they say
      enough, like for example it asked what they like most about the hvac business and i wrote I just like to solve
      people's problems, and it just wrote a generic respond and then another question. it should have said some like
      like yeah I get what you mean that's why I started my business as well, felt like crm's were too complicated and
      didn't do what businesses needed so I built one that did, and was easy to use"). The answers: 1a, 2 and 3 in
      Chris's own words, 4a. Changes decision 173's replies:
      - **Why it read that way**: every reply was told to ask a question back, nothing told it when to wrap up, and it
        was never told to share the owner's story. The owner's About you is empty, and the rule about the owner's life
        (decision 165) kept it from saying "I get that".
      - **It reacts, then shares the owner's story** (`networkingReplyTask`; Chris's 3: "it should be using the info in
        the main offer"): a line or two that shows the owner read what they said, never one that could go to anyone,
        then, when something connects, a sentence from the business's story or what it believes in the main offer's
        lists (**Your story**, given to every reply since decision 164). `ABOUT_OWNER_RULE` and `LOCKED_RULES` now count
        the business's story as the owner's own, beside About you.
      - **Fewer questions** (1a; `networkingStand`): a question only when the chat would stall, and never when the
        owner's last message asked one (any of its texts), so the reply to the introduction's question asks nothing.
      - **A demo only when they ask** (Chris's 2: "only offer the demo if they ask about the crm or more about what we
        do or how it works etc, give a quick response to answer then say I’d love to show you a demo if you have a bit
        of time in the next week or so"): when they ask what the business does, what it offers, how it works or the
        price, a sentence or two from the offer and the lists, then the part **Offering a demo**, whose starting words
        are now Chris's: "I’d love to show you a demo if you have a bit of time in the next week or so." Never when they
        only name a problem. The switch reads **Offer a demo when they ask**.
      - **It wraps up after two replies** (`NETWORKING_WRAP_AFTER`, a few texts in a row counting as one, or sooner
        when they sign off), in one message that asks nothing (Chris, 18 Nov 2026: "just mention something like…if
        they ever want to network and see how we can support each other or refer each other then let’s jump on a
        call and then send the Chris’s calendar and then say if i see anyone online looking for your services in your
        area I’ll be sure to mention you"): unless they've just asked about the business, the part **Offering a
        networking call**, "If you ever want to network and see how we can support each other or refer each other,
        let’s jump on a call. Here’s my calendar: [calendar link]", then the part **Sending people their way**, "If I
        see anyone online looking for [what they do] in [their area], I’ll be sure to mention you." Each once in the
        chat and only while its switch is on; once said, only a warm sign-off. Before that, nothing of the wrap-up.
      - **The call's link is in the wrap-up** (the draft's `callLink`, the worker's `callLinkFor`, a new blank
        **[calendar link]**): the person's own calendar, as for a yes to a call (decision 173), never the playbook's
        demo link. For the owner that's Chris’s calendar. With no calendar of their own, the words that give the link
        are left out.
      - **The lists are renamed** (Chris's 3: "the part in the main offer thats for social posts should just be for both
        the content creator and outreach so maybe we should rename it?"): Settings → Main offer → **For your posts and
        messages**, on the web and the phone (`MAIN_OFFER_LISTS_WORDS`), was For your content (docs/main-offer.md).
      - **Written again** (4a; `RULES_VERSION` 5): every message still waiting for an OK, or OK'd and not sent, is
        written again the next time the extension queues one.
      - **How it's built** (no migration, no extension change): `today.ts`, `script.ts`, `about-owner.ts`,
        `ops/playbooks.ts` and `sends.ts` in Social Outreach; the worker's `today.ts` and `playbook-test.ts`; the lists'
        words in `main-offer/lists.ts`.

177.  **What each person does and where, your own town, and Focus on local groups** (Chris, 18 Nov 2026: "this means we
      should be keeping track of the area people are in and service if they are a local business. Also we should have
      a setting to focus on groups in our local area. this way we could also ask if they want to do a networking
      meeting in person this means we need to add our location and a radius for local meetings"). The answers: 1a, 2a,
      3 as offered. The first of four parts; the calendars and meetups (decisions 178 and 179), how the chat goes
      (decision 180), and tagging referrals come next (see Not yet).
      - **What they do and where** (1a, `local.ts`): their line of work ("roofing"), the town they work in with its
        state ("Austin, TX"), and whom they serve (**Local**, **Nationwide** or **Online**). The AI says it from their
        page and the chat as it writes to them (an opener, a reconnect, a reply, a pitch: `asksTheirWork`) or checks
        them (`THEIR_WORK_ASK` in every check), and it's kept on their profile (`addon_outreach.profiles` `work`,
        `area`, `town`, `reach`, with how it's known: `area_how` `page`, `chat` or `typed`). What the chat says beats
        their page, and nothing the AI reads clears anything (`noteTheirWork`, `outreach.their_work.note`).
      - **Shown and changed on their card** (the person menu's **What they do and where**, web and phone): "Roofing ·
        Round Rock, TX · Local · 18 miles away", with how it's known, and **Change** to set it by hand
        (`outreach.their_work.set`, the Assistant's `outreach_set_their_work`). What a person sets, the AI never writes
        over. A town must be a known US town with its state; anything else is refused with how to write it
        (`outreach_unknown_town`).
      - **Towns are the US Census Bureau's** (`us-towns.ts`, as Alignable's near towns since decision 115), so how far
        apart two are is worked out with no lookup and no map key: `townOfArea` reads "Austin, Texas" or "Austin TX"
        as `austin-tx`, `townsNear` and `milesBetweenTowns` measure as the crow flies. A place that isn't a known town
        ("Central Texas") is kept as the AI wrote it, with no miles.
      - **Where you are** (2a, Settings → You, web and phone): each person's own town and **How far is local** (10,
        25, 50 or 100 miles; 25 to start), with the towns that takes in. It starts from the business's address
        (`suggested`) until they save their own (`outreach.location.get` and `outreach.location.set`, the Assistant's
        `outreach_location` and `outreach_set_location`; columns `home_area`, `home_town`, `radius_miles` and
        `local_focus` on `addon_outreach.automation`). Each person's own: how far someone is, and whether they're near,
        is measured from the person looking.
      - **Focus on local groups** (3, a switch under Where you are, which needs a town; clearing the town turns it off,
        `outreach_local_needs_town`): group searches take each word with the person's town and the four towns nearest
        it first, then the words alone (`groupSearchWords`, `LOCAL_SEARCH_TOWNS`; Alignable's already stay in town); a
        group named for one of those towns counts as in their area when its fit is read (`withLocalArea`); and on
        Today, people who work inside the radius go first within each kind of step.
      - **The AI is told** (`theirWorkFact`): what they do, where, and whether they're local to the owner and about how
        far, for the line about sending people their way (decision 176) and, next, the coffee for locals.
      - **How it's built**: migration `20261027029400_outreach_local.sql`; `local.ts`, `ops/local.ts`, `ops/towns.ts`,
        `checks.ts`, `today.ts`, `ops/group-checks.ts`, `ops/groups.ts`, `ops/today.ts` and `person-menu.ts` in
        Social Outreach; the worker's `today.ts`; the web's `location-part.tsx` and `their-work.tsx`, and the phone's
        `local.tsx`. No extension change.

178.  **Your Networking calendar and Lead calendar, and coffee for locals** (Chris, 18 Nov 2026: "we should have a
      networking calendar and a lead calendar that users of this add on will use. mine is the Chris’ calendar and the
      Demo Calendar respectively"; their picks 5a and 4a). The second of the four parts begun in decision 177:
      - **Your calendars** (Settings → You, web and phone, each person's own): **Networking calendar** and **Lead
        calendar**, each one of the business's calendars that takes bookings online now (on, public, on the booking
        site, which is on), or **None picked** (`outreach.my_calendars.get` and `outreach.my_calendars.set`, the
        Assistant's `outreach_my_calendars` and `outreach_set_my_calendars`; columns `networking_calendar_id` and
        `lead_calendar_id` on `addon_outreach.automation`, cleared when the calendar is deleted). A calendar that can't
        be booked online is refused with how to fix it (`outreach_calendar_not_bookable`), and a pick that stops taking
        bookings counts as none.
      - **A demo books on the Lead calendar** (5a; the worker's `leadLinkFor`, core Today's `leadPathOf`): its link,
        with the demo's ref, and its open times (decision 149) take the place of the playbook's link, which stays the
        backup when none is picked. The link is on the playbook link's own address when that's the business's booking
        site, else HandsFreeOS's.
      - **A networking call books on the Networking calendar** (`callLinkFor`): the wrap-up's link (decision 176) and
        a yes to a call (decision 173). With none picked, as before: the person's own oldest calendar that isn't the
        demo page, which Your calendars names ("None picked, so calls go on Chris’s calendar").
      - **A call or coffee for locals** (4a, `LOCAL_COFFEE`): in the wrap-up, someone who works inside the person's
        radius (decision 177) is offered "a call or grab coffee", said within the playbook's words, never with a place
        or a time; the calendar link is the same. Where coffee happens, and a calendar for meeting in person that
        leaves time to drive, came with decision 179.
      - **How it's built**: migration `20261027029500_outreach_calendars.sql`; `local.ts`, `ops/local.ts`,
        `ops/today.ts` and `today.ts` in Social Outreach; the worker's `times.ts`, `today.ts` and `playbook-test.ts`;
        the web's `my-calendars.tsx` and the phone's `local.tsx`. No extension change.

179.  **Drive times between visits, where each person's day starts, and coffee spots** (Chris, 18 Nov 2026: a local
      meeting calendar that works out driving times from the last known location is a core feature, "e.g. mobile car
      detailer"; their picks "1a 2a 3(all 3 options)"). The rest of part 2 begun in decision 178. It's a core calendar
      feature, for every business, not only Social Outreach:
      - **Leave time to drive between visits** (1a; a switch under Buffers & travel on any calendar whose places go
        to people: the customer's address or a meet-up spot; `buffers.driveBetween`, off to start; the Assistant's
        `manage_calendar` `driveBetween`): the booking page asks for the address first, then offers only times that
        leave room to drive by road from the visit before (its address: the last known location) and on to the next.
        The first visit of a day is timed from where that person's day starts. An address that can't be found on a
        map gets no times on a guess (`address_not_found`, 422), and a booking too close is refused like a taken time.
        Without an address on a map (a booking made by the team, or the geocoder off), the usual rules: back to back
        is fine. Travel time, when set, is still kept on top. A calendar with the switch on and no place that goes
        out gets a fix on its Issues (`drive_without_visits`).
      - **Where your day starts** (2a; Settings → My calendar, web; `day_start.get` and `day_start.set`, the
        Assistant's `read_day_start_get` and `do_day_start_set`): the address each person sets out from, one per
        person in each business (`app.day_starts`), the business's address until they set their own. It's often a
        home, so only they and the owners and admins read it, and the history says only whether it's their own
        address or the business's, never the address. A deleted account keeps none of it (`private.anonymize_user`).
      - **Coffee spots** (3, all three options): a calendar's place can be a **Meet up** spot (`meetup`) with **Your
        usual spot** (optional). The customer picks your usual spot, a coffee shop halfway between you (**Find a
        spot**: the midpoint of their address and where the host's day starts, then the nearest coffee shop on
        Google's Places API, `GET /public/book/:site/:calendar/halfway`, `no_meetup` when the calendar has no meet-up
        place), or **I’ll pick the place**. The spot's address is kept as the appointment's place, so drive times and
        the next booking count it.
      - **How the drives are worked out** (the worker's `booking/drives.ts`, core's `engine/drives.ts`): every address
        found on the map once and kept (`app.geocodes`), the drives from the customer's place to each nearby visit
        and day start asked of Google's Routes API in one matrix (at most 60 places a request) and kept in memory, so
        paging through a month costs one road lookup per new place. Drive times are taken as the same both ways.
      - **How it's built**: migration `20261027029600_day_starts.sql` (also lets a service offer `meetup`); core's
        `day-start.ts`, `engine/drives.ts`, `calendar-hours.ts` and `appointment-online.ts`; the worker's
        `booking/drives.ts`, `geo/driving.ts`, `geo/places.ts` and `http/booking.ts`; the web's `day-start.tsx`,
        `modules.tsx` and `booking-flow.tsx`. No extension change. The server's Google key needs the **Places API
        (New)** turned on for Find a spot (docs/operations.md); without it, the other two spots are offered.

180.  **How the networking chat goes: it follows how keen they are** (Chris, 18 Nov 2026: "make it more dynamic based
      on the interest in the conversation of the person we are talking to but the intent is not to drag it out and
      get to the point in the end which is the meeting or meetup. but all those options are good"; 19 Nov: "1a", and
      "if the lead is not reengaging the conversation by asking me questions or something like that and it's only
      just them responding to the inquiries we give then yeah 2 but if the person is having a conversation that shows
      interest we don't need to necessarily wrap it up but try to lead it to a meeting"). Part 3 of local networking,
      after decisions 177 to 179. It changes decision 176's fixed wrap-up after two replies:
      - **Only answering** (they reply to what the owner asked, and ask nothing back): it wraps up by the reply the
        playbook says, in decision 176's one message that asks nothing (the call offer, then the line about sending
        people their way), and at once when they're short with the owner (a word or two, or only signing off).
      - **Chatting back** (they ask the owner things, or bring up things of their own): it never wraps up. It keeps
        the chat going toward a meeting and offers the call (a call or coffee near the owner, decision 177) by that
        same reply, sooner when they say they'd like to talk or meet, as the next step with no sign-off; the line
        about sending people their way waits until the chat winds down. Once the call's offered it never comes again.
        The draft is told how many times they've asked the owner something (`networkingStand`'s `theyAsked`), and the
        AI reads the rest from the chat.
      - **How the chat goes, in each playbook** (1a; Playbooks → What it says → In the chat after it, under the
        switches, web and phone; `details.chat`, `PLAYBOOK_CHAT`, `chatOf`): **Offer the call by** (their 1st, 2nd or
        3rd reply; 2 to start), **Questions** (Rarely: only when the chat would stall, as decision 176; Sometimes:
        every other reply at most; Often: most replies, even right after the owner asked; never in the wrap-up),
        **Your story** (Often, When it fits as decision 176, or Never) and, while Offer a demo is on, **When to offer
        the demo** (When they ask, as decision 176, or also when they name a problem the business fixes). Each starts
        as decision 176 had it, and a playbook saved before reads so. A save that gives some of the choices changes
        only those (`outreach.playbook.save` `changes.chat`; the Assistant's `outreach_save_playbook`).
      - **The demo switch reads Offer a demo** now, since it may also go on a problem; the call's hint no longer says
        "after they've written back twice".
      - **How it's built** (no migration, no extension change, no `RULES_VERSION` change: messages already drafted
        stay as they were): `script.ts` (`PlaybookChat`), `playbooks.ts`, `today.ts` (`networkingReplyTask`,
        `networkingStand`) and `ops/playbooks.ts` in Social Outreach; the web's `playbook-builder.tsx` and the phone's
        `playbook-script.tsx` and `playbook.tsx`.

181.  **The introduction says what you have in common, right after the thanks** (Chris, 19 Nov 2026, passing on a
      friend's advice: "You’re skipping the identify part that’s the part they said was huge. That’s what engages them
      into the rest of the message. Find a way to say I see you own a business too ... Share a commonality", and asked
      to build it). Builds on decisions 168 and 173:
      - **A new blank, `[something you have in common]`** (`SCRIPT_BLANKS`, `FILL_BLANKS`): one short line on one true
        thing the owner and they share, said plainly and never as a question, so they feel a connection before the
        owner says what the business does. The AI picks the truest it can back up: that they're local to each other
        when the facts say so (decision 177: "Always great to meet another business owner here in the Austin area!"),
        the same line of work only when the owner's own business is in it, something About you says of the owner
        that their pages show of them too (decision 165), and otherwise that they both run a business ("Always good
        to meet a fellow business owner!"). Never a group or where the owner came across them (decision 157), never a
        guess, and left out for someone who doesn't run a business when nothing else is shared.
      - **The starting words have it** (`STARTING_INTRO`): "Hey [first name], thanks for connecting! [something you have
        in common] I’m [your first name] with [your business name]. We help …". A playbook on the starting words, as the
        owner's is, gets it at once; one with its own words gets it only where they have the blank, since nothing is
        added to a playbook's own words (decision 164). The Introduction choice's hint says so too.
      - **Left out of a message to someone's Requests** (`requestsTask`), to keep that one text under 300 characters.
      - **Introductions already waiting are written again** (`RULES_VERSION` 6), so they say it too. That rewrites
        every message still waiting for an OK, once.
      - **How it's built** (no migration, no extension change): `script.ts`, `today.ts` and `sends.ts` in Social
        Outreach.

182.  **In your hands: the AI holds off someone the person wrote to themselves** (Chris, 19 Nov 2026: "the social
      outreach needs to recognize when the user sent a manual message last and so the ai should hold off, if it feels
      it needs to respond to something or follow up then it should ask the user if they want to give ai the reigns for
      this contact again. there should also be a list of contacts that are im the users hands because they last
      contacted them and then give them the option to relinquish control, also should be able to take manual control
      from anyone with an option next to the don't pitch and don't contact option", and the same for texts and email
      in core; their picks, all "a", and "manual corrections or adjustments i make for the ai to send" stay the AI's).
      Core's half is `app.people_in_hands` (migration 030900, "In your hands" in `docs/operations.md`); this is
      Social Outreach's:
      - **Who's in someone's hands** (`addon_outreach.hands`, one row a profile; or their customer in core's
        `app.people_in_hands`, whatever the row says). A message the person typed themselves puts them there, on any
        network, sent through the extension or outside it: a Send the extension saw them press (`outreach.touch.save`,
        not `auto`), or their newest message in a chat the extension read (`outreach.chats.collect`, `byHandAt`). Never
        a message HandsFreeOS drafted, OK'd, edited or copied: one that says what a draft for them said (all of it, a
        paragraph, since a long one goes as a bubble each, or 12 letters or more of it), one the extension sent within
        15 minutes of it or after it, a step handed to them to send (a need carrying a draft), or one copied from
        Today in the 2 hours before it (`profiles.copied_at`). A picture alone, a group's member count, or a line
        headed with their own name count for nobody. **Take over**, in the person menu beside Don't pitch and Never
        contact (web and phone), puts anyone there by hand. A customer in Contacts goes into the same hands there
        (`person.note_by_hand`, `person.take_over`).
      - **What stops**: every message from the AI to them. Today drops their message items, `outreach.send.queue`
        refuses (rule `outreach_in_your_hands`), a single OK is refused and Approve all skips them, and the AI's
        messages waiting for them are skipped as they go into hands. Likes and comments go on, and so do automations.
      - **The ask** (Needs you, web and phone; `outreach.waiting`'s `hands`): when they write back and an hour of the
        person's working hours goes by unanswered, or when the AI would have followed up (the gap its follow-ups were
        keeping, from the person's last message), "Dana Reyes wrote back" or "Follow up with Dana Reyes?", with **Let
        the AI take it** (gives them back) and **Keep it mine** (`outreach.hands.keep`: the ask goes until they write
        again or the next follow-up is due). Their phone hears it once (`outreach.hands_ask`, the worker's
        `./hands.ts`), opening Needs you.
      - **They stay in those hands until given back**: People → **In your hands** (web and phone; Everyone's or
        Only mine) says whose hands, how and when, with **Give back to the AI** and **Give all back** (the list
        shown); the person menu says the same with Give back. Given back here, their customer is given back in
        Contacts; given back in Contacts, every profile of theirs here is too (`person.handed_back`,
        `outreach.hands.release`). A row given back stays, so a message read later that was written before never
        takes them again.
      - **How it's built**: migration 031000 (the table, `profiles.copied_at`, and a look back over the last 30 days
        of chats and Sends, which took a handful of people on the live database), `in-hands.ts` and `ops/in-hands.ts`, the
        checks in `ops/activity.ts`, `ops/chats.ts`, `ops/sends.ts`, `ops/today.ts` and `ops/waiting.ts`; the web's
        `hands-view.tsx`, the phone's `hands.tsx`, both person menus and both Needs you. No extension change: a reply
        the person types in the network's own app is caught when the extension next reads that chat.

183.  **Ways to start a chat: you tick them, the AI picks one for each person** (Chris, 20 Nov 2026: "i want to allow
      the user to select which methods they want the ai to be able to use either or all and the ai would select one
      based on the contacts profile, posts, platform, business, etc"; then "1a 2a 3a 4b 5a 6a 7a(but no they all start
      unticked and have to choose which ones they want to move forward)", and "also the playbook should auto save as
      changes are made"). It takes the place of decision 168's choice between Pitch and Introduction:
      - **The ten ways** (`OPEN_WAYS` in `script.ts`): Direct pitch (the first message's versions, decision 164),
        Introduction (decisions 168 and 181), Value first, Trigger event, Compliment first, Ask for their opinion,
        Social proof, Permission ask, Shared ground and Problem check. Each has its own words under What it says →
        Starting a chat (a script part by its name, starting from the owner's examples), shown only while it's ticked.
      - **Ticked in each playbook** (1a; `details.ways`, Playbooks → What it says → Ways to start a chat, web and
        phone). A new playbook starts with **none ticked** (7a as the owner changed it), and the web's builder won't
        carry on past What it says until one is; a playbook with none starts no chats (`hasWays`: Today lists no first
        message from it, and a draft prefers a playbook with one). A playbook saved before keeps the one way it had
        (`waysOf`: its `opens`), so the owner's CRM demos has Introduction only until more are ticked. `opens` is still
        saved (`opensFor`) for phones built before, and a save from one of those changes only a one-way playbook.
      - **What follows each** (2a; `flow`): the ways that ask about the offer (Direct pitch, Value first, Social proof,
        Permission ask, Problem check) go as the pitch does: a yes gets the ask for a time, quiet gets follow-ups. The
        ways that start a chat (Introduction, Trigger event, Compliment first, Ask for their opinion, Shared ground) go
        as an introduction does: one nudge, the networking chat (decisions 173 to 180), then the call or a demo
        (`kindStartsAChat`; `noteSent`'s `intro`). Say hi greets everyone who connects only while every playbook there
        starts chats only those ways (`chatsOnly`, decision 168's 3b).
      - **How the AI picks** (5a; `openerTask` in `today.ts`): it gets the ways that can go, least used first, and picks
        the one that fits the person's pages, posts, facts, kind of business and network: LinkedIn leans to Problem
        check and Social proof, Facebook and Instagram to Compliment first, Shared ground and Value first, with no
        setting. A way needing something it doesn't have about them doesn't fit (a trigger needs news they posted in
        the last month, never health, a loss or money trouble; a problem check, a problem their page really shows).
        When a few fit, it takes the first; when none fits, Direct pitch or Introduction, whichever is ticked. It says
        which way (`way`) and why (`wayWhy`); the Test console shows both ("It picked Compliment first: …").
      - **What a way needs** (6a; `needs`, `wayMissing`): Social proof a real result (the playbook's Proof for this niche
        or the main offer's), Value first something free to send (Something useful to send), Permission ask a video
        (the Short video or the video library). The list says what's missing and where to add it, and the AI skips a
        way missing it. A first message still has no link: the free thing or the video goes after their yes
        (`opened` on the ask after a yes).
      - **Shared ground never names a group** (3a): decision 157 stands. It uses a town, a school, a line of work or
        mutual friends.
      - **Warm up first** (4b; `WARM_BEFORE_HI_DAYS`, `warmBeforeHiWhy`, `keepWarm.hi`): the playbook's Warm up step is
        a switch beside the list. While it's on, someone who accepted fast, or was a friend already, waits for Say hi
        till their first like is 3 days old, or a visit found nothing to like, and gets visits as someone deciding on a
        request does (decision 161), with the day's likes left. A visit's first like keeps a post for one comment, as
        for a request. Extension 0.148.0 says "before your first message" in its activity line.
      - **Results counts each way** (`opener_uses.kind` takes each way's name; migration
        `20261027030100_outreach_open_ways.sql`). A first message waiting for an OK is written again only when the
        playbook's ticks change (`DraftOpener.ways`, `dropOtherOpening`), not all at once.
      - **Playbooks save themselves.** On the web, a saved playbook saves each change once it has nothing marked to
        fix (a short pause after typing), with Saving… and Saved under the steps; the last step's button is Done. A
        new playbook is kept in the browser as it's written (Picked up where you left off, with Start over) and made
        only with Make the playbook at the end, so a half-made one never runs. On the phone, each part's sheet saves
        as it's changed, and Done or closing it saves what's waiting (`PLAYBOOK_SAVE_WORDS`).
      - **How it's built**: `script.ts`, `playbooks.ts`, `openers.ts`, `today.ts`, `keep-warm.ts`, `playbook-test.ts`
        and `ops/` (`playbooks.ts`, `today.ts`, `sends.ts`, `conversation.ts`, `checks.ts`, `keep-warm.ts`) in Social
        Outreach; the worker's `today.ts`, `playbook-test.ts` and `samples.ts`; the web's `playbook-builder.tsx`,
        `playbooks-page.tsx` and the builder's `load.ts`; the phone's `playbook.tsx`, `playbook-script.tsx` and
        `playbooks.tsx`; the extension's runners (0.148.0).

184.  **LinkedIn reads 40 profiles a day at most, a minute or two apart, a few at a time** (Chris, 19 Nov 2026: "it
      seems like linked in is suspecting suspicious behavior. what do you think the cause is?", then picked "40 a day,
      and slower" on 20 Nov). LinkedIn showed its security check (`/checkpoint/challenge/`) 2 minutes after the
      extension read 42 profiles of people found, 15 to 30 seconds apart, on a day of 98 profiles read (97 the day
      before): on a day the goal needed more good fits, decision 126 let LinkedIn's checks go to 150. It signed the
      account out afterwards. Builds on decisions 46, 92 and 126:
      - **Never more than its 40 a day** (`checksMost: 40` in LinkedIn's kit): the checks of connections, the people
        found and the partners share them as before (`foundShareReads`), and a day short of good fits reads no more
        there (`perDayFor` in `ops/checks.ts` has no "more" for a network whose most is its day's). The other networks
        keep theirs.
      - **A minute or two between profiles** (`checkPaceOf` in `checks.ts`: 60 to 120 seconds, never the same twice),
        for its checks, its people found and its partners. The other networks keep their 15 to 30 seconds.
      - **A few at a time** (`checksBatchOf`: 10): the checks of connections and the people found each read 10, and
        while today has room the job ends with `again`, so the next 10 go 35 to 60 minutes later (`afterDaily`) and
        the day's 40 spread through it. The day's last line says more profiles come later.
      - **Not changed:** likes, comments, invitations and messages keep their own daily limits, and a warning still
        halves everything for a week. Extension 0.148.1, no migration.

185.  **Referrals done for you, tagged, with the ask after two** (Chris, 18 Nov 2026, local networking's referral
      picks: "tag on every recent post in their area that fits, no per-person limit, no OK under Autopilot; heads-up
      DM at most once a week; after 2 referrals, ask if they'd send people your way too, only after a few quiet days";
      then part 4's picks on 20 Nov: 1a, 2a, 3a). Builds on decision 174, whose 9a it changes under Autopilot:
      - **Under Autopilot, no OK** (`referForYou`, `onItsOwn` in `ops/referrals.ts`): a referral on a Facebook post, of
        someone the person talks with on Facebook, is saved `approved`, and their computer posts the comment and sends
        the heads-up, with no push. Elsewhere, and without Autopilot, it waits on Today as before, where **Do it for
        me** (`outreach.referral.approve`) hands it to their computer as the words stand. Never a heads-up to someone in
        a person's hands (decision 182): that one waits for the person.
      - **Tagged, or their name as plain words** (1a; the extension's `writeTaggedComment`, core's `mentionParts`): the
        comment types @ and their whole name where it names them and picks them from Facebook's list; when Facebook
        lists nobody by that name, their name goes as plain words and the heads-up still sends them the post's link.
        The comment names them once, by their whole name, so they can be tagged (`REFER_WRITE_SYSTEM`).
      - **Every recent post that fits, no limit a person** (the 30 days between referrals and the 3 a day are gone):
        what they do, where, and whom they serve (decision 177) go to the AI with each person, so it sees they work
        where the post asks. Referral comments count toward the network's daily comments (2a): noted as comments,
        and `outreach.referrals.due` gives only as many as the day's comments leave room for.
      - **The heads-up at most once a week** (`REFER_NOTE_EVERY_DAYS`): referred again within the week, it's the
        comment alone (`note` null), and Today says so.
      - **The ask after two** (3a; `REFER_ASK_AFTER`, `REFER_ASK_QUIET_DAYS`, the worker's `outreach.refer_ask`, the
        part **Asking them back**): once someone was referred twice, three days on, and once the chat has been quiet
        three days (their messages, the person's, a reply seen or a heads-up), the AI writes a short note from the
        playbook's words asking if they'd send people the person's way too, or have a quick call on their Networking
        calendar. No pressure, never that they owe anything. Once a person, ever (`refer_asks`). It goes as a referral
        does: on its own under Autopilot on Facebook, else **Ask them to send people your way** on Today with **Do it
        for me**, **I sent it** and **Don't ask them** (`outreach.refer_ask.answer`); the phone hears of a waiting one
        once. Starting words: "Hey [first name], I’ve mentioned you a couple of times when people asked for [what they
        do]. If you ever come across someone who could use [what your offer is], I’d love it if you sent them my way.
        Or if you’re up for a quick call to see how we can help each other, here’s my calendar: [calendar link]".
      - **What couldn't go comes back** (`outreach.referral.posted`, `outreach.refer_ask.sent`): to Today with why
        (`needs`); a comment that went up stays up and only the heads-up is left. A post that doesn't let them comment
        is put aside.
      - **How it's built** (migration 031500: `referrals` gains `approved`, `posted_at`, `tagged`, `noted_at` and
        `needs`, and `note` may be empty; the table `addon_outreach.refer_asks`, each person's own; extension
        0.149.0): `referrals.ts`, `ops/referrals.ts` and `script.ts` in core; the worker's `referrals.ts`; the
        extension's `refer` and `askBack` in `src/auto/run.ts`; the web's `referral-card.tsx` and the phone's
        `referrals.tsx`. The Assistant does them for the person too (`outreach_refer_for_me`,
        `outreach_answer_refer_ask`).
186.  **About you's interview** (Chris, 18 Nov 2026, local networking's extra 7a: "a short interview that fills in
      About you, so replies sound like you"; then part 4's pick 4a on 20 Nov: "a button on About you that asks one
      question at a time, typed or spoken, and fills in the boxes"). Builds on decision 165:
      - **Answer a few questions** beside About you, on the web's Settings → Account and the phone's About you: eight
        short questions (`ABOUT_YOU_QUESTIONS` in core's `account/about-you.ts`: where they're from, family, fun, what
        they did before, why they started, heritage and languages, faith, anything else), one at a time, each with a
        hint, with **Back**, **Skip** and **Next**. Each one may be skipped.
      - **Typed or out loud**: **Speak** records until **Done talking**, and the worker writes it down
        (`/v1/speech/hear`, as the Assistant's voice mode does), after anything typed, for them to fix. Hearing needs
        Use Ask HandsFreeOS or Run the AI teammate, as voice mode does; without either, the refusal says so and they
        type.
      - **Write it up**: the worker's `POST /v1/about-you/write` (`http/about-you.ts`) has the AI write About you from
        the answers in the first person, keeping what's in the box (an answer that says otherwise wins), adding
        nothing and leaving out what was skipped. It comes back into the box **unsaved**: they read it, change
        anything, and press **Save** (`user_about.set`), so nothing about them is kept that they didn't see. Counted
        as 'about_you' AI use on the business they were in (migration 031600).
      - The Assistant does the same by asking the questions itself and saving the words (`update_my_account`).
187.  **Networking calls: a prep note before, a thank-you after, and a weekly count** (Chris, 18 Nov 2026, local
      networking's extras 7b and 7c: "a prep note before each networking call and a thank-you after", "a weekly count
      of 1-on-1s"; then part 4's picks 5a and 6a on 20 Nov: "a push 30 minutes before each networking call with the
      note, and the thank-you waits on Today for your OK", "a line on Today and a Monday push with last week's
      number"). Builds on decisions 173 and 178:
      - **Which calls**: one booked through the person's networking call link, which now carries a `ref` for whoever
        it went to (`callRef` in core's `demos.ts`, prefix `sn-`; the worker's `callLinkFor` in `times.ts`, for the
        wrap-up, a yes to a call and the ask after two); or one on their Networking calendar (or, with none picked,
        their own calendar that isn't their Lead calendar) under the name of exactly one person they chat with. Two of
        the same name is nobody's. Each is kept once a booking and person (`outreach.call.note`, table
        `addon_outreach.calls`, migration 031700).
      - **The prep note** (the worker's `outreach.call_prep`, half an hour before; `calls.ts` in core and the worker):
        the AI says what they do and where, what the chat was about, up to three people the person chats with who
        they could refer them to (someone who might need what they do, or who serves the same customers), and one
        question to ask. It only names people on the list it was given, and never invents a fact. With no AI, the
        note says what's known of their work and asks who their best customer is. It's pushed to the person's phone
        ("Call with Dana in 30 minutes") and kept with the call's time (`outreach.call.prepped`). A call moved gets its
        push at the new time; a cancelled one gets none; each time pushes once.
      - **The thank-you** is on Today after the call (kind `thank_you`, **Thank them for the call**), for 3 days
        after it ends, on the follow-ups' limit after the demo reminders. It goes away once the person writes to
        them, skips it, or they're owed a reply (the reply comes first). The AI drafts it short and warm, about the
        call, with nothing about the business, and it **always waits for the person's OK, under Autopilot too** (5a;
        `goesAsItIs`, and its own `needsYou`). Like a demo's messages, it leaves the conversation where it was.
      - **One-on-ones** (6a): Today shows "One-on-ones: 2 this week, 3 last week." (`outreach.today`'s `oneOnOnes`,
        on the web and the phone) once the person has a Networking calendar or a networking call lately. A 1-on-1 is
        a networking call kept for them, or anything they hosted on their Networking calendar, that wasn't cancelled
        or missed and has started; weeks start on Monday in the business's time zone. **Monday's morning push** also
        says last week's number beside the week before, to whoever had one in the last 5 weeks.
      - No extension change: the extension drafts and sends the thank-you as it does the day's other messages.

188.  **Events near you on Facebook, and on Today** (Chris, 20 Nov 2026, part 4's pick 7a: "Local Facebook events: read
      once a week like Alignable's, and the hosts and people going get the AI's check, with nothing pressed, plus a
      Today card listing the events so you can go in person"). Builds on decisions 112 (Alignable's events), 113
      (followers checked like friends) and 177 (where the person is):
      - **Once a week** (`EVENTS_EVERY_DAYS`), the extension's `events` job (0.150.0, `src/jobs/events.ts`, before the
        followers and the day's checks) asks `outreach.events.next` with `platform: 'facebook'`, which says what to
        search for (`eventSearches`: "networking Boise, ID", then "business Boise, ID", from Settings → You → Where you
        are, else the business's address; `ownArea` in `ops/local.ts`). With no town known it says how to set one.
      - **Facebook's event search** is read a screen or two, and up to 5 events coming up that weren't read before
        (`EVENTS_READ_MOST`) are opened, 15 to 30 seconds apart: each one's name, day, place, hosts ("Event by …" and
        Meet your hosts) and the guests its page shows go to `outreach.events.read` with `events` (`EventSeen`).
        **Nothing is pressed** on an event: no Going, Interested, Invite or Share, and no See all.
      - **Kept as the person's own** (migration 031800): the events in `addon_outreach.events` (both networks; from
        0.150.0 Alignable's weekly read sends its events too), and on Facebook who was there in
        `addon_outreach.event_people`, the person's own profile never. Someone seen at an event stays someone to check
        for `EVENT_PEOPLE_KEPT_DAYS` (30).
      - **The AI checks them like friends** (`outreach.checks.next`'s reason `event`, after followers; via `event`),
        told "Going to the Facebook event “Spring Mixer” (Boise Centre) near the owner, though they aren’t friends"
        (`eventFact`). A good fit goes on Today for a warm-up and a friend request, as a follower does, with why:
        "Hosting “Spring Mixer” near you" or "Going to …" (`eventWhy`). The week's finds count them as found by an
        event.
      - **Today's Events near you** (`outreach.today`'s `events`, on the web and the phone): up to 5 events coming up in
        the next 45 days, the soonest first (one whose day wasn't read stays 10 days), each with when and where as its
        page said, who hosts it, how many people there the AI is checking or found a fit, **Open** (the event's own
        page) and **Not going** (`outreach.event.skip`, risk 0). Going is the person's to do.
189.  **One download button, with the version and when it was last updated; the version at the top of the extension**
      (Chris, 22 Nov 2026: "make the download buttons looks the same and also add the version number and the date and
      time it was last updated", "also add the version number at the top of the extension screen"). Builds on
      decision 71:
      - **One button.** Social Outreach's setup and Settings → Your computer, and AI Social Media Content Creator's
        Settings (which had a small grey **Get the extension**), show the same **Download HandsFreeOS Social**
        (`apps/web/src/components/extension-download-button.tsx`). Its words belong to neither add-on
        (`packages/core/src/extension-download.ts`), and each add-on's own words name the button by them.
      - **Beside it:** "Version 0.151.0 · Updated Nov 22, 1:00 AM · 0.5 MB · for Chrome on a computer". The time is
        on the reader's own clock, so it's written once the page is in their browser, and it has the year in another
        one. A business's own link (**Where your team gets the extension**) still says none of it: the copy isn't
        ours.
      - **When it was last updated is when that version was made,** kept in `apps/extension/release.json` and written
        by `pnpm --filter @hfos/extension run stamp` (with a version, it sets `package.json`'s too). It isn't the
        deploy's time: every deploy zips the same extension again, so that would say "updated" when nothing was; and
        it isn't read from git, since Vercel's copy of the repo is too shallow to say when a file last changed.
        `next.config.ts` hands it to the button only when it's this version's, and `test/download.test.ts` fails
        until it is.
      - **The extension's panel** (0.151.0, `src/panel/version.ts`) says "Version 0.151.0" in its top bar, under its
        name and after the business it works for, signed in or not, in the same words as beside the download, so the
        two can be held side by side. A long business name is cut short, never the version.
      - **Shown, never behind a button** (Chris, 23 Nov 2026: "the social outreach download button isn't like the
        content creator download button. they both should look like the blue one from the content creator one").
        Settings → Your computer's card had a grey **Download the extension** that only opened the blue one; the blue
        one now sits on the card itself, under Rename, with How to install it folded under it.

190.  **The introduction says who you are, not what you do** (Chris, 22 Nov 2026: "for my introduction message I don’t
      want it to say what I do right away. i want it to say I’m the founder of HandsFreeOS and then ask them the
      question. Then if they ask about handsfreeos then we say what we do ... ads a but of curiosity and if you say you
      service them right away it they aren’t going to take it as a genuine conversation and as a sales pitch coming
      soon"). Changes the starting words of decisions 168, 173 and 181:
      - **The starting words** (`STARTING_INTRO`): "Hey [first name], thanks for connecting! [something you have in
        common] I’m [your first name] with [your business name]. [a question about them]". The line "We help [their
        kind of business] businesses get …" is gone, so a playbook on the starting words says nothing of its offer in
        its first message. The thanks, what they have in common (decision 181) and the question as its own text
        (decision 175) are as they were.
      - **The task holds it too** (`introTask`): the introduction says who the owner is as the playbook's words do,
        and nothing of what the business does or offers unless the playbook's own words do. Nothing is added to a
        playbook's own words (decision 164), so one that wrote its offer into its introduction keeps it.
      - **"The founder of" is the business's own words.** Not everyone who sends an introduction founded the business,
        and nothing is made up about it (`LOCKED_RULES`), so the starting words say "with". A business that wants
        more said of the person writes it under What it says → Introduction, as the owner's CRM demos playbook does:
        "… I’m [your first name], the founder of [your business name]. [a question about them]".
      - **What the business does comes when they ask** (decision 176, `networkingReplyTask`, unchanged but for naming
        "what it is" among what they may ask): a sentence or two from the main offer and its lists, then the demo
        offer, once, while its switch is on.
      - **The choice's words say so** (`PLAYBOOK_OPENS`, `OPEN_WAYS`, the Assistant's `outreach_save_playbook`): "It
        doesn’t say what you offer: that waits until they ask."
      - **Introductions already waiting are written again** (`RULES_VERSION` 7), so they drop the line too. That
        rewrites every message still waiting for an OK, once.
      - **How it's built** (no migration, no extension change): `script.ts`, `today.ts`, `sends.ts` and
        `ops/playbooks.ts` in Social Outreach.

191.  **The comment research in messages too, and readers that read the post's own comments on Facebook and
      LinkedIn** (Chris, 22 Nov 2026: "we should be able to use the existing research to improve our comments and
      other natural language skills right?", then **Build both** on the card that asked "Build the tone note for
      messages and fix the Facebook and LinkedIn readers?"). Builds on decisions 166 and 172. Extension 0.151.1,
      migration `20261027033700_writing_notes.sql` (it only adds: one table and three functions).
      - **A note on how people write on a network** (`writingNote`), made from the counts a finished research
        already holds, so nothing is read again: how many comments have an emoji, how many end with “!” and how many
        with a full stop, how many start in lower case, and the dozen everyday words in the most of them. It holds no
        comment, no example and none of the AI's patterns, and never how long a comment is: a message isn't one. At
        most `WRITING_NOTE_MOST` (700) characters.
      - **Where it goes** (`writingNoteBlock`, in `todayDraftPrompt`): every draft for a customer on that network
        but a comment, which keeps its own guide: first messages, Reconnect, replies, follow-ups, check-ins,
        reminders, and answers to comments under the person's posts. Test it writes with it too. Partners' messages
        and the Content Creator's posts don't: the research never read a post.
      - **How the sound changes, never what's said.** The note is quoted data (`<how_people_write>`), told "Use it
        only for how your writing sounds", "It changes nothing about what you say", and "never cut a message short to
        sound like a comment". The playbook's own words and tone, and the person's own voice (`voiceLines`, told
        right after it), win where they differ. Where the playbook's words are the message (a first message,
        Reconnect, the ask after a yes: decision 164) it's told to keep them and change at most a small thing around
        them. So first messages change the least and replies the most. `LOCKED_RULES` are as they were.
      - **Off until staff press it, and apart from the guide.** Each network's row on the Comment research card
        shows the note under **What a message’s writer is told**, with **Use in everyone’s messages** and **Stop
        using it in messages** beside **Use in everyone’s comments** and **Stop using it in comments** (the old
        **Stop using it**). One command does both (`outreach.comment_research.use` with `where`: `comments`, as it
        was, or `messages`). Either is on without the other, and one network's never reaches another's.
      - **Where it's kept** (`platform.writing_notes`, as `platform.comment_guides` is): one in use a network, read
        by the worker as it writes (`writingNoteFor`), written only through `private.use_writing_note` and
        `private.stop_writing_note`, which check `platform.ai.manage` for themselves. It names its research as a
        label, not a key.
      - **Nothing already drafted is written again** (`RULES_VERSION` stays 7): pressing the button changes the
        messages written after it.
      - **Facebook's reader read the wrong post** (0.151.1). Facebook opens a post on its own address in a box over
        the page, and the page behind it is a feed of other people's posts with their comments. The reader read the
        feed, so the first research kept 44 comments on Facebook, 6 of them different. Now the post in the box is
        the page's post (`postOver`, `pagePost`) for its comments, who wrote it, who reacted and the look at it
        (decision 166). Facebook's own "by author" mark on the writer's comments is left out of the words, and an
        emoji Facebook draws as a picture is put back.
      - **LinkedIn's reader found none** (0.151.1). On a post's own page LinkedIn draws the comments beside the
        post's box, not in it, so the research opened 109 posts and kept no comment. Now they're read from the part
        of the page around the post that holds no other post (`commentsPlaceOf`).
      - **Both wait for the comments** (`commentsOnceDrawn`): a research reads a post the moment its page opens, and
        the comments are drawn a moment later, so it looks for up to 4 seconds unless the post says it has none.
        Still nothing is pressed.
      - **Run it again on those two.** `RESEARCH_SINCE` is 0.151.1 for Facebook and LinkedIn, so their row asks for
        that extension, and an older one is handed nothing to read there (`researchReads`, in
        `outreach.comment_research.next`), so it can't keep another post's comments again. Neither has a note or a
        guide until its research is run again and finishes.

192.  **Two friend requests Facebook says no to in a row, and no more that day** (Chris's pick on 22 Nov 2026: "Yes,
      stop after 2 refusals"; extension 0.151.2). From 20 Nov 2026 Facebook answered Add friend with a box of its own
      over the profile (a heading of a few words, a line and one button that isn't Confirm), and the request didn't
      go: none of 8 on 22 Nov. Its words aren't a warning's, so the day went on and every request after met the same
      box.
      - **The box is read** (`boxesOver` in `src/networks/facebook/page.ts`): a profile's read says the heading of
        each box over the page, in Facebook's words, or its label when it has none. One there after Add friend that
        wasn't before is Facebook's answer.
      - **The step says so** (`onProfile` in `src/auto/run.ts`): "Facebook didn’t take it, and showed a box:
        “(its heading)”". It's still handed to the person and looked at by the AI helper, as before (decisions 42 and
        142). Not taken with no new box, it still says "Facebook didn’t take it" and is one to fix.
      - **Two in a row, and no more friend requests today** (`REFUSED_IN_A_ROW`, `refusedAfter`, `withoutRequests` in
        `src/auto/plan.ts`): a request that goes starts the count again; a like, a message or a request passed over
        between them doesn't. At two, the panel and the day's feed say "Facebook said no to 2 friend requests in a
        row, each in a box of its own, so no more friend requests today. Likes, comments and messages go on, and your
        limits stay as they are." Confirming their requests goes on too. A new day starts again with requests on.
      - **It isn't a warning** (decision 25): the day doesn't stop, and no limit is halved. A box whose words are a
        warning's still stops the day and halves the limits, as before.
      - **The support desk sorts it as Facebook's limit** (`BOX_SAID_NO` in `packages/core/src/schemas/problem-report.ts`,
        read by `problemKind`), whatever the AI helper saw, as nothing in HandsFreeOS is there to fix. The reports of
        "Facebook didn’t take it" from before clear as fixed once 0.151.2 is out (`PROBLEM_FIXES`).
      - **How it's built** (no migration, no server change): the count and the switch live in the runner's state for
        the day on that computer (`refusedInRow`, `requestsOff`), as its tries do.

193.  **Needs you and Today, a part at a time** (Chris, 24 Nov 2026: "the needs you and today pages on the social
      outreach add on are too long. they need a menu to break it up like the people page on web and phone app"). Each
      page has a row of parts under its title, drawn the way People's views are (decision 128), on the web and the
      phone (`page-parts.ts` in core). Nothing is taken away: only one part shows at a time. No migration, and no
      command or query changed.
      - **Needs you's parts are the kinds that wait,** in decision 42's order: **People to OK** (Autopilot's list,
        decision 151, while anyone on it waits), **Your computer**, **In your hands** (decision 182), **Replies**,
        **Messages** (comments among them, decision 92; since decision 196, **Messages** and **Comments**), **Steps**, **Requests** and **Where they live** (decision
        128's Not sure where they live). Each shows its count. Only the parts with something in them are on the row,
        and the one open even once it's emptied, saying to pick another. With nothing waiting there's no row, only
        "Nothing needs you right now". It's still never narrowed to a network.
      - **It opens on the first part with anything in it** (`needsPartOpen`). The bare address (`/needs-you`, the
        side menu, Today's line, pushes and the extension's links) works it out each time it draws, so OK'ing the
        last message moves on to the next part by itself. A part's own address (`/needs-you/message`, `need`,
        `request`…, the phone's `&part=`) stays on that part. Autopilot's line at the bottom (decision 160) and, on
        the phone, how the person hears of it stay under every part.
      - **Today's parts are fixed:** **Overview** (what it did, the 1-on-1s, Heads up, how many things need the
        person, each network's card with Start my day, Get ready, How it works), **Your list** with its count
        (referrals, the list, partners, a playbook needed, the group admins to save, Get ready), **Posts and events**
        (the helpful post, the events near them, and Find posts on the phone), **Done today** with its count, and
        **Your team** for owners and admins. The page opens on the Overview (`/today`); each other part has its own
        address (`/today/list`, `posts`, `done`, `team`), keeping the network shown (`?net=`). Your team asked for by
        someone who doesn't manage opens the Overview.
      - **Each web part asks only for what it shows:** every part asks for the day's list (its count and Heads up) and
        the network shown's live view (Done today's count); each network's card and readiness are the Overview's,
        the helpful post Posts and events', the referrals the list's, and the team's day Your team's. Needs you asks
        for all of it, as each part's count is on the row, and how many the country setting isn't sure of too.
      - **On the phone,** the row sits under the title and a press switches the part in place, with nothing loaded
        again. Off the Overview, whose cards pick the network, the networks the person works are a row at the top
        of the part.
      - The Assistant knows the parts (`ai-places.ts`: "Social Outreach → Needs you → Messages, Approve all").

194.  **The comment research reads first, and outside the working hours** (Chris, 24 Nov 2026, after running it again
      on Facebook and LinkedIn at 4:36 PM and finding nothing read that evening: "it should have started reading
      comments", then "i just want the research to run now so it can finish"; the pick of "Yes, read it first" on
      the card; extension 0.154.0). It was the 15th of Facebook's 16 once-a-day jobs, and the runner reached the 9th
      before the hours ended at 6 PM.
      - **First while one runs** (`researchNext` in the extension's `src/jobs/comment-research.ts`): every runner asks
        before the day's other once-a-day jobs, and whenever its batch is due the research goes first. Its batches
        still wait 35 to 60 minutes between them (decision 126's `again`), and the rest of the day takes turns
        meanwhile.
      - **Outside the hours too, as it only reads** (decision 133 lets nothing new go then): on every network, at the
        same pace, after the replies that go any time, and never after Stop for today or a warning, with noting off
        or an ask in line. The runner wakes for the next batch, or every hour once today's share is read
        (`lookForResearch`), so the next day's starts soon after midnight.
      - **For anyone else nothing changes:** the first look of the day asks HandsFreeOS once whether a research of
        theirs runs (`researchRuns`) and keeps that none does, as before, only earlier in the day.
      - No server change and no migration. The research's own pace and share (`researchRoom`, about a third of its
        comments a day over 3 days) stay as they are.

195.  **The app holds the schedule, and the extension does what it's sent** (Chris, 25 Nov 2026: "what i'd prefer is
      the web app/phone app has the knowledge and schedule and tasks etc and the extension just knows how to do the
      things that the app send it … then we could also see the schedule of things in the app and see what it plans to
      do when"; "yes" to building it). Built in five steps, a pull request each, so nothing changes all at once:
      1. **See the plan in the app** (extension 0.155.0, built below).
      2. **The app decides, the extension does:** the extension asks HandsFreeOS for its next move, one network at a
         time, the smallest first and Facebook last. Threads and X are built (extension 0.156.0), then Alignable
         (0.157.0), Instagram (0.158.0), LinkedIn (0.159.0) and Facebook (0.160.0), all below.
      3. **Buttons on the plan:** do now, skip today, move to a time (built below).
      4. **The Assistant changes the plan,** as it already reads it (built below, with step 3).
      5. **Clean-up:** the extension's own planning goes.

      Every safety limit stays the same through all of it: one page at a time, the warm-up, never a message to someone
      on Instagram who doesn't follow the person (decision 159), and each network's daily limits.

      **Step 1, the plan on Today.** The extension still works its day out itself, so nothing it does changes.
      - **The rules are HandsFreeOS's own now.** The pure part of the runners' planning moved from
        `apps/extension/src/auto/plan.ts` to core, unchanged (`plan-rules.ts`), and each network's job lists, names
        and pace with it (`runners.ts`, `RUNNERS`). The extension re-exports them, so its runners work as before.
      - **The extension says where each network's day is up to** (`outreach.plan.note`, `src/hfos/plan.ts`): what's
        done, what was tried, the once-a-day jobs and what waits to be looked at again, and when it goes next. It sends
        a couple of seconds after a runner's state changes in a way the plan can see (not at every line of a long
        read), and after each answered beat for one that couldn't go. It remembers what HandsFreeOS kept by a short
        mark while the browser is open, so it never sends the same twice. Only the working computer's word is kept: a
        computer on standby has a day it isn't working. Times move onto HandsFreeOS's clock by how far apart the two
        are. One row a person and network, their own (`addon_outreach.plan_days`); it holds nobody's words.
      - **HandsFreeOS works the rest of the day out** (`outreach.plan`, `nextMove` and `planAhead` in `plan.ts`): the
        same order the runners follow (stopped, warned, noting off, outside the hours, an ask first, the lists before
        the day, the once-a-day jobs, a round of finding again, the list's work in turns), each move taken as done in
        about the time it takes, with the gap the runner would leave after it. The first time is the extension's own
        next time when it said one; the rest say "About". It lists up to 40, counts the rest, and ends at the working
        hours' end, or the day's after Start my day. What the person asked for goes first, listed apart.
      - **Left out, and said so** (`planNotes`): the referral look, a helpful post going up on its own, the replies
        read while the person's away, and how long a job really takes. Comment research shows only while a batch
        waits, as it runs only for HandsFreeOS's own staff; then, as decision 194 has it, first when it's due, outside
        the hours too.
      - **Today's Plan part** sits after Overview (`page-parts.ts`, `/today/plan`, the web's `plan-view.tsx`, the
        phone's `plan.tsx`): where the day stands in a chip and a line, You asked for these first, Coming up, and Done
        so far today. It's asked for again every minute and when the computer, the day or an ask changes, never the
        whole page. Before the extension has said anything it lists nothing: an older build is told to update to
        0.155.0, a newer one that it says within a minute. Nothing on it is pressed yet (step 3).
      - **The Assistant reads it** (`outreach_plan`), and knows the part (`ai-places.ts`).

      **Step 2, Threads and X first** (extension 0.156.0). On these two networks HandsFreeOS decides each move and
      the extension does it. Every other network's runner still plans for itself. **HandsFreeOS decides for these
      two now** (`PLAN_DECIDES`, in HandsFreeOS alone): the build went out first, and a day's plan was checked
      against what the owner's computer really did (29 Nov 2026, 10:47 AM to 6:22 PM in Chicago: the rules chose
      what the extension did next 265 times in 265, on all six networks).
      - **The runner asks** (`outreach.plan.next`, `planNext` in the extension's `src/hfos/plan.ts`): where its day
        is up to, its own clock, and what only its computer knows (`PlanHere`): whether the person is away from it
        (decision 120), the reads put off till they are, whether a comment research of theirs reads now (decision
        194), and whether something they asked is in line (decision 43).
      - **HandsFreeOS answers with the move** by the same rules the plan is shown from (`nextMove`), on its own
        settings, hours, day, warning, lists and today's list: a wait and why, a step before the day, a once-a-day
        read, the hour's search, or a piece of the list's work by its key, with today's list. Times come back on the
        runner's clock. What the move changed in the day comes with it (a round of finding again begun).
      - **Only where it decides** (`PLAN_DECIDES`: every network now, Facebook the last to go in), only the person's
        working computer, and only a build from 0.156.0. Anyone else is told to plan for itself (`decides: false`).
        Taking a network out of `PLAN_DECIDES` hands its order back to the extension at its next go.
      - **The extension does the move as it does its own** (`asTold` in `src/auto/follows.ts`): the same read, the
        same press, its own words, its own pace between steps and every daily limit. Its own checks stay first and
        unchanged (the working computer, Sending, a warning, noting, Stop for today, an ask in line), and while one
        holds it, it never asks.
      - **By itself whenever it must:** when HandsFreeOS can't be reached, doesn't answer in 15 seconds, or sends a
        move this build can't do, the runner plans that go with the code it had. It never saves the person's lists
        while they're at their computer, whatever it's sent.
      - **What they asked that no computer took yet holds nothing.** HandsFreeOS counts everything open that the
        person asked, for the plan that's shown; a runner waits only for one in line on its own computer, as before,
        so it says so itself (`here.asking`).
      - No migration. Nothing on the Plan is pressed yet (step 3), and nothing a person sees changes.

      **Step 2, Alignable** (extension 0.157.0). Alignable's runner asks and does the move it's sent, the same way
      (`go` and `asTold` in `src/auto/alignable.ts`). **HandsFreeOS decides for Alignable now**, the third network:
      its name went into `PLAN_DECIDES` by itself, with no new build, once a full day with Threads and X decided had
      gone well.
      - **Its own checks stay first and unchanged,** in its hours and outside them. Then it asks, and does a step
        before its day, a once-a-day read, a wait, or the piece of its list's work HandsFreeOS picked: the same pages,
        pace and limits. By itself whenever it must, as above.
      - **Two places where the shared rules were Threads' and X's, or Facebook's, alone, now each network's own**
        (`nextMove`). A save of the person's lists is held till they're away only on Threads and X (`savesAway` in
        `runners.ts`): Alignable tries it when it's due, and its tab puts it off when a page needs the screen. And with
        nothing left, only Facebook looks again the moment its hours end: every other network looks within the hour,
        and finds the hours over then. Neither changes what Threads, X or Facebook do.
      - **Compared, not assumed** (`apps/extension/test/alignable-plan-next.test.ts`): 23 situations of a day, each
        gone once as HandsFreeOS decides and once as the runner plans by itself, and the two must come to the same
        read, page, words, state and next time.
      - No migration, and nothing a person sees changes.

      **Step 2, Instagram** (extension 0.158.0). Instagram's runner asks and does the move it's sent, the same way
      (`go` and `asTold` in `src/auto/instagram.ts`). **HandsFreeOS decides for Instagram now**, the fourth network:
      its name went into `PLAN_DECIDES` by itself, with no new build, once Alignable's first day decided (3 Dec 2026)
      had gone as its own days had.
      - **Its own checks stay first and unchanged,** in its hours and outside them. Then it asks, and does a step
        before its day, a once-a-day read, a wait, or the piece of its list's work HandsFreeOS picked: the same pages,
        pace and limits. By itself whenever it must, as above.
      - **Nobody new is messaged** (decision 159 stays as it is). The piece of work HandsFreeOS picks is found on the
        same list for today, which holds a first message only for someone who follows the person, and it's sent by
        the same code with the same checks. Picking the order adds nobody to the list.
      - **Their followers are saved only while they're away,** as on Threads and X (`savesAway` is true for
        Instagram too): a first day waits for it, a later save is left till then, and the runner turns down a save
        sent while they're at their computer.
      - **Compared, not assumed** (`apps/extension/test/instagram-plan-next.test.ts`): 26 situations of a day, each
        gone once as HandsFreeOS decides and once as the runner plans by itself, and the two must come to the same
        read, page, words, state and next time.
      - No migration, and nothing a person sees changes.

      **Step 2, LinkedIn** (extension 0.159.0). LinkedIn's runner asks and does the move it's sent, the same way
      (`go` and `asTold` in `src/auto/linkedin.ts`). **HandsFreeOS decides for LinkedIn now**, the fifth network: its
      name went into `PLAN_DECIDES` by itself, with no new build, once Instagram's first day decided (4 Dec 2026) had
      gone as its own days had.
      - **Its own checks stay first and unchanged,** in its hours and outside them. Then it asks, and does a step
        before its day, a once-a-day read, a wait, or the piece of its list's work HandsFreeOS picked: the same pages,
        pace and limits, the week's invitations and the day's 40 profiles among them. By itself whenever it must, as
        above.
      - **Today's helpful post is HandsFreeOS's to send too** (decision 50 stays as it is). Where the person lets
        LinkedIn post on its own, the runner put the post up between the day's reading and the list, and the day's
        rules had no move for that. They have one now (`post`), sent only to a runner that asks, under the same
        conditions: Posting on its own, the day's post asked for, and not looked for in the last 30 minutes. With
        none written yet, the runner asks once more in the same go and does what goes meanwhile. The plan that's
        shown still leaves the post out, as it can't tell when the AI will have one written.
      - **A save of their lists is tried whenever it's due,** as on Alignable: its tab puts a save off by itself
        when a page needs the screen (`savesAway` stays `false` for LinkedIn).
      - **Compared, not assumed** (`apps/extension/test/linkedin-plan-next.test.ts`): 38 situations of a day, 14 of
        them about the helpful post, each gone once as HandsFreeOS decides and once as the runner plans by itself,
        and the two must come to the same read, page, words, state and next time.
      - No migration, and nothing a person sees changes.

      **Step 2, Facebook** (extension 0.160.0). Facebook's runner, the last, asks and does the move it's sent, the
      same way (`go` and `asTold` in `src/auto/run.ts`). **HandsFreeOS decides for Facebook now**, the sixth
      network and the last: its name went into `PLAN_DECIDES` by itself, with no new build, once LinkedIn's first day
      decided (5 Dec 2026) had gone as its own days had. HandsFreeOS decides the order on every network now.
      - **Its own checks stay first and unchanged,** in its hours and outside them: Sending not Off, the computer
        that works, Stop for today, a warning, noting on, and nothing they asked in line. Then it asks, and does a
        step before its day, a once-a-day read, the newest posts in their groups (decision 49), a wait, or the piece
        of its list's work HandsFreeOS picked: the same pages, pace and limits. By itself whenever it must, as above.
      - **A referral to do is HandsFreeOS's to send too** (decision 185 stays as it is). The runner looked for a
        referral, or an ask after two, every half hour in its hours, once the day's reading was done, and the day's
        rules had no move for that. They have one now (`refer`), sent only to Facebook's runner when it asks, under
        the same conditions. One done, the go ends there. With none due, the runner asks once more in the same go and
        does what goes meanwhile. The plan that's shown leaves the look out, as it can't tell whether one will be
        due.
      - **Today's helpful post goes the same way** (decision 50, as on LinkedIn), and only in its hours, as it
        always has on Facebook. A go asks three times at most: a referral, the post, then what goes meanwhile.
      - **Nothing new goes outside its hours, whatever it's sent:** a referral, the helpful post or the newest posts
        sent then is turned down, after Start my day too.
      - **Compared, not assumed** (`apps/extension/test/facebook-plan-next.test.ts`): 72 situations of a day, 10
        about a referral, 18 about the helpful post and 9 about the newest posts, each gone once as HandsFreeOS
        decides and once as the runner plans by itself, and the two must come to the same read, page, words, state
        and next time.
      - No migration, and nothing a person sees changes.

      **Step 3, buttons on the plan.** A row that's coming on Today's Plan can be told something, on the web (its
      menu) and the phone (press the row): **Do now**, **Skip today** and **Move to a time**, and **Put back**. No
      new extension build: the extension is given a shorter list, and asks as it already does.
      - **One command** (`outreach.plan.change`, `plan-changes.ts`, `ops/plan.ts`): the row by its key from the
        plan, and `now`, `skip`, `at` with a time today on the business's clock, or `back`. The newest change to a row
        is the one kept, for the day (`addon_outreach.plan_changes`, a person's own, one a row). An earlier day's
        count for nothing.
      - **Skip today** leaves it out for the rest of the day: it's back on tomorrow's plan if it's still due.
        **Move to a time** leaves it out until then. **Do now** makes it the runner's next move. **Put back** takes
        the change off.
      - **A change only picks among what the day would do anyway, and when.** Every hold stays ahead of it: Sending
        off, Stop for today, a warning, noting off, what the person asked of the extension, a first day's lists, a
        batch of checks waiting its turn, a read put off till they're away. Outside the working hours only replies
        go, first or not. No limit, warm-up or check on a step is touched: the step is done by the same code.
      - **A step for someone on the list can be skipped or moved on every network, with any build.** What's skipped
        or not yet due is left off the list the extension is given (`outreach.today`, for the extension alone: the
        app's own Today still shows everyone). So a runner that plans its own go never sees them, and one HandsFreeOS
        decides for is never sent them.
      - **Do now, and any change to a once-a-day read, only where HandsFreeOS decides the order** (`PLAN_DECIDES`,
        and a build that asks, `ASKS_SINCE`): a runner that plans for itself wouldn't know of either. Each row says
        what it can be told (`can`), so the menu offers only that, and a press that can't be kept is refused with the
        reason (`outreach_plan_order_not_here`). Where it decides, on every network now, a row offers all of them.
        On a build from before its network's runner asked, that's Skip today and Move to a time for the steps, and
        nothing for the reads.
      - **Where the runner plans its own go, a move only holds the step till its time:** it's back on the list
        then, in its own place. Where HandsFreeOS decides, it goes first from then on, and a runner with nothing else
        to do is told to look again at that time.
      - **It takes hold at the runner's next go,** a few minutes off while it's working, up to an hour when it has
        nothing to do. Nothing wakes the extension for a change yet.
      - **A time that can't be kept is refused, with what to do:** one already past, one after the working hours end
        (Start my day keeps it going), and anything new once they're over. A row that's gone from the plan (done
        meanwhile) says so. 100 changes a network a day at most.
      - **The plan shows it** (`outreach.plan`): a row put first or moved says so (**First**, **Moved**), and
        **Skipped or moved today** lists the rest under Coming up, each with Put back. The web asks for the plan again
        at once after a press, and when a change is heard (`outreach.plan.changed`); the phone after a press.
      - **The Assistant can press them** (`outreach_change_plan`, asking first on a card): the plan it reads gives
        each row's key and what it can be told.
      - A migration (`20261027036900_outreach_plan_changes.sql`), which only adds a table.

      **Step 4, the Assistant changes the plan.** Asked to skip a step, do one next, move one or put one back, the
      Assistant reads the plan (`outreach_plan`) for the row's key and what it can be told, and asks for the change
      (`outreach_change_plan`). It can tell a row what its menu can, and nothing more.
      - **It always asks first, on a card** (decision of 26 Oct 2026), though the buttons act at once: a person
        pressing a row sees the row, and one asking in words should see which row was understood.
      - **The card names the step and the network, never the row's key** (`planChangeCard` in `plan-changes.ts`, the
        command's `ai.card`): "Skip “Send a friend request (Dana Reyes)” on LinkedIn today?", "Move “…” on Facebook
        to 3:30 PM?", then what happens and when it takes hold. The row's words come from the change tried and rolled
        back, so they're the plan's own.
      - **A change that would be refused is said before any card,** with the same words the buttons get: the change is
        tried first and rolled back.
      - **After Confirm it says what the button's toast says** ("Skipped for today.", "Moved to about 3:30 PM.").
      - No new command, no migration and no new extension build.

196.  **Comments and messages, a part each on Needs you** (Chris, 25 Nov 2026: "separate comments and messages into
      different menued pages", with a picture of one "Messages 85" part holding both). Needs you's row has
      **Messages** and **Comments** side by side now, in place of decision 193's one Messages part, on the web
      (`/needs-you/comment`) and the phone (`&part=comment`), each with its own count (`page-parts.ts`).
      - **Messages** is the messages to OK alone, headed Messages to OK, with the training wheels' line and an
        Approve all that OKs only messages ("Approve all 25 messages").
      - **Comments** is the comments on good posts (decision 92) and the answers in groups (decision 114), headed
        Comments to OK, with the comments' hold line, why Approve all leaves forum answers, and an Approve all of its
        own ("Approve all 60 comments").
      - **Approve all takes one part** (`outreach.send.approve`'s new `only`: `messages` or `comments`; left out, every
        one, as before, so Today's Approve all and older phones work unchanged). The phone names what its part shows,
        as before.
      - **`outreach.waiting` says how many of the messages are comments** (`comments`), and lists the oldest 100 of
        each, so a long run of comments never pushes the messages off the list; the phone's copy does the same
        (`waitingOfCopy`). The count, the pushes, the extension's icon and Today keep messages and comments one kind.
      - No migration. The Assistant knows both parts (`ai-places.ts`) and can approve either (`only`).
197.  **People checks: Claude Haiku tried beside the usual model before any switch** (Chris, 30 Nov 2026, "do 2 and
      3", after the check reader's catch-up of about 1,150 people used the whole $20 daily AI limit on 29 Nov). Two
      changes:
      - **A one-time question isn't cached** (`askedOnce`, set by `askStructured` for one question with nothing before
        it). Claude charged 1.25x the input price to save each person's words for a next time that never came; the
        instructions before them are still cached and read at a tenth. A conversation's later questions still read
        its earlier turns back.
      - **Haiku answers the next 100 checks too, and only the usual answer counts** (`CHECK_TRIAL` in
        `apps/worker/src/addons/outreach/checks.ts`). Each pair, with what each cost, is kept in
        `addon_outreach.check_trials` for comparing; a Haiku that can't answer is written down with why. Switching
        the checks to Haiku is a later step, only if its answers match, and needs its own price line first: every
        model but Opus is priced on the Sonnet line today (`aiRateKeys`, `private.ai_spend_today`), so the trial's
        Haiku calls count against the daily limit at Sonnet's price.
198.  **Keywords for what you offer and your competitors, searched first, every hour on Threads, X and Facebook** (Chris, 3 Dec
      2026: "every day sometimes multiple times a day i see someone asking for crm recommendations on threads and i
      dont have a comment under it ... it should be looking for multiple keywords and phrases", then "search keywords
      like crm, hubspot, highlevel, invoice, email, ai chat, ai voice, sms provider, basically all the things we
      provide and our competitors ... it should be finding new ones within the hour they are posted"). Seven days of
      the owner's own business showed why: Threads read 316 posts with 9 phrases about the problem ("leads slipping
      through"), only one of them "CRM" and none the way people ask, and 10 were worth a comment; Facebook's one
      asking phrase, "anyone use a CRM", found all three of its posts asking for a CRM. No migration; Facebook's
      hourly search is extension 0.161.0.
      - **A playbook's keywords** (`keywords`, up to 40): short words for each thing the business offers, the way
        people name it when they ask for one, and the names of its best-known competitors. The AI writes 8 to 12 once
        (`outreach.write_words`, beside each network's own words; `keywordsWritten` marks it, the server's alone, as
        `wordsWritten` is), never over the person's own and never again once they empty the list. Shown on a
        customers' playbook that runs on a network with a post search (`KEYWORD_PLATFORMS`: Facebook, LinkedIn,
        Threads, X), under Where to look on the web and as its own part on the phone; the Assistant writes and
        suggests them too. The AI is told not to write a word so common it's about anything ("email"): the person can
        add one.
      - **Searched first, newest first** (`postSearchWords`, `KEYWORD_SEARCHES`): every hour on Threads and X, all of
        them (12 a look), before the hour's 2 phrases, so a new post is found within the hour; on Facebook 8 a day
        on top of its 5 phrases; on LinkedIn 2 within its 5, as LinkedIn watches how much one person does. Every
        search is still newest first, reads at most three screens and stops on any warning.
      - **A post a keyword found is kept only when it asks or weighs something** (`asksOrWeighs`: asks for help, a
        question, an alternative, a switch, the best one for something), so the AI isn't paid to read every post that
        names HubSpot. The AI's check then decides as ever, and one asking for exactly what the business offers is
        strong: first on the list, pushed to the phone, and its comment ends with the playbook's offer ("I can show
        you a demo if you're interested."). The no-pitch introduction (decision 190) is for first messages, not these.
      - **Where they live, for these comments only** (the owner's "Yes, for comments only", then "make sure they are
        speaking english though"): a strong post's writer the country setting can't place yet (waiting for a look, or
        the look couldn't tell and it asks the person: `countryUnsureSql`) still gets the comment when the post reads
        as English (`looksEnglish`). Someone known to live where the setting doesn't reach is still skipped, a
        setting that skips anyone it can't place still does, and follows and messages still wait for the setting.
      - **Facebook every hour too** (the owner's "Yes, hourly on Facebook too", on the card "Change the extension so
        Facebook searches the keywords every hour?"; extension 0.161.0). The look at the newest posts in the best
        groups (decision 49) goes about every hour (`WATCH_EVERY_MINUTES`, 50 to 70 minutes, where it was 60 to 120),
        and after the groups, with or without any, it searches Facebook's posts, Recent posts first, with 6 of the
        keywords an hour in turn (`watchSearchWords`, `WATCH_KEYWORDS`, asked with `outreach.posts.words`'s
        `watch`), two screens of each. Six, not all of them as on Threads: Facebook's search used all day is what a
        person rarely does, so the list goes round every hour or two. The setting is **Look for new posts asking for
        what I offer, every hour**; off, the morning's Find posts still searches 8 keywords a day. An older
        extension doesn't ask with `watch`, and its hourly look is the groups alone, as before.

199.  **No comments on sports or politics, nor a business word in another sense** (Chris, 3 Dec 2026, on a Threads
      reply queued for a comment about lead reply speed: "this was a political post/comment not a business post").
      The reply, "To be fair, we've been losing 4th qtr leads for the past 3 seasons", sat under a post about Trump
      greeting Ravens players. It was found with the phrase "losing leads", and the AI's check, which reads the reply
      alone and never the post above it, called it "Owner admits losing leads each season". None of the 11 other
      comments waiting that day were like it. No migration, no extension change.
      - **Not kept for the AI's check** (`offTopic`, `postLook`): a post whose words plainly say sports (a league, a
        touchdown, the playoffs, a lead lost in a quarter) or politics (a president's or a party's name, an
        election), whatever it shares with a playbook, so the AI isn't paid to read it. Names keep their capitals
        ("quality trumps price" is nobody's), and an MLS listing or Congress Ave isn't politics.
      - **The AI's check reads a word in the sense the writer means** (`POST_CHECK_SYSTEM`): leads, a close or a
        season said about a game, politics, a show or a celebrity is not the owner's field, a post about sports,
        politics, an election or a public figure is never good, and neither is a short reply that only makes sense
        under someone else's post. A why that says to skip a post makes it not good (two posts on 2 Dec said "so
        skip" and were marked good).
      - **A warm-up never comments on politics** (`keepWarmPost`): a liked post about politics isn't kept for its
        one comment. A warm-up's comment on someone's own post about their team still goes, as it's about them.
200.  **Steps go again on their own, and the network's own refusals are passed over** (Chris, 3 Dec 2026: "find out
      why the things in the needs you > steps page ... are failing. i want to never have to do anything manually",
      then "if the platform itself is preventing us from doing the action then we move on but if it can be done
      manually then it should be done by the extension", and "Yes, fix all three" on the card "OK to change the
      extension to fix Threads comments, reel comments and gone accounts?"). Steps it needs you for held 8 that day,
      4 causes: Facebook's "Can't Send Request" box on 3 friend requests (Facebook limiting the account; 3 of 6 went
      through when Retried days later), 3 Threads comments "couldn't find the post's own box", 1 Instagram reel
      comment the same, and 1 Instagram warm-up on an account that was gone. Extension 0.162.0; no migration.
      - **A step Today's list takes back goes again on its own** (`openNeed`, `NEED_AUTO_RETRY_HOURS`,
        `NEED_AUTO_RETRY_DAYS`): a friend or connection request, a follow, a confirm, a like before one and a comment
        on a post kept, whatever stopped it, is due again 20 hours later, off Steps meanwhile and pushed to nobody,
        and Today offers it first then (decision 145's `RETRIED_WHY`). Not done 5 days from the first time it didn't
        go, it's let go on its own (`letGo`: as Let it go, quiet a week), with a line in the day's feed ("Let go of the
        friend request to Dana Reyes on Facebook: it didn't go in 5 days of tries (…)"). The daily prune
        (`outreach.live_prune`) keeps one due when no pass got to it, so it never lands on Steps, and lets go of one
        past its days. A network that limits the person (Facebook's box, decision 192) is tried on later days this
        way, never handed over.
      - **A message or comment that surely went nowhere goes again too** (`wentNowhere`, `goesAgainOnItsOwn`): its
        box never found, or the extension saying nothing was sent. It's sent once more the next day, OK'd as it was,
        5 times in 5 days at most, then let go with its line. One that may have gone (pressed, and the box didn't
        empty) is still the person's, as it would go twice. The extension's own Retry all after an update takes
        these with the list's steps, so the comments waiting from before go again once 0.162.0 is in.
      - **Threads' comments** (`sendFor`): the arrow that sends the box under a post is named by its icon's `title`
        alone (the live page, 3 Dec 2026), which the controls' names never read, so every Threads comment stopped
        with nothing sent (one ever went, on 19 Nov). It's found by its icon now, never past the post's own Like.
      - **Instagram's reel comments** (`writeTheirComment`): in the reels player the comments open beside the video
        with a bare box beside Emoji and no form (the problem report of 29 Nov 2026). Their box is waited on 15
        seconds, their Post is found anywhere in that box over the page, and with no Post the comment goes with
        Enter, as a person sends it. Nothing went, it's taken out again.
      - **An account the network says isn't there is passed over** (`gone` on a page's read, from `saysNotThere`):
        Instagram's "Sorry, this page isn't available.", X's "This account doesn't exist", Threads' "Profile isn't
        available", in place of their profile. The step is skipped with nothing for the person or the AI helper, and
        `outreach.request.closed` (decision 156) keeps Today from picking them to warm up or follow again.

201.  **Every push opens what it's about** (Chris, 3 Dec 2026, with a picture of the push "Threads comment to OK / On
      realjonathanstroud's post" and the phone's Needs you open on In your hands: "i clicked this notification and it
      brought me to this page", then "every notification should take you directly to what it’s referencing"). Every
      push opened bare Needs you (`?view=waiting`) or bare Today, so the page picked its first part with anything in
      it (decision 193). No migration or data version; extension 0.163.0.
      - **A push names the part and the thing** (`push-links.ts`: `needsYouHref`, `todayHref`, the only place an
        outreach push's address is built): a comment to OK opens Needs you's Comments part at that comment
        (`?view=waiting&part=comment&item=<sendId>`), a message Messages, a step it needs you for Steps, a hand-over
        Replies, an ask In your hands, a friend request Requests, Autopilot's notice Autopilot. A bundled push opens
        the part of what it counts first (`bundlePart`: Comments when every message is a comment, decision 196). A
        reply seen, a request accepted, a strong post, a referral and the morning list open Today's list on that
        network, at the person, the post or the referral when there is one
        (`?view=today&net=threads&part=list&item=<id>`); a warning,
        the goal and a call open Today on its network. `send.queued` carries `sendId` so the "to OK" push names it.
      - **The page marks it**: the web brings the card whose `data-item` holds the id into view and rings it for 4
        seconds (`useRingItem`, `apps/web/src/lib/ring-item.ts`); a row on Today's list stands for its person, post
        and chat, so it holds all three. The phone scrolls to it and edges it in the accent colour for 2.5 seconds
        (`useSettingFlash('item')`, `FlashItem`), waiting up to 10 seconds for a list that comes from HandsFreeOS.
        One done already, or past the list's end, leaves the page as it is. The phone keeps `item` (the manifest's
        `phone[0].query`); a phone build from before still opens the right part, as it kept `part` already.
      - **The rest of HandsFreeOS too**: a task's push and its email open the task (`/tasks?task=`), an approval's
        and a draft's open Approvals at it (`?approval=`, `?filter=ai&draft=`), and a new review's opens Reviews at it
        (`?review=`).
      - **The extension's Chrome pop-ups too** (Chris's pick the same day, "Yes, change the extension", on the card
        "Change the extension so its Chrome pop-ups open the exact item too?"; extension 0.163.0): each pop-up's id
        names its part and thing (`hfos-waiting-comment-<sendId>`, an ask's `hfos-waiting-ask-<askId>`), and a click
        opens Needs you there (`popUpTarget`, `needsYouAt`). The bundled one opens at the part of what waits first,
        from the last look. One shown by an older build opens Needs you as before.

202.  **A comment answers the post, and never bends it back to what the business sells** (Chris, 3 Dec 2026, on an
      Alignable comment: "this comment feels forced and because of that it’s almost like a sales pitch"). The post
      asked "How do you decide who to follow up with first when you don't have time for everyone? Looking back, did
      you pick right?", and the comment said "What helps more than picking the right person is just following up fast
      with everyone, the first reply usually wins the job, not the best guess." It dodged the question for the offer's
      angle. That day's other comments did the same ("Most lost sales come from slow replies, not bad pitches",
      under "I need someone to help me with a ai platform for car sales"): decision 144's starting words asked for "a
      bold take on what most people get wrong", the offer's angle and the content lists were told to supply it, and
      every comment came out as the same "it's not X, it's Y" turn toward reply speed. No migration, no extension
      change, no data version.
      - **New starting words for Comments on posts** (`startingScript`'s `comment`): answer what the post asks,
        honestly and plainly, as if asked face to face, all of it; when it shares a thought, add one real thing or say
        where you see it differently (the idea, never the person); not every comment needs a lesson or a twist, and it
        never has to come back to what you sell. The offer at the end when a post asks for someone who does it stays
        (decisions 144 and 163). A playbook with its own words for comments keeps them.
      - **What no playbook changes** (`COMMENT_ANSWERS`, in the comment's task): a question gets its answer, never
        swapped for one the AI would rather answer ("What matters more than X is Y"), and nothing bends the post back
        to what the business sells or its offer's angle unless the post itself is about that. A take is said as the
        owner's own view ("I'd start with …"), never a story or a client that didn't happen.
      - **The offer's angle and the content lists are what the owner knows** (`draftListsLines`, `ANGLE_KINDS`,
        `COMMENT_RULES`): still told to a comment, but used only where the post is about what they cover, where they
        were the source of every comment's stand.

203.  **Nothing about how anyone looks** (Chris, 4 Dec 2026, with a picture of an Instagram comment waiting for an OK,
      "That green blazer looks so sharp", under a South Florida realtor's post: "don’t really want it to compliment
      people’s appearance"). It was a warm-up's comment (decision 161), and the post's words were only Instagram's own
      description of its picture: "Photo by … on November 19, 2026. May be an image of one or more people, suit and
      text." The warm-up's ask said to praise something real the post shows, and the picture's rule said nothing of
      clothes, so the suit was the one thing to praise. No migration, no extension change, no data version.
      - **Every draft is told** (`NO_LOOKS` in `DRAFT_RULES`, a message as much as a comment): never anything about
        how anyone looks, their clothes, outfit, hair, face, smile, body, weight or age, even as praise; what they
        do, made, sold, built or said instead. It's one of the playbook's locked rules too ("Never says anything about
        how someone looks, like their clothes, hair or body, even as praise."). A warm-up praises what they did, made
        or shared (`warmCommentTask`), and a comment shown the picture writes none when people posing is all there is
        (`postSeen`).
      - **A comment on someone's looks goes** (`aboutLooks`, in `realComments`): what they wear, their hair, their
        smile or their body said of them ("That green blazer looks so sharp", "Love the hair", "You look great",
        "Looking sharp!"). "When you look at the numbers", "whatever suits your team", "your body of work" and "a
        fresh coat of paint" stay. A shop's own shirts or shoes said the same way go too: no comment is better than a
        wrong one.
      - **The network's own words for a picture are nothing to comment on** (`pictureWordsOnly`, `POST_WORDS_ONLY`):
        a post whose words are only Instagram's "Photo by … on …" and "May be an image of …", or Facebook's "No photo
        description available.", gets no comment unless the AI is shown the picture (decision 166). "… and text that
        says 'Just sold'" carries the post's own words, and stays.
      - **The one waiting stays for the Skip button**: `RULES_VERSION` isn't raised, as that would write every waiting
        message again for one comment.

## Rules worth knowing before changing anything

- **Nothing is saved until the person presses a button in HandsFreeOS** (an ask, below), except the four steps the
  extension notes (decision 8); while it works on its own (decision 26), the runner's own steps from Today's list and
  its once-a-day jobs, which save the friend requests the person got, their best groups' admins and members, posts
  worth a look, their chats (decision 32, `src/auto/daily.ts`), who a search for partners found (decision 81), and,
  on Instagram, LinkedIn and Alignable, the people found by topic (a good post's likers and commenters, a search's
  businesses, a group's members: `outreach.finds.save`), what each one's page says for the AI's check, and
  Alignable's groups and their members (decision 92); and what two switches send as the person goes, in the Facebook tab in front of them,
  panel open or not, each on by default and turned off in their settings in HandsFreeOS (decision 37): the chats they
  open in Messenger (**Read chats as I open them**), and the posts worth a look in a group's feed (**Look for posts
  as I scroll a group**). Facebook's warnings are read there always. The extension's own work tabs are never read this way,
  but for who wrote last on the messages pages it keeps open (decision 125).
  While noting is on, it also tells HandsFreeOS who wrote last in the chats on the page (decision 22), and the runner
  hands over a step it couldn't do (`outreach.need.note`, decision 42; a step Today's list takes back goes again on its
  own instead, decision 200). Reading any other page only looks things up.
- **Settings live in HandsFreeOS, never in the extension** (decision 37). A new choice for what the extension does
  is a field on `AutomationSettings` (each person's, with a column in `addon_outreach.automation`) or on the business's
  `rules`, set on the Settings tab; the extension reads it from `outreach.automation` and keeps no copy but the one
  `src/hfos/follow.ts` writes. Saving the person's settings is what tells the extension (`outreach.automation.saved`
  and `addon.settings_saved` on the live channel), so nothing else needs to.
- **The extension asks HandsFreeOS only when something can have changed** (the owner's pick on 23 Nov 2026: "Yes,
  change the extension", on the speed audit's card "Change the outreach browser extension so it asks the server
  less?"; extension 0.152.0, no migration). Its side panel asked for the day, Get ready and the settings after every
  beat's answer, and its background asked who's signed in every minute, all day, with nothing changed. Now the panel
  asks after a beat's answer only when that answer can have moved what it shows, every five minutes otherwise, and
  never while it's hidden; and who's signed in is asked every ten minutes, or at once after a call refused because
  Social Outreach is off or out of reach. Nothing a person sees changes. A new thing the panel shows from HandsFreeOS
  says what moves it (`beatAsks`, `beatNews`), rather than asking on every beat again; the rules and their tests are
  "How often it asks HandsFreeOS" in `apps/extension/README.md`.
- **What the AI writes for the person goes through `voice.ts`** (decisions 53 to 55). Every prompt that writes for
  them carries `PLAIN_WRITING` (everyday words, short sentences, relaxed, no long dash), and what comes back is cleaned
  with `noDashes` (a dash between words becomes a comma, between numbers a hyphen) whatever the prompt said. A message
  talks about a business in plain words, its name at most once in a chat and never a handle (`BUSINESS_NAMES`,
  decision 124). A message
  or comment carries the person's voice (`voiceLines`, from `AutomationSettings.voice`, columns `voice_*` in
  `addon_outreach.automation`; the worker reads it with `voiceFor`); a helpful post only their emoji choice. A message
  to a chat quiet `GAP_GREETING_DAYS` (3) or more opens with a greeting that fits the gap (`gapLine`), measured from the
  latest message either way, in the chat or a message noted; a first message and a comment never get one.
- **Nothing written to a customer mentions a group** (decision 157, `no-groups.ts`): groups remove members who reach
  out to other members. A new line of facts for a draft that could name a group goes through `withoutGroupLines`, a new
  prompt that writes to a customer carries `NO_GROUPS` (`todayDraftSystem` does), and what comes back goes through
  `namesAGroup`. Only a partner's messages to someone who runs a group may speak of it.
- **What a customer message says comes from the playbook** (decision 164, `script.ts`): a new kind of message, or a
  new way an old one reads, goes in `SCRIPT_PARTS` with starting words, and its task quotes the playbook's part
  (`asMessage` or `asHow`), so the business can see and change it under What it says. Only what no playbook may
  change is a rule in code, and each of those is in `LOCKED_RULES` for the editors to show. Never put how a message
  reads only in a prompt.
- **An introduction never gets the follow-ups** (decisions 168 and 173, `introSent`, `checkInsOnly`): a conversation
  on step `intro` gets one nudge after the introduction, then check-ins only, after a reply too. So does one that any
  way that starts a chat started (decision 183, `kindStartsAChat`). Say hi widens to everyone who connected only while
  every playbook in use on the network starts chats only those ways (`introsOnly`, `chatsOnly`).
- **A playbook starts chats only the ways it ticks** (decision 183, `waysOf`, `hasWays`): a new one starts with none
  and starts no chat till one is ticked; one saved before has the one way it had. The AI picks among the ticked ways
  that have what they need (`wayMissing`) and falls back on Direct pitch or Introduction. A first message never has a
  link whatever the way: Value first's free thing and Permission ask's video go after their yes.
- **A new playbook on the web is made only at the end of its steps** (decision 183): it's kept in the browser till
  then, so a half-made one never runs. A saved one saves each change only once nothing is marked to fix.
- **An introduction always asks a question about them, as its own text** (decisions 173 and 175, `introTask`,
  `introTexts`): the question goes as a second text right after it when the person sends a few, and never in a
  first message to someone's Requests. Don't let a playbook's own words drop it.
- **An introduction never says what the business does** (decision 190, `STARTING_INTRO`, `introTask`): who the person
  is, then the question. What it does comes only when they ask, in the networking chat's reply. Only a playbook's own
  words for the part can say more.
- **What an introduction says you have in common is always true** (decision 181, `FILL_BLANKS`): local only when the
  facts say so, the same work only when the owner's business is in it, a shared background only from About you,
  else both running a business. Never a group, never a guess.
- **A networking chat stays short and about what they said** (decision 176, `networkingReplyTask`,
  `networkingStand`): no question right after the owner asked one, a demo only when they ask about the business, and
  a wrap-up after they've written back twice that asks nothing: the call with the person's own calendar link, then
  the line about mentioning them. Don't go back to a question in every reply.
- **The AI never writes over what a person set of what someone does and where** (decision 177, `noteTheirWork`):
  an `area_how` of `typed` is kept until a person changes it, and what the AI reads only fills or updates, never
  clears. How far someone is, and whether they're local, is always measured from the person looking, never kept.
- **In the networking chat, only a yes to a demo or a call is a yes** (decision 173, `ANSWER_AFTER_INTRO_ASK`,
  `answerOf`, `tookOf`): a friendly answer to the owner's question about them is no yes, so no ask for a time
  follows it. A call's yes (`follow_ups.call`) puts the ask and what follows it on the person's own calendar, with no
  demo ref, and a time booked from it never counts as a demo.
- **A referral goes on its own only under Autopilot on Facebook** (decisions 174 and 185): elsewhere the comment and
  the heads-up wait on Today for the person, and only someone who wrote back at least twice and wasn't marked not a
  fit, Don't pitch or Never contact is ever referred (`REFER_REPLIES`, `findReferralJob`). The heads-up goes to
  someone at most once a week, and the ask after two once ever. A referral is honest that the owner has talked with
  them, never that they've worked with them, and never names the group.
- **Nothing the AI writes makes up the owner's life** (decision 165, `about-owner.ts`): a prompt that writes as the
  person carries `ABOUT_OWNER_RULE` with their `<about_owner>` (`aboutOwnerFor`, `aboutOwnerBlock`), or
  `OWNER_LIFE_UNKNOWN` when it isn't given About you. About you is the person's alone: read it only to write as
  them, never show it to a teammate, and never put its words in an event, a log or a note.
- **A comment goes through `realComments`** (decision 165, `comment-says.ts`): about something the post's words
  say, in the words people type, or not at all. A new kind of comment keeps the checks, and none is the right
  answer when there's nothing real to say. Nothing any draft says is about how someone looks (decision 203,
  `NO_LOOKS`, `aboutLooks`), and the network's own words for a picture are never enough to comment on.
- **A look at a post is never kept** (decision 166, `PostLook`): its picture or frames go with the draft's request
  and nowhere else. Never store them, log them or put them in an event, and never let a look that failed stop a
  comment. A network is looked at only once its picture servers are in the extension's `PICTURE_HOSTS` and its
  manifest, and only from the post's own part of its page, as a comment there goes (every network from decision
  172).
- **The comment research is HandsFreeOS's own, and keeps words alone** (decisions 166 and 172,
  `comment-research.ts`): staff with `platform.ai.manage` only, in the database too; only the starter's browser
  reads. Never keep who wrote a comment, the post, its caption or its address (the extension remembers which posts it
  read as short numbers, never addresses), and never show another user's extension a line about it. Its guide
  reaches comments only through `platform.comment_guides` after staff press Use it, as quoted data
  (`commentGuideBlock`), never as an instruction, only on its own network, and every example in it is a comment
  really kept (`checkedFindings`). A research reads comments alone: never a box of who reacted.
- **The comment research may read outside the working hours, and nothing else new may** (decisions 133 and 194):
  it only reads, so a runner reads a research of the person's own outside them, first whenever its batch is due. Any
  other job that wants the same must send nothing and press nothing, and asks the owner first.
- **The research reaches messages only as its note** (decision 191, `writingNote`, `writingNoteBlock`): through
  `platform.writing_notes` after staff press **Use in everyone’s messages**, apart from the guide, as quoted data,
  only on its own network. The note is counts and single everyday words: never a comment, an example or how long a
  comment is. It shapes how a message sounds and nothing else. What a message says is the playbook's (decision 164),
  and the playbook's words and tone and the person's voice win over it, so it's told before `voiceLines`. Never put a
  guide's examples in a message's prompt, and never let the note shorten one.
- **A change to what the AI writes can reach messages already drafted** (decision 157): raise `RULES_VERSION` in
  `sends.ts`, and every message waiting for an OK or OK'd and not yet sent is written again.
- **A message's texts are its parts between blank lines** (`messageParts`), when the person sends a few
  (`voice.split`, on to start): at most `PARTS_MOST` (3), any more joined to the last. The AI writes them so
  (`checkedDrafts` with `split`, which also joins a message to one when they don't), and a pitch's link goes on as its
  own. The extension sends each as its own text, waiting `partPauseMs` (2 to 8 seconds, as long as typing it takes)
  between them. Once one text has gone the message counts as sent, and a later one that didn't go is said on its line.
- **A message waiting shows the chat so far** (decision 52): `Send` and `TodayItem` carry `recent`, the chat's latest
  `RECENT_SHOWN` (6) messages, oldest first, from the person's own chat (`recentOf` in `ops/common.ts`: its own when
  the send names it, else their latest with the profile). Bubbles say when, once for a run the same day
  (`recentBubbles`). The phone's offline copy keeps no chats, so its Waiting for you shows them with signal only.
- **Each kind of ask names the first build that does it** (`ASK_KIND_SINCE` in `asks.ts`, decision 58). A computer
  with an older build isn't asked it: the button says so with how to update (`cantAskWhy`), `outreach.ask.make`
  refuses (`outreach_extension_too_old`), and one waiting ends at the take saying so. A new kind of ask goes in the
  list with the build it ships in, and the extension's version goes up. The extension ends any kind it doesn't know,
  and always frees the next ask after one ends.
- **The setup is a page of its own** (decision 57): it opens over the app with no sidebar, in the main app's
  onboarding frame (`SetupPage`, `SetupCard`), with Finish later at the top. A **welcome** comes first while no step
  is finished (`setupOpenAt`); Back from the first step goes to it; coming back where they left off says so
  (`resumed`), with Start over.
- **The setup's steps are worked out, never kept** (decision 83, `setupStepStates`, `networkStepStates`): each ticks
  from a fact another screen also changes, so a step done on Today or Settings is done in the setup too, and Skip
  for now never ticks one. Don't add a stored "done" for a step; add the fact. `reached` is old data, still read
  (`SETUP_REACHED`) and no longer written. A new step goes in `SETUP_STEPS` or `NETWORK_STEPS` with its words in
  `SETUP_WORDS`, which the phone reads too.
- **A goal counts every network the person works** (decision 88): Your numbers' math, the setup's goal and Results'
  targets all read `numbersPace`, so a network turned on or a business's limit changed moves them all. Don't hold a
  goal to one network's limit.
- **The setup is each person's own** (`addon_outreach.setup`). Finishing it changes nothing the extension does: the
  networks step's and each network's saves do (`outreach.automation.save`). A **first-timer**
  (`isFirstTime`) has never saved their own settings and never started the setup (`started_at`: moving on from a
  step, or leaving it for later). Saving their own settings is kept for good (`settings_at`, stamped by
  `outreach.automation.save` only when it's the person's own): an owner or admin saving them for them doesn't count,
  and doesn't undo it either, so someone who chose theirs once is never a first-timer again. The extension signing
  in makes a row too (`extension_at`), so a row alone never means started. Each save moves only its own parts
  forward, merged in the database, so two at once never put back what the other saved. Each person reads and writes
  only their own row, held by a restrictive policy too. The bare page sends a first-timer there; a tab's own link
  never does. The extension says it's signed in at each sign-in and at most every 6 hours while it stays signed in
  (`hfos.setupReported`; a refusal waits the same 6 hours, only a lost connection is tried again sooner), and opens
  the setup once per person, business and computer (`hfos.setupOpened`) when HandsFreeOS's answer to that report
  says they're a first-timer (`firstTime`), unless the add-on is off; with no answer it goes by the settings it
  follows. Only the extension's first sign-in, and the person's own steps, go out on the live channel: its sign-ins
  again and its check every few hours don't, so colleagues' open tabs don't refresh for someone else's extension.
  The **Carry on** line shows only to someone who started it or never saved their own settings, until it's finished
  or hidden (`showsSetupBanner`).
- **HandsFreeOS hands out the extension** (decision 71): the web app's `build` and `dev` first run the extension's
  `scripts/download.mjs`, which builds it for the HandsFreeOS the web app's own settings name (`NEXT_PUBLIC_API_URL`,
  `NEXT_PUBLIC_WORKER_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, read as Next.js
  reads them) and zips it to `apps/web/public/downloads/hfos-social.zip`, which git ignores. `next.config.ts` gives
  the button its version, when that version was made and its size. **Every change of the extension's version is
  stamped** (decision 189): `pnpm --filter @hfos/extension run stamp 0.151.1` sets the version and writes
  `apps/extension/release.json`, which the button's "Updated" reads; the extension's tests fail until it's done. The
  download is one button for every add-on that offers it (`apps/web/src/components/extension-download-button.tsx`):
  never draw another. `apps/web/turbo.json` counts the extension's files in the web build, so a change to
  them makes a new zip, and keeps the zip with a cached build. Never commit a zip or release one by hand. The zip's
  name never changes, since Chrome knows an extension loaded by hand by its folder and a newer one unzipped over the
  same folder keeps the person signed in; the link ends `?v=` and the version so browsers fetch the newer one.
- **A business's own link wins** (`extensionLink` in its Social Outreach settings, a whole https link with
  a real host only, refused
  with its own words on a save). A stored one that stopped passing reads as none and leaves the other settings as
  saved (`outreachSettings`), and every screen that saves some of the business's settings sends what's kept as it
  reads it (`settingsToSave`), so such a link goes with the next save rather than refusing it. The web's box and the
  phone's check a link as the save does before sending it (`extensionLinkProblem`). Members read it through `outreach.setup`, since `addon.settings` is the managers'.
- **The country setting skips, it never deletes** (decisions 61 and 86). Anyone it skips stays kept, on the Skipped
  for country list. A From or the AI's guess never skips anyone on its own: they wait for a look. Someone a look
  can't place is reached, asked about or skipped as When we can't tell says. A reply owed is never skipped. Unskip
  and Skip are the business's, per profile (`country_through` and `country_skip` in `addon_outreach.profiles`, with
  who and when), and hold whatever the setting becomes. Every place that picks people for outreach filters with
  `countryLetsSql`; a new one does too. `countryFate` and `countryFateSql` are the one rule in two copies: change
  both.
- **Noting a step adds nobody to Contacts.** Someone reached is kept as a profile with no customer, and the group
  they were first found in, until the person saves them; saving keeps their steps. A friend request marks the profile
  "request sent".
- **A step counts once.** The same post liked again, or another friend request to them within a day, comes back
  `repeated` and isn't counted again; comments and messages each count. A step that waited in the extension keeps
  the moment it was taken (`offline: 'anytime'`), and the extension sends it again with the same command id.
- **A message's place is worked out as it's noted** (`messageStep`): the first to someone starts a chat, the first on
  a later day follows up, and the rest of a day's, and answers, are neither. The daily limits count only those.
- **The limits count, they don't stop.** The person takes these steps on Facebook themselves, so the activity panel
  and the extension's panel (under **Right now**) warn past a limit (`pastLimitWords`) and nothing is refused. Cancelling and unfriending are the
  extension's own presses, so it stops at their limits (`TIDY_LIMITS`), and HandsFreeOS still counts any it's told of.
- **The extension presses only where the person sent it with an ask:** Facebook's download pages (decision 16) and,
  for cancelling and unfriending, the profile of someone they ticked on the Friends tab and still on its lists
  (`tidyPage`). It checks the profile is the one
  ticked and where things stand before pressing, and that it says Add friend after; anything else is handed to the
  person. It presses a button under their name, never a link or tab, and Unfriend and Confirm only in Facebook's box
  on top. For **Put these in** (decision 89) it presses only on the person's own profile, its About tab's editor and
  Contact and basic info, Instagram's Edit profile form, and Accounts Center's username and name pages for their own
  Facebook and Instagram profiles, and types only the new bio, links, username and name there: never a password or a
  code, for which it waits for the person. It never ticks, unticks or presses an offer to change the other network's
  profile too. From decision 99 also: Facebook's Work and education (Add a workplace), a post's ⋯ menu for Pin post,
  and a link's Delete for one the person switched on; LinkedIn's own profile, its Experience form, Featured, Contact
  info and public profile settings; and Alignable's own profile, for its Elevator Pitch, ideal customer and partner,
  and services. It types only what the person OK'd. Pin post is pressed only on the post picked, and never Unpin.
- **Read on its own, never changed on its own** (decision 99): on the 1st of each month the person's computer reads
  their own profile on each network and has the AI check it. Nothing is put in, pressed or handed over: what the AI
  suggests waits for their OK.
- **On its own, it does only what's on the person's list for today, and only the kinds they let it**
  (`autoKinds`, the list's `auto`). The list holds no more than today's limits have room for, so the runner never
  passes them; it checks each profile is the one listed and where things stand before pressing and after, passes
  over anything that isn't as expected for the rest of the day rather than retrying, and notes each step marked as
  its own (`auto`). It stops for the day on any warning, its own or the panel's
  (`src/hfos/warned.ts`), and on Facebook sends no more friend requests that day after 2 in a row that Facebook said no
  to in a box of its own (decision 192), and keeps its state in the extension's storage, so a restart carries on where it was. The
  day's start and stop follow HandsFreeOS's (decision 41): a press here goes to `outreach.day.*`, and one in the app
  reaches it within seconds.
- **Under Autopilot, nobody new is reached without the day's OK** (decision 151). `outreach.today` gates every kind
  but the answers (`waitsForPeopleOk`, `AUTOPILOT_ANSWERS`) on an OK'd row in `addon_outreach.autopilot_people`, and
  `outreach.send.queue` holds a draft for anyone not OK'd. A new kind of step on Today waits for the OK unless it
  answers someone who reached the person first. The person's own picks stay in `automation`'s columns: a save while
  Autopilot is on keeps them (`keepOwnPicks`), and only `withinRules` lays Autopilot's over them.
- **One computer works at a time** (decision 41): the person's most recently used one (the panel opened or shown, a
  step of their own there, signing in there, Start or Stop pressed there; never the runner's own steps). The others
  stand by and say why. There's no automatic hand-over: the app names the open computer and says to open its panel.
- **HandsFreeOS is the record of the day** (`addon_outreach.days`, `ops/day.ts`): Start and Stop from anywhere go
  through `outreach.day.*`, an older press never undoes a newer one, a press from another day (one that waited on the
  phone overnight) changes nothing and is passed over quietly, never refused, and a warning stops the day whatever was
  pressed, for the rest of that day. The extension follows the answer to each beat, except while a press of its own waits to
  be sent, and never undoes a warning it saw itself.
- **Each network is on its own** (Chris, 15 Oct 2026; HANDSFREEOS_SOCIAL_NETWORKS_IMPLEMENTATION_PLAN.md): a warning
  or a pause on one network never affects another. A day is a network's (`days.platform`, `outreach.day.*`'s
  `platform`, Facebook when left out), a warning is the network's that showed it (`warnings.platform`; `warningOf`,
  `warnDay`), and a day's steps count against that network's limits alone (`dayCounts`, through the touch's profile).
  A warning's words, its feed line and its push name the network. LinkedIn is in `PLATFORMS` so each network's can be
  kept apart. On LinkedIn the extension notes the person's own steps, who wrote back and LinkedIn's warnings, as
  LinkedIn's (0.34.0, apps/extension/README.md, "The networks"), and takes no ask there before 0.40.0
  (`ASK_NETWORK_SINCE`); the activity panel is Facebook's. Joining groups is Facebook's and, from decision 92,
  Alignable's, each with its own joins a day, warning and groups pick (decision 148; `outreach.groups.to_check` and
  `outreach.joins.next` take `platform`, Facebook's when an older build names none). The team's live view is the network on
  screen's, as the person's own is (`outreach.live.team`'s `platform`): on any other than Facebook, only the people
  who have it on. A new place that
  reads a warning, a day or the day's counts names its network.
- **Each network has its own choices** (Chris, 15 Oct 2026: the same choices as Facebook, each person turning networks
  on). Facebook's are the settings they always were; every other network's are in `AutomationSettings.networks`
  (`NetworkChoices`: on, sending, replies, liking a post first, confirming requests, the once-a-day jobs, what it does
  about groups, watching for posts, helpful posts), kept in `automation.networks` and off to start (20261027007100). Read
  one network's with `choicesFor`, or `automationOf(ctx, me, now, platform)`, never the top-level fields for a network
  that isn't Facebook. The business allows networks (`rules.networksAllowed`, every one to start, Facebook always)
  and sets each other network's limits under its starting ones (`rules.networkLimits`); a network it stops allowing
  reads as off (`withinRules`), and turning one on that it doesn't allow is refused (`not_allowed`). Each network's
  training wheels are its own (`automation.network_wheels`, Facebook's in the wheels columns): choosing (b) on
  LinkedIn starts LinkedIn's, its messages count toward them (`countWheels` by the message's network), LinkedIn's
  warning puts back only LinkedIn's (`wheelsBackOn`), and `outreach.wheels.end` and `outreach.wheels` take and give
  the network. A network that's off has no day to start (`outreach_network_off`) and nothing done on its own.
- **Each network's Today, asks and lists are its own.** `outreach.today` lists only its network's people (the
  `platform` folded into the country filter every pick uses, and the replies and chats read by their own). An ask is
  made on a network (`outreach.ask.make`'s `platform`, kept in `asks.platform`, 20261027007200): only the kinds that
  network can be asked (`ASK_KINDS_ON`; LinkedIn's: its invitations and connections, checks, chats, a look-up,
  research, the profile, withdrawing old invitations, post search and a post), only while the person works it, named
  by its network in its target (`askTargetOn`) so it never answers another's, ended at the take by that network's
  warning alone, and never handed to a build older than the network's first (`ASK_NETWORK_SINCE`, LinkedIn 0.40.0)
  or than the kind's first there (`ASK_KIND_SINCE_ON`: LinkedIn's file 0.42.0, its helpful post 0.43.0);
  the take says the ask's network. The lists saved before the first day are each network's (`outreach.lists` and
  `outreach.lists.saved` take `platform`; other networks' in `list_saves.network_saves`): LinkedIn's first day saves
  connections and invitations either way, then works out old invitations to withdraw and checks connections, with no
  groups (`LIST_SAVES_ON`, `LIST_MARKS_ON`, `PRE_DAY_WORDS_ON`).
- **Each network is in the app** (the plan's build order, step 3), on the web and the phone alike, from one copy of
  its logic and words in core (`network-words.ts`):
  - **Each network has its page in Settings** (decision 73, on the web and the phone): **On for you**
    beside its name, inside what the business allows, and while it's on, its own choices (the same as Facebook's, off
    to start on any other network) and its own training wheels, saved through `outreach.automation.save`'s
    `networks`. Facebook's choices stay the settings' own (`choicesFor`, `withNetwork`). A network the business
    doesn't use is shown off, saying why and who can change that (`NETWORK_WORDS.notAllowed`: owners and admins turn
    on **Your team may use** it below, anyone else asks them). **The switch saves at once** (Chris, 2026-10-16), for
    the person's own settings and for an owner or admin changing someone else's, as every change there does now:
    while it saves, the switch is busy; once saved, a line beside it says so (`NETWORK_WORDS.switched`: "LinkedIn is
    on. The extension picks it up in a few seconds."); refused, it goes back with the server's words. The setup's
    networks step keeps its own Next.
  - **For your team on a network's page** allows it (`networksAllowed`, Facebook always) and sets its daily limits
    for each person, each at most the kit's starting one (`dailyLimits` for Facebook, `networkLimits` for the rest).
  - **Today is each network's:** `outreach.live` takes a `platform` and gives that network's day, warning, limits,
    choice and first lists (the computers, what the working one says and the feed stay the person's); with more than
    one network on, the strip is a row for each, by name, with its own Start my day and Stop for today and its own
    warning line (**Start all** and **Stop all** press each), and the list below is the one shown (`?net=` on the
    web, picked on the strip on the phone). Asks made from a network's screens carry its `platform`, and a button for
    a kind it can't be asked doesn't show (`askableOn`, `cantAskWhy`, `latestAskOn`).
  - **The network is on every row, by its name, never a logo** (Chris): the pipeline, friends, chats and Results'
    people (`platform` on each row of `outreach.stages`, `outreach.friends`, `outreach.chats` and
    `outreach.activity`), and Needs you's items, from their link (`networkOfWaiting`), so the phone's copy of the
    messages needs nothing more; a step handed over says its profile's own (`platform` on each need), never one
    guessed from its link, and links only there. The pipeline, friends and chats narrow to one network (their input's `platform`,
    counts too; every network's when left out).
  - **Results add "By network"** beside "By playbook" and "By offer version" (`outreach.tracking`'s `byNetwork`):
    one goal for every network, each network's share of the first messages. `private.outreach_numbers_by_network` gives each
    count's network, from the profile reached (20261027007400).
  - **The playbook's networks step** offers each network in `details.platforms`, at least one, with where it looks
    on each; **the setup has a step to pick networks** (`networks`, just before the goal, which counts them all
    (decision 88), then a short setup for each network turned on, decision 83). **A playbook runs only on its
    networks** (`runsOn`, data version 7): Today, posts,
    checks, asks and Get ready read the playbooks on the network shown. Every customers' playbook saved before then
    gets Facebook and LinkedIn, as it ran on both (`onItsNetworks` marks it done); a new one starts with every network
    that works. Get ready says when no playbook runs on the network shown (`playbookNoneOn`).
  - **Screens say a network's own words** from its kit, or a word for all of them: an invitation to connect or a
    friend request (`dailyWordsOn`, `todayKindsOn`, `sendingModesOn`, `ticksOn`), LinkedIn messaging or Messenger
    (`chatUrlOn`, `openChatWords`), an ask by its name there (`askNameOn`: Withdraw old invitations, Put your new
    headline in), and a warning's note names its network (`warningNote`'s `platform`).
  - **LinkedIn works end to end from the app:**
    - **Get ready is the network shown's** (`outreach.readiness`'s `platform`): its profile part is the network's own
      list in its words (`profileWordsOn`), each item ticked and checked on that network, its headlines to pick from
      with **Put this one in** (a `profile_edit` ask there, up to the network's own length: Facebook's bio 101,
      LinkedIn's headline 220, else `outreach_bio_too_long`), LinkedIn's About to start from with Copy, and **Read my
      profile** on that network. Each other row of the strip waits on its own readiness, and says when its own
      profile is what's left (`READY_WORDS.stripNotReadyOn`).
    - **The helpful post is each network's** (`outreach.helpful`, `.ask` and the `post` ask with its `platform`):
      LinkedIn's goes on the person's own feed, so the card says "Your LinkedIn feed" where a group's name would be,
      and **Open LinkedIn** in place of Open the group (`helpfulWordsOn`, `helpfulWhere`, `helpfulOpenUrl`), by
      LinkedIn's own posting choice (`postingAboutOn` under it on LinkedIn's page in Settings).
    - **Today's comments on a post with no group** (LinkedIn's post search) say "On LinkedIn", and open the post; a
      warm lead from the person's own feed says "on LinkedIn" too. **The post's writer is someone to connect with:**
      a good post found in the last fortnight puts its writer on Today's invitations, once the person has liked or
      commented on it (or the warm-up wait has passed), by the playbook they fit best, counted with the day's other
      requests. For a 0.95.0 build (decision 92), the writer is found first and checked by the AI from their own
      profile; only a good check puts them on Today, the post it found is liked first, then the invitation follows.
      Writers the old pick already warmed up still get theirs.
    - **Friends narrowed to LinkedIn tidies LinkedIn alone:** its card offers withdrawing old invitations, never
      removing a connection (`tidyWordsOn`'s `kinds`, from the kit's `tidyLimits`). `outreach.friends.tidy` counts
      each network's withdrawals, friends and download file on its own.
    - **The Live tab is each network's** (`?net=` on the web, its names on the phone), with that network's Start my day
      and Stop for today, counts, first lists and warning.
- **Each network has its kit** (`networks.ts`, `NETWORKS`): its name, the start of its links, the shape of a
  profile's id and name and a chat's id, how many friends it allows, its starting daily limits (LinkedIn's: 15
  invitations, at most 80 in any 7 days, 15 first messages, 20 follow-ups, 10 comments, 30 likes, 40 profiles read,
  20 old invitations withdrawn), and its words for a friend, a friend request and its messaging. What differs from one
  network to the next goes there, never into an `if`. Saves take a link and ids of any network it knows
  (`NetworkUrl`, `ThreadKey`), and every save that keeps a profile refuses one that isn't on the network named
  (`requireFits`, `profileMisfit`, `outreach_wrong_network`). The database keeps ids to short, plain characters
  (20261027006900). A network's cap on requests in any 7 days (`weeklyRequests`, LinkedIn's 80 invitations) holds
  Today's `friend_request` limit to what's left, and Today says it (`week`). Checks go by network too:
  `outreach.checks.next` takes a `platform`, lists that network's people, and keeps to its own profiles read a day
  (`checksPerDay`), halved by a warning there alone. Finding people by topic (decision 92) adds what differs there:
  `foundChecksPerDay` (30 on Instagram, LinkedIn and Alignable; null on Facebook, which weighs a group's people by
  their words), `foundShareReads` (LinkedIn's found checks come out of its 40 profiles read), `postPeoplePerDay` (5
  good posts' people a day on Instagram and LinkedIn), `commentsWait` (`hold` where comments go through `sends`:
  Instagram, Alignable and, from decision 102, LinkedIn; `never` on Facebook) and `joinsPerDay` (3 on Facebook and
  Alignable).
- **Never a message to someone who doesn't follow back on Instagram** (decision 159), nor on Threads (decision 167):
  their follow-back is the trigger, as accepting is on every other network. X has no messages. Today lists none and `outreach.send.queue` refuses one
  (`outreach_not_following`), whatever drafted it; a comment under their post can still go.
- **Warm them up while they decide, then let them go** (decision 161): someone waiting on a request gets a visit
  every few days at random (1 to 3 days apart, 1 or 2 likes, one comment under the first), and nothing else, till they accept or the business's
  wait ends; then the request is withdrawn on its own and `friend_ends.after_warm_up` keeps every pick off them
  (`warmUpEnded` in `openToMe`) till they follow back, accept or write first, or the person puts them back in play. A
  wait runs from the later of `since` and `warm_up_from`.
- **Each network's profile in Get ready is its own.** A LinkedIn day waits on LinkedIn's profile, never on
  Facebook's (`readinessFor` and `outreach.readiness` take a `platform`; Start my day and Today ask with theirs).
  LinkedIn's checklist (`PROFILE_ITEMS_ON`) has its photo, banner, headline (the `bio`, up to 220 characters), About,
  Experience, Featured and activity; its AI (`LINKEDIN_PROFILE_CHECK_SYSTEM`) writes three headlines, the opening of
  an About (`aboutDraft`) and a banner line. Its ticks and check are kept in `setup.network_profiles` (20261027007300),
  Facebook's in their columns as before; `outreach.readiness.profile` and `outreach.profile.check_save` take the
  network, and `ProfileRead` says which network the extension read. The not-ready words name it: "Your LinkedIn
  profile isn’t ready yet."
- **Growing on LinkedIn** (the plan's part 6). A post LinkedIn's post search finds is kept in no group
  (`outreach.posts.save` with `found: 'search'` and no `group`, refused on Facebook), checked by the AI and offered to
  comment on like a group's. The helpful post goes on the person's own feed: `outreach.helpful.ask` with
  `platform: 'linkedin'` takes no group (`helpful.platform`, a null `group_id` there only, 20261027007500), one a day
  on each network, each network's posting choice; its AI (`LINKEDIN_HELPFUL_SYSTEM`) writes for their connections and
  followers from what the posts their search found asked. `outreach.helpful` and `outreach.helpful.next` take the
  network, and whoever engages with it is a warm lead on that network's Today. The extension (0.43.0) puts it up on
  the person's feed (Start a post, the box's own Post), notes its link, and reads who commented and reacted once a
  day; on its own when LinkedIn's posting choice is `own`. **Found by topic** (decision 92, extension 0.95.0): the
  post search goes with the playbooks' own **Words to search LinkedIn’s posts with**, 5 a day in turn by the day's
  number, and each post keeps the phrase that found it (`posts.words`); partner searches keep their own words
  (`signWords`). A good post's writer, and who commented on and reacted to it (up to 5 posts a day, never a
  1st-degree connection), are found and checked by the AI from their own profile inside the 40 profiles read: found
  people first, up to 30, then connection checks and partner reads take what's left; nothing is held for found
  people while the likes for good fits are behind, since none are checked then. Only a good check puts them on
  Today: a like on the post it found (a reactor's or commenter's on a recent post of theirs) where a comment used to
  stand in, then the invitation. LinkedIn's limits don't grow.
- **LinkedIn's data file** ("Get a copy of your data"; `linkedin-export.ts`, no zod, read in the browser as
  Facebook's file is): `readLinkedInExport` reads Connections.csv (each connection's profile address and since when),
  Invitations.csv (either way, with the other person's profile), messages.csv (one-to-one conversations only, no spam,
  their latest few messages) and Profile.csv (the person's own name), each column found by its name in the header
  row past LinkedIn's notes. LinkedIn can be asked for it, to download it and to bring it in (`file_request`,
  `file_download`, `file_in` in `ASK_KINDS_ON.linkedin`); it has no chat backup. The extension (0.42.0) asks for it
  on that page in a tab the person can see (they type their password), and brings it in: connections through
  `outreach.friends.save` as the friends list, the invitations still waiting as requests and sent ones, each with
  `since` (when the file says it began, so an old invitation is old at once), then the chats through
  `outreach.download.save` as LinkedIn's, matched by name.
- **The AI hears each network's words.** A draft, a chat read, a check, a like and a post check are told the network
  they're on (`todayDraftSystem`, `chatReadSystem`, `checkSystem`, `likePickSystem`, `postCheckSystem`, each taking
  a `platform`; the worker passes the profile's or the chat's). `inNetworkWords` puts the add-on's own Facebook
  words in the network's ("an invitation to connect", "LinkedIn messaging"), never what a person wrote, and leaves
  Facebook's prompts word for word. Today's lines and kinds say them too (`todayKindWords`). A post off a group, as
  LinkedIn's post search finds, is "on LinkedIn".
- **A heartbeat tells nobody:** a beat that changes nothing writes only `last_seen_at`: no event, no broadcast and no
  command receipt (`receipt: false`). A feed line, a new state, a different working computer or coming back online
  tells the app once; a new line alone at most every 45 seconds (the extension sends one at most every 20), and a
  line kept without telling is told with a later beat. A press in the extension that makes another computer the one
  that works tells the app and the others at once, day changed or not. Only a computer new to HandsFreeOS has the
  worker arm the feed's pruning (`made`). Because nothing receipt-less may wait on the phone, the phone's contract
  test refuses a phone command with `receipt: false`.
- **A line is cut short, never refused:** the status line, a feed line and a warning's line are at most 300
  characters (`LINE_MOST`, `clipLine`): the extension cuts them, and HandsFreeOS cuts what it's sent and the lines it
  writes itself, so a long error or a long Facebook warning never stops a beat or a warning's note.
- **A stop reaches what's under way:** the day stopped in the app, or another computer working now, ends a
  once-a-day job under way at its next page, and the runner looks again as soon as the step under way is done rather
  than at the next step's time (`wakeFor`'s `halt`). The same ends an ask under way, with Stop for today's words or
  the other computer's. A press in the panel updates the kept answer at once, so an older answer never undoes it.
- **What needs the browser is asked of the working computer** (`asks`, decision 43): from HandsFreeOS only, each
  person's own (owners and admins don't ask someone else's computer). Only the computer that works takes one, the
  oldest first, one at a time, and never beside a step of the runner's (`inTurn` in the extension's
  `src/auto/turns.ts`; the runner waits, "Doing what you asked from HandsFreeOS first"). One of a kind about the same
  thing is open at a time (`askTarget`), and at most five look-ups wait. A day without a computer on lets an ask go
  (`expired`); Chrome closing mid-way ends it as lost; a warning that day, seen on any of their computers, refuses
  every ask but bringing in the file, and ends one before it starts or at its next page while it goes (one kept in any
  tab, or a beat's answer that says so). Stop for today (pressed in the extension's panel, the web or the phone) and
  another computer working stop the one under way, with why and how far it got. An ask is done only when its job did
  what was asked; stopped, warned or unable to, it's failed with the job's words. Rows of `asks` are private to their
  person on the database too, as `needs` are: a person reads and writes only their own, owners and admins included,
  who count the team's through `private.outreach_asks_waiting` (`test/addons/outreach-own-rows.test.ts`). A step it can't find is handed to the person (**Carry on**, **Skip**), with one push per ask for
  each way it needs them (a step, or a password to type), on their add-ons switch, opening Live; half an hour with no answer stops it. A code the
  network emailed them (decision 82) is a notification that stays up until it's typed, and waits 30 minutes, then
  asks them to Try again. Asks run outside working hours and after
  Stop for today, since the person is asking now. They're kept a week, pruned with the feed.
- **An ask's line tells nobody more than every 20 seconds** (`ASK_LINE_SECONDS`) and keeps no receipt
  (`receipt: false`), as the beat; a new state goes at once. Its end keeps its moment and command id, so a retried end
  gets the first answer, and one sent after a Stop leaves it stopped.
- **A new line alone is the line's own change, and draws no page again** (the speed audit, Nov 2026).
  `outreach.ask.progressed` goes out as `outreach_ask_line` (`ASK_LINE_CHANGE`) when only the line is new, and as
  `outreach_ask` when the ask's state moved. The line on screen (`AskLine` in `asks.tsx`) hears its own ask's and asks
  `outreach.asks` for itself; the pages and the side menu's count follow `outreach_ask` only. Before, every line drew
  seven pages again, for everyone in the business with one open. A screen that shows an ask's line any other way
  listens for `outreach_ask_line` too. Settings → Your computer's list of what was asked follows `outreach_ask` as
  the other pages do (`AskedCard`); before, it moved only when the page was opened again.
- **The Assistant does what a person does on the screens, and nothing the extension or the worker sends in**
  (each operation's `ai`; `NOT_THE_ASSISTANTS` in `packages/core/test/addons/outreach.test.ts` lists the rest).
  Only a person's own browser can see Facebook, LinkedIn or Instagram, so what the extension read, saw or did, and
  what it asks for its own run, is never the AI's to write; nor is noting which opener a copied draft used, or the
  worker's AI answers. A new operation is the Assistant's unless it's added to that list, and the test fails until
  one or the other. What reaches people, changes settings, adds a customer or can't be taken back asks first
  (`autonomy: 'confirm'`), stricter than the operation's risk: the test holds that list too.
- **The panel shows; HandsFreeOS decides** (decision 72: progress and activity only). Nothing is saved from the
  panel: the people reached are kept as profiles by noting, and Add to Contacts, Demo booked, Keep and Don't pitch are
  in the app (Keep on the web's Friends tab). The panel's only presses are signing in and the business picker, Start
  my day and Stop for today, **Allow on LinkedIn**, **Stop** on an ask under way, its links into HandsFreeOS (Needs
  you's among them), and **Copy page outline** and **Save page outline** (folded under **Something look wrong on this
  page? Tell us**). Nothing waiting is answered there: Send, Edit, Skip, Approve all, I did it, Let it go, Leave it
  and an ask's Carry on are pressed on the web or the phone.
- **Offline is worked out by whoever shows it:** no beat for 3 minutes (`OFFLINE_MINUTES`), on the server's clock
  (`live.now`), so the note shows with no event. A heartbeat tells nobody, so the Live tab asks again every minute
  while it's shown (`LIVE_REFETCH_SECONDS`) to keep the last-seen time moving.
- **The web's Today draws its whole page again only when something happens** (the owner's pick on 23 Nov 2026; it
  redrew every minute, 12 to 21 requests each time, whether or not anything had changed). On the minute's clock only
  the live view is asked for, by the cards that show it: each network's status card (`outreach.live`) and the team's
  (`outreach.live.team`), so last seen and the limit bars still move every minute (`useAskedAgain`). The list draws
  again when something it shows changed (`TODAY_CHANGES`: a step noted or someone saved, what needs the person, a day
  pressed, the settings), at most once a minute however much is heard, and once every ten minutes with nothing heard,
  for what only the clock changes (`LIST_REDRAW`, `useRedrawOnChange`). A press still redraws at once. A card that
  works out "offline" from a last-seen time asks for that time on the minute itself: it never waits for a redraw.
  With the live connection down the page hears a "something may have changed" every minute, so it redraws every
  minute as it did before.
- **A press that ends its row takes the row away at once** (speed audit, Nov 2026): Send, Skip, OK, Confirm, Delete,
  "I did it". `useAct` stays busy from the press until the page has drawn again, so nothing on the row can be pressed
  twice, and a press that says its row `leaves` has the row draw nothing for that while (`Gone`, and `GONE_ROW` on its
  list item). The redraw has the last word: a row the answer still lists shows again. A new press that ends a row
  passes `leaves`; one that changes the row in place doesn't.
- **Owners and admins see status, counts and how many wait; never lines, feeds or messages** (`outreach.live.team`).
  The feed's lines name the people reached, so they stay the person's own, and the database holds it too: beside the
  add-on's usual policies, restrictive ones let a person read and write only their own `computers`, `days`,
  `live_steps`, `needs`, `waiting_pushes`, `asks` and `setup`. Owners and admins (`outreach.manage`) may also read the
  team's `days`, which hold no words, and never change any. Everything else of a colleague's they see only through
  `security definer` functions in `private` that give status and counts, never a line, a need or a drafted message:
  `outreach_team_computers` (each computer's state and when it was seen, no line), `outreach_needs_waiting` and
  `outreach_asks_waiting` (how many wait for each person, and the newest), each refusing anyone but owners and admins,
  the person asking for themself, and the worker (`outreach_may_count`). The worker runs as `service_actor`, which
  the policies don't narrow (`test/addons/outreach-own-rows.test.ts`). `sends` keeps only the usual policy (`outreach.use` reads the business's
  rows), so there the operations alone keep a message to its person.
- **The feed keeps a week** (`addon_outreach.live_steps`, the worker's `outreach.live_prune`), each line once by the
  id the extension gave it, at the server's time. The same daily job lets go of needs done or let go more than a week
  ago (`NEED_QUIET_DAYS`) and open ones off the list a week more (`NEED_SHOWN_DAYS` and `NEED_GONE_DAYS`: noted again,
  one is new anyway), and deletes computers not seen for a month (`COMPUTER_KEEP_DAYS`) but each person's working one:
  their lines went with the week, an ask one took keeps no computer, and the extension, seen again, comes back as a
  new computer.
- **A message goes only through `sends`** (`outreach.send.*`). The extension drafts it and queues it; it waits
  (`waiting`) unless Sending is (b), the training wheels are off and it isn't a reply (`goesAsItIs`). A reply follows
  Replies instead, and never goes by itself to someone who needs the person (`replyNeedsYou`, from their last message
  in the person's own chat, which the server reads itself; the AI's "simple" only counts with (b)). With (b) or (c),
  one that waits is handed over with a push (`handedOver`, the worker's `handOver`). Only an OK'd one
  (`approved`) is sent, and only the extension says it went (`outreach.send.done`); the message itself is noted as any
  step is. One open send a person, profile and kind at a time: drafting again returns it, until a read of their chat
  shows it moved on, which deletes a draft never OK'd so the next look drafts again (decision 134). A send skipped or
  not sent takes them off the list for the rest of the day. A first message sent this way notes its opener, as copying does.
  **A comment goes through `sends` too** where the network's comments wait at first (decision 92; the kit's
  `commentsWait: 'hold'`, Instagram and Alignable), as kind `comment` with its post (`sends.post_id`;
  `MESSAGE_KINDS` still means messages, and `SEND_KINDS` adds the comment). It's queued only for a good post of the
  person's by that profile, not commented on and not skipped, and only for a 0.95.0 build, so an OK'd comment never
  reaches a runner that would send it as a message. It waits while the network's training wheels are on, while its
  comment hold is (`commentHoldOn`: the first 7 days of comments there, and until the person has OK'd 25), and
  always when it's an answer to a post asking for what the business offers (`needsYou`, decision 79); otherwise it
  goes on its own with any Sending but Off. An OK'd comment counts toward its hold, never toward training wheels.
  Skipped, or not posted, its post is set aside (`posts.skipped_at`) so it's never drafted again, and only that post
  leaves the list, never the person. A writer has one comment open at a time. While a comment waits,
  `outreach.waiting` says which networks' holds are on (`commentHolds`), and the web and the phone show the hold's
  note by each comment's own network (`commentHoldShown`), never by the training wheels it shows, which are
  Facebook's.
- **Waiting for you is worked out each time** (`outreach.waiting`), from `sends`, `needs`, the person's asks that
  need them at their computer (a step handed over or a password to type, `asksNeedingYou`) and their friend
  requests. The Live tab, the team view, the tab's label, the icon and the pushes all count it the same way
  (`waitingFor` in `ops/waiting.ts`). What waits for a person is theirs alone.
- **A person's waiting messages are on their phone alone** (decision 44, `private.addon_phone_own_table`): each row
  of `sends` waiting is copied to `addon_phone_rows` sealed to its `user_id` (never open, not even an owner's other
  phones of the business), with who it's to (`name`, `profile_url`, kept on `sends` by triggers from the profile), and
  leaves once it's OK'd, skipped or sent. Row security says the same. The phone reads them with `waitingOfCopy`, which
  answers what `outreach.waiting` does of them; a change to what's kept is a change to the manifest's `offline` and
  the migration together. A comment waiting is copied as a message is (decision 92, `phoneSendOf` takes
  `SEND_KINDS`): the copy keeps no post, so offline it shows its words alone, and the post above it once HandsFreeOS
  has said it. A message or comment the copy brings after `outreach.waiting` last answered has the screen ask again
  (`unheardOf`, the owner's report of 1 Nov 2026: an Instagram comment with no post, whose Open went to their page).
  A phone built before comments leaves their rows out of its copy, so nothing breaks.
- **On the phone, the newer press wins** (decision 44): an OK that waited is held to 30 minutes (`freshMinutes`), then
  asks; a skip that waited goes whenever, but is refused when the message was OK'd after it was pressed
  (`outreach_send_okd_since`); an OK that waited finds nothing to OK once the message was skipped meanwhile, and the
  phone's Approve all (`partial`) passes over those.
- **Approve all leaves what needs the person** (`oneByOne`): a reply handed over (`handedOver`), a message to
  someone who needs them and a forum answer on Alignable (`needsYou`, decision 92) each wait for an OK of their own, on
  Today and in Waiting for you, which says why beside the button. Approve all takes the other comments waiting, and
  says "messages and comments" only when it takes one (`approveAllTakesComments`).
  Today's button counts only what it OKs; the web's Waiting for you says the same number (`approveAllCount`). The
  server holds to it, whatever the client: `outreach.send.approve` with none named, or with
  `partial` (the phone's Approve all, any build), passes over them, and one named among others is refused
  (`outreach_send_one_by_one`); only one named alone, without `partial`, is OK'd.
- **A need is a step the extension couldn't do there and then** (`needs`, `openNeed`): a button or box it couldn't
  find, a different page, the network not taking it, or a message that didn't go (`outreach.send.done`, which hands it
  over itself). Never what changed on Facebook meanwhile ("Facebook says…"), no post to like, the AI, or a closed
  window. One open per step and person (or post, for a comment); noted again, it's seen again with the newest why. The
  step noted later, by anyone and however it was done, clears it (`clearNeeds`; a comment's by its post, or by the
  profile with no post kept or the same link), unless the extension couldn't do it again after that moment, and then
  **I did it** says so. Its link is kept only on the profile's own network (`needUrlOf`): the link given when it's
  there, else the comment's post, else their page there. One on another network is never kept, and one kept with none
  is read as their page (the owner, 26 Oct 2026, decision 42). Its `seen_at` is when it couldn't (kept offline); it begins to
  wait (`created_at`) when it reaches HandsFreeOS. **Let it go** keeps the same step quiet for a week (`NEED_QUIET_DAYS`); it's shown for a
  week from the last time it couldn't (`NEED_SHOWN_DAYS`), and back after that is new again. The runner still tries
  the step another day. A confirm need hides once the request is answered on Facebook, and a friend request need once
  a request is sent.
- **Friend requests to decide** are those from the last two weeks (`REQUEST_SHOWN_DAYS`) that didn't fit a playbook
  (owner answer 13a): those that don't fit well, and those that do but aren't Today's to confirm (no playbook in use,
  or Don't pitch or tagged Friend or family), with why. A good fit from someone pitched is never here, even past the
  most Today lists at once: Today confirms it on a later day (decision 30).
  **Leave it** sets one aside until they ask again (`set_aside_at`). They count on the icon and the lists, and are
  never pushed. Where the extension answers them (Facebook, LinkedIn, Alignable, `answersRequests`), decision 136
  decides who's here (`requestAnswerOf`): never one Today confirms or tidying deletes. Each says what the AI said and
  why (`requestWhy`), with **Confirm** and **Delete** (`outreach.request.answer`); one the AI hasn't read waits off
  the list a day (`REQUEST_READ_DAYS`), but only with a playbook in use. A press counts while that request waits
  (`friends.answer_at >= since`), and goes first whatever the person picked: Confirm on Today, Delete with the day's
  deletes, even someone kept. The AI's no never deletes someone `neverDeleted`, nor anyone with no playbook in use.
- **Pushes for what waits follow the person's choice** (`pushes`, the worker's `waiting.ts`): bundled, one job a
  person (`outreach.waiting_push`), 10 minutes after the first new one, at most every 2 hours and only in their
  working hours, and only when a message or step reached HandsFreeOS since the last (`waiting_pushes`, kept in the
  same transaction as the push); one for each pushes each message and step at once. A reply handed over pushes at
  once either way (the worker's `handOver`), and is never counted in, nor makes, a bundled push (`BUNDLE_KINDS`). A
  refusal for good (the add-on off, the person out of reach) drops the push; anything else is tried again, and the
  push keys (with the business in them) stop a second. The extension's pop-ups follow the same rule (`popUpsFor`) on
  the computer that works, telling of what was there, replies too, in one pop-up at most on its first look; its
  icon's number is everything waiting, asked again on the person's own changes, HandsFreeOS's own, and anyone's
  change to their settings or training wheels.
- **Training wheels halve the limits as a warning does** (`automationOf`'s `slower`), on Today, the activity panel and tidying,
  and they're counted only on OKs while they're on (`countWheels`).
- **Tidying on its own picks in core, and does with the ticks' jobs** (decision 98): `outreach.friends.tidy`'s `own`
  is who goes today, already inside the day's limits (`OWN_TIDY_LIMITS` within the kit's, less the day's done, halved
  by `slower`, none on a warned day), and unfriending only for those found not a fit and never chatted with. The
  extension's `ownTidy` only goes through it, so a limit or a filter changes in core. A network whose kit can't unfriend
  reads `unfriend` as `cancel` (`tidyModeOn`). Nothing is handed to the person on its own.
- **A network new to the person halves them the same way** (decision 96): `automationOf` gives `fresh` and folds it
  into `slower` beside the wheels, so a new caller of the limits gets it by using `slower`. A network's start is
  `network_starts`, the person's own, written only by `outreach.touch.save`; tests start everyone 90 days back
  (`season` in `outreach-fixture.ts`) unless the business is made with `{ newAccounts: true }`.
- **Friend requests stop at 200 waiting or near the cap** (decision 97, `requestsHeldOn`): Today leaves them and the
  likes before them off as after a warning, and says why with `requestsHeld`. So does a network's monthly limit, till
  the 1st (decision 147, `requestsPauseOf`): never a warning, so nothing else slows or stops.
- **A post is checked once, and kept for the person who saw it** (`posts`, by `user_id` and link). Seen again, it's
  only updated; the AI's answer is taken once (`outreach.post.check` changes only a `waiting` post), and an answer it
  can't use marks it `failed`. Today offers it for a week from when it was last seen (`POST_FRESH_DAYS`), never when
  its writer runs a group, is on Don't pitch or is in Contacts, and never twice: a comment noted on its link, or
  **Not for me**, ends it. The look-up's lines go to the AI for that draft only and are never kept.
- **A warning is a warning for a week** (`warningOf`, `dailyLimitsNow`): on its network, limits halve (never below 1)
  for 7 days from the latest one, friend requests leave the list for 2, and the same words twice in a day on the same
  network come back `repeated`. The
  extension keeps the day's warnings itself too, so it stops even when HandsFreeOS can't be reached.
- **A reply answers a step the extension noted** (`outreach.replies.note`, `keepReply`): a message, a friend or
  connection request, or a comment (`REPLY_STARTS`, decision 150), never a like. A chat whose last message is theirs
  counts once for each such step of the person's it answers (`replies`, by the moment of that step), so seeing the
  chat again is no news; a chat with nothing of the person's noted, or seen within 30 seconds of their step being
  noted (Messenger's list catching up), isn't one, and nor is a message of theirs a chat read shows from before it.
  A newer message of theirs counts again (decision 150): the extension marks a sighting `newer` when the chat's last
  line changed on the computer, and a chat read (`outreach.chats.collect`) says when they wrote; at most one a
  quarter hour is kept and pushed (`NEWER_QUIET_MS`), and inside it a draft for them still waiting goes, to be
  written again. The extension sends only who (the chat's number or their profile) and whether it's newer, never the
  line, only chats from the last two days, each at most every 3 minutes but for a newer one, and nothing while
  noting is off. Who a chat is with goes by their profile, or the chat's number as a step or a chat read kept it,
  else by its name when one person reached there has it. The push goes to that person alone, unless they had the
  tab in front of them; a reply a chat read found always pushes. A reply seen leaves Today when the extension notes a
  message to them, or when their chat, read after it was seen, ends with the person's own or reads as come to a close
  (decision 134).
- **Nobody who said no is pitched** (decision 134, `declinedLine`): a reply, a follow-up or a check-in to someone
  whose answer kept is no or not now, whose chat reads `not_interested`, or who's marked not a fit carries no link and
  no conversation questions, and the AI is told why. Only a chat read as `ready`, or their yes, brings the pitch back.
- **The morning push is one job per business** (`outreach.morning`), armed when the add-on comes on, when the hour
  changes, and whenever the extension sends a reply or something Today reads, so a business that had the add-on
  before it gets one too. It works out each person's list as they would see it (`outreach.today` on their behalf),
  pushes nobody with nothing on it, and one run more than three hours late waits for the next morning.
- **An opener is what a first message was drafted with, as copied.** Copying a draft notes it, and once a first
  message to them is noted (from 5 minutes before the copy) it stays the one it was. It's known by its kind and its
  words, so changing a style's words makes a new one; one taken out of a playbook keeps its numbers on the card. A
  reply counts when it came after the copy (seen by the extension, or in a chat read from the file or live).
- **A demo counts once per booking, and a mark once per person reached** (`demos`). The `ref` holds only the two
  ids, packed short (`demoRef`); a made-up one, or one from someone who no longer has `outreach.use` here, counts
  nothing. A mark taken back is kept and no longer counted (`undone_at`), like everything else here.
- **Each person's steps are their own** (`user_id`). Owners and admins can see everyone's; anyone else asking is
  refused (`outreach_activity_everyone`), and the page shows them their own.
- **A profile is known by its number or its username,** whichever its links show. Saved one way and seen the other,
  the two can't be matched automatically: Add to Contacts offers the customers with the same name first (`sameName`
  in `outreach.lookup`, with `hasProfile`), and **It’s them** ties them (`outreach.profile.contact` with that
  `personId`). Two profiles on one customer are fine.
- **A new customer from Facebook** is added through core's `person.create`, run inside the save, with source
  "Facebook" and texting consent unknown, so campaigns leave them alone. Duplicates by name aren't refused there: Add
  to Contacts offers same-named customers before it adds anyone.
- **Each teammate's chats are their own.** A chat is kept per person who saved it (`owner_user_id`), by the number in
  its link, so two teammates writing to the same customer keep two chats on that customer.
- **A chat saves to** the customer picked, or the one the chat is in Contacts with, or the one its profile is saved
  to, or the one it was saved with before; with none of those, Save to their card is refused (`outreach_chat_who`)
  until the person picks a same-named customer or says to add them. Only the person's own chats can go on a card, and
  one with no messages kept is refused (`outreach_chat_nothing_to_keep`). A chat from the file has no number until
  it's read in Messenger, so it's kept on the card as `file.<its id>` and takes its number when saved again. Group
  chats can't be saved yet.
- **A chat keeps its latest 100 messages** (`KEPT_MESSAGES`). A read joins what was saved where the two overlap most
  (`joinMessages`), so scrolling up and saving again adds the older ones. Each message keeps when it was first saved
  (one saved to the card from the Chats tab, when it was sent, so the activity counts a reply on its own day), and the
  extension writes "Today" and "Wed 11:02 AM" as the date before sending (`apps/extension/src/hfos/when.ts`).
- **Friends are each person's own; Don't pitch is the business's.** Where someone's own Facebook stands with a
  person (friends, request sent, asked to be friends, request deleted, not friends) is kept per user in `friends`,
  with when it started; so is Keep. The Don't pitch list is the business's and says who added each person and when.
  Only they, or someone with `outreach.manage`, take a person off (`mayTakeOff`, `outreach_dont_pitch_not_yours`).
  Customers tagged **Friend or family** in Contacts count as on it. Putting someone on it skips anyone's outreach to
  them waiting for an OK, or OK'd and not sent (`CLIENT_SKIPPED_KINDS`: first messages, Reconnect, pitches, videos,
  follow-ups and check-ins), never a reply or a partner's message (decision 91).
- **Don't pitch covers a person kept twice** (decision 51). Facebook shows one person by number in one place and by
  username in another, so the same person can be kept as two profiles. A profile kept under the same name on the same
  network as one on the list, or tagged Friend or family, is never pitched either (`neverTwins` and `pitchable` in
  `ops/common.ts`, the name compared with one space between words and no capitals). A stranger who shares the name is
  left alone too: the safe side. Every list that pitches goes through `pitchable`; the Don't pitch list itself shows
  only who was put on it.
- **Don't pitch and Never contact cover every profile on a customer** (Chris, 2026-10-15). A customer's Facebook and
  LinkedIn profiles are one person once both are on them in Contacts, so either on a list covers the other, on any
  network (`customerNever` and `offPeople` in `ops/common.ts`). Across networks only the customer counts, never the
  name. And someone pitched or booked through one of their profiles, by anyone here, isn't started again through
  another: `inPlay` leaves them out of every pick on Today but a reply they're owed (`reachedElsewhere`).
- **Never contact goes further than Don't pitch** (`contactable`): a profile on it, kept under its name on its
  network, or on its customer, is left out of everything `pitchable` leaves out, and also of what Don't pitch still allows: friend
  requests to decide, a reply's push, a reply or a partner's message drafted or waiting, and Contacts from a chat. A new place that reaches
  people, or tells the person about someone, filters with `contactable` when Don't pitch alone would let them
  through.
- **A statement is told these rules one of two ways** (`ops/common.ts`: `notNever`, `partnered`, `pitchable`,
  `contactable`, `isClient`, `notOthers` and `inPlay` each take which). One that goes through many profiles (Today's
  lists, the checks, the pipeline, Groups, Friends) takes them as lists of profiles read once for the request
  (`ruledOut`). Written into such a statement the rules are sub-selects Postgres can't count: it expected one profile
  where thousands passed and joined the rest row by row, which was half of everything the database did (the speed
  audit, Nov 2026). One about a single profile or a handful looks them up in place (`LOOKED_UP`), which costs less
  than reading every list; so does a command that has just kept or marked someone, so its answer is never a moment
  old. A read that a big operation and a small one share takes whatever the request has (`rulesAtHand`), and a
  command that only reads, like planning a day, holds one read for all of it (`rulesReadOnce`). Both ways say the same
  of everyone, and `test/addons/outreach-rules-read-once.test.ts` holds them to it: change a rule in both, and there.
  A statement that takes the lists is always tied to the business (`workspace_id`), since they hold only its own
  profiles.
- **A query reads the business's small facts once** (`ops/common.ts`). The add-on's settings (`outreachSettingsOf`,
  and the rules through it) and the playbooks in use (`playbooksInUse`) are read once for a query however many of its
  parts ask (`readOnce`), and the time zone once a transaction (`zoneOf`): one Today read the settings seven times,
  the zone six and the playbooks four (the speed audit, Nov 2026). So are the person's own choices and first steps
  (`automationOf`), a network's latest warning (`warningOf`), its pause on requests (`requestsPauseOf`) and their
  computer's build (`workingBuild`): a day's list asked for each two or three times. A command reads all of these
  each time it asks, since it may have just changed them. What comes back is shared, so nothing changes it in place;
  a new small fact that many parts want goes through `readOnce` too. `readOnce` keeps the answer, never the question:
  a query builder runs again each time it's awaited, so it is turned into a promise first.
  `test/addons/outreach-facts-read-once.test.ts` watches the statements a day's list sends and names any of these
  asked twice.
- **A day's list asks together for what needs nothing from each other** (`todayFor`, `ops/today.ts`). Its first reads
  and its last are each one `Promise.all`, so their statements leave for the database at once and nothing waits for
  the answer before it ("Round trips to the database" in `docs/operations.md`). Keep to `await Promise.all([...])`:
  a read started early and awaited later is left asking if something between fails, and a statement on a transaction
  that has ended is refused (`TRANSACTION_OVER`), which nothing would catch. The lists in between stay in order: each
  takes what the one before left of the day's limits.
- **Where everyone stands is worked out once for an answer** (`outreach.stages`, `ops/stages.ts`). One statement
  works out every person's stage, and the counts, the page asked for and the board's columns all read that. The
  web's board asks once, with `columns`, and each column is how that stage's own page starts (its first
  `STAGE_COLUMN_MOST`); it used to ask once for each column, and each ask worked everyone out three times (the speed
  audit, Nov 2026). Something new on the People page reads the same statement rather than working everyone out again.
- **Don't pitch refuses the step, not the person.** A step the extension notes to someone on the list is refused
  (`outreach_dont_pitch`) with what to change, so it's never counted as outreach. Saving their profile or a chat
  still works.
- **A client is core’s, worked out (a Client tag or Contacts’ own records); it ends outreach, not replies** (decision
  91). Core's `personIsClient` (`crm/clients.ts`) is the one rule: a customer tagged **Client** in any capitals, or
  with a won lead, a job underway or done, a visit they came to, a plan or a paid bill. Social Outreach reads it once
  a query (`clientPeople`, `clientNames` and `isClient` in `ops/common.ts`), never keeps it: every profile on that
  customer, on any network, and any kept under the same name on the same network. `inPlay` leaves clients out of
  every pick on Today; a reply they're owed stays, and so does a request to confirm (`openToMe`).
  The worker drafts no link or video for them and never turns their yes into a pitch, and `outreach.send.queue`
  refuses outreach to them (`outreach_client`). Marking one is a tag in Contacts, so it needs `records.write` beside
  `outreach.use` (`outreach_client_needs_contacts`) and goes through core's `record.set_tags`, never `record_tags`
  directly; Not a client after all takes only that tag off, and what was skipped stays skipped. Two switches, one
  place each: `CONTACTS_CLIENT_CAUSES` in `crm/record-words.ts` (the tag in Contacts) and `OUTREACH_CLIENT_CAUSES` in
  `ops/common.ts` (Contacts' own reasons in Social Outreach). A new place that reaches people with outreach filters
  with `inPlay`, or `isClient`.
- **The name opens the person menu; their page is its first item and the card’s Open button stays** (decision 91).
  The web and the phone draw it from `personMenuItems` (`person-menu.ts`), never a list of their own: their page,
  their chat when it's known, the Pipeline's moves on its board, Contacts, Client, Demo booked, Don't pitch and Never
  contact, as where they stand says (`outreach.profile.marks`, asked as the menu opens). The Open items work with no
  signal; the rest wait for it and for where they stand. A new action on a person goes in `personMenuItems`, its
  words in `OUTREACH_WORDS.person`.
- **Newer news wins.** A list saved or an answer noted never undoes what was seen later (`seen_at`), and a deleted
  request stays deleted when a later list just doesn't show them. Confirm makes them a friend; Delete keeps the
  request as deleted. Saving a list adds nobody to Contacts.
- **Facebook's download file stays in the browser.** The web, or the extension when asked (in its offscreen page,
  the `offscreen` permission), reads the zips there (`readDownload`, in `download-read.ts`, which has no zod so the
  extension stays small), a file at a time,
  so a download of many gigabytes is fine. It sends names and moments, and only the latest 20 messages of each
  one-to-one chat (`RECENT_MESSAGES`, each cut to `MESSAGE_MOST`; a photo or a link is said as "(a photo)"), never a
  group chat's words, in parts the API takes (`downloadParts`, `DOWNLOAD_PART_BYTES`), and the last part (`last`)
  finishes the bringing-in. Only the person who started one sends its other parts.
- **The AI reads a chat once per newer message** (`chat-read.ts`, the worker's `chats.ts`). A chat comes in
  `waiting` when they wrote something in its latest messages, `skipped` when only the person did, and `none` with no
  words. The same file again reads nothing twice; newer messages put it back to `waiting`. The file's last part queues
  one read per business (`outreach.read_chats`), 20 chats a batch, the latest first. Tags are only the playbooks' own,
  copied as the business writes them (`checkedChatRead`), and a tag missing from Contacts is made. At the day's AI
  limit the rest wait six hours; an answer it can't use marks that chat `failed`. A read of older messages than the
  chat has by then is dropped (`lastAt`).
- **Who goes in Contacts is the setting, read at the moment of the read** (`contactsFromChats`, `goesInContacts`).
  Someone already in Contacts (through their profile) is tagged whatever it says. Someone on Don't pitch is added
  only when the setting is everyone. A chat's summary and tags are the person's own; the customer it adds is the
  business's, like any other.
- **The file has no links, so it's kept by name** (`file_people`, `file_chats`, each person's own). With the last
  part, a name is matched to the one profile saved here by it (`nameKey`: lower case, spaces closed up), or among
  several, the one the person's own Facebook has a say on. A name twice in one of the file's lists is two people,
  and neither is matched. A newer file updates the same rows and matches again. A profile saved after the file came
  in is matched to the person's own file there and then, by the same rule, to names still matched to nobody, and
  what the file says about them goes in place (`matchFileLater` in `ops/file-match.ts`, from 28 Oct 2026). A
  teammate's file waits for their next file, as friends are each person's own.
- **What the file says goes in place as of when Facebook made it** (`madeAt`, the zip's own date, never before the
  latest moment in it). Where things stood then (friends, a request either way) beats what happened before (a friend
  removed, a request deleted). Newer news wins: something the extension saw after the file was made stays, and only
  moves its start earlier when it's the same; a deleted request stays deleted; Keep stays. Nobody is added to
  Contacts, and the same file again changes nothing.
- **A check is the person's own, and what their pages said goes once it's read** (`checks`, decision 46). One row a
  person and profile: the extension's look sets it waiting with the lines, and the AI's answer
  (`outreach.check.save`, only for the look it read: `lookedAt`) keeps its verdict, playbook, why, who they are and a
  first step, and empties the lines. A look that found someone else is `failed` at once, with no lines. Row security
  keeps each person to their own rows, owners and admins included (`checks_own`), since the AI read their chats; the
  worker reads them as `service_actor`. The day's count is the looks since the business's midnight. Today's
  **Reconnect** takes only `good` ones, never anyone not pitched, and never someone written to either way in the last
  month or on the list already, and only someone they've had a conversation with whom Social Outreach never wrote to
  (decision 155); it counts against the first messages, as Say hi does, which takes the fits never talked to. **A check can be of someone
  found by topic** (decision 92, `checks.via`): the server sets it at each look, `found` when the profile is a find of
  the person's who isn't someone they know (`knownToMe`), else `known`; a Research press is `known`. The readers about
  people known (Reconnect, the Friends tab's good fits, Check everyone again, `checksSummary`) go by `knownToMe` when
  they read, never by `via`, so a found person who accepts shows there at once. The day's found checks count by
  `via`, and the Pipeline counts a found check only when it's good. What a commenter said (`finds.said`) goes when
  their check is saved, or with the daily prune 14 days after it was kept (`said_at`, so being found again never keeps
  it longer); it isn't kept at all for someone whose check has answered already.
- **A stage is worked out, never kept** (`ops/stages.ts`, `staged`): from the steps noted, friends, the latest chat,
  replies seen, the checks, demos and the marks in `stages`, in this order: client, booked, not a fit, pitched, ready,
  talking, friends, warming up, found. A client (decision 91) is one in Contacts, or kept under a client's name on the
  same network (`isClient`): no next step and no moves, and left out of All in play and its count, as Not a fit is. `stages` keeps only what can't be worked out, one row a person and profile: a mark
  (`ready` or `lost`, by the person or the AI, with when and why) and when the pitch went. The person's mark wins over
  the AI's; the AI's not a fit goes with its next read that isn't a no; **Back in play** clears the mark and the pitch.
  Row security keeps each person to their own rows (`stages_own`). **Not a fit ends outreach** (`openToMe` in
  `ops/common.ts`, which `inPlay` builds on): Today's confirms, friend requests, likes, first messages, reconnects,
  pitches, follow-ups and comments leave them out; a reply they're owed stays. A client is out of all of them but the
  confirm too (`inPlay` is `openToMe` and not `isClient`). A pitch shows until it goes (`pitched_at`: a pitch the extension
  sent, `outreach.send.done`, or one copied on the web, which marks it), or the person writes to them after the chat's
  latest message or the mark.
- **A group's check is the business's; an ask to join is the person's own** (decision 48). The About lines, rules and
  the AI's answer sit on `groups`, the business's like the rest of what's kept about a group; the posts read for the
  check wait in `check_lines` and go when the AI answers (`outreach.group.check`, the system's only, and only for the
  look it read: `aboutAt`). A look with nothing on it is `failed` at once. The fit follows the AI over the name
  (`checkedGroupFit`): good is **Work these**, maybe at least **Maybe**, not **Skip**. `joins` keeps one row a person
  and group, restrictive to its person (`joins_own`); a failed one is asked again after a week, a new ask resetting
  when it went. The day's asks count since the business's midnight. Joining on its own is the person's
  `join_groups`, kept since 20261027001200 but unused until 20261027002200, which turned it on for everyone; the
  once-a-day job joins only while it's on and people left to reach are under a week of friend requests. From
  decision 148 that column is a pick of two (`onlyMyGroups`): off, the person works only the groups they're in, so no
  group they aren't in is checked either, and their day reaches only those groups' people. People left
  count the way Today picks friend requests (found in a group that fits, fit a playbook, never reached, never running
  a group, on Don't pitch or in Contacts), up to 5,000. Groups go by network (decision 92): on Alignable the same
  pipeline checks and joins its groups, and people left count only those found in its groups, by the AI's check of
  each (good, or not checked yet in a group to work), so a full queue of search finds never stops a join.
- **A strong post is pushed once, and only fresh** (decision 49). `posts.strong` is set by the AI's check alone
  (`outreach.post.check`), and only for a good post; a second answer changes nothing. The push's key is the post's
  (`post:<id>`), so a post seen again never buzzes twice, and it goes only to the person who found it, on their
  add-ons switch. Fresh is by what Facebook printed (`postHoursAgo`: a day or less), or, with nothing that says, found
  by the look; a post put aside isn't pushed. The look runs only in the working hours, with the setting on
  (`automation.watch_posts`), and only while the extension works on its own; the state keeps when it's next
  (`watchAt`), and a new day looks after the once-a-day jobs.
- **A helpful post is the person's own, and holds its group for a week once it's going up** (`helpful`, decision 50).
  One a day counts those being written, waiting, OK'd or up (`COUNTED` in `ops/helpful.ts`); one put aside or that
  couldn't go frees the day and its group. Asking again while one is open answers that one. The AI's answer is kept
  only while it's being written (`drafting`), and a link in it is no post. `how` keeps the posting choice when it
  was written: an ask of kind `post` takes only one OK'd, and the runner only a draft whose `how` is `own`, so
  nothing goes up twice. `engagements` keeps one row a person, post and kind, restrictive to its person
  (`engagements_own`, as `helpful_own`); Today's warm leads read them for a fortnight (`WARM_LEAD_DAYS`), each person
  once (their comment over their reaction), never anyone not pitched or running a group; a comment is answered once
  the person's own comment on that post is noted after it was read. The business's `postingAllowed` always keeps
  copying, and a choice it stops allowing steps back toward copying (`withinRules`).
- **Fit reads only what can be checked** (`fit.ts`): the words a playbook puts in quotes in its signs and who to skip,
  the places in its area, mutual friends, and the group someone was found in. A skip word makes them a skip whatever
  else fits, and with no playbook only mutual friends and groups count. The Friends tab sorts the requests saved with
  it. That word match is Facebook's: on Instagram, LinkedIn and Alignable someone found reaches Today only through a
  good AI check of their own page (decision 92), and Facebook's pick of a group's people runs only where the kit has
  no `foundChecksPerDay`.
- **Tag names compare in lower case.** An app session's search path leaves out `extensions`, so `citext`'s `=` is
  plain text there: the Friend or family check uses `lower(name::text)`.
- **Limits live once,** in `limits.ts`. The commands hold sends to them; the extension cuts what it read to fit, and
  keeps a chat's save under the API's 256 KB.
- **Nobody deletes a saved profile, chat or playbook.** The tables' rules give no one delete; a playbook is archived
  instead, and two in use never share a name (`outreach_playbook_name_taken`). Their rows go when the business deletes
  the add-on's data, like any add-on's: on Settings → Add-ons, or all at once with **Start fresh** (decision 56).
- **Start fresh is core's** (`addon.start_fresh`, docs/addon-architecture.md, "Starting fresh"): an owner types the
  name, and the add-on is uninstalled, its data deleted and installed again, the worker making each move. Social
  Outreach only offers it, on the Settings tab. The extension forgets what it kept on the computer for the business
  when `outreach.automation`'s `startedAt` (the add-on's `installed_at`) moves (`forgetOnFreshStart` in
  `src/hfos/follow.ts`): a new key the extension keeps about a business's outreach goes in `KEPT_FOR_BUSINESS`.
- **A playbook is checked by one schema,** `PlaybookDetails` (`playbooks.ts`): the builder checks each step with it
  as it's written, and the save holds to it. How long each part may be is `PLAYBOOK_LIMITS`, which the builder's boxes
  use too.
- **An answer only leads down.** It goes to a question further down or ends the questions, never back up, so a
  conversation can't go round in circles. It adds only one of the playbook's own tags (whatever the capitals), and the
  builder takes a tag off the answers when it comes off the playbook.
- **Questions are named q1, q2… in the order they're asked.** Answers point at those names, and a save renames them
  in order (`renumberQuestions`), with every answer still leading where it did.
- **Data version 2:** a playbook's questions became questions with answers, and it got a pace. Reading one saved
  before then gives it in today's shape (`upgradePlaybookDetails`, in `outreach.playbook.list`), because a business
  with the add-on on never runs a data step; the worker's step 2 tidies what a reinstall brings back.
- **Get ready holds what reaches people, never what reads** (decision 63): a new path that reaches someone (a message,
  a request, a comment, a post) checks `readinessFor` first, as `outreach.today`, `outreach.day.start` and
  `outreach.helpful.next` do; a reply to someone who wrote first is never held. The tests' fixture gets a business
  ready before those three (`getReady` in `outreach-fixture.ts`); one made with `{ ready: false }` isn't.
- **A note of what the extension saw keeps the page's shape, never its words** (decisions 74 and 75): a problem
  report holds counts, yes or no, the network's own section names, the masked address and the outline, in which
  everything a person wrote is "[2 words]" and people's and groups' links are {1}, {2}…; never anything read off the
  page as text. In the business it's the person's own, never their business's; HandsFreeOS's staff read it on the
  support desk, and it goes after 30 days. A note that can't be made or sent never stops a job.
- **The profile's check keeps the AI's answer, never the page** (decision 64): what the extension read goes to the
  worker's `outreach.profile.check` and no further. The check is saved by `outreach.profile.check_save`, which only
  the system runs, after `checkedProfileCheck`: an item with nothing read is never right, and a bio over 101
  characters, or one already given, is dropped.
- **Data version 3:** a playbook got a niche, its problem, its proof and something useful to send, empty on one saved
  before (the same `upgradePlaybookDetails`, and the worker's step 3). The five are optional in `PlaybookDetails`, and
  a save that leaves one out keeps what's saved (`keptV3` in `ops/playbooks.ts`), so a phone built before them never
  wipes them; null or an empty list clears one.
- **A conversation is each person's own** (decisions 65 to 68): one `follow_ups` row per person and profile, changed
  only by `noteSent` (a step, a follow-up, a check-in or a reply going, from the extension's sends or a copied draft)
  and `noteAnswer` (the AI's read of their answer), and stopped by Stop checking in. A step starts it over at that
  step, keeping the offer's version from the first. A step sent, or answering them, goes on with one the person
  stopped; one a no stopped goes on only once they're back in play (`outreach.stage.mark` open).
- **Anyone pitched keeps their version.** A draft for someone already pitched uses the main offer version they were
  first sent (`offerVersionFor`), never the live one, so nobody hears a new price or guarantee mid-conversation.
- **What a person says of their messages is theirs, and their drafts follow it** (decision 87). Their own words are
  marked in `setup.message_samples` (`mine`) and their notes kept in `setup.message_notes`, on their own setup row,
  which nobody else reads. Every prompt that writes one of Your messages' parts for them follows both: the samples
  (`messageSamplesPrompt`), one written again (`messageRewritePrompt`) and Today's drafts (`ownWordsFor` into
  `todayDraftPrompt`). A new kind of draft that is one of those parts goes in `SAMPLE_PART_OF_KIND`. Writing the
  samples again never drops their own words (`withMineKept`, in `outreach.messages.samples_save`), and the offer's
  words always win over them.
- **The offer's counts are the add-on's.** Core never reads `addon_outreach`; the main offer's page shows Social
  Outreach's counts through its `main_offer.panels` slot (`offer-panel.tsx`), from `outreach.offer.versions`.
- **Data version 4:** the pace became how many follow-ups (5 to 7) and the quiet days before each, and a playbook got
  a video link (optional, kept on a save that leaves it out, `PLAYBOOK_KEPT_KEYS`). A pace saved before keeps its
  spacing when the business changed it (`paceOf`); an old phone's `followUpAfterDays` is taken and ignored.
- **Data version 5:** a playbook got its video's script (`videoScript`, every part once, in order), kept on a save that
  leaves it out like the parts before it. The AI's script is only ever offered: the builder puts it on the playbook,
  and the playbook's save checks it.
- **Data version 8:** a customers' playbook got each network's own words (decision 92): `hashtags` (Instagram's,
  without `#`), `postSearches` (LinkedIn's), `businessKinds` (Alignable's), `worksOnline` (null reads as local) and
  `wordsWritten`, the networks the AI wrote for. They're blank on one saved before (`upgradePlaybookDetails`, the
  worker's step 8), and kept on a save that leaves them out (`PLAYBOOK_V8_KEYS`). A save cleans each hashtag as people
  tag it (`hashtagOf`: "#Austin Plumbing!" is `austinplumbing`) and refuses one that makes none
  (`outreach_playbook_hashtag`). `wordsWritten` is the server's alone: a save always keeps what's stored, and only
  `outreach.playbook.words` (the system's) adds to it, filling a list only while it's empty and unwritten, and setting
  `worksOnline` only while it's null. So the AI never writes over the person's words, and a list they emptied stays
  empty. The web's builder sends a list only when the person changed it, so a builder left open never puts back what
  the AI wrote meanwhile. A partner playbook has none of them.
- **The team's numbers come through one function** (decision 70): `private.outreach_numbers` counts first messages,
  yeses and calls booked for one person or, for owners, admins and the worker, everyone, and gives back counts only.
  `stages` and `follow_ups` are each person's own, so a query joining them for anyone else sees only the asker's rows;
  count through the function instead, as `outreach.tracking` and `outreach.offer.versions` do. Someone counts as
  messaged once, from their first chat started or first pitch, whichever came first.
- **The rule picks what to fix; the AI only words it** (decision 70). `fixFirst` decides from the week's numbers, in the
  video's order, and the AI is told which one and writes about that alone. Without the AI, `rulesReview` says it. One
  review a person a week (`reviews`, unique by week): the Monday job skips anyone whose week is kept, so a run tried
  again for one the AI was busy on does only that one, and nobody hears it twice.
- **The day's report goes only on a day with something to tell**, at the end of the person's working hours on the
  business's clock, while `dayReport` is on; a save from a screen that sends none keeps the one kept.
- **Timeline lines** come from `addonTimelineLine`: "added them from Facebook", "linked their Facebook profile",
  "saved 3 Facebook messages".
- **The AI helper presses only the step's own button** (decision 142), on a page the runner checked is the person's,
  and clears the way with nothing that takes a step or changes something. Core's checks (`checkedHelperAnswer`,
  `mayClear`, `mayPress`) and the tab's (`HelperHands`) both hold it; widen `HELPER_BUTTONS` only with the owner's
  OK, and never for a message, a comment, a removal or a like. Its view never holds what a person wrote or the
  name of the person the step is for.
- **Someone in a person's hands gets no message from the AI** (decision 182): a profile with an `addon_outreach.hands`
  row not given back, or whose customer is in core's `app.people_in_hands`. Anything new that drafts, queues or OKs a
  message checks `heldAmong` or `notHeldNow` (`ops/in-hands.ts`); likes and comments don't. What counts as typed by
  hand is `byHandAt` and `theAisLately`: widen what counts as the AI's freely, but never count an AI draft the person
  OK'd, edited or copied as theirs.
- **The day's rules live once, in core** (decision 195): `plan-rules.ts` (what's next, the gaps, the turns, the day)
  and `runners.ts` (each network's kinds, once-a-day jobs, names and pace). The extension's runners import them, and
  the plan on Today works the day out with them (`nextMove` in `plan.ts`). A change to a runner's order in its `go()`
  goes into `nextMove` too, or the plan shows a day the extension won't do. The plan only ever shows: nothing in it
  tells the extension what to do until step 2 of decision 195. What a person changed on the plan (step 3,
  `plan-changes.ts`) only leaves a row out or picks what's next: keep every hold of the day ahead of it in `nextMove`,
  and keep `outreach.today` leaving the same people out for the extension (`listWithoutOut`), or a runner that plans
  its own go does what was skipped.
- **No real people in the repo.** Tests and fixtures use made-up names; the extension's readers are tuned from
  outlines, never saved pages (apps/extension/README.md).

## Not yet

The extension's steps on Facebook's download pages follow the owner's own screens of October 2026, mapped button by
button, except the Download button beside a finished file, which no file was ready to show yet. Where it hands a
step to the person, the page outline of that screen (folded away in the panel's footer), which keeps those steps'
words, tunes it.

Finding posts and the look-up read group feeds and profiles the way the readers do now, not yet tried on the owner's
account. A profile's business page is only one its lines link to by name ("Owner at …"); a business named without a
link isn't followed.

Cancelling and unfriending follow Facebook's usual buttons (Friends, Unfriend, Confirm; Cancel request), not yet
tried on the owner's account; a step it can't find is handed to the person, or passed over on its own. Unfriending on
its own within a daily limit (decision 10's other choice) came with tidying on its own (decisions 29 and 98).
Alignable's withdraw goes by Alignable's words for a request that waits, which no Check has shown yet.

The runner's presses (Add friend, Respond and Confirm, Like on the latest post, the comment box and its button) follow
Facebook's usual 2026 pages, not yet tried on the owner's account; one it can't find is passed over for the day, and
its line on the Live tab and in the panel says so. Chrome must be open for it to work; a window it opens unfocused may still show in front
on some computers. Coming in front only while the person is away (decision 120) goes by Chrome's idle state, not yet
tried on the owner's computer; Safari may not have it, and there every read comes in front as before.

Spotting replies reads chats the way the chat readers do now, not yet tried on the owner's account; a chat's line in
Messenger's list counts when it doesn't start "You", so a group chat's line counts too, though only a chat with
someone the person messaged can be a reply. The demo link counts bookings on the business's own booking pages and on its forms that book a time; a link
to anywhere else carries the `ref` along, and only **Demo booked** counts those.

Asking from the phone covers the Groups and Chats screens' buttons; the Friends tab's asks and the look-up before
drafting stay on the web with those tabs and drafting. A pasted group link is asked on the web. The asks themselves (the file's steps, the friends list,
groups and their members, Read my chats, tidying and the look-up) do what the panel's buttons did, not yet tried on
the owner's account from the app.

`outreach.profile.save` and `outreach.chat.save`, kept for extension builds from before the bare-bones one (0.19.0,
settings part 4), which saved from the panel, are retired: the API refuses every build older than 0.94.1 (decision
94). Add to Contacts is `outreach.profile.contact` and Save to their card `outreach.chat.keep`. `outreach.lookup`
still answers for profiles and chats, though the apps ask it only for names. The old table `reports` (decision 74),
which nothing read or wrote, was dropped in 20261027014800.

From the main offer's plan (decisions 62 to 70), still to come: each person's own short video, after one a playbook;
the profile's read, and putting in its bio, name, username and links (decisions 64 and 89), follow page outlines, not
yet tried on the owner's account; the phone OKs messages and changes the video's link, but the samples and the script
are written on the web; and yeses were first kept with step 6 (`stages.positive_at`), so weeks before it count none,
and people pitched before it have no offer version.

On Facebook, a link already on the profile is taken off or changed only when the person switches it on (decision
99). Every part decision 99 puts in (the work, a pinned or featured post, LinkedIn's Featured, Contact info and
address, Alignable's Elevator Pitch, ideal customer and partner, and services) follows the networks' usual words, not
yet tried on the owner's account. The read on its own waits for the person's OK, and the AI's suggestions stay on Today
till they act on them or read their profile again; there's no way to dismiss them yet.

Finding people by topic (decision 92) reads Instagram's Likes box, LinkedIn's newer reactions box, every Alignable
group page, the person's own Alignable groups and Alignable's search for groups from guessed markup, not yet tried on
the owner's account; a reader that finds nothing says so with its outline, and the day goes on. Left for later:
Alignable's groups on the Groups tab. LinkedIn's comments waiting at first came with decision 102; liking a
commenter's comment, the AI's check of Facebook's group members, 3 screens of a Likes or reactions box, likers on
Alignable, the business's found checks a day, results by hashtag, phrase and kind of business, and tidying away finds
never checked after two weeks came with decision 116, the comment Like and Alignable's likers from guessed markup too.

Local networking (decisions 177 to 180 are the first three of four parts, from the owner's picks of 18 Nov 2026) is
all built: part 4 is the referrals (decision 185), the About you interview (186), networking calls' prep notes,
thank-yous and weekly count (187), and local events on Facebook and Today (188). The event search and an event's page
are read by guesses till the owner's next Check Facebook outlines them. Referrals are done for the person only on
Facebook: on the other networks, and for someone the person talks with on another network than the post's, they wait
on Today. Today's ordering is the only place near people go first; the Pipeline and the lists don't sort by distance
yet.

Drive times (decision 179) count on the booking page, a reschedule from the customer's link, and the AI teammate's
times (the owner, 23 Nov 2026: "Yes, teach the AI drive time"). On a calendar that leaves time to drive, the teammate
asks where the visit is and gives the address to find_times, which times the drives by road the same way the page
does; the visit keeps that address. The drives go with the time it offers and the booking it holds, so a booking a
person approves later is checked against the drives found when the time was offered: a visit booked nearby in between
keeps only its usual buffers. A move is timed afresh from the visit's own address. A phone call doesn't list a
drive calendar's times up front; it asks for the address and looks. A booking the team makes in New appointment, the
Assistant's, or a time Social Outreach offers in a chat isn't checked for the drive. Where your day starts is on the
web's Settings → My calendar, not yet on the phone. Google's drives are without traffic.

Next: the AI suggesting a conversation from the rest of the playbook, with AI drafting. Then leads. Then the rest of decisions 26 to 35 (the onboarding,
decision 36, joining groups, decision 48, and tidying on its own, decision 98, are built), in the order above: team sharing, the after-demo workflow, birthday notes and
templates, then LinkedIn and Instagram. LinkedIn and the networks after it are planned in
HANDSFREEOS_SOCIAL_NETWORKS_IMPLEMENTATION_PLAN.md: one add-on, a kit per network, and each network on its own, so a
warning or a pause on one never affects the others (Chris, 15 Oct 2026).
