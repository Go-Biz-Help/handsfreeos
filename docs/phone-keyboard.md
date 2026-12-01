# The HandsFreeOS keyboard on the phone

The owner's ask of 27 November 2026: "add a custom keyboard to the phone apps that will allow users to easily access
snippets and calendar links and form links etc."

The owner's picks, the same day:

- **What it holds:** the business's templates, booking links and form links, plus its Google review link and website.
- **A first name in a template:** "Ask me for the name". A small box asks for it; Skip types the template's own
  default, or "there".
- **Release:** together with the home-screen widgets, in the 1.0.1 store release. Both add native targets and share
  one App Group, so they go to App Review once.
- **The layout (28 November):** like a GIF keyboard, it opens on the templates and links, with buttons along the bottom
  for each kind and a button at the top right to the letters. The owner approved the pictures in
  `/mnt/project-files/phone-keyboard/design/` (drawn by `mock.mjs` there).

The owner's second round, 1 December 2026: "i want all 10 loved features and the rest we mentioned", after the
research in the Claude Doc "Phone keyboard: research and next plan". It's built in seven parts (under "Not yet"). The
picks that day:

- **Where it opens:** "Templates and links first" for someone new, with a switch to open on the letters instead.
- **Its business:** "Stay put until I switch it". The keyboard keeps its own business, wherever the app goes.
- **Going online (parts 2 and 3):** "Yes, only for search and Ask". It sends only what's typed in its own search or
  Ask box, with its own sign-in in the phone's keychain.
- **A search result (part 2):** "Let me pick a detail": a phone, an email, an address, a link.
- **Ask HandsFreeOS (part 3):** "Also do things, on Confirm cards".

## What a person does

**Turning it on** is More → Settings → **Phone keyboard**. The screen says whether it's on, gives the steps and has
the button for them:

- **iPhone:** Open Settings → Keyboards → turn on HandsFreeOS → turn on **Allow Full Access**. Then open the keyboard
  once in any app (hold or tap the globe). The status says "On, with Full Access" once the keyboard has opened that
  way, because iOS doesn't let an app ask whether one of its keyboards is on.
- **Android:** **Turn it on** opens the phone's list of keyboards; then **Switch keyboard** shows the phone's picker.

**Your way,** on the same screen, is how the keyboard opens and feels on this phone:

- **Opens on:** **Templates and links** (how it starts) or **Letters**. Either way the other is one tap away, at the
  top right of the keyboard.
- **Key sounds:** a click on each key. Off until someone turns it on, and quiet while the phone is on silent.
- **Key buzz:** a small buzz on each key. On until someone turns it off.
- On an iPhone, sounds and buzz need Allow Full Access, as iOS requires.
- The keyboard reads these the next time it opens. They're the phone's, so signing out leaves them.

**Search everything,** on the same screen, is one switch: **Search everything from the keyboard**. It's off until
the person turns it on, on each phone.

- **On:** the keyboard's search box finds customers, companies, leads, invoices, estimates, appointments, tasks,
  notes, files and the rest, as the app's own search does, and only what that person may see.
- **Turning it on** gives the keyboard a sign-in of its own, kept in the phone's keychain. The line under the switch
  says "On. The keyboard searches as you, and sees only what you can see."
- **Turning it off, or signing out,** takes that sign-in away and ends it.
- **If the keyboard loses its sign-in** (the person signed out everywhere, say), the screen says so with **Connect
  again**. The app also reconnects it by itself the next time it's opened.
- On an iPhone it needs Allow Full Access, as everything but the letters does.
- It sends only what's typed in the keyboard's own search box. Never what's typed in another app.

**Using it,** in any app:

- **It opens on the templates and links**, on the button used last (Templates the first time, or the first one with
  something in it), unless **Opens on** says Letters.
- **The blue bar on top** has a search box and, at the top right, a keyboard button to the letters. On the letters
  that button is the HandsFreeOS mark, back to the templates and links. Someone in more than one business has the
  business's initials at the left; tapping them lists every business they're in, opened on this phone or not.
- **The business stays put.** The keyboard starts on the business the app had open, then keeps it until another is
  picked from that list, whatever the app opens next.
- **Paste** is the clipboard button on the bar, there while words are copied. It types what was copied last, where
  the cursor is. An iPhone may ask first ("Allow Paste").
- **Sliding along the space bar moves the cursor,** a character every few millimetres, left or right. A slide types no
  space.
- **Along the bottom:** **Templates**, **Calendars**, **Forms**, **Links** and delete (held down, it repeats). An
  iPhone without Face ID gets the globe there too; Android always does.
- **Templates** shows the business's text and email templates as cards, two to a row (three in landscape), most used
  first as in the inbox, with a two-line preview. Chips above them pick a folder (All, then the folders A to Z). A
  person icon on a card means it asks "Their first name" first, in the bar, typed with the letters; **Add** types the
  template with the name, **Skip** with the default. An envelope means an email template.
- **Calendars** shows the booking pages, **Forms** the live forms, surveys and quizzes, and **Links** the review link
  and the website. A link typed after a word gets a space before it.
- **Tapping a card types it and stays put**, as a GIF keyboard does, so a link can follow a template.
- **Search** types into the bar with the letters below it, and shows the templates and links with every word typed
  (name matches first, case and accents aside) in a row above the keys. Tapping one types it and goes back; **Done**
  or **Cancel** goes back without.
- **With Search everything on,** the box says "Search everything". The templates and links from the phone show at
  once; a moment after the typing pauses, what HandsFreeOS found follows them in the same row: up to a dozen, a few
  of each kind, each with what it is ("Contact · (214) 555-0142").
- **Tapping one of those shows its details,** two to a row, and tapping a detail types it. A contact or company:
  name, phone, email, whole address, website, company. An invoice or estimate: the customer's own link (the one
  their text or email had; only for someone who may bill, and not for a draft or a voided one), its number, amount
  and customer. An appointment: its address, when it is, its name and who it's with. Anything else: its name. Every
  row ends with a **HandsFreeOS link**, which opens it in the web app for someone on the team.
- **The details stay up** after a tap, so a phone number can follow a name. **Back** returns to the results, and the
  keyboard button goes to the letters. Nothing found is kept once the keyboard closes.
- No signal says "Couldn’t search just now…", and the templates and links from the phone still show.
- The letters work like the phone's own: shift once, double tap for caps lock, a capital after a full stop, two spaces
  for a full stop, delete held down repeats, and the return key says what the field wants (send, search, go).
- Without Full Access on an iPhone, or before anyone has signed in to the app, it opens on the letters, which work;
  the button at the top right shows what to do instead.

**What's on it** is on the same settings screen: "12 templates and 5 links from Lone Star HVAC", when it was last
updated, and **Update now**.

## How it works

- **Core builds everything** (`packages/core/src/keyboard`). `buildKeyboardBusiness` takes the business's templates
  and details and returns what the keyboard shows. Each template is already split into parts: words, with the
  business's own details filled in by core's `render` (its name, phone, email, website, main booking link, review
  link), and first-name parts to ask for. The native keyboards only join parts; they never parse a placeholder.
- **Anything else a template needs** (a lead's title, an appointment's time) stays as typed, and the keyboard shows
  "Fill in {{lead.title}} before you send it." for a few seconds after it goes in.
- **The keyboard's words come from core too** (`KEYBOARD_PANEL_WORDS`, inside the data). The native code has its own
  words only for when it can't read the data: no Full Access, nobody signed in, or data newer than the keyboard.
- **The app keeps the copy fresh** (`apps/mobile/src/keyboard/keep-fresh.tsx`, mounted in the business's layout):
  - links and business details as the phone's synced copy changes;
  - templates from `template.list` when the business opens, when the app comes back after 5 minutes, and on Update
    now.
  - With no signal, the templates the keyboard already has stay.
  - Someone without `inbox.use` gets links only, and the screen says why.
  - Not while viewing as a teammate: the keyboard is the signed-in person's own.
- **Links use the business's own web address** when it's verified with its certificate ready, else
  `app.handsfreeos.com`, as forms' share links do. Booking pages are the calendars customers can book (active, public,
  on an enabled booking site), oldest first, like `{{links.booking}}`. Live polls are left out: they're asked in a
  video call, never sent.
- **Where the copy lives** (`apps/mobile/modules/hfos-shared`, one JSON string per key):
  - iPhone: `<App Group>/hfos-shared/<key>.json` in `group.com.gobizhelp.handsfreeos`, with the folder kept out of
    backups. Only the keyboard and the home-screen widgets (docs/phone-widgets.md) read it.
  - Android: the app's own `hfos_shared` preferences, which the keyboard reads directly because it runs inside the app
    there.
- **Several businesses:** the copy holds every business the person is in, up to 10, the open one first. The phone
  syncs only the open business's rows, so the app asks HandsFreeOS for each other one (`keyboard.business`, which
  returns what the phone would have gathered) when a business opens, on Update now, and again after 15 minutes. No
  signal keeps the copies it had. A business they're no longer in is dropped at the next save. The keyboard keeps
  its own business (`keyboard-pick`
  below): the app's open one the first time, then that one until the person picks another on the keyboard. If it's
  no longer in the copy, the keyboard moves to the app's open one and stays there. A pick saved by 1.0.1
  (`"<business>|<the app's business then>"`) is still read by its old rule once, then saved the new way.
- **The person's choices** (`keyboard-prefs`) are core's `KeyboardPrefs`: `opensOn` (`content` or `letters`), `sounds`
  and `buzz`. `KEYBOARD_PREFS_DEFAULT` is what both keyboards assume before anything is saved, so the Swift and Kotlin
  defaults must match it. The app writes them from the settings screen; the keyboards only read them.
- **The cursor:** the iPhone keyboard moves it with `adjustTextPosition`, counting a whole character (an emoji is
  several UTF-16 units) from the text iOS shows it near the cursor. The Android one sends the left or right arrow key,
  which fields already handle a character at a time, and not at an end of the text, where an arrow would leave the
  field.
- **Paste:** both keyboards ask the phone only whether words are copied (to show the button), and read them when it's
  tapped. Nothing copied is kept. On an iPhone that needs Full Access.
- **Sounds and buzz:** the phone's own key clicks (iOS system sounds 1104, 1155 and 1156; Android's `FX_KEYPRESS_*`)
  and its own light buzz. Both follow the ringer: silent is silent.
- **Signing out forgets it** (`watchKeyboardOwner`, started in `src/lib/app-start.ts`), so whoever signs in next starts with
  nothing: the copy goes, and so does the keyboard's own sign-in (below), which is ended.

### Going online

Off by default, and only for the keyboard's own search box (the owner, 1 December 2026: "Yes, only for search and
Ask"). Part 3 adds Ask on the same footing.

- **The keyboard has a sign-in of its own,** apart from the app's, so neither renews the other's away.
  - The switch calls the worker, signed in: `POST /v1/keyboard/sign-in` (`apps/worker/src/http/keyboard-sign-in.ts`).
    It answers with a one-time token for that same person, never emailed, as the browser extension's sign-in does.
  - The app redeems it with a throwaway Supabase client, checks the session is the signed-in person's, and saves it
    (`apps/mobile/src/keyboard/online.ts`).
  - Six a person in ten minutes; past that the worker says to wait.
- **Where it's kept.** The session (core's `KeyboardSession`) is a sign-in, so it never goes in the copy:
  - iPhone: one keychain item in the App Group's keychain group (`HfosSharedKeychain`), this phone only, readable
    after the first unlock.
  - Android: sealed with an AES key that never leaves the phone's key store (`SecretStore.kt`), then kept in the
    app's preferences.
  - Beside the copy goes `keyboard-online` (core's `KeyboardOnline`): the servers' addresses, Supabase's public key
    and the app's own headers. Nothing secret. That file being there is what "on" means.
- **The keyboard renews its own token** at Supabase Auth, and writes the new one back.
  - It trusts only this phone's clock for how old the token is: when it was got, and how long it lasts. A phone
    whose clock is wrong still renews once an hour, never on every search (see `sign-in-renewal-loop` in the
    project's history).
  - A 401 from HandsFreeOS renews once and asks again. Never twice within five seconds.
  - When Supabase says the sign-in is over, the keyboard deletes it and says "Open HandsFreeOS once so the keyboard
    can search again." The app sees the switch on with no sign-in (`keyboardOnlineState()` is `lost`) and connects
    again when it's next opened, at most once in ten minutes.
- **Someone else signs in** on the phone: the app takes the keyboard's sign-in away before anything else
  (`keepKeyboardConnected`), and the switch is off for them.
- **Search** is `keyboard.search` (`packages/core/src/queries/keyboard.ts`): `search.everything` itself, as the
  person, under the same row security, slots and gates, three of each kind. `keyboardSearchRows`
  (`keyboard/search.ts`) turns the answer into rows with details ready to type, so the keyboards only draw. The API
  counts it apart from the app's search: 60 a minute a person.
- **The keyboard asks 350 ms after the typing pauses,** for two letters or more, and drops an answer the typing has
  moved past. Requests carry the same `x-hfos-client` and `x-hfos-app-version` headers the app sends.
- **A customer's own link** is minted by the worker with a key the API never holds. So the row says which link, and
  the keyboard asks the worker on the tap (`POST /v1/money/link`, the route Copy link uses, which asks for
  `money.bill`). Core leaves the link off a draft or voided document, and off for someone who may not bill.
- **A HandsFreeOS link** is the row's web path with the web app's address in front (`KeyboardOnline.web`).
- **Nothing is kept.** No cache, no cookies, no history of searches. Results live in memory until the keyboard closes.

### The pieces

| Piece                                  | Where                                                                                                                        |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| The data and its words                 | `packages/core/src/keyboard/data.ts`, `words.ts`; tests in `packages/core/test/keyboard.test.ts`                             |
| Going online: search, other businesses | `packages/core/src/keyboard/search.ts`, `online.ts`; `queries/keyboard.ts`; tests in `test/keyboard-online.test.ts`          |
| The keyboard's sign-in                 | `apps/worker/src/http/keyboard-sign-in.ts`; `apps/mobile/src/keyboard/online.ts`, `secret.ts`; `SecretStore.kt`              |
| The keyboards' calls                   | `targets/keyboard/KeyboardOnline.swift`; `modules/hfos-keyboard/.../KeyboardOnline.kt`                                       |
| Saving it for the keyboard             | `apps/mobile/modules/hfos-shared` (Swift and Kotlin)                                                                         |
| Keeping it fresh, the screen's state   | `apps/mobile/src/keyboard/` (`keep-fresh.tsx`, `store.ts`, `device.ts`); tests in `src/keyboard/__tests__`                   |
| The Phone keyboard screen              | `apps/mobile/src/app/app/w/[workspaceId]/(tabs)/(more)/settings/keyboard.tsx`                                                |
| The iPhone keyboard                    | `apps/mobile/targets/keyboard` (SwiftUI), built by `@bacons/apple-targets` at prebuild; `hfos-mark.png` is the mark          |
| The Android keyboard                   | `apps/mobile/modules/hfos-keyboard` (an `InputMethodService`, plain Android views, no Compose); icons in `res/drawable`      |
| Settings search, the Assistant         | `phone.keyboard` in `settings/catalog.ts`; `SETTINGS_NEVER` in `assistant/coverage.ts`; the keyboard line in `places-map.ts` |

### The keys it uses

| Key                           | Holds                                                                        | Written by                              |
| ----------------------------- | ---------------------------------------------------------------------------- | --------------------------------------- |
| `keyboard`                    | `KeyboardData`, version 1                                                    | the app                                 |
| `keyboard-seen`               | `{ at, fullAccess }`, each time the iPhone keyboard opens with Full Access   | the iPhone keyboard                     |
| `keyboard-prefs`              | `KeyboardPrefs`: `{ opensOn, sounds, buzz }`; kept when someone signs out    | the app                                 |
| `keyboard-online`             | `KeyboardOnline`, version 1: where to ask. There only while the switch is on | the app                                 |
| `keyboard-session` (keychain) | `KeyboardSession`, version 1: the keyboard's own sign-in. Never in the copy  | the app, then the keyboard as it renews |
| `keyboard-pick` (Android)     | the business the keyboard is on (its id)                                     | the Android keyboard                    |
| `hfos.keyboard.pick` (iPhone) | the same, in the keyboard's own `UserDefaults`                               | the iPhone keyboard                     |
| `keyboard-tab` (Android)      | the button last used: `templates`, `calendars`, `forms` or `links`           | the Android keyboard                    |
| `hfos.keyboard.tab` (iPhone)  | the same, in the keyboard's own `UserDefaults`                               | the iPhone keyboard                     |

## Privacy and App Review

- **Full Access** is what lets an iPhone keyboard read the App Group, so the keyboard asks for it (`RequestsOpenAccess`
  in `targets/keyboard/Info.plist`). iOS then warns that the keyboard could send what you type. The screen says why
  it's safe here, and it's true: the keyboard saves nothing typed, never sends what's typed in another app, and
  writes only its `keyboard-seen` stamp and its own renewed sign-in. Full Access is also what iOS requires before a
  keyboard may buzz, click, go online, or read what was copied, which it does only when Paste is tapped.
- **It goes online only when Search everything is on,** and then only from two places: its own search box (the words
  typed there) and a tap on a result's customer link (which link). Its only other request renews its own sign-in.
  The code that reads the field the person is typing in (`textDocumentProxy`, `InputConnection`) never meets the
  code that sends (`KeyboardOnline`): keep it that way.
- **Android** shows a similar warning when any keyboard is switched on. Same answer.
- **App Review 4.4.1** for keyboards: it must type letters, have a way to the next keyboard, work without Full Access,
  and not open other apps. All four hold: the letters are always there, the globe appears when iOS asks for one
  (`needsInputModeSwitchKey`), and without Full Access the letters work and the panel explains.
- **Store privacy answers** (`apps/mobile/store/privacy-app-store.md`, `privacy-play.md`): through 1.0.1 nothing new
  left the phone. From 1.0.2, with Search everything on, the words typed in the keyboard's search box go to
  HandsFreeOS only to answer that search, and are never kept or logged: the same as the app's own search box, so
  Search History stays "No" and no data type is added. Both files say so on their search rows. Paste types what was copied into the field the person is
  in, and goes nowhere else.
- **App Review notes for 1.0.2** say it plainly: the keyboard goes online only after the person turns on a switch in
  the app, sends only what's typed in its own search box, and works fully as a keyboard with the switch off and
  without Full Access. Part 3 (Ask) will add to this section.

## Releasing it

It's native code, so it ships in a store build, never an over-the-air update. With the widgets, as **1.0.1**.

1. **Apple Developer:** the App Group `group.com.gobizhelp.handsfreeos`, and two new bundle ids,
   `com.gobizhelp.handsfreeos.keyboard` and `com.gobizhelp.handsfreeos.widgets`, each with the App Group.
   `eas credentials` does this; it needs the owner's Apple sign-in, so it's run once on the owner's Mac, from
   `apps/mobile` on an up-to-date `main`:
   `npx --yes eas-cli@latest credentials --platform ios`. Pick the production profile, and let it set up each target.
2. **Prebuild adds the target.** `@bacons/apple-targets` writes it into the Xcode project and adds it to
   `extra.eas.build.experimental.ios.appExtensions`, so EAS signs it too. `ios.appleTeamId` in `app.json` must stay.
3. **Raise `version` to 1.0.1** in `app.json` in the same release (done in the PR that brought the keyboard, #805).
4. **Before App Review,** install the TestFlight build and check, on a real iPhone: the keyboard appears in Settings,
   Full Access turns on, the templates and links show, a first name is asked for, and the globe and delete work.
   On Android, check the same from an internal testing build.
5. **Part 1 (1 December) was compiled, never tried on a phone,** so check it by hand on both phones too. Sliding
   along the space bar moves the cursor, past an emoji in one step. Paste appears once something is copied and types
   it (note whether the iPhone asks "Allow Paste", and how often). Key sounds click once switched on, and stop on
   silent. Key buzz stops once switched off. Opens on Letters opens on the letters. The business stays after the app
   opens another.
6. **Part 2 ships in 1.0.2, with part 3.** Its Swift is compiled by the pull request's "Build each iPhone extension"
   check and its Kotlin by hand; the app's own Swift (`HfosSharedKeychain`) is compiled only by the store build.
   None of it has run on a phone, so check by hand on both:
   - The switch turns on and says "On…", and the keyboard's search box says "Search everything".
   - A customer's name finds them; tapping the row lists the details; each one types what it shows.
   - An invoice's Pay link types a link that opens the invoice, for an owner. Someone without billing sees no Pay link.
   - Switch the keyboard's business and search again: the results are that business's.
   - Turn the switch off: the box says "Search templates and links" again and finds only those.
   - Sign out and back in: the switch is off.
   - Leave the phone a day, then search: it still works (the keyboard renewed its own sign-in).
   - On an iPhone, the keychain item is shared through the App Group's id as its access group. If the switch says
     it couldn't connect, or the keyboard says "Open HandsFreeOS once…" straight after connecting, that sharing is
     the first thing to look at (`HfosSharedKeychain`, `OnlineKeychain`).

## Rules worth knowing before changing anything

- **The owner's picks above are settled.** Ask before changing what it holds, how a first name is asked for,
  shipping it apart from the widgets, where it opens for someone new, or whose business it's on.
- **Core decides; the keyboards draw.** A new kind of link, a new placeholder filled in or a new word goes in core.
  Native code that starts to decide something is code written twice.
- **Changing the data's shape means `KEYBOARD_DATA_VERSION` + 1.** A keyboard that finds a newer version says
  "Update HandsFreeOS" rather than guessing. Adding an optional field doesn't need it; renaming or removing one does.
- **Never put a customer's details or a sign-in in the copy.** It sits outside the app's encrypted copy of the
  business, readable by the keyboard. Templates, the business's own details and public links only. The keyboard's
  sign-in goes in the keychain or the key store; search results stay in memory.
- **The keyboard never sends what's typed in another app,** and never keeps what's typed or what's copied. It goes
  online only for its own search box (and Ask, in part 3), only while the person's switch is on (the owner, 1
  December 2026). The switch starts off: ask before making it start on.
- **The keyboard's sign-in is its own.** Never hand it the app's session or refresh token: two holders of one
  refresh token sign each other out. Never write it anywhere but the keychain (iPhone) or sealed by the key store
  (Android).
- **The keyboard's requests only grow.** A shipped keyboard can't change until the person updates the app, so
  `keyboard.search`, `keyboard.business`, the worker's `/v1/keyboard/sign-in` and `/v1/money/link` keep answering
  what 1.0.2 asks. Both queries are in the phone's contract test. A new shape for `KeyboardOnline` or
  `KeyboardSession` means `KEYBOARD_ONLINE_VERSION` + 1, and a keyboard that doesn't know it stays offline.
- **A choice the person makes goes in `KeyboardPrefs`, with its default in core.** Both keyboards carry the same
  default for the time before the app has saved anything; change all three together.
- **The App Group is shared with the widgets.** Keys are theirs or ours, never both: `keyboard*` here, `widgets*` there.
- **Keep it small.** The limits (`KEYBOARD_LIMITS`: 200 templates of up to 4,000 characters, 80 links, 10 businesses)
  keep an iPhone keyboard well under its memory limit, which iOS enforces by closing it.

## Not yet

The owner's second round (1 December 2026) is seven parts. Parts 1 to 3 go out together as 1.0.2, in one pull
request (the owner, 1 December: "Hold for parts 2 and 3"). Built so far:

1. The Opens on switch, the business that stays put, the sliding space bar, Paste, and key sounds and buzz.
2. Going online, and search: the keyboard's own sign-in in the phone's keychain; searching everything in the
   business as the app's main search does; tapping a result to pick a detail to type; every business the person is
   in on the switcher.

Still to come:

3. **Ask HandsFreeOS:** typed questions and drafts with Insert and Try again, doing things on Confirm cards, "use
   what I copied", one-tap rewrites (friendlier, shorter, more professional, fix spelling) and translate.
4. **Template shortcuts** that expand as they're typed, and **emoji** with search.
5. **Voice for Ask.** An iPhone keyboard gets no microphone, so there it hops to the app and back.
6. **Word suggestions and autocorrect,** English first.
7. **Glide typing.**

Not planned:

- Accents on a long press, and other languages' layouts. The globe switches to the phone's own keyboard for these.
- Filling in a customer's details in a template. The keyboard doesn't know who the message is to.
- Favourites or a "recent" row. The templates are most used first, so the usual ones are at the top.
