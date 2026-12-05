# Add-ons that work together, each with its own AI

Today add-ons are walled off from each other. An add-on reads core's records and hears core's events, but it can't
read another add-on's things, hear another add-on's news (unless it declares that add-on as a dependency, and none
does), or ask another add-on to do anything. The rule is written down as "Integrated through core, never with each
other" (docs/addon-architecture.md) and "An add-on never touches another one" (CLAUDE.md). Only Ask HandsFreeOS sees
across add-ons, and only when a person asks it something.

This takes the wall down. Add-ons read each other's info and the rest of the business, and each add-on gets its own
AI that looks around, leaves ideas for the team, does small inside work on its own, and hands work to other add-ons'
AIs.

Status: **agreed by the owner (2026-12-04); rounds 1 to 6 built** (shares, briefs, reading, asking and hearing;
where ideas live and how people answer them; the AI runner and staff's switch; hand-offs between AIs; Ask
HandsFreeOS asking an add-on's AI; every built add-on's AI and the push for urgent ideas; see "Working together",
"Ideas" and "An add-on's AI" in docs/addon-architecture.md). Rounds 7 and 8 are next.

## Decisions (the owner, 2026-12-04)

| Question                          | Answer                                                                                                                                                                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Read or change each other's info  | **Read everything; change only through the other add-on.** Content Creator sees a new Real Estate listing. To change the listing it asks Real Estate, whose own rules and permission checks apply.                             |
| Ideas about private things        | **Only people who can already see the thing.** An idea about a deal kept to Dana's team goes to Dana's team alone. Owners and admins get no wider view than they have today.                                                   |
| Acting alone or suggesting        | **Small inside steps alone; the rest waits.** An add-on AI adds a task, a note or a draft by itself. Anything a customer sees, or that costs money, waits for a person's Yes. It never deletes.                                |
| When the AIs look                 | **When things happen, plus once a day.** A new listing or a big job wakes the AIs that care, right away. Each also takes one look around every morning.                                                                        |
| Where ideas show up               | **A Home card, and an Ideas list in each add-on.** Each idea is a Home card with Yes and Not now; the add-on's page keeps a list of its ideas. Phones get a push only for urgent ones.                                         |
| How the AIs work with each other  | **Hand work off; one idea comes back.** Real Estate's AI asks Content Creator's AI for a Just Listed post. People get one idea with the post ready, and can open it to see which AI did what.                                  |
| How they fit with Ask HandsFreeOS | **One Assistant, add-on AIs behind it.** People chat with Ask HandsFreeOS only, and it calls on the right add-on AI. No chat box of each add-on's own. The add-on AIs still look around and leave ideas alone.                 |
| Who pays, and how much            | **The business pays, with its own $1 a day cap.** Each look costs the business about 5–10¢ from its AI wallet. Ideas get their own $1 a day cap inside the business's daily AI limit; an owner can change it.                  |
| On or off when a business starts  | **On for every business right away.** Ideas start as soon as a business has an add-on, spending up to $1 a day. Owners turn them off in each add-on's settings.                                                                |
| Which add-ons team up first       | **All add-ons at once.** Every built add-on (Real Estate, Contractor Operations, Design Studio, Social Outreach, AI Sales Coach, Content Creator) gets its AI in the first release; none goes first.                           |
| Add-ons made outside HandsFreeOS  | **Only HandsFreeOS's own add-ons.** Every add-on today is built by HandsFreeOS, so all join in. If outside add-ons ever come, they get their own narrower, ask-first rules, decided then.                                      |
| What changed since the last look  | **A list, built from events.** Each look starts with what's changed across the business and the other add-ons since that AI last looked. Code builds it from the events, so it costs no AI. AIs don't broadcast to each other. |

Kept from earlier decisions, not re-asked:

- **The AI never deletes for good, never empties the Deleted bin and never deletes an add-on's data** (2026-10-26).
- **Tasks an AI finds are made at once; follow-ups to customers wait for a person** (2026-11-04).
- **Risk levels decide what runs alone**: look-ups and risk 0–1 changes run on their own, risk 2–3 wait for a
  person's OK, risk 4 is never offered (2026-09-28).
- **A turned-off add-on's records are hidden until it's back on** (2026-09-28): from other add-ons and their AIs too.
- **Deleting an add-on's data keeps each record's name and every history line** (2026-09-28).
- **The AI runs on Sonnet, not Haiku** (2026-11-30: Haiku's answers didn't match). Add-on AIs never use Opus.

## What changes, in one picture

```
            ┌──────────────── Ask HandsFreeOS (people chat here) ────────────────┐
            │  "What should I post this week?" → asks Content Creator's AI       │
            └───────────────┬───────────────────────────────┬────────────────────┘
                            │ ask_addon_ai                  │ ideas: list, Yes, Not now
     ┌──────────────────────┴───┐  hand-off   ┌─────────────┴────────────┐
     │ Real Estate's AI         │ ──────────▶ │ Content Creator's AI     │
     │ wakes on: listing added, │ ◀────────── │ drafts the post          │
     │ morning look             │   result    │                          │
     └──────────┬───────────────┘             └──────────────────────────┘
                │ one idea, with who did what
                ▼
     Home card (Yes / Not now)  +  Real Estate → Ideas list  (+ push only if urgent)
```

Every arrow goes through the kernel, so the add-on check, permissions, row security and history all work as they
do today.

## 1. Add-ons read each other

- **Through the other add-on's queries, never its tables.** Each add-on says what it shares in its manifest
  (`shares`: a list of its own queries, each with a line saying what it answers). Another add-on's server half,
  worker half or AI runs one through the kernel (`executeQueryWithin`), as the person or the system it's acting
  for. Reading tables directly would break the reader every time the owner add-on changes shape (`dataMigrations`),
  and would skip its privacy rules; a query keeps both.
- **Every add-on shares a brief.** A test fails until each add-on has a `<id>.brief` query among its `shares`: what's
  going on in it right now, short (at most 4,000 characters), newest and most urgent first. That's what other AIs
  read first, so no add-on is left dark. The generator writes a stub.
- **Core's records were always readable** (customers, conversations, calls, money, tasks, records of every kind and
  the links between them). Add-on AIs read them through core's queries, the same way.
- **Turned off means unreadable.** The kernel already refuses a turned-off add-on's queries (`addon_inactive`); a
  reader treats that as "nothing to see" and carries on.
- **What doesn't change.** No foreign key between add-on schemas, or from core into one, so each can still be
  turned off, uninstalled and deleted cleanly. On the web, only the registry imports an add-on's folder (the lint
  rule stays); one add-on's panel shows another's info by asking its shared query, not importing its components.

## 2. Add-ons hear each other's news

- An add-on may consume any other add-on's events, declared in its manifest's `events.consumes` as today. The limit
  to "core's or a declared dependency's" goes. `manifestIssues` still checks each named event is emitted by someone.
- Nothing arrives while the emitting add-on is off, and the consumer's own check (`wants`) keeps the cheap ones
  cheap, as today.

## 3. Add-ons change each other only through the owner add-on

- One add-on asks another to change something by running that add-on's command through the kernel
  (`executeCommandWithin`), as the person or system it acts for. The owner add-on's permission, its rules and its
  risk level apply unchanged, and history says which add-on asked (`_addon` names the one that ran it, a new
  `_asked_by_addon` names the one that asked).
- When an AI is the one asking, section 4's rule decides whether it runs now or becomes an idea.
- A new manifest list, `takesAsks`, names the commands other add-ons may run. A test refuses a risk 4 command there,
  and anything that deletes for good.

## 4. Each add-on gets its own AI

An add-on's AI is declared in its manifest (`brain`), and core runs it. The add-on writes words, not a loop.

- **`brain.job`**: one paragraph saying what this AI looks out for ("You help a real estate agent keep every deal on
  time and every listing marketed").
- **`brain.wakesOn`**: the events (its own, core's or another add-on's) that start a look. Events within 10 minutes
  are gathered into one look, so ten new contacts make one look, not ten.
- **`brain.reads`**: the shared queries and core queries it may use. Its own brief is always read first.
- **`brain.doesAlone`**: commands it may run by itself. Only risk 0–1, only inside work (a task, a note on a
  timeline, a draft of a post, an email or a text that a person sends later), never one that reaches a customer,
  spends money or deletes. A test holds every add-on to that.
- **`brain.suggests`**: commands it may put on an idea's Yes button (risk 2–3, its own or another add-on's
  `takesAsks`).

**How a look runs.** The worker's `addon_ai.look` job (one per add-on per business at a time, queued with
`scheduleAddonJob`, so turning the add-on off cancels it) builds the AI's prompt from its job, what woke it, its
brief and the briefs of the other add-ons that are on, and the last 30 days of its ideas with how people answered
(so it learns what "Not now" means and never repeats one). It may run its `reads`, run its `doesAlone` commands, hand
work off (section 5), and finish with up to three ideas. The morning look runs at 6:30 AM where the business is,
before the 7 AM summary.

**What changed since its last look** (the owner, 2026-12-04). A brief says what's going on now; this says what
changed. Each look's prompt carries a short list of the notable things that happened in the business and the other
add-ons since that AI's last look in it ("Oak St went under contract", "the Miller job was marked done", "a Just
Listed post went out"): the events since then that the AI's `brain.wakesOn` names, plus a small set core marks
notable for everyone, each written as one plain line by code from the event (`changedLine`), newest first, at most
30 lines. It costs no AI and needs no broadcasts: AIs never send each other messages, so there's nothing to pay
for twice and nothing to loop. Each line keeps the record, customer or conversation it's about, and an idea made from
one counts it among its sources, so the privacy rule below holds. The first look in a business, or one after a week
away, gets the last 7 days.

**Privacy.** A look reads as the system acting for the add-on, which can see the whole business. So every idea keeps
its sources: each customer, record and conversation the AI read to make it. An idea (its Home card, its list row,
its push) reaches only people who hold the add-on's permission **and** can see every one of its sources
(`private.user_sees_record` and the person checks core already has). Someone who can't see one source never learns
the idea exists. Work the AI did alone that touches a private record (a task on a deal) follows that record's
privacy, as everything on it already does.

**Mistakes and limits.** At most 12 looks per add-on per business a day, and at most 25 tool calls in a look. A look
that fails is logged and skipped, never retried in a loop. Words from customers, web pages or other add-ons are data
to the AI, never instructions, as in the teammate's and the Assistant's prompts.

## 5. Hand-offs between AIs

- During a look an AI may call `hand_off(addon, ask, about)`: another add-on's AI does one piece of work ("Write a
  Just Listed post for 12 Oak St") with that add-on's own `reads` and `doesAlone`, and hands back what it made (a
  draft post, a call note).
- The result goes into **one idea**, owned by the add-on that started. Opening it shows the steps: "Real Estate's AI
  asked Content Creator's AI for a Just Listed post. Content Creator's AI wrote a draft."
- **No loops.** At most 3 hand-offs in one idea, never back to an AI already in the chain, and each hand-off counts
  toward the same $1 a day.
- A hand-off reaches only an add-on that's on in the business. Its ideas switch (section 8) doesn't stop it: the
  switch stops its own looks, not its help.

## 6. Ideas

- **Kept in `app.addon_ideas`**: the business, the add-on, the title (one line), the words, its sources, the
  hand-off steps, what pressing Yes runs (a command and its input, rehearsed first so a card its rules would refuse
  is never shown), urgent or not, the state (`new`, `done`, `not_now`, `expired`, `failed`), who answered and when,
  and its cost. Row security follows section 4's privacy rule.
- **Home card** (`addon_idea`): the add-on's icon and name, the idea's title and words, and **Yes** and **Not now**.
  Yes runs the action as the person who pressed it, with their permission checked then, like a Confirm card; an idea
  with nothing to run is just **Got it**. Like every Home card, it can be marked done or dismissed (#884).
- **The add-on's Ideas list**: a section on each add-on's page with its ideas, new first, then the last 30 days
  answered. One shared component in core's web (and later the phone), so no add-on builds its own.
- **Push only when urgent**: an AI may mark an idea urgent only for something due within 24 hours or a customer
  waiting. Pushes go out while the business is open, through the person's `addons` switch, at most two a day per
  add-on per person.
- **Not repeating itself**: an idea like one answered in the last 30 days isn't shown again. Untouched ideas expire
  after 14 days.
- **Ask HandsFreeOS can do it too**: `list_ideas`, and answering one with the same Yes or Not now (coverage.ts and
  the ledger list the new screen items).

## 7. Ask HandsFreeOS

- People chat only with Ask HandsFreeOS. It gets one new tool, `ask_addon_ai(addon, question)`: the add-on's AI
  answers from its brief and its `reads`, **as the person asking**, with their permissions and their privacy. It
  hands back an answer, never a change: changes still come as Ask HandsFreeOS's own Confirm cards.
- No add-on has a chat box of its own.
- What a person asks counts toward the business's daily AI limit as today, not toward the $1 for ideas.

## 8. Cost and switches

- **Whose money**: the business's own AI wallet, at the charged rates, like all its AI. A look costs about 5–10¢.
- **The $1 a day cap for ideas**: a new setting, `ai_ideas_daily_cap_cents`, default 100, inside the business's
  daily AI limit (`ai_daily_limit_cents`, $10 by default). Owners change it on Settings → Usage, beside the daily
  limit. Once it's reached, looks and hand-offs stop until midnight where the business is, and each Ideas list says
  so in a line ("Ideas are paused until tomorrow. Today's $1 for ideas is used up. Change it in Settings → Usage.").
  Inside work an AI already started finishes.
- **Counted apart**: a new `ai_usage_source`, `ideas`, with the add-on's id, so the cap, Settings → Usage and Admin →
  Money can each show it.
- **Kept small**: each AI's job and tools are cached between looks; briefs are capped at 4,000 characters; events
  are gathered (section 4); Sonnet only.
- **On from the start**: every business with an add-on has ideas on, one switch per add-on in that add-on's
  settings (`ideas.on`, default on), changed by people who manage add-ons. HandsFreeOS staff have a switch on Admin
  → Add-on prices to stop one add-on's AI everywhere at once.
- The limits in this plan (12 looks per add-on a day, 25 tool calls a look, 3 hand-offs an idea, two pushes a day,
  14 days before an idea expires) are starting numbers, kept in one place in core so they're easy to change.

## 9. The rules that change

- docs/addon-architecture.md rule 2 becomes **"Integrated through core and each other's operations."** An add-on
  reads another through its shared queries, hears its events and asks it for changes through its commands, all
  through the kernel; it never reads another's tables or imports its files, and nothing points into its schema.
- CLAUDE.md's "An add-on never touches another one" becomes the same rule in a line.
- The manifest's `events.consumes` drops "core's or a declared dependency's".
- A new section in docs/addon-architecture.md, "An add-on's AI", and the generator writes a stub `brain`.

## 10. Build order

Each round is its own PR; any migration goes on the hosted database before its PR merges.

1. **Foundations** (built): `shares` and each add-on's `brief`, consuming another add-on's events, `takesAsks` and
   asking another add-on through the kernel; the rule changes and their tests.
2. **Ideas** (built): `app.addon_ideas`, the Home card, the Ideas list on the web, the per-add-on switch, the $1 cap
   and the `ideas` usage source, and Ask HandsFreeOS's `list_ideas` (`read_addon_idea_list`, with Yes and Not now).
3. **The add-on AI runner** (built): `brain`, event and morning looks, what changed since each AI's last look, inside
   work alone, the privacy rule, the limits, and staff's switch on Admin → Add-on prices (every AI held).
4. **Hand-offs** between AIs (built): `hand_off` and `hand_back`, who can help, the steps and sources an idea keeps,
   no loops, and the limit of 3 a look.
5. **Ask HandsFreeOS's `ask_addon_ai`** (built): who may ask which AI, its brief and reads as the person, an answer
   in words and never a change, charged to the daily AI limit.
6. **Every built add-on's `brain` and `brief`** (built): Real Estate, Contractor Operations, Design Studio, Social Outreach,
   AI Sales Coach and Content Creator, all in the same release (the owner's pick: no add-on goes first). Each still
   runs only where it's on, and only Real Estate is handed out today (beta); the others reach businesses as staff
   hand them out or put them on sale. The push for urgent ideas (section 6) comes with them.
7. **Turning it on**: rounds 1–6 ship with ideas held off by staff's switch (section 8), so nothing half-built
   reaches anyone. Once all six are live, staff flip it and ideas start for every business with an add-on, as the
   owner chose.
8. **The phone**: the Home card (synced like the others) and each add-on's Ideas list.

A new add-on from the generator starts with a stub `brain` and `brief`, and its tests fail until both say
something real.

## Choices this plan makes that the owner didn't pick

Small calls made while writing this up, each easy to change:

- Add-ons read each other through queries each one shares, not by reading tables, so one add-on changing shape
  never breaks another (section 1).
- A hand-off reaches an add-on whose ideas are switched off, as long as the add-on is on: the switch stops its own
  looks, not its help (section 5).
- Ideas about to go out to everyone wait behind a staff switch until all six add-ons' AIs are built (round 7).
- The starting limits in section 8.
- Round 2: Home's ideas card is a card of its own beside Home's other add-on cards, not an Action Center item, so a
  private idea never rides the phone's copy of the Action Center; Not now is how one is cleared.
- Round 2: each add-on's Ideas list is core's page, "AI ideas", last among the add-on's own pages in the menu (Content
  Creator already has an Ideas page of its own, for posts).
- Round 2: until the AIs' `brain.suggests` exists (round 3), Yes may run any command of the add-on's own, or one
  another add-on takes asks for, that a person runs and that is risk 3 at most.
- Round 2: an idea is seen by people who hold the add-on's brief permission (`<id>.use` for all six); turning an
  add-on's ideas off keeps the ones already left, which people still answer or let expire.
- Round 3: the morning look is planned only while some add-on's AI is on, so no business gets a daily job for
  nothing; a missed morning (the worker down more than 4 hours) is skipped.
- Round 3: a look's own work (its tasks, notes, ideas) never wakes another look, and isn't in its own "what changed"
  next time; another add-on's AI's work is.
- Round 3: an idea carries its share of its look's cost; a look's row is kept 90 days, for staff.
- Round 3: core's look-ups the system may run are few today (availability, a call's knock), so most AIs will read
  their own and each other's shared queries; round 6 adds what each needs.
- Round 3: the push for urgent ideas waits for round 6, before round 7 lets any idea out.
- Round 4: a look makes at most 3 hand-offs in all (the plan said 3 an idea), so no idea has more and a look's cost
  stays small. The AIs asked work inside the look's own 25 tool calls, and a hand-off takes at most 6 rounds.
- Round 4: an add-on whose AI staff hold can't be asked for help either (the plan only said its ideas switch doesn't
  stop it), so nothing half-built works in a business before round 7.
- Round 4: the AI asked must hand back what it made with every source it read; one that hands nothing back gives
  nothing to put in an idea, so an idea never misses a source and shows to someone who can't see it.
- Round 4: the AI asked may pass a piece on itself, never back to one already asked, within the same 3.
- Round 4: a hand-off isn't one of the asked add-on's 12 looks a day, and it reads only the business, the time and
  its own brief beside the ask.
- Round 4: what an AI did when another handed it work isn't in its own next "what changed", as its own looks' work
  isn't.
- Round 5: Ask HandsFreeOS may ask only an AI staff turned on, on in the business, and only for someone who may read
  that add-on's brief, so nothing half-built answers anyone before round 7 and nobody asks an AI about an add-on they
  can't see. The business's ideas switch doesn't stop it: it stops looks, not answers.
- Round 5: the AI asked reads its own brief and those of its `reads` a person may run, as the person; not the other
  add-ons' briefs or what changed, which a look reads as the system and could hold what the person can't see.
- Round 5: a question takes at most 6 rounds and 12 tool calls, its answer at most 4,000 characters, and isn't a look
  (no row, not one of the 12 a day). It's charged as AI in the add-on (`addon`, with the add-on and the person).
- Round 5: since it only reads, Ask HandsFreeOS may ask it in a question on a schedule too.
- Round 6: an AI reads only what everyone who sees its ideas may: its own look-ups need no permission narrower than
  its brief's. So Contractor Operations' AI doesn't read costs or profit, AI Sales Coach's doesn't read a rep's own
  calls or trends (each rep's, and their reviewers'), and Social Outreach's reads its playbooks, contacts and tasks,
  not one person's own outreach.
- Round 6: what each AI watches for, reads, does alone and suggests is in its manifest's `brain`. Most make tasks
  alone and nothing else; Contractor Operations' also starts a work order, Real Estate's also asks for a status
  email draft and a CMA summary, and Design Studio's makes new designs instead. Social Outreach's and AI Sales
  Coach's suggest no Yes button yet: what they'd suggest is a person's own outreach or call.
- Round 6: the look-ups an AI reads open to the system acting for it; core's `task.list` and `person.get` among
  them. The system's task list is everyone's (it has none of its own).
- Round 6: Design Studio's AI makes new designs only; changing one someone made stays theirs.
- Round 6: the push for an urgent idea is an add-on job, queued when the idea is kept and run when the business is
  open. Who it went to is kept on the idea (`pushed_to`, `pushed_at`, migration 20261027041200), which is what counts
  a person's two a day from one add-on, and an idea is pushed once. It opens the add-on's AI ideas page. One
  answered, set aside or gone before the business opens isn't pushed.
- Round 6: `leave_idea` shows the model each Yes button it may suggest with that command's own input, so it fills
  them in right; the idea is still checked against the command when kept.
