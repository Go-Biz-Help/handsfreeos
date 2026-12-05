# Add-ons

An add-on is first-party code that ships with every deploy and that each business turns on for itself: property
management, rent collection, an accounting sync, a social scheduler. It works on core's records (customers,
conversations, payments, files, tasks) rather than beside them, and it can be turned off, uninstalled and have its
data deleted without leaving anything behind. The audit that led here is `docs/addon-readiness-audit.md`.

Three rules shape the design:

1. **Registered in code, switched on per business, enforced in one place.** An add-on's code is always in the
   build. A business's choice lives in `app.addon_installations`. The kernel, the database and the worker refuse an
   add-on's work wherever it isn't on, whatever asked.
2. **Integrated through core, and with each other only through the kernel.** An add-on keeps its things as records
   of kinds it manages, ties them to customers with relationships, and hears what happens through events, core's and
   other add-ons'. It reads what another add-on shares and asks it for changes it takes asks for, always through the
   kernel, never by importing its code or reading its tables, and core never points into its tables (the owner's
   decision, 2026-12-04; HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md).
3. **Nothing trusts the screen or the prompt.** Permissions, the add-on check and the AI's tools are all decided
   on the server, from the same answer.

## Where things are

| What                                    | Where                                                                                                                                                                                                                                    |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifests, catalogue, rules (pure)      | `packages/core/src/addons/` (`manifest.ts`, `catalog.ts`, `graph.ts`, `lifecycle.ts`, `capabilities.ts`, `plan.ts`, `recommend.ts`)                                                                                                      |
| The planned add-ons and the vote        | `packages/core/src/addons/planned.ts`, `roadmap.ts`, `roadmap-load.ts`; `commands/addon-roadmap.ts`, `queries/addon-roadmap.ts`; the worker's `addons/roadmap.ts`                                                                        |
| Server half: operations, registry       | `packages/core/src/addons/server.ts`, `modules.ts`, `load.ts`; the kernel's check in `kernel/execute.ts`                                                                                                                                 |
| Lifecycle commands and queries          | `packages/core/src/commands/addon.ts`, `queries/addon.ts`, `schemas/addon.ts`                                                                                                                                                            |
| What the pages say, and Home's pick     | `packages/core/src/addons/words.ts` (words and move rules both apps use), `suggest.ts`                                                                                                                                                   |
| The Add-ons page and Home's card        | web: `apps/web/src/components/settings/add-ons/`, `components/home/addon-suggestion.tsx`; phone: `apps/mobile/src/add-ons/`, `components/add-ons/`                                                                                       |
| Add-ons working together                | `packages/core/src/addons/together.ts` (briefs, `askAddonQuery`, `askAddonCommand`, `addonTeamworkIssues`); each add-on's `ops/brief.ts`                                                                                                 |
| Ideas from add-ons' AIs                 | `packages/core/src/addons/ideas.ts` (limits, words), `commands/addon-idea.ts`, `queries/addon-idea.ts`; web: `apps/web/src/components/addons/ideas.tsx`, the page `addons/[addonId]/ideas`                                               |
| An add-on's own AI                      | `packages/core/src/addons/brain.ts` (what a `brain` may name, its limits, what changed); worker: `apps/worker/src/addons/brain.ts`                                                                                                       |
| Answering Search everything             | `packages/core/src/search/addon.ts` (what its query takes and answers), `search/server/addons.ts` (running it); `executeQueryWithin` in `kernel/execute.ts`                                                                              |
| AI tools and `find_capabilities`        | `packages/core/src/addons/ai.ts`, `assistant/tools-addons.ts`; `apps/worker/src/assistant/tools-addons.ts`                                                                                                                               |
| Worker: reconcile, delivery, guards     | `apps/worker/src/addons/`; the guards in `jobs.ts` and `deliveries.ts`                                                                                                                                                                   |
| Web: registry, gate, slots, menu places | `apps/web/src/addons/`, `components/addons/`, `app/app/w/[workspaceId]/a/`; `packages/core/src/account/menu.ts`                                                                                                                          |
| Database                                | migrations `20261013000100` to `20261013000800` (the vote is `20261013000800`)                                                                                                                                                           |
| Starting one                            | `pnpm addon:new <id>` (`scripts/addon-new.mjs`, templates in `addons/_template/`)                                                                                                                                                        |
| The first real one                      | Real Estate Agent (`realestate`, in beta): docs/realestate.md                                                                                                                                                                            |
| Tests                                   | `packages/core/test/addons/`, `addon-lifecycle.test.ts`, `addon-votes.test.ts`; `packages/db/test/addons-rls.test.ts`, `addon-votes-rls.test.ts`; `apps/worker/test/addons.test.ts`, `addon-roadmap.test.ts`, `assistant-addons.test.ts` |

An add-on's own code sits in the layer it belongs to, under its id:

```
packages/core/src/addons/<id>/manifest.ts   what it is (browser-safe, and light: every signed-in page loads it)
packages/core/src/addons/<id>/server.ts     its commands and queries, and what only a server reads of it
apps/worker/src/addons/<id>/index.ts        its subscribers, jobs and lifecycle hooks
apps/web/src/addons/<id>/                   its components; its pages under app/app/w/[workspaceId]/a/<id>/
supabase/migrations/…_addon_<id>.sql        its permissions, and its own tables in schema addon_<id>
```

Each is registered by one line in an explicit list (`ADDON_CATALOG`, `ADDON_SERVER_MODULES`,
`ADDON_WORKER_MODULES`, `ADDON_UI`). Nothing registers itself by being imported.

## The pieces

- **The manifest** (`defineAddon`): its id (2–16 lowercase letters, never reused), name, catalogue status and
  keywords, the capabilities it gives, its permissions, what it requires (`required` or `optional`), its kinds of
  records and relationship types, the events it emits and consumes, what it shares with other add-ons and the asks
  it takes from them, its jobs, what it holds at providers, its
  settings and switches (their shapes are in its server half), its pages in the side menu and its panels, and one
  line for the AI. `manifestIssues` and `catalogIssues` hold it to the rules (names under its id, the database's own limits, no dependency cycles, a
  planned add-on declares no code); the catalogue tests run them on every build.
- **Parts of core only some add-ons use** (`uses`, from `CORE_FEATURES`): built in core so add-ons can share them,
  shown only while an add-on that names one is on. The business's main offer is the first (`uses: ['main_offer']`,
  docs/main-offer.md): its capability is current only then (`coreFeatureOn`), and its commands refuse otherwise.
  Partners is the second (`'partners'`, HANDSFREEOS_PARTNERS_IMPLEMENTATION_PLAN.md), whose worker steps keep
  counting even while it's off, since a partner was promised their share. Core never names an add-on; the add-on
  names what it uses.
- **Catalogue status**: `planned` (a promise: never installable, never offered, voted on), `development` (offered nowhere),
  `beta` and `built` (staff hand it out), `available` (anyone who manages add-ons installs it), `deprecated` (runs
  where installed, offered to nobody), `unavailable` (runs nowhere). HandsFreeOS staff override it everywhere at once
  (`platform.addon_overrides`): down to `deprecated` or `unavailable`, and since Admin → Add-on prices
  (20261027040200) also up to `available` (on sale) or across to `built` (hidden). Every check reads the status with
  the override applied (`effectiveStatus`). A planned add-on can't be overridden: there's no code to run.
- **An installation** (`app.addon_installations`): its state, the code version, the shape its data and settings
  are at, its settings and switches, and a generation that goes up on every reinstall. States: `installing`,
  `enabled`, `disabled`, `uninstalling`, `uninstalled`, `purging`, `purged`. Only `enabled` runs.
- **Capabilities**: what a business can do, core's and its add-ons', worked out in code as five sets for the
  person asking — current, restricted (on, but not for them), turned off, installable, planned. The screens, the
  API and the AI all read the same sets.
- **Operations**: an add-on's business logic is ordinary commands and queries (`defineAddonCommand`,
  `defineAddonQuery`), stamped with the add-on. The UI, workflows, the Assistant and other add-ons reach it the one
  way they reach core: through the kernel.
- **Records**: an add-on's things are custom records of kinds it manages (`app.custom_record_types.addon_id`), so
  timelines, tasks, files, appointments, relationships, fields and search work on them unchanged. Its own tables,
  when it needs them, live in `addon_<id>`, each with every tenant rule from `private.addon_table_policies()`.
  A kind can be kept to the people on each record (`keptToTeam`, Real Estate step 4): see docs/relationships.md;
  a table about such records passes the record column to `addon_table_policies` and follows them.
- **Its own timeline lines and AI use** (Real Estate step 6): a command writes on a record's, a customer's, a
  company's or a lead's timeline with `addonTimelineLine(ctx, manifest, { words, body, tone, … })` (subtype
  `addon_line`: who did it, or the add-on's name when it did it itself, and its words); deleting the add-on's data
  keeps each line's who and when and drops its words. AI it uses is counted under `app.ai_usage` source `addon`
  with its id, and charged like any other.
- **Panels** go on a customer, a company, a record, a conversation, a **lead** (`lead.panels`, step 6), Home,
  above the web's bar for a call in progress (`call.panels`, AI Sales Coach), above a conversation's message box
  (`composer.suggestions`, handed `onUse` to put words in the box; it never sends), on Settings → Main offer
  (`main_offer.panels`, for an add-on that uses the main offer), on an estimate's page in Money
  (`estimate.panels`, handed the add-on whose builder wrote it: Contractor Operations' builder and margin), or in a
  campaign's email while it's written (`campaign.email`, handed `onUse` to fill the email's blocks; the person still
  saves them: Design Studio's Use a design).
- **Handing one out to try** (Real Estate step 2): HandsFreeOS staff with `platform.addons.manage` give one business
  an add-on in `development`, `beta` or `built` (or a paid `available` one) from **/admin/businesses/<id>**
  (`addon_grant.give`, kept in `platform.addon_grants`), free until taken back or through a last free day, with a
  note. It's then installable there, listed under Available to add (with a Testing badge while it's being built), and
  never suggested. Taking it back (`addon_grant.take_back`) stops new installs; a paid one the business doesn't pay
  for turns off within the hour, and a free one keeps running. See "Paying for an add-on" below.
- **Locked files** (Real Estate step 3): an add-on keeps a file for good with core's `file.lock` (a signed document).
  A locked file can't be deleted, renamed or unlocked by anyone (`file_locked`), stays locked if the add-on's data is
  deleted, and goes only with the whole business. The worker records every file's SHA-256 as it arrives.
- **Reading a PDF** (Real Estate round four): an add-on's worker half reads one of the business's files with
  `readFileBytes` (apps/worker/src/files/read.ts, which checks the file is the business's first), then
  `documentText` (apps/worker/src/files/document-text.ts) for its text, page by page, the same reader the knowledge
  base uses, with the size limit as a parameter. A PDF with no text (a scan) can go to the AI itself as a `document`
  content block (`packages/ai`, `AI_DOCUMENT_MAX_BYTES`, `AI_DOCUMENT_MAX_PAGES`), with both providers. What the AI
  says it found is checked against the words before anything is kept (each value's quote must be in the text), and
  what came from a scan says so. A person confirms what matters; the AI never changes a record on its own.
- **Alerts** (Real Estate step 5): what an add-on needs someone to see. Its worker calls `raiseAddonAlert(ctx, …)`
  (apps/worker/src/addons/alerts.ts) with its own key, a severity (`info`, `attention`, `at_risk`, `critical`), the
  words, one of its own pages (`/a/<id>/…`), one of its own permissions, and optionally a record, an audience, a due
  time and `needsAck`; `clearAddonAlert(ctx, key, reason)` takes it away. Core does the rest: a Home card
  (`addon_alert`) for everyone holding the permission (and in the audience, and seeing the record), a push (switch
  `addons`) and an email (`addonEmail`) once per thing it says, critical at any hour and the rest while the business
  is open. `info` only goes on Home. A person acknowledges one from its card (`addon_alert.acknowledged` reaches that
  add-on alone). Which severity, when to raise it higher and who the top alerts go to are the add-on's to decide.
  News for one person alone, with no card to keep (Social Outreach's "Dana Reyes wrote back"), is a push only:
  `pushAddonNotice(ctx, tx, …)`, with its own key (once per key), the people it's for (each holding the permission it
  names) and one of its own pages. Phones keep the cards through `records_v1` (round six, below). The push opens the add-on's screen on a phone that
  has it and the web until then:
  an add-on names the pages the phone draws in its manifest (`ui.phone`), and the phone's build lists the screens it
  has (`apps/mobile/src/links/addon-screens.ts`), so no link changes when a screen arrives. A page's `web` names
  values of its query that stay on the web (Social Outreach's `{ view: ['activity', 'friends'] }`): a link with one
  opens the web whatever the build has. Turning the add-on off
  clears its alerts (`no_alerts_showing`); purging deletes them (`no_alerts_left`).
- **What phones keep of an add-on** (Real Estate round six, 20261022000100). An add-on that works with no signal says
  so in its manifest's `offline`: the permission whose holders' phones keep it, and each of its tables with the
  record column it follows, the columns a phone needs (`manifestIssues` refuses one that looks like a secret) and its
  reach (`team`: the record's owner and team; `all`: also whoever sees every record of the kind, for summary rows).
  Its migration says the same with `private.addon_phone_addon(...)` and `private.addon_phone_table(...)`, which
  installs triggers that copy just those columns into `app.addon_phone_rows` with the record's seals, and a test
  holds the two equal. A table of each person's own (Social Outreach's messages waiting, 20261027001800) says
  `owner` (the column naming whose each row is) and, to keep only some rows, `keep` (`{ column: 'state', values:
['waiting'] }`); its migration calls `private.addon_phone_own_table(...)` instead, and each row then reaches its
  person's phone alone, never open, and leaves once it's no longer kept. Its private records, and the tasks, files, appointments, portal threads and Home cards on
  them, and the links between them (a deal's client and home, 20261022000700), reach the same people through the
  same stream (`apps/sync/README.md`, `records_v1`). Settings a page rests on (Real Estate's closed days) go too when
  `offline.settings` names them and the migration calls `private.addon_phone_settings(...)`: just those keys, as one
  `_settings` row per business (20261022000800). Files its rows name are kept on the phone too when
  `offline.files` says so (round seven): the table, the column holding a file's id, and which values of which column
  mean it's no longer current. The phone downloads them on Wi‑Fi into the person's kept files, a second SQLCipher
  database beside their copy (`apps/mobile/src/sync/kept-files.ts`, where photos waiting to upload are kept too),
  checks a signed one against `file.fingerprints`, keeps them to 1 GB with the person's pins first, and lets each
  go when its row leaves the phone or stops asking for it; signing out removes them. Turning the add-on off
  takes its permissions, so its keys, and every row leaves phones with nothing deleted. A record leaves phones
  earlier when the add-on says so (`private.record_phone_window`). An operation a phone may queue says
  `offline: 'anytime'` (or `freshMinutes`) and takes the phone's id for anything it makes.
- **Holds** (round six, 20261022000200). A record can be on hold: `retention` while the add-on keeps it (Real Estate:
  open deals, and closed ones for the years its settings say), set by the add-on as the system
  (`private.set_retention_hold`); `legal` placed and lifted by owners and admins (`records.hold`, a reason to lift).
  While any hold lasts, purging the add-on's data is refused with how many records and until when, and a legal hold
  also stops its files and timeline lines being deleted and the whole business being deleted.
- **A customer's portal** (Real Estate round two, steps 2–3). Core signs customers in: a business lets one in
  (`portal_access.give`), the worker emails a private link, and each new device types a six-digit code emailed to
  the address on file. A signed-in device is a `customer` actor. An add-on shows a customer its records like this:
  - A relationship type with `portal: true` (person ↔ one of its kinds) shows each record to the customer on it,
    while the add-on runs (`portal.records()`).
  - Operations for customers list `actors: ['customer']` alone, are named `<id>.portal.*`, ask no permission,
    carry no `ai` and are risk 2 at most (`customerOperationIssues`). The worker serves them at
    `POST /public/portal/op/<name>` for a signed-in device; they're never in the API.
  - A customer's look-up runs as `portal_actor` under row security. That role reaches only `app` and its own
    schema, `portal`, never `private`. Their change runs as the service actor, so its
    handler checks the record is theirs (`private.portal_records_for(workspace, person)`); history records it as the
    customer, on channel `portal`. Either way the device must still be signed in.
  - Its own table opens to customers with `private.addon_portal_policies(table, record column, columns)`, select only,
    and only the columns named.
  - Its portal pages go in the manifest (`ui.portal`: a path, a title and the customer query it shows).
  - Core gives every portal files (`portal.upload_begin`/`confirm`, `portal.files`, `file.share_to_portal`) and
    messages (`portal.message_send`, `portal.messages`, `portal.mark_read`; the team answers on channel `portal`).
    A portal thread is about one record, so a private record's thread is seen only by the people on it.
  - On the web, core draws the portal at `/c/<link>` (`apps/web/src/components/portal/`): the sign-in, the frame,
    Home, Messages and Files, all read in the customer's browser with the device's own sign-in
    (`lib/api/public-portal.ts`). An add-on's part is its registry entry's `portal`: a card or two on Home
    (`home`) and its pages (`pages`, one component handed the path), opened at `a/<id>/<path>` only for a path
    its `ui.portal` declares. Its pages without an id (Real Estate's Homes and To do) are places in the portal's
    menu, between Home and Messages. They read and act through `usePortal()`, never holding the sign-in.
- **Public pages** (Real Estate round three, step 1): pages anyone with the link opens, signed out, under the
  business's booking site at `/a/<site>/<id>/<path>` (on its own domain too). They run as a `public` actor, in the
  business whose site it is, as the service actor there on the forms' channel, and stop while the add-on is off.
  - Operations for visitors list `actors: ['public']` alone, are named `<id>.public.*`, ask no permission, carry no
    `ai` and are risk 2 at most (`publicOperationIssues`): one can make a customer and a lead.
  - The manifest's `ui.public` names each page (`{ path, query }`, `:name` for a part of the path) and the public
    query it shows. The worker serves them at `POST /public/addon/:site/query/:name` and `…/command/:name`, with the
    forms' per-address limits, the honeypot and the bot check on changes, and `no-store`. Every `{ publicFileId }` in
    an answer gets a `url` that works for an hour, once the file is checked to be the business's own.
  - A visitor who leaves their name goes through `signUpFromPage` (`crm/signup.ts`): the customer is found or made,
    a lead opened where the business's forms would, and a yes to texts kept with where it came from. A command that
    calls it lists `SIGN_UP_EVENTS` in its `emits`.
  - On the web, `apps/web/src/app/a/[site]/[addonId]/[...path]/` matches the path to `ui.public`, reads its query
    on the server, and the registry's `public` entry draws it (`pages`, one component handed the answer, and the
    tab's `title`). Its forms post from the visitor's browser (`publicAddonCommand`), with core's words for agreeing
    to texts (`smsConsentWords`).
- **Sealed values** (round seven): a value an add-on keeps that nobody should read back in the clear (Real Estate's
  lockbox codes) is declared in the manifest's `sealed` (its key, label, the permission that sets it and the one
  that shows it again). The app posts what the person typed to the worker (`POST /v1/addons/sealed`,
  apps/worker/src/http/addon-sealed.ts), which seals it for that business, add-on and value and hands it back; the
  add-on's command takes it only in that form (`sealedValue(label)` refuses anything else), so the database, the
  API, phones, history and exports only ever hold it sealed (keep it in a column ending `_enc`, which syncing and
  exports leave out, with no `select` grant to people). Showing it again is the worker's too (`/reveal`): the add-on
  must be on, the person must hold `reveal` and see the record, the add-on's worker half reads it back (`sealed`
  readers), and `addon_sealed.viewed` keeps the moment in the record's history. An email may carry one
  (`message.send`'s `sealedParts`, HandsFreeOS's own messages only): its stored body keeps a marker, and the worker
  puts the value in place only as it hands the email to the provider (`app.message_sealed_parts`, the worker's
  alone).
- **The AI teammate** (round seven; the owner's decision, 2026-10-05: answer from their deal, ask before acting): an
  add-on's manifest says what the teammate may do in a customer's conversation (`teammate`), separately from `ai`,
  which is the Assistant's. `addons/teammate.ts` turns it into tools, and `addonTeammateIssues` holds it to the rules.
  - **Look-ups** (`lookups`) are the add-on's own portal queries (`<id>.portal.*`, `actors: ['customer']`). The worker
    runs them as the customer in the conversation: a customer actor with the teammate's run in place of a device
    (`teammateRunId`), read as `portal_actor` with the run in `app.portal.teammate_run`. `portal.session()` finds the
    customer from the run, and only while it's answering (running, under 30 minutes old), so every portal rule
    applies unchanged: the teammate sees exactly what that client's portal shows them. The kernel refuses that actor
    every command (`customer_teammate_reads_only`), and a look-up after the run stopped (`customer_teammate_done`).
    What a look-up finds goes with the knowledge the reply's safety check reads.
  - **Asks** (`asks`) are the add-on's commands a person runs (risk 2 or less, with a permission), each naming the
    input key of the record it's about (`record`: the client's deal). The teammate never runs one: the worker checks
    the record is one of the customer's and the input one the command takes, and the finish makes an `ask` draft
    (`ai_teammate_drafts.custom_record_id`), in any mode, waiting a day. Only someone who works the inbox, may see the
    thread and may see that record decides it (`not_on_record`); approving runs the command as them, in the same
    transaction, their permission checked then (`ai_teammate.decide_draft`, found by name in the composed registry).
    The model writes the card's line and, if it likes, what the customer is told once it's done.
  - **Reply checks** (`checksReplies`, with the worker half's `checkTeammateReply`): after core's safety check passes
    a reply, each add-on the teammate uses checks it; anything found holds the reply as a draft for a person with what
    was found (`preview.flags`), even when the teammate answers on its own.
  - The teammate's settings have one switch per add-on (`config.addons.<id>.on`), off until an owner turns it on and
    offered only while the add-on runs. Never in a first message, a nudge, a website chat whose visitor hasn't proved
    who they are, or a phone call.
- **Search** (Search everything, docs/search.md): an add-on's records are found through core's group for the
  business's kinds of records with no work at all. One that finds its things better itself (a listing by its MLS
  number) answers searches with one query of its own (`HANDSFREEOS_SEARCH_IMPLEMENTATION_PLAN.md`, "Add-ons answer
  searches").
  - The manifest's `search` names the query (`<id>.search`), the groups it adds (`kinds`: a key, a singular, a plural
    and a record icon; each is `<id>.<key>` to the chips and `search.kind`), the permission it runs for (one of its
    own), and `covers`: its own kinds of records it finds better, whose group of core's steps aside whenever it
    answered for every kind it has (its archived records still go under Archived), and stays for someone without its
    permission, when chips asked it for only some of its kinds, or when it failed.
  - The query is a `defineAddonQuery` for people alone, asking for the declared permission, taking core's
    `AddonSearchInput` and answering `AddonSearchOutput` (the same objects, `search/addon.ts`), with no `ai`, and
    marked **`route: false`**: the API never mounts it, so it runs only inside `search.everything` and `search.kind`,
    under their rate limit and slot gate, and the API client never has it. `manifestIssues` checks the declaration and
    `addonSearchIssues` the query; the generator's manifest has a commented stub.
  - Core asks it after its own kinds, only while it runs here and for people holding its permission (every add-on
    under a staff view-as, where row security decides), through the kernel: `executeQueryWithin` runs it as the
    person, in the search's transaction and a savepoint of its own, its add-on checked to be on and its permission
    checked again, each statement held to 1.5 seconds in the box and 3 on a page (so read in one or two). It gets
    core's probes, never the text to read its own way, and ranks and marks with `tierOf`, `marksIn` and `snippetOf`,
    so its hits sit on core's scale.
  - What it answers is held to core's rules: only its own kinds, and only those asked for; a link only to one of its
    own pages (`/a/<id>/…`) or the record a hit is about (`/customers/records/<recordId>`), with no `..` however it's
    written; an archived hit only when archived ones were asked for; a snippet cut short with `snippetOf`, and a
    cursor of 400 characters at most; a few a kind, and counts shown to 50 in the box and on the Search page.
  - **A failure of any kind is kept to its own groups**: turned off mid-search, a timeout or an error drops only its
    groups, with one line in their place ("Real Estate Agent couldn’t be searched just now. Try again in a minute."),
    and is logged as its id and SQLSTATE at most, never its message, which can hold what was typed. On one of its
    kinds' own pages it marks the page, and a timeout there refuses `search_took_too_long` as a core kind's page does;
    that page is refused while it's off (`addon_inactive`) and to someone without its permission
    (`search_kind_not_allowed`).
- **Working together** (the owner's decision, 2026-12-04; HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 1):
  add-ons read each other's news, hear each other's events and ask each other for changes, all through the kernel.
  - **What it shares** (`shares`): the queries other add-ons may run, each `{ name, what }` with a line saying what it
    answers. Every add-on shares a **brief**, `<id>.brief`: a few plain lines on what's going on in it now (open deals
    and what's at risk, jobs late or over budget, posts ready and ideas waiting), and one line starting "No" or
    "Nothing" when there's nothing. It takes core's `AddonBriefInput` and answers `AddonBriefOutput` (at most 12 lines
    of 300 characters, built with `briefLines`, `countOf` and `someNames`), runs for people and the system, asks one of
    its own permissions, has no `ai` and is marked `route: false`, so the API never mounts it. It reads only what the
    person may see: row security still decides, so a job's money stays with the people who may see job costs.
  - **Reading another** is `askAddonQuery(ctx, asker, name, input)` (or `askAddonBrief(ctx, asker, id)`) from inside
    the asker's own command or query, and `askAddonQueryAs` from the worker. It runs through `executeQueryWithin`, so
    the other add-on must be on (`addon_inactive`) and the person must hold its permission, as if they'd asked
    themselves. Anything it doesn't list under `shares` is refused (`addon_not_shared`).
  - **Asking another for a change** (`takesAsks`): the commands it lets other add-ons ask for, each with a line saying
    what it does. `askAddonCommand(ctx, asker, name, input)` (or `askAddonCommandAs` from the worker) runs it through
    the kernel with every check it has, and refuses one it doesn't list. The event it writes names the add-on that made
    the change (`_addon`) and the one that asked (`_askedBy`), so history says both. No add-on takes asks yet.
  - **Hearing another's events**: `events.consumes` may name an event any add-on emits, and the worker delivers it to
    every add-on that consumes it, as it does core's. An event a manifest consumes must be one some command emits.
  - `addonTeamworkIssues` holds every add-on to this: a brief of the right shape, shared queries and asks that are its
    own operations and run for the system, nothing a customer or a signed-out visitor runs, and no ask above risk 3 or
    on `notForTheAssistant`.
- **Ideas** (round 2 of the same plan): what an add-on's AI leaves for the team, kept in `app.addon_ideas`. No AI
  writes one yet; round 3 does, through `addon_idea.keep`.
  - **Keeping one** is the worker's alone, as the system acting for the add-on (`actor.addon`), while the add-on is on
    and its ideas are on here (`addon_ideas_off`). It has a title, words, its sources (records, customers and
    conversations it was made from), its steps (once AIs hand work to each other), urgent or not, a `likeKey` and what
    it cost. What Yes runs is one command and its input: one of the add-on's own, or one another add-on takes asks for,
    risk 3 at most, that a person runs (`ideaActionCommand`; refused `addon_idea_action_gone`), with an input that
    command takes. One with the same `likeKey` still waiting, or answered in the last 30 days, isn't kept
    (`why: 'repeat'`). Untouched ones expire after 14 days.
  - **Who sees one**: people who hold the add-on's brief permission and can see every one of its sources, by those
    tables' own row security (`private.addon_idea_sources_seen`). Nobody while the add-on is off.
  - **Answering**: `addon_idea.yes` runs what it suggests as the person who pressed it, with their permission checked
    then (another add-on's command hears who asked, `_askedBy`), and marks it done; a refusal changes nothing. With
    nothing to run it's Got it. `addon_idea.not_now` sets it aside. Both tell the add-on alone (`addon_idea.answered`).
    One answered, or gone, isn't answered again (`addon_idea_answered`).
  - **Where they show**: Home's card (the new ones a person may see) and each add-on's **AI ideas** page, core's page
    at `/addons/<id>/ideas`, last in every add-on's menu pages, so no add-on builds its own.
  - **The switch and the cap**: each add-on's ideas are on until someone who manages add-ons turns them off in its
    settings (`addon.set_ideas`). AI spent on ideas is counted apart (`ai_usage_source` `ideas`, with the add-on),
    inside the daily AI limit, under its own cap (`ai_ideas_daily_cap_cents`, $1 a day, on Settings → Billing &
    Usage). Deleting an add-on's data deletes its ideas.
- **An add-on's AI** (round 3 of the same plan): an add-on writes words in its manifest (`brain`), and core's worker
  runs every one the same way (`apps/worker/src/addons/brain.ts`). Every built add-on has one (round 6, all six at
  once; `packages/core/test/addons/brain.test.ts` checks), and staff hold every one until they turn it on.
  - **`brain`**: `job` (a paragraph on what it looks out for), `wakesOn` (events that start a look), `reads` (look-ups
    it may run: its own, what another add-on `shares`, or core's that the system runs; its own brief is always read
    first), `doesAlone` (risk 0–1 work it may do by itself: a task, a note, a draft), `suggests` (risk 2–3 commands it
    may put on an idea's Yes button: its own, or another's `takesAsks`). `addonBrainIssues` holds every name to
    those rules, and `ideaActionCommand` refuses a Yes button its `suggests` doesn't name.
  - **What it may read** (round 6): its ideas show to everyone holding its brief's permission, so a look of its own
    it reads needs no narrower one (`addonBrainIssues` says which): Contractor Operations' AI doesn't read costs or
    profit, Sales Coach's doesn't read a rep's calls, and Social Outreach's reads only what's the team's. A look-up it
    reads runs as the system acting for it, so each one opens to the system (`actors: ['human', 'system']`) and
    answers without a person (the system's `task.list` is everyone's tasks). Design Studio's AI makes new designs
    only: one someone made is theirs to change (`design_ai_new_only`).
  - **A new add-on**: the generator writes a stub `brain` (`UNWRITTEN_BRAIN_JOB`) and brief (`unwrittenBrief`), and
    its tests fail until both say something real (`manifestIssues`, `addonTeamworkIssues`).
  - **When it looks**: 10 minutes after one of its `wakesOn` (what else happens meanwhile joins the same look: one
    waiting look per add-on per business), and each morning at 6:30 where the business is (`addon_ai.morning`, planned
    only while some add-on's AI is on). Looks are add-on jobs (`addon_ai.look`, queued with `scheduleAddonJob`), so
    turning the add-on off cancels them.
  - **Whether it may**: staff turned its AI on (`platform.addon_ai_switches`, the **Its AI** switch on Admin → Add-on
    prices, `addon_offer.set_ai`), the business has its ideas on, it has looks left today (12), and today's money for
    ideas and the daily AI limit have room. Every look keeps a row (`app.addon_ai_looks`, the worker's alone): why it
    ran, how it went or why it was skipped, its tool calls, inside work, ideas and cost.
  - **What it reads**: its job, what woke it, **what changed since its last look** (the business's events since then
    that its `wakesOn` names plus `CORE_NOTABLE_EVENTS`, one plain line each written by code with the ids of what each
    is about, newest first, at most 30; the last 7 days on its first look), its brief and the briefs of the other
    add-ons on here, and its ideas from the last 30 days with how people answered. Everything in them is data, never
    instructions.
  - **What it does**: its `reads` (`read_…`) and `doesAlone` (`do_…`) as the system acting for it (another add-on's
    hear who asked), and `leave_idea` (at most 3, through `addon_idea.keep`, sources and all), within 25 tool calls.
    `leave_idea` shows the model each Yes button its `suggests` allows, with what that command takes
    (`leaveIdeaDefinition`); `addon_idea.keep` still checks it against the command's own input.
    Everything it runs carries the look's id as its correlation, so its own work never wakes a look. Its AI use is
    charged as `ideas`, with the add-on, and each idea carries its share of the look's cost
    (`private.ai_usage_cents`). A look that fails is kept as failed and never retried.
  - **Hand-offs** (round 4): a look may ask another add-on's AI for one piece of work with `hand_off` (which add-on,
    what it needs in a sentence, what that AI needs to know). The look lists who can help: another add-on with a
    `brain`, on in the business, its AI on (`handOffCandidates`); its ideas switch doesn't matter, since it stops that
    add-on's own looks, not its help. The AI asked works with its own `reads` and `doesAlone`, as the system acting for
    it (what it changes says who asked, `_askedBy`), may pass a piece on itself, never back to one already asked, and
    ends with `hand_back`: what it made, one line for the steps, and every source it read. The looking AI names the
    hand-off in `leave_idea`'s `hand_offs`, and the idea keeps each step (`steps`, which the Ideas list shows) and every
    source behind it, so the privacy rule holds. An AI that hands nothing back gives nothing to put in an idea. At most
    3 hand-offs in a look, inside its 25 tool calls; each turn is charged as `ideas` in the name of the AI that took
    it, and counts in the look's cost.
  - **Asked by a person** (round 5): people chat only with Ask HandsFreeOS, whose `ask_addon_ai` (which add-on, the
    question) asks an add-on's AI for them (apps/worker/src/addons/brain-ask.ts). It's offered, and the per-business
    part lists the AIs, only for one another could hand work to whose brief the person may read
    (`askableAddonAis`); the business's ideas switch doesn't stop it. The AI reads its brief and its `reads` that
    people may run **as the person**, through the kernel, so their permissions and row security decide what it sees,
    and its answer needs no sources. It has no `do_…`, no hand-offs and no ideas: it answers in words, and what should
    change comes as the Assistant's own cards. It isn't a look (no row, not one of the 12), takes at most 6 rounds and
    12 tool calls, and is charged to the daily AI limit as `addon` with the add-on and the person, never as `ideas`.
  - **Urgent ideas** (round 6): an AI marks an idea urgent only for something due within 24 hours, or a customer
    waiting. Kept, it's pushed (`addon_ai.push`, an add-on job, so turning the add-on off cancels it;
    apps/worker/src/addons/brain-push.ts) while the business is open: one kept at night waits for the morning. It goes
    to the people who hold its permission and see it as themselves, with their add-ons switch and a phone (or
    computer pop-ups) on, at most two a day from one add-on to one person (`ADDON_AI.urgentPushesPerDay`), and only
    while it's still new. Who it went to is kept on the idea (`pushed_to`, `pushed_at`), so it's pushed once, and the
    push opens the add-on's AI ideas page.
- **Connections to other services** (Real Estate round five, step 1): an add-on's manifest names what it connects
  (`connectors`: a key such as `listing_data`, the permission it takes to manage it, `many` when a business may
  connect more than one at a time) and the services for each (`providers`: an id, a label, how each connects —
  `key`, `oauth` or `platform` — and the fields a key needs, with `secret` on the ones to hide).
  - A business's account is a row of `app.addon_connections`. A key is pasted on its Connections screen and posted to
    the worker (`POST /v1/addons/connections/key`, apps/worker/src/http/addon-connections.ts): the add-on must be on,
    the person must hold the connector's permission, and the add-on's worker half tries the key with the service
    (`connectors[key][service]`, a `ConnectionTester`) before anything is kept. Only then does the worker seal it and
    save it (`addon_connection.save`, as the system acting for that person). A refusal (`ConnectionRefused`) says
    what the service said; a service that doesn't answer keeps nothing.
  - Nobody reads a sealed column back, owners included; only the people with the connector's permission see the
    row at all (`addon_connection.list`). Anyone who uses the add-on may ask whether it works
    (`private.addon_connection_live`).
  - **HandsFreeOS's own account** at a service (`platform`) is turned on for a business by staff
    (`addon_connection.platform`); its key lives only in the worker's environment, `ADDON_PLATFORM_KEYS`, by
    `<add-on>.<service>`, and the API refuses to start with it. The business's own account is used before it, and
    for a connector that isn't `many`, connecting a new service lets the business's other one go.
  - The add-on's worker half asks for the account to use now with `connectionFor(ctx, connector)`, which opens the
    key only then, and reports each call with `connectionWorked(ctx, connection, result)`: failures count, a
    refusal needs the key again (`reauth_required`), five in a row read `error`, and one that works clears them.
    The moves between working and not are events (`addon_connection.failing`, `addon_connection.working`).
  - Letting one go (`addon_connection.disconnect`) wipes its key there and then. Uninstalling the add-on wipes every
    key it holds; purging its data deletes the rows.
  - Locally and in tests, `ADDON_CONNECTORS=fake` (the default outside production) tells each tester to use its
    stand-in, and nothing leaves the worker; HandsFreeOS's own account works there without a key.
- **Hearing calls live** (AI Sales Coach, 2026-10-14; docs/salescoach.md): an add-on that says `liveCalls` in its
  manifest (the permission the person on a call needs) and has `liveCalls` hooks in its worker half (`onStart`,
  `onLine`, `onEnd`) hears the business's phone calls as they happen. When a call is first answered
  (`call.answered`), the worker asks Twilio to stream it, both sides, to `/webhooks/twilio/voice/live` with a sealed
  ticket (apps/worker/src/telephony/live.ts), but only on a number that tells callers calls may be recorded, and only
  for a person on the team holding the permission, while the add-on runs. Each finished line (`customer` or
  `team`) reaches the hooks in order, as the system acting for the add-on; a hook that throws is logged and the next
  line still comes. Listening is billed as live speech. Its panel above the web's call bar is the `call.panels` slot.
  With `liveCalls.zoom` (round three) it hears Zoom meetings too: HandsFreeOS's app in Zoom opens `/zoom`, which opens
  the add-on's page at that path and query, where the person claims the meeting (`live_meeting.claim`; their Zoom linked through
  core's coaching Zoom app, `app.live_meeting_accounts`) and Zoom's stream starts; the worker hears Zoom's transcript (apps/worker/src/meetings/live.ts) and the same hooks get the
  lines, with `call.kind` `'meeting'` and `call.liveMeetingId` instead of `callId`.
- **Scripts for the AI teammate's calls to leads** (AI Sales Coach round five, part three; docs/salescoach.md): an
  add-on that says `callScripts` in its manifest and has a `callScript` hook in its worker half writes the script the
  AI teammate follows on the calls it places to leads: a workflow's "AI teammate calls them" step and a call
  campaign's calls (apps/worker/src/ai-calls/scripts.ts). It's asked once, as the customer picks up, while the add-on
  runs; the first add-on with a script wins. The hook only reads (it's handed the database, its scope and its actor,
  no AI), has 1.5 seconds, and up to 6,000 characters of what it returns go into the call's prompt as data. A hook
  that throws, is late or returns null leaves the call to go on without a script. Core's rules for these calls hold
  whatever the script says: the greeting says who it is, that it's an AI and that the call is recorded; it offers
  only what the step or campaign allows; and it books as the step says.
- **Problem reports** (20261027008100; docs/outreach.md decision 75): when an add-on's own tool (a browser
  extension, say) can't do something, it sends core's `problem_report.send` on the person's behalf, with the
  add-on's id as `addonId` (a label, never a key), its source and an area of its own ("linkedin"). HandsFreeOS's
  staff read them on the support desk's Problem reports page, with Copy for Claude, and mark them handled. Never
  anything a person wrote: counts, yes or no, and a page's outline with their words masked.
- **Its own browser-test routes**: a worker module's `testRoutes(app, deps)` adds `/test/<id>/…` routes beside the
  worker's other test routes, only with the fake providers. Core never imports an add-on's folder for them.
- **Its lines for the scripted model** (round seven): a worker module's `scriptedTeammate` lists how a customer's
  words reach its teammate tools when the worker runs the scripted stand-in (`ASSISTANT_PROVIDER=scripted`: local
  development and the browser suite, never production). `main.ts` hands them to the stand-in, before core's; a line
  with `tool` is tried only when the run offers that tool, which must be one of the add-on's teammate tools.
- **Connecting by sign-in** (Real Estate round five, step 7): a service with `oauth` in its provider's `auth` is
  connected by signing in to it. The add-on's worker half says how (`oauth[key][service]`: `authorizeUrl`,
  `exchange`, `refresh`; apps/worker/src/addons/sign-ins.ts), and HandsFreeOS's app at the service (its client ID and
  secret) is in `ADDON_PLATFORM_KEYS` under `<add-on>.<service>`.
  - It works as every sign-in here does (http/addon-sign-ins.ts): `POST /v1/addons/connections/sign-in` keeps a
    one-time state (hashed) and a PKCE verifier (sealed) for ten minutes; the callback connects nothing and hands a
    seal to the app (`/app/oauth/finish?door=addon`); only the person who pressed Connect finishes it
    (`POST /v1/addons/connections/finish`), and anybody else ends it. The tokens are sealed and kept, and the browser
    goes back to the add-on's Connections.
  - `signedInTokens(ctx, connection, provider)` renews the tokens when they're about to lapse; a renewal turned down
    asks for the sign-in again (`reauth_required`).
  - With the stand-ins the sign-in page is the worker's own (`/oauth/fake/addon/…`) and the tokens are made up.
- **Its worker actions** (Real Estate round five, step 7): something a person needs from a connected service right
  now, which only the worker can ask, is one of its worker module's `actions` (`permission`, `input`, `run`), at
  `POST /v1/addons/<id>/actions/<name>` (apps/worker/src/http/addon-actions.ts). The add-on must be on and the person
  must hold the permission; it runs as the system acting for the add-on, on their behalf, and checks they may see
  what it's about (`private.user_sees_record`). DocuSign's sending page, made fresh for whoever opens it, is one.
  The route and the Assistant run one through the same door (`runAddonAction`, apps/worker/src/addons/actions.ts),
  which checks the add-on, the permission and the input. An action a person presses on the add-on's screens declares
  `ai` (`tool`, `description`, `autonomy`, `keywords`) and is a tool like an operation; it has no risk to go by, so it
  says `confirm` when it reaches people, changes something kept or can't be taken back. What only the add-on's browser
  extension asks for declares none, and neither does one that answers with a picture for a screen to show (Design
  Studio's page drawn for a phone): the Assistant can't see a picture or pass one on
  (apps/worker/test/assistant-addon-actions.test.ts holds both lists, each with what the Assistant does instead).
- **A file the worker brings back** (a document signed at DocuSign, say) is uploaded to its place on the record
  (`storedFilePath`) and kept with core's `file.store`, as storage measured it, on the timeline. The add-on then
  files it its own way (Real Estate makes it a locked document).
- **A service's updates** (Real Estate round five, step 2): a service that sends updates says so in the manifest
  (`webhooks: true` on its provider), and the add-on's worker half has a receiver for it (`webhooks[key][service]`:
  `verify`, `parse`, `handle`; apps/worker/src/addons/webhooks.ts).
  - `openConnectionWebhook(ctx, connection, { secret })` gives a connection its own address,
    `<WORKER_PUBLIC_URL>/webhooks/addon/<token>`, replacing any it had; the add-on hands it to the service. Only the
    token's hash is kept, and the service's signing secret is sealed (`'generate'` makes one to give it).
  - The route (apps/worker/src/http/addon-webhooks.ts) finds the connection by the address, has the receiver check
    the signature over the exact text that arrived (a 403 keeps nothing) and read what happened, and keeps each
    update once, by the service's own id on that connection (`app.webhook_deliveries`, provider `addon`).
  - The delivery runner hands each one to `handle` with the connection it came in on, with retries, and sets it aside
    while the add-on is off. A service that doesn't sign is kept with `signed: false`: read what changed back from the
    service rather than trusting what was sent.
  - An address that was replaced, or whose connection was let go, is a 404. An add-on hears about its own
    connections through `addon_connection.*` events, and no other add-on does.
- **Campaigns from exact words** (Real Estate round three, step 2): an add-on can start a campaign with its own words
  (`campaign.create` with `words`: `{ text }`, or `{ subject, body }` for an email) through `executeCommandWithin`,
  as the person who clicked. The AI writes nothing; who it picks and leaves out, approval and every consent rule are
  Campaigns' own, unchanged.

## The lifecycle

A person moves an add-on with `addon.install`, `addon.enable`, `addon.disable`, `addon.uninstall` and
`addon.purge`. Each is planned from the catalogue first (`planTransition`), checked again in the database
(`private.addon_move`), and recorded as an event. The worker's `addon.reconcile` job, queued by that event, does
the slow part and proves it:

| State          | What the worker does                                                                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `installing`   | waits for what it requires; makes (or finds again, keeping any name the business gave them) its kinds and types; brings data and settings up a version at a time; `onInstall`; turns it on; `onEnable` |
| `enabled`      | shows its records; `onEnable`                                                                                                                                                                          |
| `disabled`     | cancels its queued jobs and provider messages; hides its records; `onDisable`                                                                                                                          |
| `uninstalling` | the same, then lets go of everything in `app.addon_resources`; `onUninstall`; marks it uninstalled                                                                                                     |
| `purging`      | deletes its data in batches (`private.purge_addon_batch`); marks it purged                                                                                                                             |

Every move ends with `private.addon_verify`: no permission held while off, no job or delivery waiting, its kinds
hidden, nothing held at a provider after uninstalling, and after a purge no rows left, records reduced to their
names and history without its details. The answer is stored on the installation; a move with a failing check isn't
finished, keeps its state and says what's wrong. An hourly `addon.sweep` queues a reconcile for anything unfinished.

What each step does to what it owns:

|           | Its own tables | Its records     | Relationships on them | Core records | Settings | History                  |
| --------- | -------------- | --------------- | --------------------- | ------------ | -------- | ------------------------ |
| disable   | kept           | hidden          | hidden                | untouched    | kept     | kept                     |
| uninstall | kept           | hidden          | hidden                | untouched    | kept     | kept                     |
| reinstall | migrated       | shown again     | shown again           | untouched    | migrated | kept                     |
| purge     | deleted        | names kept only | deleted               | untouched    | deleted  | lines kept, details gone |

**Starting fresh** (`addon.start_fresh`): an owner deletes all of an installed add-on's data and it comes back
empty, in one step, the moves they'd make on the Add-ons page one after another. Like deleting its data, only an
owner may (`addons.purge`, risk 4, typing its name), and not while the business holds its data. The command
uninstalls it and marks the installation (`fresh_by`, `fresh_at`, through `private.addon_start_fresh`); the worker,
once it's uninstalled, deletes its data, and once that's done installs it again as a new generation at this
version, as the owner, and clears the mark. The sweep picks up a start left part way. An add-on offers it on its own
screens (Social Outreach does on its Settings tab); its outside pieces (a browser extension) watch its
`installed_at` to forget what they kept.

**An add-on whose code is gone** (retired: taken out of HandsFreeOS while a business still has it) can still leave:
`addon.uninstall` and `addon.purge` work without its code, and the worker does both by its id. Nothing turns it on
or off again, and it goes by its id, which is also the name an owner types to delete its data.

## The Add-ons page

**Add-ons**, a place of its own at the foot of the web's side menu (beside Ideas and Get help) and under **More** in
the phone app, is for owners and admins (`addons.manage`); nobody else sees it. It was a Settings tab until the owner
moved it (2026-09-28); the old address, `/settings/add-ons`, still leads to it. It has four parts: what the business has (every installation, whatever its state), what it could add
(what HandsFreeOS says is installable here, a paid one with its price and free trial),
Coming soon (what the vote picked, until it can be added), and Vote on what's next (every planned add-on still up
for a vote; see below). A beta or built add-on is offered only to a business HandsFreeOS staff handed it to (a
grant), marked Testing.

- **Both apps say the same thing.** Every word on the page, and the moves each state offers (`addonMovesFor`), come
  from `packages/core/src/addons/words.ts`.
- **Taking something away asks first.** Before turning an add-on off, uninstalling it or deleting its data, the page
  shows `addon.impact`: HandsFreeOS's question about the add-ons that need it (and a button that names them: "Turn
  off both"), what stops, who does less without it, and what it holds here. Deleting data asks an owner to type the
  add-on's name.
- **It follows the worker.** A state on its way (Setting up, Uninstalling, Deleting its data) shows progress and
  offers no move; the page redraws on every add-on event and asks again every few seconds meanwhile. Trouble is
  said in the checks' own words, and only while it's current.
- **Settings.** Its switches are saved one at a time. An add-on's own settings form is `settings` in the web's
  registry, loaded when it's opened and drawn in its own error boundary. A setting that picks people names the
  permission each one needs in `settings.people`: `addon.save_settings` refuses someone newly picked without it, by
  name, and keeps those picked before, so the screen and the Assistant are held to the same rule.

**Home's card.** Now and then Home suggests one add-on that fits the business (`suggestAddon`): only to owners and
admins, only an available, free add-on that `recommendAddons` would name from the business's name, its line of work
and the kinds of records it made for itself, and one card at most. "Not now" quiets every suggestion for that person
for 30 days; "Not interested" never shows them that add-on again (`app.addon_suggestion_dismissals`, each person's
own).

## Paying for an add-on

A paid add-on has a price for the whole business (the owner's picks of 2026-11-17, migration 20261027028500).
Its manifest gives the starting price: `billing: { model: 'paid', monthlyCents, trialDays: ADDON_TRIAL_DAYS }`
(Social Outreach $97 a month; the AI Social Media Content Creator, the AI Sales Coach and Real Estate Agent $47;
Contractor Operations $67 once it's offered). `packages/core/src/addons/billing.ts` holds the rules and every word
the screens, Admin, the Assistant and the emails say about it (`addonPriceOf`, `addonStandingOf`,
`addonStandingLine`, `ADDON_BILLING_WORDS`).

**Admin → Add-on prices** (`/admin/addon-prices`, the owner's ask of 2026-12-03, migration 20261027040200) is where
staff who manage add-ons (`platform.addons.manage`) set the rest, and what they save wins over the manifest
(`platform.addon_offers`, read with `loadAddonOffers`; words and order in `addons/offers.ts`):

- **Who can add it:** Hidden (only businesses given it), On sale (every business's owners and admins) or Stopped
  selling (those who have it keep it, and keep paying). Saved as the override (`addon_offer.set_selling`), so the
  Add-ons page, installing, the Assistant, gifts and the vote's "it's here" email all follow it. On sale is confirmed
  first, and putting one on sale runs the ship check at once.
- **Prices** (`addon_offer.save`): monthly (empty: free), yearly (empty: monthly only), the free trial in days, a
  badge, and a sale: lower prices for businesses that add it while it runs, for their first so many payments or for
  as long as they keep it, until a last day or until staff end it.
- **Businesses already paying keep the price they started at** (the owner's pick of 2026-12-03): a new price is for
  new sign-ups. Each subscription keeps its own `price_cents`, `period`, and a sale's `special_cents` with
  `special_payments_left`; `private.addon_charge_cents` says what a payment charges.
- **Monthly or yearly is the business's pick** (the owner's pick of 2026-12-03): with a yearly price, the web's Add
  dialog asks, and `addon.install` / `addon.enable` take `period`. A yearly one is charged once a year from that day.
- **Giving a free add-on a price** gives every business that has it now a gift ("Had it before it had a price"), so
  nothing of theirs turns off; **making a paid one free** ends what anyone pays for it (`made_free`), with no refund
  (`private.addon_offer_price_moved`).
- **The order:** promoted ones stay at the top of every business's Add-ons list, then the rest, each in the order
  staff drag them to (`addon_offer.promote`, `addon_offer.arrange`, `addonListOrder`).
- **Counts:** using, in a trial, paying (and yearly), behind on a payment, given free, and what the payers bring in a
  month (`private.addon_offer_counts`, leaving out HandsFreeOS's own businesses).
- **The website reads them live** (`GET /public/addons/prices` on the worker, `apps/site/src/lib/addon-prices.ts`);
  `addonPrices` in `apps/site/src/content/site.ts` is only its fallback.

- **On sale only when the owner says.** Until it's on sale only a gift from staff reaches a business. Claude never
  puts an add-on on sale: that's the owner's (or staff's) press on Admin → Add-on prices.
- **14 days free the first time** a business adds a paid add-on, once per business and add-on. Adding one needs a
  card on Settings → Billing & Usage (`addon_needs_card`), even for the trial, and someone who manages money
  (`money.manage`, `addon_billing_not_yours`).
- **Charged monthly (or yearly, when the business picked it) from the day it's added**, to the plan's cards in turn
  (the default, then each backup), whatever the plan's own period. These are not Stripe subscriptions: the worker's hourly sweep (`apps/worker/src/founding/addon-billing.ts`)
  queues each charge that's due, as the plan's own billing does. `app.addon_subscriptions` keeps where each business
  stands, `app.addon_charges` each month paid.
- **A refused charge** marks it past due, emails the owners and admins, and is tried again once a day for 14 days (the
  plan's `PLAN_RETRY_DAYS`); a new card tries again at once. After the last try only that add-on turns off, with
  nothing deleted.
- **Turned off from the Add-ons page,** it runs to the end of the trial or the month already paid, then turns off on
  its own (`addon_billing.stop`); Keep it undoes that (`addon_billing.keep`). Turn off now (or the Assistant, or
  uninstalling) stops charging at once, with no part refund; turning it back on before the paid month is up charges
  nothing more until then.
- **Given free by staff** (`addon_grant.give` with an optional `freeUntil`, the last free day), it costs nothing and
  anything the business was paying stops. When the gift is taken back or its last day passes, a paid add-on the
  business isn't paying for turns off within the hour (its data is kept), unless the business chose **Keep it after
  that** before then, which starts charging on that day. The business is emailed a few days before a trial or a gift
  ends. A practice business counts as given.
- **The phone never shows a price or a way to pay** (App Store rule 3.1.3(f)): a paid add-on that wasn't given free
  says "Add it from HandsFreeOS on the web." in place of Install and Turn on. Turning one off and uninstalling work as
  for any other.
- **Usage it causes** (texts, calls, AI) still comes out of the business's balance, as before.

## Voting on what's next

The catalogue lists every add-on HandsFreeOS plans to build (`planned.ts`: the owner's list of 2026-09-28, without
duplicates or what core already does), each with a category and the groups the list filters by. Businesses vote on
them, and each week's winner becomes Coming soon. Real Estate Agent was already next, so it started as Coming soon.

- **The list** (`addon.roadmap`) is searchable and filters by category and group, sorted by votes or A to Z. The
  search, filters and order are core's (`filterPlanned` and the rest of `roadmap.ts`), so both apps agree.
- **A vote** (`addon.vote`, `addon.unvote`) is the business's, cast by its owners and admins. Votes live in
  `platform.addon_votes` beside the ideas board, with the counts kept by a trigger (`platform.addon_vote_counts`).
- **The week** closes every Sunday at midnight, US Eastern (`nextAddonPickAt`). The worker's `addon_roadmap.week`
  job hands the database the add-ons still in the race (planned, not picked), and `private.close_addon_vote_week`
  picks the one with the most votes into `platform.addon_picks`. With nothing voted for, or a tie, nothing is
  picked: the staff who hold `platform.addons.manage` are emailed and choose on **/admin/add-ons**
  (`addon_pick.choose`; for a tie, among the tied ones).
- **Telling people.** The owners and admins of every business that voted hear by email and on Home (`addon.news`)
  when their add-on is picked, and again when it ships. Shipping is a deploy that makes it `available`: the
  hourly `addon_roadmap.ship_check` (and one soon after the worker starts) writes it down and sends the second
  email. Each email is recorded (`platform.addon_pick_deliveries`), so a retry tells nobody twice.
- **Building one** starts it under its planned id (`pnpm addon:new realestate …`): its manifest replaces the planned
  one in `ADDON_CATALOG`, and its pick and votes carry over.

## Rules worth knowing before changing anything

**The owner's decisions (2026-09-28)** are in the code, not in configuration:

- Turning off or uninstalling an add-on another one needs **asks to turn off both** (`addon_required_by`, answered
  with `include`); installing one that needs another **asks to add both** (`addon_needs`). Nothing moves silently.
  An add-on already arriving isn't asked about again.
- An uninstalled add-on's data is **kept, hidden, until an owner deletes it**; reinstalling restores it.
- Deleting its data keeps **each record's name and every history line**, and drops the rest.
- Turning it off **stops its work and nothing goes out late**: its jobs are cancelled, and when it's back on its
  `onEnable` arms them again from now. Items that came due while it was off wait for a person.
- **Owners and admins** install, turn off and uninstall (`addons.manage`, customizable); **only owners** delete
  data (`addons.purge`, typing the add-on's name), and start one fresh (`addon.start_fresh`, the same).
- The AI **asks only for sensitive steps**: look-ups and risk 0–1 changes run on their own, risk 2–3 wait for the
  person's OK, risk 4 is never offered.
- **Voting on what's next**: one vote per business, on as many planned add-ons as it likes, cast by owners and
  admins; votes never expire and show their counts; every Sunday at midnight, US Eastern, the one with the most
  votes becomes Coming soon, and with no votes or a tie the team chooses; Coming soon stays until it ships; voters
  hear by email and on Home when it's picked and when it ships. Only planned add-ons that nothing in core already
  does are on the list.
- A turned-off add-on's **records are hidden until it's back on**.

**Prices and selling (the owner's decisions, 2026-12-03).** A price change reaches new sign-ups only: a business
already paying keeps what it started at, its period and its sale. A business picks monthly or yearly when an add-on
has a yearly price. Who can add an add-on, and what it costs, is set on Admin → Add-on prices, never by flipping
`catalog.status` in code; nobody but the owner or staff on that page puts one on sale.

**One row per add-on in the side menu (the owner's decision, 2026-10-09).** However many add-ons a business turns on,
each adds one row, named after it with its icon, and its pages (`ui.nav`, each for the people who may open it) open
from that row the way the More group's places do: beside the sidebar on hover or a press, in place in a phone's
drawer. A person who may open only one of its pages gets a row that goes straight there. The row is a place like any
other in the person's menu (`addon:<id>`, `packages/core/src/account/menu.ts`): it moves, hides and goes into a group,
where it's still a row of its own whose pages open from it as they do in the menu: beside the group's flyout on hover
or a press, in place in a phone's drawer, rather than one long list of every add-on's pages (the owner, 2026-11-15).
A menu saved before then held each page as a place of its own
(`addon:<id>:<page>`); it's read as the add-on, where the first of its pages stood. The phone app has no side menu:
an add-on's places are under its name at the top of More. An add-on may put a count on one of its pages, such as
Social Outreach's Needs you: the web registry's `navCount` names the page and a component, fetched the first time
the menu draws the add-on, that keeps its own number and draws it with `MenuCount` (`components/shell/nav-links.tsx`).
It shows on that page in the pop-out, and on the add-on's row while the pop-out is closed; one that's slow or breaks
shows nothing.

**One check, every actor.** The kernel refuses an add-on's operation, and core's operations run by the system for
it, for people, the system, workflows and the AI teammate alike (`addon_inactive`, with the add-on's id in the
details). A command holds a key-share lock on the installation, so a disable waits for commands already running and
nothing starts after it.

**An add-on's permissions exist only while it runs.** They're declared per add-on in `app.role_permissions` and
`app.customizable_permissions`, and `private.permissions_for()` (the one copy of the rules) leaves them out unless
the add-on runs there. Row security, the kernel, the menu, the phone and the AI all read the stored answer, so
turning an add-on off takes it from everyone at once. A business can set them per role and per person like core's.

**Queued work carries its add-on.** `scheduleAddonJob` stamps the add-on and its generation; the job runner cancels
one whose add-on is off or was reinstalled since, before it runs, and one this build has no code for. The webhook
runner sets aside a delivery for an add-on that's off. Core's own jobs pay nothing for either.

**The worker runs several jobs at once.** An add-on's jobs run beside core's and beside each other, so a job must be
safe next to another of its own kind for the same business. A kind that does heavy work inside the worker's process
(making pictures, reading a big file) is named in the worker module's `heavyJobs`: of all heavy kinds one runs at a
time. A job that only waits on the AI or a provider is not heavy; the worker learns by itself which kinds are slow
and keeps places free for quick ones (apps/worker/src/job-runner.ts).

**Events reach an add-on in a job of its own.** An event an add-on consumes queues one `addon.deliver` job per add-on
that runs in the business; each runs on its own with its own retries, as the system acting for that add-on. One
add-on's failure never holds up core's handlers or another add-on's. An event that happens all day and seldom has
anything for the add-on can have a check in its worker module's `wants`: a plain function of the event's payload,
asked before the job is queued, so the ones it would only look at and leave cost nothing. The subscriber makes the
same check itself (Social Outreach's `liveChangedWanted` and `postCheckedWanted`). A delivery that went well keeps its
job row 2 days; one that failed keeps it 30, as any failed job does (the worker's daily sweep, `sweepDeliveries`).

**Core never points into an add-on.** No foreign key from `app` or `platform` into `addon_<id>`; an add-on's tables
reference core and cascade with the business. The catalogue test checks both.

**Add-ons work together only through the kernel** (the owner's decisions, 2026-12-04;
HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md). One add-on reads all of another's shared news, and changes
another's things only by asking it, through what it takes asks for, so its own rules still run. Neither imports the
other's code nor reads its tables (`test/addons/boundaries.test.ts`), so each stays free to change its tables with
`dataMigrations`. What one reads is what the person, or the system, may see there, and a turned-off add-on answers
nobody.

**An add-on names the parts of core it uses; core never names an add-on** (the main offer's plan, docs/main-offer.md).
A part of core that only some add-ons need (the business's main offer, today) is built in core and listed in
`CORE_FEATURES`; an add-on that needs it says so in `uses`, and `manifestIssues` refuses one that isn't listed. Its
capability is current only while an add-on that names it runs (`coreFeatureOn`, `coreFeatureRunning`), its screens ask
that capability, and its commands refuse otherwise, naming the add-ons that bring it (`addonsUsing`). Its data is kept,
hidden, while none runs. An add-on hears it change through core's events under `consumes` (`main_offer.published`),
and shows what it does with it through a panel slot on core's page (`main_offer.panels`): core never reads an add-on's
tables to show how it's used. A new one is a new name in `CORE_FEATURES`, its capability, and the same refusal.

**History says which add-on did what.** The kernel stamps `_addon` and `addon_id` on every event and audit row an
add-on's work causes, so it reads after the add-on is gone, and a purge knows exactly which details to drop.

**The AI sees only what it may use.** An add-on operation that declares `ai` becomes a tool, always behind tool
search, offered only while the add-on runs and the person holds its permission; the runtime refuses any tool it
didn't offer, and the business's ids always go on after the model's arguments. A change that waits for the person's
OK is rehearsed first through the kernel (`rehearseCommand`, rolled back whole), so a card its rules would refuse is
never drawn: the model gets the refusal and says why. A card refused at Confirm says first that nothing was changed.
**The Assistant can do whatever the
person can** (the owner's decision, 2026-10-26): every operation a person runs declares `ai`, or is on its server
module's `notForTheAssistant` with why (what its browser extension sends in, what the add-on's own rules keep from it,
deleting for good). `addonAssistantIssues` holds every add-on to that, a new one from the generator too; a client's
portal, the public pages, the worker's own work and an answer to a search are never a person's to run, so never
tools. So does every worker action a person presses (its own test holds those). Look-ups
the model asks for together run at the same time; changes run one at a time, in order. An operation's `ai.answer`
reshapes what the model reads of its answer (a link its screens build written out whole, the short facts ahead of the
long lists), never more than the person was given, and `ai.outcome` ends a confirmed card in its screen's own words,
with a page to open. A Confirm card's What line is `ai.what` (words, or words from the input) when the description is
written for the model; else the description's first sentence, without the argument names in brackets, and a test
holds every card to naming no tool or argument. `ai.card` draws an operation's Confirm card from what the change would do, read from its
rehearsal (rolled back whole): whose thing it changes, by name, each line as it was and will be, the exact words that
go out as its body, whole (a line is cut short), and a warning for what reaches people; without it the card shows what
the model gave, a line for each part. `ai.fromScreen` puts an id the screen holds on a call that left it out: asked
beside Design Studio's open editor, `design_make_design` gets the open design's `designId` (`withScreenId`), unless the
model set the input it names in `unless` (`newDesign`), so what's on screen is what's worked on whichever way the model
wrote the call; the kernel still checks the id is the business's own. Its server half's `ai.places` says
where its pages are, the way core's places are said, and `ai.lookAlikes` the words it shares with core's pages: both
are told only where it runs, to people who may open it, and name the page a question is asked from (`addonPlaces`,
with `queryIds` for what an id in a page's query holds there, and `view` for a tab one page keeps at `?view=`, as AI
Sales Coach's are). A worker action's `ai` can reshape what the model reads the same way (`answer`), and say an answer
is only any use whole (`whole`, a draft to save as it is), read up to 40,000 characters rather than cut at 16,000.
`ui.settingsPath` is where its business settings are
when that isn't its page keyed `settings`, for the card that saves them. `find_capabilities` answers "can
this business do X" from the capability sets. It suggests an add-on only to people who manage add-ons, at most two,
only `available` ones, and only when nothing the business already has matches as well; it names a planned one only
when asked what's coming, and never as something to install.

**The manifest stays light.** Every signed-in page loads the catalogue (the side menu, the gate, the Add-ons page),
so whatever a manifest imports is in every page's first script, read or not. A manifest imports core's `../manifest`
and `../billing`, and its own `pages.ts` (its pages' names, with no imports of its own): nothing else of the add-on.
What only a server reads is declared on its server half (`AddonServerModule`, `<id>/server.ts`) instead:

- `settings`: the shapes of its settings (`workspace`, the business's; `user`, each person's own). The manifest's
  `settings` says the rest: their version, who may change them, its switches and the settings that pick people.
  `addon.save_settings` and `addon.save_my_settings` check a save against the shape, and refuse an add-on with none.
- `ai`: `places` and `lookAlikes`, which are written from the add-on's own words. The manifest's `ai` keeps the one
  line (`directory`).

The speed audit (Nov 2026) found those two in the manifests, and through them 144 files of the add-ons' words and
rules in every signed-in page: 168 KB of the 1,089 KB (zipped) it loaded first. `test/addons/catalog-weight.test.ts`
names any file a manifest brings in that isn't a manifest or a `pages.ts`, and `addonModuleIssues` holds the server
half to the manifest (a setting the phone keeps is one of the shape's; shapes and places need the manifest's
`settings` and `ai`).

**The web hides what isn't on.** The menu shows an add-on's row only while it runs and the person may open one of its
pages, keeping where the person put it while it's off. Every add-on page opens through `addonPage` (the gate), and a
panel on a core page (`<AddonSlot>`) is loaded only while its add-on runs, inside its own error boundary. Only the
web's registry imports an add-on's folder; a lint rule holds the rest of the web to it. HandsFreeOS support looking at
a business sees its add-ons' pages as it sees core's: read-only (the owner's decision).

## Making an add-on

```
pnpm addon:new pm --name "Property Management" --summary "Properties, units, tenants and leases." --category industry
node scripts/supabase.mjs migration up --local
pnpm --filter @hfos/core exec vitest run test/addons/pm.test.ts
```

That writes its manifest, server half, worker half, first page, migration and test, and a line in each list. It
starts in `development`. Then, as it needs them: kinds of records and relationship types in the manifest (the
worker makes them), operations with `ai` for the Assistant, subscribers and jobs in the worker half (declared in
the manifest too), panels in the web registry, its own tables with `private.addon_table_policies()`, and
`dataMigrations` whenever its data changes shape (bump `dataVersion`).

## Not yet

What's decided but not built, with the owner's decisions (2026-09-28) that shape each:

- **Each add-on's own AI.** Rounds 1 to 6 of HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md are built (briefs,
  reading, asking, hearing; where ideas live, how people answer them, the switch and the cap; the AI runner and
  `brain`; hand-offs between AIs; `ask_addon_ai` behind the Assistant; every built add-on's `brain` and the push for
  urgent ideas). Turning them on (round 7) and the phone's ideas (round 8) are next. No AI idea or answer reaches a
  business yet: staff hold every AI.
- **Downloading a turned-off add-on's records.** Its records are hidden until it's back on, and owners may still
  take a copy; the download isn't built.
- **Add-on workflow steps and triggers.** Workflows can't use an add-on's steps yet. When they can, a workflow
  holding a turned-off add-on's step is held and the owner told, and resumes when it's back (the owner's decision);
  uninstalling pauses those workflows. Today one whose saved steps can't be read is passed over without stopping
  the event (WF-3).
- **Usage prices per add-on.** Usage is counted (`app.addon_usage_events`, refused while off), and an add-on's AI,
  texts and calls come out of the wallet like anything else, but no add-on has a usage price of its own (the
  manifest's `billing.meters`). Monthly prices are built: see "Paying for an add-on".
- **The AI teammate on calls, and asks as the customer.** It uses add-on tools in written conversations (above), not
  yet on a phone call. An ask runs as the person who approves it; running a customer's own portal action as them
  needs a way to prove it's theirs without a device, which isn't built. A multi-step plan isn't confirmed as a whole
  either.
- **Real Estate Agent's later rounds.** Its first four rounds (deals, duties, dates, proof, documents, alerts, the
  duty editor, client updates; the buyer's side and the client's portal; the listing's side, its public pages and
  the seller's portal; reading contracts, contingencies, duty order, linked deals, escalation and Coordinate) are
  built and in beta (docs/realestate.md), and so is its fifth (listing data, e-sign, showings and vendors, on
  connections and a service's updates). Its sixth, the phone and the finish, has its server built (what phones keep,
  holds, check-ins, field notes, the walkthrough and the export); its phone screens wait on their boards. Everyone
  else still sees it as Coming soon.
