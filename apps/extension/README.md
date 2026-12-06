# HandsFreeOS Social: the browser extension

The extension that works beside a person on Facebook, and on LinkedIn, Instagram, Alignable, Threads and X once they
turn each on, for the Social Outreach add-on (docs/outreach.md). It connects to HandsFreeOS only for businesses that have that add-on on.

**This is a test build (0.112.0), and a bare one** (decisions 43, 59 and 72 in docs/outreach.md). Everything is set
and started in HandsFreeOS; the extension does the work on Facebook. Its side panel shows progress and activity only:
signing in, what it does next with today's steps and **Start my day** and **Stop for today**, how many things need
you in HandsFreeOS (with a link there), each network's line, what it did today, and a link to HandsFreeOS. Needs you
itself, with its messages, chats and buttons, is in HandsFreeOS on the web and the phone.

Signed in, it notes the friend requests, likes, comments and messages you send yourself, with the group you found
each person in, and your answers to friend requests. In the Facebook tab in front of you it reads Facebook's
warnings, and, as your settings say, the chats you open and the posts in a group as you scroll. It works your list
for today on its own, as far as you let it. And it does what you ask of it from Social Outreach's Friends, Groups,
Chats and Today tabs (and the phone's Groups and Chats screens): getting your Facebook file and bringing it in, saving your friend requests, friends list,
groups and their members, finding groups and posts, reading your chats for the AI, checking your friends for good
fits, cancelling old friend requests and unfriending the people you tick, and looking someone up before the AI drafts
to them. It stops for the day on any
Facebook warning, and tells HandsFreeOS what it's doing, so the app shows it live. Its icon shows how many things
wait for you, and Chrome's pop-ups tell you of new ones, as your phone does; a click opens Needs you in HandsFreeOS at
the thing it told of.
It never sends a message you haven't OK'd, and never clicks, scrolls or changes a page but for what you asked or let
it do.

On LinkedIn, once you turn it on in HandsFreeOS, it notes the invitations to
connect, likes, comments and messages you send yourself, and your answers to invitations; it tells HandsFreeOS who
wrote back, and stops on LinkedIn for the day on any LinkedIn warning. Since 0.40.0 it also does what you ask of it
there from HandsFreeOS, at a person's pace in a tab of its work window: saving your connections and invitations,
checking your connections for good fits, reading your chats, looking someone up before drafting, reading your profile
and putting your headline in, withdrawing the old invitations you tick, and finding posts with LinkedIn's post search.
Since 0.41.0, once you let it and start your day on LinkedIn, it works your LinkedIn list on its own too, beside
Facebook's and never waiting on it (below, "On its own on LinkedIn"). Since 0.42.0 it gets LinkedIn's copy of your
data (your connections, invitations and messages) and brings it in, as it does Facebook's file. Since 0.43.0 it
puts your helpful post up on your own LinkedIn feed, once you OK it or on its own if you let it, and reads who
engaged with it. Since 0.44.0 its panel no longer lists Needs you or its chats (decision 72): it says how many
things need you, and you OK, change, skip and carry on in HandsFreeOS. Since 0.46.0 its LinkedIn readers and the
steps it notes there are tuned from the owner's page outlines of 16 Oct 2026, his feed and his own profile in
LinkedIn's newer layout (below, "What it reads" and "What it notes"); they still read the older one. Since 0.95.0 it
reads who reacted to and commented on the good posts its search found, and reads each one's profile for the AI's
check before anything is done for them (below, "From 0.95.0").

## The networks

Each network is a kit (`src/networks/`; HANDSFREEOS_SOCIAL_NETWORKS_IMPLEMENTATION_PLAN.md, "How it fits: one
add-on, a kit per network"):
its network from core (`NETWORKS` in `packages/core/src/addons/outreach/networks.ts`: its name, the start of its links,
the shapes of its ids), its sites as Chrome's match patterns, what kind of page an address is, its readers and
warnings, `workUrl`, noting your steps there, what to look at as you go, and the page outline (`src/networks/kit.ts`).
A tab's kit is found by its address (`kitOf`), so the tab reads and notes by its own network's rules, and the
background takes a tab's notes only from a network it knows, as that network's. What differs from one network to the
next is in its kit, never in an `if`.

| Network   | Folder                    | From install? | What it does there                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------- | ------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Facebook  | `src/networks/facebook/`  | Yes           | Everything below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| LinkedIn  | `src/networks/linkedin/`  | Yes           | Reads its pages, notes your steps and who wrote back, looks for its warnings, does what you ask, and works its list on its own once you let it, and finds people by topic: who reacted to and commented on good posts its search found, each checked by the AI first (0.95.0)                                                                                                                                                                                                                                                                                                                                                                  |
| Instagram | `src/networks/instagram/` | Yes           | Reads its pages (0.80.0), notes your steps there, saves your followers and unfollows the ones you tick, checks them, reads your chats and looks people up (0.81.0), works its list on its own once you let it (0.82.0), and grows it from your area's hashtags and places and your notifications (0.83.0); its **Check Instagram** (0.58.0) tries each step up to its last press; it puts your bio in (0.62.0), and your username and name in its Accounts Center (0.94.0); from 0.95.0 it looks at your playbooks' own hashtags, reads who liked and commented on good posts, has each checked by the AI first, and posts the comments you OK |
| Alignable | `src/networks/alignable/` | Yes           | Reads its pages, notes your steps, does what you ask, works its list on its own once you let it (0.77.0), and reads your chats (0.84.0); **Check Alignable** reads its pages at /biz; from 0.95.0 it searches for businesses like your clients, reads your groups and joins good ones, has everyone found checked by the AI first, and posts the comments you OK                                                                                                                                                                                                                                                                               |
| Threads   | `src/networks/threads/`   | Yes           | From 0.137.0 (decision 163): searches its newest posts on your topic every hour and posts the comments you OK, reads replies to them, warms up the good fits it finds (likes, then a follow), saves your followers and unfollows who didn't follow back; **Check Threads** reads its pages, pressing nothing. From 0.141.0 (decision 167) it messages as on Instagram: a first message once they follow back, follow-ups, and answers to whoever writes back, with your messages kept open and read every minute                                                                                                                               |
| X         | `src/networks/x/`         | Yes           | From 0.137.0 (decision 163): the same as Threads, on X; **Check X** reads its pages, pressing nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

**A network that's off runs nothing, reads nothing and shows nothing** (`src/networks/on.ts`). Two things say a network
is on, and both must:

- **HandsFreeOS:** you turned it on in your settings, and your business allows it (`rules.networksAllowed`), as the
  extension follows them (`src/hfos/follow.ts`). Signed out, Facebook stays on, as it always was, and any other network
  is off.
- **Chrome:** every network's sites are the extension's from install since 0.88.0 (decision 85): LinkedIn's
  (`https://www.linkedin.com/*`), Instagram's (`https://www.instagram.com/*`) and Alignable's
  (`https://www.alignable.com/*`), as Facebook's always were, so nothing asks you to allow one. From 0.94.0 Instagram's
  Accounts Center (`https://accountscenter.instagram.com/*`) is one too, where your Instagram username and name are
  changed (docs/outreach.md, decision 89): reloading the build grants it, with nothing asked. It isn't counted in
  whether Chrome lets the extension on Instagram (`granted` in `src/networks/scripts.ts`), so someone who keeps the
  extension to some sites in Chrome still has Instagram on; Put these in then hands the username and name over,
  saying to allow accountscenter.instagram.com under the extension's **Site access**. Each one's script is still
  registered only while it's on in HandsFreeOS, so the extension never runs on a site you don't use. If you take a
  site back under the extension's **Site access** in Chrome, the panel says so in a line with **Allow on LinkedIn**
  (or Instagram, or Alignable), which asks Chrome (Chrome asks only from your own click). Before 0.88.0 they were
  optional host permissions, asked for with that button once each was turned on. From 0.137.0 (decision 163) Threads'
  (`https://www.threads.com/*`, and its old threads.net, with or without `www.`) and X's (`https://x.com/*`, and
  twitter.com and their `mobile.` sites) are the extension's from install too: reloading the build grants them.

**A network still looked at** (Instagram and Alignable, decision 78) is read only for its Check, from one reader for
both (`src/networks/looking/`) and each network's site (its addresses, its own words, its warnings and the buttons each
step needs: `src/networks/instagram/site.ts`, `src/networks/alignable/site.ts`). Its script notes none of your steps
and reads nothing as you go but its warnings; HandsFreeOS asks it nothing but its Check (`src/jobs/looking.ts`) and,
on Instagram, reading and writing your own profile (decision 80): its bio on its Edit profile form, and from 0.94.0
its username and name on Instagram's Accounts Center (decision 89). The Check
reads its main pages and sends a problem report of each with its outline, and looks for each step's button, pressing
none: Instagram's bio box and Submit, Follow, Message, Like and the box to comment in; Alignable's Connect, Message,
Recommend, Like and a box to comment in (and from 0.101.0 the box to start a post). Check Alignable opens the places Alignable's own menu leads to by their words,
never one that signs out, pays, invites, deletes or changes settings. From 0.66.0 (stage 6 of the partners plan) it
then opens what Alignable's steps and Find partners are built from next: your town (from your business's address), a
search for businesses, a forum question a page linked to, your connection requests (My Network's Requests) and a chat
with one of your connections (a connection's Message), writing nothing. Connect isn't opened: its link may send the
request. Each is built out from what its Check sends back. From 0.67.0 Alignable has readers of its own
(`src/networks/alignable/read.ts`), built from that Check's outlines: a search's businesses, your connections, the
posts on a group's page (a town opens at its own group, `/groups/<town-st>`), a forum question's answers and its box,
a business's page (its pitch, About Us, ideal customer and ideal partner) and Messages. Each of the Check's notes says
how many of each they found, never what they say, so the next Check shows whether they read the real pages. 0.68.0
reads My Network's Requests too, waits for your town's posts to load, and presses About Us's Edit on your profile,
where Alignable opens its editor, closing it with nothing written. From 0.69.0 it notes your own steps on Alignable as
you take them (`src/networks/alignable/actions.ts`), as on Facebook and LinkedIn: a Connect (which on Alignable makes
the request at once), a post's or an answer's Like, Send in a forum question's box or a reply's, and a message, each
to the business it's for by Alignable's id for it. It never keeps what a comment or a message says. From 0.70.0
Check no longer presses About Us's Edit: Alignable emails you a code before it lets you change your profile, so
each press sent you an email. It reads that code's box when it's open, for HandsFreeOS to ask you for the code.
From 0.71.0 Get ready reads your Alignable profile for the AI's check, and **Put this one in** puts the About Us the
AI wrote on it: Alignable's Edit asks for the code it emailed you, your phone says to look in your email, you type it
in HandsFreeOS, and the extension puts it in and goes on (`src/networks/alignable/own-profile.ts`, decision 82).
From 0.72.0, when no code comes in 30 minutes, it hands the step over with "No code came in 30 minutes" rather than
failing it: HandsFreeOS asks you to **Try again**, and when you do, it opens your profile again and presses Edit, so
Alignable emails a new code (`src/jobs/looking.ts`).
From 0.73.0 it takes Alignable's asks from HandsFreeOS too (partners stage 6c, part 4; `src/jobs/alignable/`):
**Save my connections** opens My Network, switches it from Ally's picks to all your connections, reads them to the
end and saves them; **Check my connection requests** saves the ones you've got from its Requests; **Check my
connections** and **Research** open each business's page and read it for the AI's check, 30 a day to start; and a
look-up reads a business's page before the AI drafts to it. It presses nothing on Alignable but My Network's tab of
all connections and a list's own Show more. Check Alignable also opens a chat with messages in it from Messages'
side, so its chat reader can be built from that next: it's built from the owner's Check of 21 Oct 2026 (0.84.0,
below).
From 0.74.0 **Find posts in your town** opens your town's page on Alignable (the town in your own profile's address),
reads a few screens of its posts and forum questions, and sends them for the AI's check
(`src/jobs/alignable/posts.ts`). It presses nothing there.
From 0.75.0 it notes a recommendation you write on Alignable, once its page sends what you wrote, to the business it's
for (`src/networks/alignable/actions.ts`), and Check Alignable opens a recommendation's page, never sending it.
From 0.76.0 reading your Alignable profile counts the recommendations it shows, for Get ready's "at least 5".
From 0.77.0 it works your Alignable list on its own once you let it and start your day there (below, "On its own on
Alignable"): warm-ups, connection requests and the messages you OK, with Find partners among its once-a-day jobs.
Comments, forum answers and recommendations stay yours.
From 0.78.0 it reads your Alignable notifications once a day for who liked, commented on or recommended you, and sends
them as warm leads (`src/jobs/alignable/engaged.ts`). It presses nothing there.
From 0.79.0 Check Instagram also opens your followers, a hashtag, a place, your notifications and a chat, and reads
each, pressing nothing, so Instagram's readers can be built from what they show (`src/networks/instagram/read.ts`).
From 0.80.0 Instagram works by hand, as Alignable did before its runner (the Instagram plan's parts 10 to 12):

- **Its readers** (`src/networks/instagram/read.ts`): someone's profile (their name and username, whether you follow
  each other, their followers and latest posts), your followers in the box over your profile (whether you follow each
  back), a post (who posted it, its caption, likes, comments and place), a hashtag's and a place's posts, your
  notifications (who followed you, liked or commented), your messages (each chat, whose last line, which box) and a
  chat (who it's with, its messages, a request to Accept). The profile and the post are built from the owner's outlines
  of 18 Oct 2026; the rest from Instagram's usual markup, tuned from his Check of 21 Oct 2026 (0.84.0, below). Check
  Instagram opens a chat by its row now, as its chats aren't links.
- **Your own steps there** (`src/networks/instagram/actions.ts`): Follow or Follow Back (noted once the button says
  Following or Requested), a post's Like, a comment sent from a post's box and a message sent in a chat, each to the
  account by its name in Instagram's address. Never what you wrote, and never a step to yourself.
- **Save my followers** (`src/jobs/instagram/`): opens your account from Instagram's menu, then your followers, reads
  the box a screen at a time at a person's pace and saves them; someone you followed who's among them has followed
  back, which HandsFreeOS counts as accepting. From 0.85.0 it reads only your newest followers, and then looks at the
  accounts you followed for who follows you back (below, "From 0.85.0"). It presses nothing but, from 0.84.0, your
  account's count of followers, once, when Instagram doesn't open the box from its address.
- **Unfollow the ones you ticked**, those who didn't follow back in your business's wait (3 weeks to start), 20 a day
  at most, in a tab you can see: their Following, then Unfollow in its box, each by its own words. Until 0.97.0 nothing
  was unfollowed on its own; from 0.97.0 it unfollows on its own once a day, as you choose (below, "Tidying up on its
  own").

From 0.81.0 it takes the rest of Instagram's asks from HandsFreeOS (the Instagram plan's part 13; `src/jobs/instagram/`),
in a window of its own at a person's pace, pressing nothing but a chat's row in your messages:

- **Check my followers** and **Research** (`checks.ts`): opens each account HandsFreeOS names, checks it's theirs by
  the name in its address, and reads its header (their name, what they do, their bio, how many follow them) and what
  Instagram says their latest posts show, for the AI's check, 20 a day to start (its kit's `checksPerDay`).
- **Read my chats** (`chats.ts`): opens your messages (/direct/inbox/), presses each chat's row in the list beside them
  by the name it shows (Instagram's rows aren't links), and sends each one-to-one chat's latest messages as
  Instagram's, with its id from its address, scrolling the list for more. It notes who wrote last: a chat whose last
  message is theirs goes to HandsFreeOS (`outreach.replies.note`), as a tab of yours does as you go (below, "Who wrote
  back"). Group chats and your Requests box are left alone.
- **Draft a message** (`lookup.ts`): their account read before the AI drafts to them, one page, then the window closes.
- Save my followers and Unfollow, and your own profile read and its bio put in, as before.

From 0.82.0 it works your Instagram list on its own once you let it and start your day there (below, "On its own on
Instagram"): warm-ups, follows and the messages you OK, with your newest followers, the checks, your chats and Find
partners among its once-a-day jobs. Comments stay yours, and unfollowing until 0.97.0.

From 0.83.0 it grows your Instagram list (the Instagram plan's part 15), once a day among those jobs: a look at a few
of your area's hashtags and the places their posts were tagged at, whose posts go for the AI's check (a good one's
author gets a like, then a follow), and your notifications read for warm leads (whoever followed you is followed back;
whoever liked or commented gets a like back, then a follow). Find partners also reads the hashtag of its words and the
accounts Instagram suggests. Below, "On its own on Instagram".

From 0.84.0 its Alignable and Instagram readers are tuned from the owner's Checks of 21 Oct 2026 (docs/outreach.md,
decision 78, "His Checks of 21 Oct 2026"), each built from his outlines' structure, never their words:

- **Alignable's chats** (`src/networks/alignable/read.ts`): an open conversation's messages, each a `rel-card-message`
  between its header and its box. Theirs starts its row with their picture in a link to their business, then who and
  when; your own ends it with a picture alone. Each is kept as yours or theirs, what it says and when, the latest 20,
  with who wrote last, as Instagram's chats are. **Read my chats** works on Alignable (`src/jobs/alignable/chats.ts`):
  it opens Messages (/biz/conversations), presses each conversation's row down its side by the name it shows (its rows
  aren't links), skips one with nothing in it yet, sends each as Alignable's by Alignable's id for the business, and
  notes who wrote last (`outreach.replies.note`), scrolling the list for more; a tab of yours notes it as you go too.
  Its runner reads them once a day (below, "On its own on Alignable").
- **Instagram's followers:** where /<you>/followers/ shows your account without the box over it (its counts aren't
  links to the list now), your count of followers is pressed once to open it, by Save my followers and by Check.
- **Instagram's chats:** each message is an article, with their picture beside the last of theirs; who it's with
  leaves out the accounts a post shared in it links to, and a post one of you shares still says who wrote last.
- **Instagram's notifications:** the accounts it suggests under "Suggested for you" are never read as having engaged.
- **A post's likes:** the number after its Like in its bar, in page order.
- **Hashtags:** Instagram sends a hashtag's page to its search for it (/explore/search/keyword/?q=#<tag>), whose posts
  are read as the hashtag's, by Check and the day's look at hashtags.
- **Places:** /explore/locations/ is no list of places now but an account Instagram draws, so Check opens up to two of
  the hashtag's posts for one tagged at a place instead.
- **Your own account:** its name is the line under your username, beside the counts, never what you do; the "New"
  button among your highlights is no highlight.

From 0.95.0 (the owner, 27 Oct 2026, docs/outreach.md decision 92) it finds people by topic on Instagram, LinkedIn
and Alignable, once a day while it works on its own there, and has the AI check each one before anything is done for
them:

- **Instagram:** it looks at your customer playbooks' own hashtags (**Hashtags on Instagram**, the AI's to start), 5
  a day in turn, about 10 posts each (places stay at 4), and saves each hashtag's posts with it
  (`src/jobs/instagram/posts.ts`). Then **Who liked and commented** (`post_people`,
  `src/jobs/instagram/post-people.ts`): up to 5 good posts a day, each on its own page. It presses View all comments
  (or Load more comments) once and reads who commented, with what they said. Then it opens the post's Likes box by its
  count, reads up to 2 screens of who liked it (about 30), and closes the box with its own Close. Never you, the
  post's writer, or anyone you follow.
- **LinkedIn:** its post search goes with your playbooks' own phrases (**Words to search LinkedIn’s posts with**), 5 a
  day in turn, and each save carries its phrase (`src/jobs/linkedin/posts.ts`). Then **Who reacted and commented**
  (`post_people`, `src/jobs/linkedin/post-people.ts`): up to 5 good posts a day, each on its own page. It reads who
  commented, never the writer or you. Then it opens the box the reactions count opens, reads it as far as it first
  shows (about 25, never scrolled) with each one's headline and degree, leaves out 1st-degree connections, and
  closes it with its Dismiss. It never presses Load more comments. Since 0.95.1 each post is read with its window in
  front, as LinkedIn draws that box's rows only on screen; a box that drew nobody is closed too, and noted with
  whether its window was behind another.
- **Alignable:** your own groups come first (`my_groups`), read from your groups page and saved as ones you're in.
  After your town's posts comes **Search for businesses** (`search`, `src/jobs/alignable/customer-search.ts`): today's
  3 kinds of business (**Kinds of business to search for on Alignable**), 3 screens each. A local search adds your
  town's name and keeps the businesses whose address is in your town or one within 25 miles of it, the closest first;
  and from 0.107.0 the first one goes again each day in one of those towns, in turn from the closest
  (`hfos-finds-towns`, decision 115). Outside the US it keeps to your town. One for a playbook that works with clients
  online uses the words alone and keeps every business. With no town known, it says to check your business page's
  address. Then your groups (`src/jobs/alignable/groups.ts`): **Check groups** (up to 4 a day; when none wait, it
  first searches Alignable's groups with today's group words), **Join groups** (up to 3 good ones a day, only while
  your groups run low on people to reach, with the group's own Join; Alignable asks no questions first, so it never
  waits on the AI), **Group members** (up to 3 groups a day, leaders first, and leaders are never reached) and **Posts
  in your groups** (up to 5 of yours other than your town's).
- **Checking the people found** (`found_checks`, `src/jobs/found-checks.ts`), last of each network's day. HandsFreeOS
  says who's next (writers first, then commenters, likers, members and search results) and how many today has room
  for: 30 on Instagram and Alignable, and up to 30 inside LinkedIn's 40 profiles read, half on training wheels or for a
  week after a warning. It opens each one's page, checks it's theirs, reads it as that network's checks do, and sends
  it for the AI's check, 15 to 30 seconds apart (a minute or two on LinkedIn, 10 at a time). Only a good check puts
  them on your list.
- **Their warm-up is a like on every network.** A post's writer gets it on the post it found, on that post's own page,
  and on their latest only when that post is gone or isn't one to like. Anyone else gets it on a recent post of
  theirs, or the look alone when there's none.
- **Comments on Instagram, Alignable and, from 0.99.0, LinkedIn** (`src/auto/comments.ts`, decision 102 for
  LinkedIn's): the AI drafts one for each good post, and it waits
  in Needs you in HandsFreeOS. Once you OK it, or once the comment hold is past (a week of comments there and 25 you
  OK'd), it opens the post and writes only in the post's own box (Instagram and LinkedIn) or its reply form at the
  top (Alignable), and posts it with that box's own Post or Send. A forum answer on Alignable waits for your OK every
  time. One that couldn't go is handed to you with its words. Before 0.99.0 LinkedIn's went on their own; an older
  build now gets none there, as it would send an OK'd one as a message.
- **Check Instagram, Check LinkedIn and Check Alignable** look at the new pages too: a post's Likes box and its View
  all comments; someone else's post in LinkedIn's newer layout, its Like and its reactions box (the `reactors` try);
  and your Alignable groups, a search for groups, and a group you aren't in with its About, its members and its Join,
  looked at and never pressed.
- **Read from guessed markup:** Instagram's Likes box, LinkedIn's newer reactions box, every Alignable group page,
  your groups and Alignable's search for groups are built from hand-written test pages with made-up people, till the
  owner's next Checks. A page that shows nothing says so with its outline, and the day goes on.
- HandsFreeOS gives the new list (the people found, and comments to post) only to a computer on 0.95.0 or later;
  0.94.0 and older keep the list they had.

From 0.94.0 (the owner, 26 Oct 2026, docs/outreach.md decision 89) **Put these in** also puts your Facebook name in
itself, and your Instagram username and name, where 0.93.0 handed them to you (`src/jobs/profile.ts`,
`src/jobs/looking.ts`, `src/jobs/accounts-center.ts`). After asking for the bio, the username and the links (0.93.0,
below), he answered "1a 2a 3a" to "1. Your name too? 2. Instagram's username, name and bio too? 3. May I read the
extension's page-layout reports?":

- **The name,** on Accounts Center's name page for your Facebook profile: it puts the name you picked in **First
  name** and **Last name** (its first word, then the rest) and leaves **Middle name** empty, each box found by its
  label, presses **Review change** once Facebook allows it, keeps the order your name is shown in as it is, and
  presses **Done** (or **Save changes**) only once Facebook allows it; after Done it presses **Change name** or
  **Confirm** once, only in the box on top, only when that box has nowhere to type or tick and doesn't offer to change
  your Instagram name too. Then it reads your profile again for the new name, in whichever order Facebook shows it. It
  waits for a password, a code or "Confirm it's you" as the username does, and hands you any box after Done it
  doesn't know, or one offering to change Instagram's name too. When Facebook won't take the name (its name
  standards, or a change too recent: it lets you change it once in 60 days), the ask ends saying so, and what to do;
  once it's saved, Facebook's word on the next change is never taken for that. HandsFreeOS refuses a Facebook name
  with anything but letters, spaces, apostrophes, hyphens or dots, or only one word, before it asks (`nameProblem` in
  core).
- **Your Instagram username and name,** the same way, on Instagram's own Accounts Center (accountscenter.instagram.com,
  in the Instagram window, new in the manifest: reloading the build grants it): the username and name pages for your
  Instagram profile, only the Profiles row that says Instagram and shows the account you're signed in to on
  instagram.com, never Facebook's or another Instagram account's, and it types a username only while **Username** holds
  that account's username or the new one. Its name is one **Name** box. Instagram's "Verify your account" makes it wait
  for you, as Facebook's "Confirm it's you" does. Then your Instagram profile is read again: the new username in its
  address, the new name on it. Instagram's refusals (a username taken or not allowed, a name changed twice in 14 days)
  end the ask saying so and what to do, and are never taken for an Instagram warning; one that says "Try again later"
  leaves the name for another day. Instagram's own "Try Again Later" box, saying nothing of a username or a name, is its
  warning there, as on its own pages, and stops it for the day. When it can't tell which row under Profiles is yours,
  the step is handed to you, saying which account to press and what to put in. While Chrome keeps the extension off
  accountscenter.instagram.com (its **Site access**), both are handed to you, saying how to allow it. Instagram's
  script, registered by an older build on www.instagram.com alone, is moved onto both its sites.
- **Your Instagram bio** goes in on its Edit profile form, as since 0.62.0, with **Submit** pressed only once Instagram
  turns it on. It's kept on Instagram's "Profile saved.", or with Submit off a moment and the bio still in its box; a
  warning on the form ends the ask first, a step it can't do is handed to you, its note saying which, and your account
  is read again after, so a bio that doesn't show isn't said to be in. Its links stay in its phone app.
- **Never the other network's profile:** it never ticks or unticks an offer, ticked on the username page, to change
  the other profile's username too, and after your Facebook username's **Done** it never presses **Change username**
  or **Confirm** in a box offering to change Instagram's too, nor Instagram's in one offering to change Facebook's.
  Either is handed to you.
- **The panel's Get ready** counts only what holds your day (decision 90): your profile is advice, shown with what's
  left and never counted, with "Your day doesn’t wait on this one…" under it while something else is left. Once
  nothing is, Next up has **Start my day**, with what's left of your profile beside it, "You can start now and finish
  it later." and **Check your profile** in HandsFreeOS.
- **Alignable: a business you're already connected with is seen as connected** (the owner's report of 26 Oct 2026),
  from their page's own Remove Connection (`/biz/connections/<their id>`): its runner says "you’re connected
  already" and keeps them as one of your connections, so Today doesn't offer the request again. Alignable's new
  Message link (`/biz/messages/new`) is read as theirs too, so a page with it and no Connect is passed over
  ("connected already, or asked") instead of being handed to you as "couldn’t find Connect", but only Remove
  Connection keeps them as a connection. It never takes the Connect or Message of a business their page suggests for
  theirs (`src/networks/alignable/read.ts`, `src/auto/alignable.ts`).
- **Facebook: Add friend is pressed again** (the owner's problem reports of 26 Oct 2026). Facebook now labels a
  profile's Add friend for screen readers with the person's name after it ("Add Friend Jane Doe"), so every friend
  request on its own was passed over as "couldn’t find Add friend". The profile reader takes Add friend and Cancel
  request with the person's own name after them, whole or without its nickname ("Jane Doe" for "Jane Doe (Janie)"),
  never another's (People you may know, a relative's "Jane Doe Jr.", a name inside theirs). The runner, Tidy my
  friends and **Check Facebook** press Add friend and Cancel request by their words and the person's name first, then
  their words alone (`withTheirName` in `src/networks/facebook/auto.ts`).
- **Instagram: Your hashtags and places reads posts again** (the owner's day of 26 Oct 2026, whose look at 3
  hashtags read none). It looks at each hashtag's or place's page with its window in front, opening it in front when it
  isn't open yet, then puts the person's back until the next page, unless they've gone on to another window since,
  since Instagram draws a grid only on screen (`inFront` in `src/tab.ts`); it scrolls a hashtag's or place's grid up to 2 screens for posts not opened
  yet; and a page with no posts, or a post whose author it couldn't read, is noted in HandsFreeOS with its outline
  (`posts.page`, `posts.post`), once a look (`src/jobs/instagram/posts.ts`).
- **A problem report stays within the 40 things core keeps** (`PROBLEM_FOUND_MOST`), where an Alignable business's
  page with posts and answers on it found 41 to 43 and was refused: past it, the lists with none are named in one,
  then each list's parts are folded into those some of its rows lacked, then lists' counts go, always the same way,
  and the page's own read, its warnings and notes, its sections and the step's own facts are kept
  (`reportFound` in `src/jobs/report.ts`).
- 0.93.0 and older builds hand Facebook's name, and Instagram's username and name, to you as before, and HandsFreeOS
  marks those **You put it in** for that computer.

From 0.93.0 (the owner, 26 Oct 2026, docs/outreach.md decision 89) **Put these in** puts your Facebook bio, username
and links in itself, where it handed them to you (`src/jobs/profile.ts`):

- **The bio,** with no **Edit bio** on October 2026's profile: it follows **Edit profile**'s link to the About tab's
  editor, presses the bio's own **Edit** there (found by Facebook's words: Edit bio, Add bio, or the Bio row's own
  Edit, never another row's), writes your bio in the box that opens once it's the bio's, presses its **Save** and
  checks it shows under Bio. A profile with Edit bio has it pressed, as before.
- **The links,** on Contact and basic info (the Links card's **Edit links**): for each one that isn't there yet, it
  presses Facebook's add for a website, types the address, presses **Save** and checks it shows. It only adds: a link
  that's there stays.
- **The username,** on Accounts Center's username page for your Facebook profile: it clears **Username**, types the
  new one you picked, and presses **Done** only once Facebook allows it (and Facebook's **Change username** after, if
  it asks to be sure), then reads your profile again for its new address. A password or code box, or Facebook's
  "Confirm it's you", makes it wait for you: answer it there and press Continue, then press Carry on in HandsFreeOS.
  It never types a password or a code. When Facebook says the username isn't available or can't change yet, the ask
  ends saying so, and what to do.
- **Anything it can't find** is handed to you, saying where to press on the page it's on, and its problem report
  carries that page's outline. Each stops on a Facebook warning. The ask ends saying a part is in only when your
  profile shows it after; one that doesn't show yet is named, with where to check it.
- **Check Facebook tries each** up to its last press, which it never presses: the bio on the About tab's editor, the
  add for a link and its box, and the Username box and Done, with a word typed and yours put back.
- Your name stays yours to put in, in Accounts Center, and Instagram is as before (both go in by themselves from
  0.94.0, above). An older build hands the username and links to you as before (and the bio where there's no Edit
  bio), and HandsFreeOS marks its username and links **You put it in** for that computer.

From 0.92.0 (the owner, 24 Oct 2026, docs/outreach.md decision 86) where someone lives is read right:

- **Anyone's 2026 profile** has its Personal details, Work and Education cards read for the intro, as your own had,
  so "Lives in Florida City, Florida" is seen (`cardsIntro` in `src/networks/facebook/profile.ts`). A place in the
  details under the name, a town and its state or country ("Florida City, FL"), is read as "Lives in …" (`placeLine`),
  and the friend count beside the mutual friends ("349 friends").
- **A check reads their mutual friends** with you too when HandsFreeOS asks (`mutual` on each person listed), which it
  does while your business reaches only some countries: a few screens of /<username>/friends_mutual, up to 200 people,
  never when the profile says there are none (`readMutual` in `src/jobs/people.ts`). Each is sent with the check, and
  HandsFreeOS matches them to the people it keeps for where they live.

From 0.91.0 the checks for good fits on Alignable and Instagram cut each line they send to what HandsFreeOS takes
(300 characters), as LinkedIn's do: a business's long About Us turned the owner's Check my friends on Alignable away
(24 Oct 2026, "Some fields need attention"), and a long bio line or picture description could on Instagram. The look-up
before a draft, and the partner checks, read the same lines.

From 0.90.0 Read my profile reads Facebook's October 2026 profile (from an owner's page outline of 23 Oct 2026,
docs/outreach.md decision 84): it knows the profile is yours by **Edit profile**, a link now whose words are just
"Edit", where it had looked for a button and so took every own profile for someone else's. The bio is the line above
the details row, as there's no **Edit bio**; the Personal details, Work and Education cards after the tabs are read
for the intro, and the Links card for the links, with Facebook's l.php wrapper taken off
(`src/networks/facebook/own-profile.ts`, `test/fixtures/own-profile-2026-10.html`). A new bio there is handed to you
to put in (from 0.93.0 it goes in by the About tab's editor, above).

From 0.89.0 (the owner's save of 23 Oct 2026 read 87 followers in twelve minutes, and started over from the top):

- **Its window is in front while it reads your followers,** then yours is put back: Instagram draws more of the box
  only as it's scrolled on screen, and Chrome draws nothing in a window hidden behind another. From 0.109.0 only
  while you're away from your computer (decision 120).
- **It scrolls the box to its end each screen,** still 8 to 15 seconds apart, so each screen draws the next rows
  whatever the box's height: the newest 200 take a few minutes. The box keeps every row it drew, so none is skipped.
- **HandsFreeOS says where the last save got to,** not this computer. Each screen is saved as it's read, and a later
  save stops at a screen whose followers were all saved before, so a new install or another computer stops there too
  (`hfos.followersRead` isn't kept now; a fresh start forgets the old one). A save stopped part way keeps what it read,
  and the next one reads only those new since.

From 0.88.0 (the owner, 23 Oct 2026, docs/outreach.md decision 85) it's one extension, one computer, every network:

- **Its own id, from any folder.** The manifest carries the extension's key (`scripts/public-key.pem`), so Chrome gives it
  the same id (gdgihcnpgggcaijdhnfnkfcfmhpmailc) wherever it's unzipped. Before, Chrome made a hand-loaded extension's
  id from its folder, so one unzipped somewhere new was a new extension, signed out, with nothing kept. Moving to
  0.88.0 changes its id that once: remove the old one on chrome://extensions, load the new one and sign in again, and
  HandsFreeOS gives it your computer's place (below).
- **A fresh install takes its old computer's place.** Put in again, it makes a new id, which it says is fresh until
  its first beat is answered (`src/hfos/live.ts`); HandsFreeOS gives it the place of your most recently seen computer
  by the same plain name ("Chrome on Mac", numbered or not), keeping whether it works, rather than adding another. One
  you renamed stays as it is.
- **Remove the ones you don't use** on the Live tab or under Settings → Your computer: one at a time, or every one
  standing by. Never the one that works; one the extension still runs on comes back at its next beat.
- **Every network from install.** LinkedIn's, Instagram's and Alignable's sites are in the manifest's host permissions,
  as Facebook's are, so you're never asked to allow one; each script still runs only while its network is on.

From 0.87.0 Get ready's profile check covers the whole profile (the owner, 22 Oct 2026, docs/outreach.md decision 84):
its name, username and links beside the bio (`src/jobs/profile-parts.ts`).

- **Put these in.** The bio and LinkedIn's About go in as before. LinkedIn's name goes in by itself too, typed into
  the intro's First name and Last name boxes beside the headline. A name or username on Facebook or Instagram, and
  LinkedIn's address and links, the network wants you to change yourself: the extension opens the page where it's
  changed (Accounts Center, LinkedIn's public profile settings, the profile itself) and hands the step over with what to
  put in; press Carry on once it's in. Instagram's links are only in its phone app, so that step says so. From 0.93.0
  Facebook's username and links go in by themselves, and from 0.94.0 its name and Instagram's username and name
  (above), so only LinkedIn's address and links are handed over this way.
- **Usernames are checked before you pick one.** For each username the AI offers, it opens that username's address and
  reads the page: nobody there, it's free; a profile, it's taken; neither, it says it couldn't tell. It presses
  nothing, and HandsFreeOS won’t let you pick one that’s taken.
- **Pictures stay yours.** It never changes a photo or a cover (decision 64); HandsFreeOS makes a cover to download.
- An older extension is told to update before it's asked for a name, username or links (`PROFILE_PARTS_SINCE`).

From 0.86.0 Save my followers reads at most your newest 200, about ten minutes, the first time and every time after
(the owner, 22 Oct 2026: 200 is plenty; 0.85.0 read 300).

From 0.85.0 (the owner's design of 21 Oct 2026, docs/outreach.md decision 78, "Instagram's newest followers"):

- **Save my followers reads only your newest.** It still reads the box a screen at a time, 8 to 15 seconds apart, as
  Instagram blocks accounts that scroll fast, which made the whole list hours long (about 200 followers in 11 minutes).
  The first save reads the newest 300, about a quarter of an hour; each one after, and the runner's, reads only those
  new since: it stops once it reaches the followers that were newest at the last save, which this computer remembers
  (`hfos.followersRead`), usually within a minute, and at 300 all the same. A save stopped part way isn't remembered,
  so the next reads those newest again. Whatever it read is saved as before, which only adds and updates: nobody it
  didn't read is taken for gone or unfollowed. Its reader of the box now reads up to 400 rows: at 200 a read never got
  past the first 200 the box drew, however far it was scrolled.
- **Who followed back, from their own accounts** (`src/jobs/instagram/follow-backs.ts`, `outreach.follow_backs.next`):
  after Save my followers, and once a day on its own, it opens the accounts you followed at least a day ago that
  haven't followed back, not looked at in the last day, the longest since a look first, up to 30 a day (halved for a
  week after a warning), at the checks' pace in its own window, pressing nothing. Where the account says "Follows you"
  or Follow Back, they're saved among your followers, which is the accepting: "Followed you back" on Today, then the
  first message, and never on the unfollow list. Still Following (or Requested): saved as still waiting, which keeps
  when you followed them, so the one message to their Requests after 3 days and the unfollow list after 3 weeks go by
  it. Follow: you don't follow them any more, noted as ended already. The day's looks are counted on this computer
  (`hfos.followBacks`), and not against the 20 profiles checked a day: those are the accounts read for the AI.
- **Alignable's Read my chats opens every conversation.** The owner's first Read my chats on Alignable (0.84.0) sent
  1 chat of the 8 with messages: the one Messages opened on. Its rows have no button or link, and the press went to
  each row's outermost part, which no part inside it hears, so no other conversation opened. A row is now pressed on
  its name, as a person's pointer lands, with the press's down and up before its click
  (`openConversation` in `src/networks/alignable/browse.ts`). A conversation its row didn't open isn't taken as read:
  the line says how many, the next run tries them again, and the page goes to HandsFreeOS once with its outline.

The background keeps which networks are on, and Chrome's leave, in `hfos.networks`, works it out again when your
settings or who's signed in change and when you allow or take back a site in Chrome, and registers LinkedIn's script
(`chrome.scripting.registerContentScripts`, the same `content.js`) only while both say so; it's unregistered as soon as
either stops (`src/networks/scripts.ts`). A LinkedIn tab that was open before then gets it when it's next reloaded. A
tab whose network was turned off since it loaded notes nothing, reads nothing, and answers only that it's off.

## What it reads

| Page                                        | What it shows                                                                                        |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| A profile                                   | Name, bio and details, whether you're friends, friends and mutual friends, recent posts              |
| Someone's mutual friends with you           | Each person, for where they live (a check, while your business reaches only some countries)          |
| Friends, followers, following, friends list | Each person, with the line under their name                                                          |
| Your friend requests                        | Each request in the list beside the page, how long ago and their mutual friends; answered ones too   |
| A group's People tab                        | The group, and each member with the list they're in; admins and moderators are marked to leave alone |
| A group                                     | The group (public or private, members, joined or not) and its posts                                  |
| Your groups                                 | Each group, with the line under its name                                                             |
| Search results                              | People, groups and posts; on an event search, each event with when and where its card says           |
| An event's page                             | Its name, day, place, hosts and the guests it shows, nothing pressed (decision 188)                  |
| Chats, and an open chat                     | Each chat with its last message; an open chat's messages, who sent each, when                        |
| Notifications                               | Who accepted your request, reacted, commented or mentioned you                                       |
| Any page                                    | Facebook's warnings: a temporary block, a limit, a security check                                    |

On LinkedIn (`src/networks/linkedin/`, read only while LinkedIn is on): a profile (yours too, with its Featured and
latest posts for Get ready's check, `own-profile.ts`), your connections, people search, your invitations both ways,
the feed, post search, a post's own page, a group, messaging's list and an open conversation, notifications, a
company's page and its About (`company.ts`, for a look-up), and LinkedIn's warnings. LinkedIn writes much of its text twice, once shown and once
for screen readers (in its newer layout often the screen readers' copy first): the readers read what's shown. As you
go, only its warnings are looked at for now.

**Finding people by topic** (0.95.0, decision 92) adds a reader or two on each network, each read only when a job
asks:

- **LinkedIn** (`src/networks/linkedin/compose.ts`): someone else's post on its own page, in either layout; who
  commented on it, never its writer (`readComments`, `readCommenters`); and the box its reactions count opens
  (`readReactors`), each one's name, headline and degree, read with `readPeople`, never you. Its pages are
  `test/fixtures/linkedin-post-2026-10.html` and `linkedin-reactions-2026-10.html`, written by hand.
- **Instagram** (`src/networks/instagram/read.ts`): a post's Likes box (`/p/<code>/liked_by/`, or the box headed
  Likes over the post: `likersBox`, `likersOn`), each account and whether you follow them, never you; what opens it
  (`likesOpenerIn`: its "12 others" link, "1,234 likes", or the number by its Like, never a comment's likes); a
  comment's own link; and View all comments, Load more comments or "4 more comments" (`moreCommentsIn`).
- **Alignable** (`src/networks/alignable/read.ts`): groups on a search for groups and on your groups page
  (`groupCards`); a group's own page, its name, members, whether you're in it, its Join and its About (`groupFacts`,
  `groupStanding`); its members, each by their business, leaders marked (`memberRows`, `groupLeaders`); and the reply
  form at the top of a post, where a comment goes.

Instagram's Likes box, LinkedIn's newer reactions box and every Alignable group page are read from guessed markup till
the owner's next Checks.

**LinkedIn's newer layout** (0.46.0, tuned from the owner's page outlines of 16 Oct 2026; the pages rebuilt from
them are `test/fixtures/linkedin-feed-2026-10.html` and `linkedin-own-profile-2026-10.html`) is plain `p`, `span`
and `div` with `data-testid`s. The readers go by:

- **Posts** (`posts.ts`): each a `div role="listitem"` in the feed's `div role="list" data-testid="mainFeed"` holding
  one post's menu ("Open control menu for post by …"). Its author is the one that menu names, linked in its header;
  where someone else is named above (liked, reposted, commented on), LinkedIn draws a line (`hr`) and the author is
  under it. A group's post names its author without a link: read with their name and no profile, its own link from
  the group link's `highlightedUpdateUrn`. Its words are its `expandable-text-box`, all of them (its "…more" only
  shows them); its counts the numbers in its bar's reaction button and Comment; the line under the author's name is
  their headline. Its bar (`barOf`): the post's own Comment, and before it the reaction button, or the button before
  the reactions menu (one that opens a menu). Comments aren't articles there: each is the box of a Reply after the
  bar. Promoted posts, and company and showcase pages', are read as theirs.
- **Your profile** (`profile.ts`, `own-profile.ts`): the name is the top card's `h2`; the headline the first line
  under it that isn't a link ("Add a verification badge" is); the photo a picture in the top card labelled with your
  name or as a profile photo, its own label or the box's around it, and the banner one labelled as a background,
  banner or cover (`picturesOf`); the About its `expandable-text-box` (not "Top skills" under it); each role under
  Experience a link holding its lines (title, company · how, dates, place), and a company with several roles its own
  link with its roles in a list after it, each read. Activity's "You haven’t posted yet" is no post. Nothing is
  pressed to read any of it.

The words LinkedIn's outline hid there and the readers now name (the reaction button's "Reaction button state: like"
and "… no reaction", "Open reactions menu", "Feed post", "Text editor for creating comment", "Edit intro",
"Background image") are a best reading; the readers never depend on them where they can go by structure, and the
outline shows them as they are (`src/networks/linkedin/outline.ts`) so the next one confirms them.

Facebook loads lists as you scroll, so a reader only sees what's on the page; the jobs scroll for more. A group's
People tab shows only a few of each list, admins and moderators too: its **See all** pages are read the same way.

Facebook draws some pages two ways, and both are read. Since 2026 a profile can have its name, bio and details at the
top instead of an Intro card, a group's People tab has a row of faces above its tabs (left out: the lists below say
who each person is), an open chat repeats each message at the end of it for screen readers, saying who sent it
(read once, and used to tell whose it is), and posts in the News Feed aren't articles while their comments are
(comments are never read as posts). A friend request shows the faces of mutual friends, which link to them: each
request is about the one person it names in words, and the faces aren't requests. Facebook keeps a hidden copy of
each request's Confirm and Delete beside the ones shown (left out), and a request you've just answered says so in
place of them ("Request accepted") until the page loads again. **View sent requests** opens the ones you've sent
in a box over the page, and Facebook hides the page behind it: while the box is open, it's the list that's read.
Picking someone in the list opens their profile beside it, with **Confirm request** and **Delete request** under its
intro and the same two in its **Respond** menu; its address has their number and its tabs their username, and the
answer is noted with both. A chat open in a small window over another page is known by its messages, labelled as the
conversation, and is with whoever its header links to.

## The panel

Press the extension's button on any page and Chrome's side panel opens beside it (`src/panel/`, `public/panel.html`).
It shows progress and activity, and leaves the rest to HandsFreeOS, in HandsFreeOS's look (decisions 59 and 72).
From top to bottom:

- **The top bar**: the business it works for, this build's version ("Version 0.151.0", from 0.151.0; decision 189,
  `src/panel/version.ts`) in the same words as beside the download in HandsFreeOS, and how it's doing (working, waiting
  for the next step, stopped, standing by) as a coloured chip, the same words and colours as HandsFreeOS's.
- **Signing in** (`src/panel/account.ts`): **Send me a prompt** first (below, "Signing in with a prompt"), with
  **Use an emailed code instead** one click away; or, the way the phone app does, an emailed 6-digit code or a
  password, for an account that already exists (new accounts start on the web), under the first run's three steps (sign in here, open
  Facebook in this window, pick your groups and limits in HandsFreeOS). It then works for one business, picked in the
  panel when there are several. Only businesses where Social Outreach is on and you have **Use Social Outreach** are
  listed; with none it says there's nowhere to work, and if Social Outreach is turned off it says so and the business
  leaves the list.
- **Next up** (`src/panel/status.ts`): what it's doing or does next, with when; why it isn't working when it isn't
  (another computer works for you, noting is off, you do everything yourself); Facebook's warning that day; a warning
  when your own steps today go past a daily limit (`pastLimitWords`: the limits count, they don't stop); today's steps
  against the daily limits, as bars, from `outreach.live`; **Start my day**, and **Stop for today** while the day
  goes, with HandsFreeOS's words when it refuses one (from 0.96.1, a day going on its own in the working hours has
  Stop for today alone, as on the web and the phone: `dayGoing`, decision 95); and anything you asked of it from HandsFreeOS while it goes,
  each network's on its own line with what it's doing and **Stop**. A step it hands you says what to do, then "When
  you’ve done it, press Carry on in HandsFreeOS → Needs you." (", or Skip to leave this person." for someone you
  ticked), with **Open Needs you**: Carry on and Skip are pressed there, never in the panel. Until you're ready
  (docs/outreach.md, decision 63), Next up is **Get ready for your best results** instead: the main offer, a
  playbook's niche, your profile, your messages and your numbers, each ticked as it's done, from `outreach.readiness`,
  with **Get ready in HandsFreeOS** (0.31.0). From 0.94.0 (decision 90) it counts only what holds your day
  (`holdingCount`): your profile is advice, shown with what's left but never counted, and says "Your day doesn’t wait
  on this one: finish it before or after you start." (`profileNoHold`). Once nothing else is left, Next up has
  **Start my day**, with what's left of your profile beside it, "You can start now and finish it later."
  (`profileLater`) and **Check your profile** in HandsFreeOS (`adviceLeft`). What only reads still goes meanwhile, and
  replies to people who wrote to you.
- **What needs you** (`src/panel/needs.ts`), one line under Next up while anything waits: "3 things need you in
  HandsFreeOS" ("1 thing needs you in HandsFreeOS" for one), a link to Needs you on Today in HandsFreeOS. The count
  is the icon's (below, "Needs you: the number and the pop-ups"); nothing shows when none wait. Nothing waiting is
  listed or answered in the panel (decision 72): no messages, chats, replies, steps or friend requests.
- **Each network's line** (`src/panel/networks.ts`): **Allow on LinkedIn** if you took its site back in Chrome, a
  network's warning that day, and LinkedIn's runner's line.
- **Done today**: the newest of the day's steps, as HandsFreeOS keeps them, with **See all**.
- **At the foot**: your settings in one line, the hours and training wheels in it, with **Change in HandsFreeOS**;
  who's signed in, with **Sign out**; **Open HandsFreeOS**, which opens Social Outreach's Today for the business; and
  **Something look wrong on this page? Tell us**, folded away, with **Copy page outline** and **Save page outline**
  (below, "When it reads a page wrong").

**How often it asks HandsFreeOS** (0.152.0; the owner's yes of 23 Nov 2026 to "Change the outreach browser extension
so it asks the server less?", from the speed audit). Next up's bars, Get ready, Done today and the settings line come
from three look-ups (`outreach.live`, `outreach.readiness`, `outreach.automation`), which the background makes when
the panel asks (`hfos-auto`). Until 0.152.0 the panel asked after every beat's answer: every minute, every 20 seconds
while the runner's line moved, every 4 while a ticker was on screen or a step before the first day ran. Nothing looks
different now, and it asks:

- when it opens or you come back to it, when your settings change, when a warning is seen, and when something you
  asked of it ends, as before;
- after a beat's answer that can have moved what it shows (`beatAsks` in `src/panel/status.ts`, `beatNews` in
  `src/hfos/live.ts`): HandsFreeOS took a step, another computer works now, a day started or stopped, an ask waits,
  or you used this computer since the last look (a step of your own counts against the limits);
- otherwise every five minutes (`STATUS_FOR_MS`), for what another computer or the app did; with the minute's beat
  while Get ready still holds your day or an ask is under way here (`STATUS_SOON_MS`); and after every answer while
  the last look failed;
- never while nobody can see the panel (Chrome minimized or covered): it asks the moment it's shown again.

What the runner is doing, its line and an ask's line never came from those look-ups: they're drawn from the
extension's own storage as they change. **Who's signed in** (`account.me`, `src/hfos/session.ts`) is asked every ten
minutes for the background's own work (`ME_FOR_MS`; every minute before 0.152.0), and within the minute when the panel
opens or you come back to it, or while you have nowhere to save (`ME_SHOWN_MS`). A call HandsFreeOS refuses because
Social Outreach is off there, or out of your reach, has the next look ask again (`doubt`), so a business that's gone
isn't worked for ten minutes more. `test/panel.test.ts`, `test/live.test.ts` and `test/account.test.ts` hold these.

**Signing in with a prompt** (20261027002910). The person types their email and presses **Send me a prompt**; the
panel shows a 2-digit number. Their phone gets a push (`extension_sign_in`), and any HandsFreeOS tab open in front of
them asks "Signing in to the extension on Chrome? Type the number the extension shows." The right number signs the
extension in within a couple of seconds; a wrong one, or **That wasn’t me**, stops it for good.

- **Typed, never picked from a list** (security audit, 21 Nov 2026). Anyone who knows an email can send that person a
  prompt, so a list of three let a stranger in one tap in three. The prompt never shows words the caller sent: the
  browser is one of a few names (`extensionBrowserName`), anything else "your browser". After a refused prompt (a
  wrong number, or That wasn’t me) the email gets no new one for half an hour, and five an hour at most, counted in
  the database (`private.extension_sign_in_wait`, 20261027032500). Phones on an older build get no numbers to pick
  from until they update.

- **The background holds the secret** (`src/hfos/prompt.ts`). Starting (`POST /public/extension-sign-in/start` on the
  worker) answers a request id, the number, a random secret and when it ends; the secret stays in the extension's
  session storage and only its hash is kept in HandsFreeOS. The panel asks every 2 seconds
  (`hfos-prompt-check`), and the background collects with the secret (`…/collect`).
- **Only the worker makes the sign-in.** Once the right number is picked, the first collect with the secret gets a
  one-time token: the hashed token of a magic link the worker makes with its admin key (`generateLink`, never
  emailed). The background redeems it with Supabase Auth (`verifyOtp({ token_hash, type: 'email' })`), which makes
  this extension's own session; the token is stored nowhere. The API never holds the admin key.
- **Two minutes, once.** A request ends after 2 minutes, is answered once, and is handed over once. A new prompt for
  the same email cancels the one before.
- **Nobody learns who has an account.** Starting answers the same for any email; one with no account simply never
  gets answered. Starts are limited per address and per email, and the half-hour wait answers the same either way.
- **Nobody signed in anywhere?** Nothing pops up, the prompt runs out, and **Use an emailed code instead** still works.

**The first time** (decision 45 in docs/outreach.md): setting up Social Outreach happens in HandsFreeOS, not here.
Whenever someone is signed in, it tells HandsFreeOS so (`outreach.setup.save` with `extension`): at each sign-in or
business picked, and otherwise at most every 6 hours (`hfos.setupReported`; a refusal waits the same, and only a lost
connection is tried again sooner), so the setup's install step ticks by itself, also for a build updated over an old
sign-in. Signing in, or picking another business, opens HandsFreeOS's setup in a new tab when HandsFreeOS's answer to
that report says the person is a first-timer there (never saved their own settings and never started the setup), once
per person and business on this computer (`hfos.setupOpened`), and never two tabs for two sign-ins at once
(`src/hfos/setup.ts`). **Save my groups**, asked from the Groups tab, saves each group on Facebook's page of your own
groups (facebook.com/groups/joins/) as one you're in (`src/jobs/groups.ts`); the setup has no groups step, since a
network's first day reads them first. Each network's short setup in HandsFreeOS ticks its Allow step once this
computer's check-in lists the network as allowed (the panel's **Allow on {network}**).

Opening the panel, or coming back to it, makes this the computer that works for you (below, "What it tells
HandsFreeOS"). Nothing is saved from it: the people you reach are kept by noting, and Add to Contacts, Demo booked,
Keep and Don't pitch are on the web.

## What it notes

Signed in, the extension notes four steps as you take them on Facebook yourself, in any Facebook tab, with the panel
open or not (decision 8 in docs/outreach.md), and your answers to the friend requests you get. It notes who each step
was to, never what you wrote. For a like or comment it makes on its own, it also notes what the post said, the AI's
comment and why the AI picked that post to like, for the Results tab's **Posts liked and commented on**.

| Step           | Noted when you…                                                                   | To                                                                  |
| -------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Friend request | press **Add friend**                                                              | the profile it's at the top of, or the one person its card links to |
| Like           | press **Like** on a post or a comment (not when you take a like back)             | whoever wrote the post or the comment                               |
| Comment        | press Enter or the send button in a comment box with something in it              | whoever wrote the post, or the comment you're replying to           |
| Message        | press Enter or the send button in a chat, or in a small chat window over a page   | who the chat is with                                                |
| Confirm        | press **Confirm** on a friend request you got, or in a profile's **Respond** menu | who asked: they're your friend in HandsFreeOS too                   |
| Delete         | press **Delete** on a friend request you got, or in the same menu                 | who asked: their request is kept as deleted                         |

Each step is kept with the group you found the person in: the group whose page or post it was on, or the group you
opened their profile from earlier (remembered until Chrome closes). HandsFreeOS works out whether a message started a
chat, followed one up on a later day, or answered them. Noting adds nobody to Contacts: a person reached is kept with
their profile until you save them.

Left out: other reactions than Like, steps to yourself, and a step it can't tie to one person, such as a button on a
card with several people. Popups and Facebook's other layouts may slip past; tell us what it missed, with an outline.
Answers to requests aren't outreach, so they don't count toward the daily limits.

**On LinkedIn** (`src/networks/linkedin/actions.ts`), while LinkedIn is on, the same steps, noted as LinkedIn's
(`platform: 'linkedin'` on every save from a LinkedIn tab), by the same queue:

| Step                  | Noted when you…                                                                                                                                                                                                                         | To                                                                                               |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Invitation to connect | press **Connect**, then **Send without a note** or **Send** in the box LinkedIn opens; or Connect, when it sends at once                                                                                                                | the profile it's at the top of (or under its **More**), or the one person its card names         |
| Like                  | press **Like** on a post or a comment, or pick a reaction over a post that has none of yours (not **Unreact**); in LinkedIn's newer layout, its reaction button, or a reaction from the menu beside it, once the button shows one given | whoever wrote the post (the one under the line where someone else is named above) or the comment |
| Comment               | press **Comment** (or **Post**, **Reply**) under a box with something in it; in the newer layout, any of the box's own buttons, once the box empties                                                                                    | whoever wrote the post, or the comment you're replying under                                     |
| Message               | press **Send** in a conversation in LinkedIn messaging, or in a chat window over a page                                                                                                                                                 | who it's with, with the conversation's id                                                        |
| Accept                | press **Accept** on an invitation you got, in My Network or at the top of their profile                                                                                                                                                 | who sent it: as Confirm on Facebook                                                              |
| Ignore                | press **Ignore** on one                                                                                                                                                                                                                 | who sent it: as Delete on Facebook                                                               |

- **Noted once it went.** LinkedIn mostly opens a box after Connect (Add a note, Send without a note): the invitation is
  noted when that box sends it, with a note or without, and never for what the note says. When no box opens, it's
  noted a moment later if the button no longer says Connect; a box left for 5 minutes, or one that names someone
  else, notes nothing. Enter in a comment's or a message's box counts only once the box empties after it, since in
  LinkedIn's boxes Enter may only start a new line; pressing the button after notes it once.
- **LinkedIn's newer layout** (0.46.0, from the owner's outlines of 16 Oct 2026; the owner's like then wasn't noted,
  as the extension looked for "React Like", which that layout doesn't say). Its reaction button is labelled by its
  state ("Reaction button state: no reaction", a best reading), so it's found by where it is, in the bar holding the
  post's Comment, before the reactions menu (a comment's, before its Reply), and looked at again a moment after the
  press (`LIKE_LOOK_MS`): a like is noted when the count in it went up, or its label changed from none of yours to one
  (its words when they say, else how the other posts' buttons read), never when one was taken back or changed to
  another; if LinkedIn draws the post again, it's found again by its menu. A reaction picked from the menu beside it
  is looked for the same way after the next click. The comment box (LinkedIn's tiptap `div role="textbox"`) is sent
  by a button whose words aren't known yet: a press on any of the box's own buttons with writing in it is noted once
  the box empties, and only the last press before it did. A Reply under the box, with a comment and its writer
  between, is never the box's.
- **Left out:** invitations to follow a page, go to an event or read a newsletter; a company's or a showcase page's
  post, and one LinkedIn was paid to show ("Promoted", "Promoted by …"); a group's post whose author isn't linked; a
  chat with more than one other person; a step to yourself (the name on the top bar's **Me**, or your profile beside
  the feed's **Start a post**); groups, which aren't noted with a step there yet.
- **Who wrote back:** messaging's list, as you look at it, and the conversation open beside it, when the last line
  isn't yours (`src/networks/linkedin/replies.ts`); never a group, and never what they wrote. Sent as LinkedIn's.

**On Instagram** (`src/networks/instagram/actions.ts`, from 0.80.0), while Instagram is on, as Instagram's:

| Step    | Noted when you…                                                                          | To                                                                    |
| ------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Follow  | press **Follow** or **Follow Back**, once the button says Following or Requested         | the account whose page it is, or the one account the row is about     |
| Like    | press **Like** on a post (in the bar with its Comment; never a comment's Like or Unlike) | whoever posted it, by the post's own link (/<name>/p/<code>/)         |
| Comment | press **Post** by a post's box with something written, or Enter once the box empties     | whoever posted it, or the one it starts by naming (@name)             |
| Message | press **Send** in a chat with something written, or Enter once the box empties           | who the chat is with, with its id from /direct/t/<id>/; never a group |

Social Outreach's Live and Activity tabs show today's steps against the daily limits and who wrote back. **Note my
steps on Facebook**, in your settings in HandsFreeOS, turns noting off and on; it starts on. When HandsFreeOS can't
be reached, steps wait in the extension, up to 200, and go in order when it's back. Steps in the extension's own
windows and tabs are its own, never noted as yours.

**Who wrote back** (decision 22): while noting is on, each tab looks at the chats on the page as it changes, at most
every 10 seconds and not in the 20 seconds after you send one. On Facebook, Messenger's list (a line that doesn't
start "You"), the chat open on its page, and small chat windows over any page, where the last message is theirs
(`src/networks/facebook/replies.ts`); on LinkedIn, messaging's list and the conversation open beside it (above); on
Instagram (0.81.0), a chat open on its own page whose last message is theirs, by its id and their account, and a row of
the list that links to its chat (`src/networks/instagram/replies.ts`). The
background sends who, as the tab's network's (the chat's id or their profile, never what they wrote), only chats from
the last two days and each at most every 3 minutes (`src/hfos/replies.ts`). HandsFreeOS counts one only when it
answers a message of yours it noted, and tells your phone unless you had that tab in front of you.

## What you can ask it from HandsFreeOS

The buttons on Social Outreach's Friends, Groups, Chats and Today tabs ask your computer to do something on Facebook
(an ask, `outreach.ask.make`; decision 43 in docs/outreach.md). The computer that works for you hears of it within
seconds on the live channel (`src/hfos/follow.ts`), or with its next beat's answer, takes it (`outreach.ask.take`,
the oldest first), does it with the jobs in `src/jobs/` (LinkedIn's in `src/jobs/linkedin/`), and says how it's going and how it ended, which the web
shows under the button and on the Live tab, and the panel under **Right now** (`src/asks/run.ts`,
`src/hfos/asks.ts`). A kind of ask newer than the build on the computer (`ASK_KIND_SINCE`: checking friends 0.21.0,
checking and joining groups 0.22.0, putting a helpful post up 0.24.0, reading your profile and putting your bio in
0.32.0; anything on LinkedIn 0.40.0, `ASK_NETWORK_SINCE`) isn't asked of it: the button says to update the build,
and how. A build that's handed a kind it doesn't know ends it saying so, and goes on to the next ask.

| Button, and where                                                                          | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Where it works, and its pace                                                                          |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Ask Facebook** (Friends, Let the extension get your file)                                | In Accounts Center's Export your information: keeps only Messages, Friends and Followers, sets All time, JSON and Lower quality, and starts the export; stops if Facebook is making one already                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | A tab you can see; you type your password there                                                       |
| **Download my file** (the same)                                                            | Once Facebook has emailed you, presses Download beside the file                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | The same                                                                                              |
| **Get my chat backup** (the same)                                                          | From ⋯ beside Chats, Privacy & safety, End-to-end encrypted chats, Message storage: downloads the backup from all time without media, for chats newer than the file has                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | The same; you type your PIN there                                                                     |
| **Bring them in** (the same)                                                               | Finds Facebook's zips in Chrome's downloads, however they were downloaded, reads them and sends names, dates and each one-to-one chat's latest 20 messages, as the Friends tab's card does (`src/jobs/file-in.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The offscreen page (`src/offscreen.ts`); needs **Allow access to file URLs**                          |
| **Check my friend requests** (Friends)                                                     | Saves the friend requests you've got, a few screens of them (`src/jobs/people.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | A window of its own, 4 to 9 seconds a screen                                                          |
| **Save my friends list** (Friends)                                                         | Scrolls your friends list to the end and saves it, 500 at a time                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | The same, up to 150 screens                                                                           |
| **Check my friends** (Friends)                                                             | Asks HandsFreeOS who's next (friends you've chatted with first), opens each profile, checks it's them, reads their intro, latest posts and the business page it links to, and sends those lines for the AI (`src/jobs/checks.ts`, decision 46)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | A window of its own, one person every 15 to 30 seconds, up to 40 a day                                |
| **Check my groups** (Groups)                                                               | Asks HandsFreeOS which groups are next (yours first, then ones that fit by name), opens each, reads its latest posts, then its About tab (what it's for and its rules), and sends them for the AI (`src/jobs/groups-check.ts`, decision 48)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | A window of its own, one group every 8 to 16 seconds, up to 8 (4 a day on its own)                    |
| **Find and join more groups**, **Ask to join** (Groups)                                    | Asks HandsFreeOS which groups to join (with none, searches with your playbook's words and checks the best 3 first), presses **Join group**, writes in the AI's answers to its questions, ticks that you agree to the rules, submits, and notes how it went (`src/jobs/join.ts`, `src/networks/facebook/join.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | A window of its own, one group every 20 to 40 seconds, up to 3 a day                                  |
| **OK, post it** (Today, a helpful post)                                                    | Opens the group, presses **Write something…**, types the post you OK'd into the box Facebook opens, presses **Post**, finds it at the top of the newest posts for its link, and notes it (`src/jobs/helpful.ts`, `src/networks/facebook/compose.ts`, decision 50)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | A window of its own, one post                                                                         |
| **Cancel the ticked requests**, **Unfriend the ticked** (Friends)                          | Requests: from 0.110.1 opens your friend requests, presses **View sent requests**, and presses the **Cancel request** beside each one you ticked that's still on the lists, found by the link to their profile, then checks it's gone. Friends: opens each profile, checks it's them and where you stand, presses **Friends**, **Unfriend** and **Confirm**, and checks it says **Add friend** after. Each is noted (`src/jobs/tidy.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | A tab you can see, one person every 20 to 40 seconds, up to 30 and 20 a day                           |
| **Save my groups**, **Find groups** (Groups)                                               | Your groups, or a search for groups with the words you gave, scrolled and saved with how each fits your playbooks (`src/jobs/groups.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | A window of its own, 4 to 9 seconds a screen, 8 screens                                               |
| **Save a group**, **Save its members**, **Save members of my best groups** (Groups, Today) | A group's admins and moderators read to the end first, then a few screens of its members; the best groups are up to 3 of your Work these, those with fewest saved first                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | A window of its own                                                                                   |
| **Find posts** (Groups)                                                                    | Your Work these groups (or Maybe, with none), up to 5, each feed scrolled a screen at a time; the posts worth a look go to the AI, and the good ones on Today (`src/jobs/posts.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | The same, 6 to 12 seconds a screen, 8 screens a group                                                 |
| **Read my chats** (Chats)                                                                  | Opens your chats in Messenger one at a time from the list and scrolls it for more, skipping any read in the last day that hasn't changed; group chats are left out (`src/jobs/chats.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | The same, 7 to 14 seconds a chat, up to 150                                                           |
| **Draft a message**, **Draft a comment** (Today, while it's online)                        | Opens their profile, reads their intro and latest posts and the business page their intro links to, then has the AI draft with those lines; the drafts come back on the ask (`src/jobs/lookup.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | A window of its own, closed after                                                                     |
| **Read my profile** (Today, Get ready)                                                     | Opens facebook.com/me, checks it's your own (**Edit profile**), reads the picture's and the cover's descriptions, the bio, the intro, what's featured and the latest posts, and sends them for the AI's check; HandsFreeOS keeps only the AI's answer (`src/jobs/profile.ts`, `src/networks/facebook/own-profile.ts`, decision 64)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | A window of its own, one read                                                                         |
| **Put this one in**, **Put these in** (Today, Get ready, a bio the AI wrote)               | Presses **Edit bio** (or **Add bio**), or else follows **Edit profile** to the About tab's editor and presses the bio's own **Edit** (0.93.0); writes the bio you picked in place of the old one, presses **Save** and waits for it to show. For **Put these in** it also adds each new link on Contact and basic info (**Edit links**), puts the username you picked in Accounts Center's **Username** and presses **Done** once Facebook allows it (and its **Change username** if it asks to be sure), and puts your name in on Accounts Center's name page (**First name** and **Last name**, **Review change**, then **Done**, and its **Change name** or **Confirm** if it asks to be sure: 0.94.0), never pressing a box that offers to change Instagram's too; then it reads the profile again, and says a part is in only once it shows there. Any step it can't find it hands to you                                                                            | A window of its own, brought to the front when it hands you a step or Facebook asks for your password |
| **Check Facebook** (Settings, Facebook; 0.57.0)                                            | Opens your profile (and, from 0.93.0, its About tab's editor and Contact and basic info), feed, friend requests (and, after **View sent requests**, the ones you've sent), friends, groups and one of them, a people search, a groups search, your chats, one friend's profile, the profile of someone you sent a request to, your notifications, (0.100.0) your friends' birthdays, Download your information and (0.93.0) Accounts Center's username page, one at a time, and sends a problem report of each with its outline. On the way it tries each step up to its last press, which it never presses: your bio, your links (0.93.0), confirming a request, a post in a group, a comment, a friend request, joining a group, a like, unfriending, a message, cancelling a request, your username (0.93.0) and your file; a report of each says what works, and a last one names what doesn't (`src/jobs/checkup.ts`, `src/networks/facebook/tries.ts`, decision 77) | A window of its own, in front for about four minutes                                                  |

- **A line per network** (the plan's "One runner, one turn"). Each network takes its own asks (`outreach.ask.take`
  with its `platform`), one at a time, in its own window and its own turn (`src/auto/turns.ts`): a LinkedIn ask never
  waits on Facebook's runner or on a Facebook step handed to you, and the reverse. A network's line takes asks only
  while it's on for you in HandsFreeOS and Chrome allows it (`isWorking`); one turned off or taken back since its ask
  was taken ends it at once, saying how to turn it on. The computer that works for you stays one (decision 41).
- **Never beside the runner.** On Facebook an ask takes Facebook's turn: the runner waits ("Doing what you asked from
  HandsFreeOS first") and carries on after. Asks go outside your working hours and after Stop for today too, since
  you're asking now.
- **How it's going:** a new state goes to HandsFreeOS at once, and a new line alone at most every 20 seconds
  (`lineDue`), with no receipt kept. How it ended goes with its own id and moment; with no connection it waits
  (`hfos.ask.ends`, at most 20) and goes with the next beat. Each network's ask under way is kept for the panel,
  Facebook's in `hfos.ask` and LinkedIn's in `hfos.ask.linkedin` (`askKeyOf`), and the panel shows each with its own
  **Stop**; one left there when the extension starts again (Chrome closed mid-way) is ended as lost.
- **Steps it hands to you:** a step it can't find on a network's file pages or a profile it hands to you: the tab
  comes to the front, Chrome pops up, your phone hears "Your computer needs you", and it waits for **Carry on** (or
  **Skip**, for someone ticked), pressed in Needs you in HandsFreeOS on the web or the phone (`outreach.ask.reply`).
  The panel says what to do and to press Carry on there, with a link (decision 72). It hears the answer on the live
  channel, or asks HandsFreeOS for it every 20 seconds. Half an hour with no answer stops it. While Facebook asks for your password or PIN, or LinkedIn for your
  password, it waits for you to type it there; it never types one.
- **Stops:** **Stop**, in the panel or the app; Stop for today, pressed in the panel, the app or the phone, which ends
  Facebook's (the day the beat carries); another of your computers working now, which ends every network's; or a
  network's warning that day, which ends that network's ask before it starts, or at its next page while it goes,
  and never another network's: seen here in any tab, or, for Facebook, on another of your computers (all but
  **Bring them in**, which doesn't open Facebook; HandsFreeOS ends LinkedIn's waiting asks itself on a day LinkedIn
  warned you); or signing in, signing out or picking another business here (`signInChanged`), and it
  checks before each call to HandsFreeOS that you're still the one signed in, to the same business, so nothing of
  yours goes as anyone else's: its end waits until you're back. A stopped ask ends with why and how far it got
  ("Stopped: you pressed Stop for today. Requests cancelled: 2 people.").
- **Only its network's pages:** an ask's tab opens only https addresses of its own network: on Facebook
  www.facebook.com, web.facebook.com and accountscenter.facebook.com, on LinkedIn www.linkedin.com, on Instagram
  www.instagram.com and, from 0.94.0, accountscenter.instagram.com, and from 0.137.0 threads.com (or threads.net) on
  Threads and x.com (or twitter.com) on X (each kit's
  `workUrl`, checked in `src/tab.ts`, whose tab goes by its kit), so a bad link kept in HandsFreeOS or read off a page
  is refused with plain words and never opened. A tab does only its own network's steps (its kit's `work`); asked
  another's, it says so.
- **Done or not:** an ask is **Done** only when its job did what was asked. Stopped, warned, or unable to (nothing to
  save, HandsFreeOS refusing a save, a page that didn't load) it ends as failed, with the job's words.
- **What it keeps:** `hfos.ask`, `hfos.ask.linkedin` and `hfos.ask.ends` above, and `hfos.facebookFile` and
  `hfos.linkedinFile`: when you asked each network for your file, and which zips were brought in. The offscreen page
  (the `offscreen` permission) is opened only to read the zips and closed once they're in.

### On Threads and X (0.137.0)

Threads' and X's rules are Instagram's (decision 163, `src/jobs/follows/`): a person's pace, a window of its own, a
stop on that network for the day on any warning there, and nothing to get around its limits or checks. Nothing is ever
written in anyone's messages on X; on Threads, from 0.141.0, only as on Instagram (decision 167). Each kit is built from the site's own words, roles and test ids (`src/networks/threads/`
and `src/networks/x/`, read by `src/networks/follows/`), a post found by the time inside the link to it.

| Ask (`kind`)                       | What it does                                                                                                                                                                                                     |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Save my followers (`friends`)      | Your newest followers saved, then the accounts you followed looked at for who follows you back (`people.ts`)                                                                                                     |
| Unfollow the ticked (`cancel`)     | The ones you ticked who didn't follow back, each unfollowed on their own profile in a tab you can see, 20 a day at most (`unfollow.ts`)                                                                          |
| Find posts (`posts`)               | The network's search, newest first, with the words given (or the hour's phrases from your playbooks), the posts under 2 days old sent for the AI's check (`search.ts`)                                           |
| Read my profile (`profile_read`)   | Your own profile, from your feed's own link to it, read and sent for the AI's check                                                                                                                              |
| Check Threads, Check X (`checkup`) | Your feed, profile, a search, a few authors' profiles (Follow looked for), one post (Like and the box to reply in looked for), notifications and followers, each read and sent with its outline; nothing pressed |
| Read my chats (`chats`), Threads   | From 0.141.0: your chats, opened one at a time at a person's pace, each one's latest messages sent for the AI, and who wrote last told to HandsFreeOS (`chats.ts`); nothing typed or sent                        |

### On LinkedIn (0.40.0)

LinkedIn's rules hold for every one (the plan's "The risk, said plainly"): a person's pace, a window of its own,
reading only unless the ask says to press, a stop on any LinkedIn warning (in LinkedIn's words, and LinkedIn's alone),
and nothing to get around LinkedIn's limits or checks (`src/jobs/linkedin/`, `src/networks/linkedin/work.ts`).

| Ask (`kind`)                               | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Where it works, and its pace                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Save my connections (`friends`)            | Scrolls My Network's connections slowly to the end (LinkedIn's own **Show more results** where the list stops loading) and saves them as your friends list, as LinkedIn's (`people.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | A window of its own, 6 to 12 seconds a screen, up to 150 screens                            |
| Check my invitations (`requests`)          | Manage invitations: the ones you've got, then the ones you've sent, each saved as Facebook's friend requests are                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | The same, up to 30 screens each                                                             |
| Check my connections (`checks`), Research  | Asks HandsFreeOS who's next on LinkedIn (`outreach.checks.next`, `platform: 'linkedin'`), opens each profile, checks it's them by the name in its address or LinkedIn's id, reads it and sends the lines (`outreach.check.look`); one page each (`checks.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | A window of its own, one every 1 to 2 minutes, 10 at a time, inside LinkedIn's own 40 a day |
| Read my chats (`chats`)                    | Opens your conversations in LinkedIn messaging one at a time from its list, and sends each as LinkedIn's, with its thread id (`../chats.ts`, `LINKEDIN_MESSAGING`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | A window of its own, 7 to 14 seconds a chat, up to 150                                      |
| Draft a message (`lookup`)                 | Their profile, then the About of the company their role links to: two pages, then the window closes before the AI drafts (`lookup.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | A window of its own, closed after                                                           |
| Read my profile (`profile_read`)           | linkedin.com/in/me/, checked it's yours, scrolled to its foot and back so LinkedIn draws every part (0.45.0), each part it still holds an empty place for kept in view till it's drawn, up to 6 seconds each (0.50.0: its newer layout fetches About, Experience and the rest only once their places are seen), with its window in front while it's read, then yours back (0.47.0: Chrome draws nothing in a window hidden behind another), read as `outreach.profile.check` takes it: the headline as the bio, the About, Experience as the intro (every role), Featured and the latest posts, and whether it shows a photo and a banner; in LinkedIn's newer layout too (0.46.0, "What it reads"), pressing nothing (`profile.ts`, `src/networks/linkedin/own-profile.ts`)                                                    | A window of its own, one read                                                               |
| Put this one in (`profile_edit`)           | Presses the pencil by your name (**Edit intro**, or the link to `/in/<you>/edit/intro/` whatever its label: 0.50.0), types only into **Headline** in the box it opens (a box to write in, named by its label or, in LinkedIn's newer box, by the line just above it: 0.51.0), presses that box's **Save**, and checks the headline under your name; anything it doesn't expect it hands to you, never guessing, and its report says which step failed and lists the box's fields as the outline names them (0.52.0, which also pastes the words when typing doesn't take); since 0.53.0 a field's line above it names it however many boxes LinkedIn wraps it in                                                                                                                                                                | A window of its own, brought to the front if it hands the step over                         |
| Withdraw the ticked invitations (`cancel`) | On Sent invitations, finds each one you ticked by the link to their profile, scrolling for it, presses **Withdraw** and the box's **Withdraw**, checks the row is gone, and notes it; one not on the list, read to its end, answered already (`withdraw.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | A tab you can see (decision 17), one every 20 to 40 seconds, up to LinkedIn's 20 a day      |
| Find posts (`posts`)                       | LinkedIn's post search, latest first, with your playbooks' words (HandsFreeOS picks them: the quoted words in their signs, then their words for groups), a few screens each; posts by people go to the AI, in no group (`posts.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | A window of its own, 6 to 12 seconds a screen, 3 screens a search                           |
| Put up your helpful post (`post`, 0.43.0)  | The one you OK'd, on your own feed: opens it, presses **Start a post**, types the post into the box LinkedIn opens, presses that box's **Post**, takes its link from LinkedIn's **View post** (else finds it among your own posts by its words), and notes it as LinkedIn's (`helpful.ts`, `src/networks/linkedin/compose.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | A window of its own, one post                                                               |
| Check LinkedIn (`checkup`, 0.48.0)         | Opens your profile, feed, connections, a people search, a posts search, your messages, (0.100.0) Catch up and one connection's profile, one at a time, reads each, and sends a problem report of each with its outline (`checkup.ts`, decision 74). Since 0.52.0 it also tries each step on the way up to its last press, which it never presses: the headline, a post, a comment, connecting, a message, a like, withdrawing and the data file; a report of each says what works, and a last one names what doesn't (`tries.ts`, decision 76). Since 0.53.0 messaging is also tried on the page Message leads to when nothing opens on the profile, and a try that opens something takes its outline before closing it. Since 0.95.1 its window comes back in front for its next page or step when another window went over it | A window of its own, in front for about three minutes                                       |
| Ask for my file (`file_request`, 0.42.0)   | On LinkedIn's **Get a copy of your data** (Settings, Data privacy): picks **Want something in particular?**, ticks Connections, Invitations, Messages and Profile, presses **Request archive**, and waits while you type your password till LinkedIn says it's preparing it; stops if it's making one already (`file.ts`, `src/networks/linkedin/data.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | A tab you can see; you type your password there                                             |
| Download my file (`file_download`)         | Once LinkedIn has emailed you, presses **Download archive** on the same page and waits for Chrome to start the download (and for your password, if LinkedIn asks); if nothing starts, it hands the step to you                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | The same                                                                                    |
| Bring it in (`file_in`)                    | Finds LinkedIn's zip in Chrome's downloads however it was downloaded, reads it (core's `readLinkedInExport`) and saves your connections as your friends list, the invitations still waiting both ways, each since when the file says, then each one-to-one chat's latest 20 messages, matched by name (`outreach.download.save`, chats only)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | The offscreen page; needs **Allow access to file URLs**; doesn't open LinkedIn              |

## Reading as you go

In the tab in front of you, panel open or not, on a network that's on, the content script looks at the page as it
settles, every 10 seconds at most (its kit's `lookFor`; Facebook's in `src/networks/facebook/looking.ts`), and the
background notes what it found (`src/hfos/looked.ts`):

- **The network's warnings**, always (below). On LinkedIn, only these for now.
- **A chat you open**, while noting and **Read chats as I open them** are on (both start on): its latest messages go
  for the AI to read when there's something new, one chat per person, joining what the file brought in.
- **A group's posts as you scroll**, while noting and **Look for posts as I scroll a group** are on: the posts that
  say your playbooks' signs or ask for help go for the AI to check, each at most every half hour, and the good ones go
  on your list for today. Groups whose people wrote back or booked a demo take 3 of the 5 places Find posts works
  (decision 34, `@hfos/core/addons/outreach/results`).

The extension's own windows and tabs are never read this way: they're its work, not yours.

## Your settings

Everything the extension does is set in HandsFreeOS, on Social Outreach's **Settings** tab, on the web or in the
phone app (decision 37 in docs/outreach.md); it keeps nothing of its own. Signing in loads them, and a change made there reaches it within a
few seconds while Chrome is open: the background listens on the same live channel the web app does and asks
HandsFreeOS again when anyone's choices or the business's change (`src/hfos/follow.ts`). It writes what the Facebook
tabs read (noting, reading chats as you open them, looking for posts as you scroll) into its storage from them. When it can't listen, each step the runner takes loads them again. Owners and admins can change yours;
your settings then say who did.

## On its own

**On its own** lets the extension do some of your list for today by itself (decisions 26
to 33 in docs/outreach.md). Your choices are your own, set on Social Outreach's **Settings** tab in HandsFreeOS
(decision 37, `outreach.automation`); the panel shows them in a line with **Change in HandsFreeOS**:

- **What it does on its own:** nothing (**You do everything**, to start), friend requests, likes and comments on
  their own with each message waiting for one tap, the same with the day's messages ready to **Approve all**, or
  everything on its own; and **Replies**. Your business may allow only some of them.
- **Like one of their posts a day before each friend request** (on to start): the list then has **Like a post first**
  for people you'll ask tomorrow, and their request comes a day after the like. When the post it likes is about their
  work, the AI writes a short comment for it too, which goes under it while the day's comments have room (0.33.0). A
  profile with no post of theirs to like gets its request without one.
- **Confirm friend requests from people who fit a playbook** (on to start): **Confirm their request** on your list.
- **Groups** (a pick of two, decision 148): **Join more good groups when mine run low**, as it starts, means that
  with less than a week of people left to reach in your groups it finds groups with your playbook's words and asks to
  join up to 3 good ones a day, the AI answering their questions from your playbook (decision 48). **Only the groups
  I'm in** joins and searches for none, has the AI read only the groups you're in, and sends your friend requests only
  to people found in them; **Find and join more groups** still joins when you press it.
- **Helpful posts** (after your OK, to start): once a day the AI writes a post that helps the people in one of your
  groups. You copy it and post it yourself, the extension posts it after your OK on Today, or on its own in your
  hours (decision 50); your business may allow only some of these.
- **Look for new posts asking for what I offer, every hour** (on to start): in your hours, it looks at the newest
  posts in your best groups, and from 0.161.0 searches Facebook's posts for a few of your keywords (decision 198); one
  asking for what you offer pushes to your phone and tops your list (decision 49).
- **Once a day, first** (on to start): checking your friend requests, saving your groups' members, Find posts, Read
  my chats and checking your friends for good fits, which fill your list, and checking your groups and joining good ones
  when they run low (decisions 32, 46 and 48). From 0.97.0, right after the friend requests, it tidies up as you chose
  for each network (below, "Tidying up on its own"). From 0.112.0 a step on your list goes between them (below, "The
  list between the morning's reading").
- **When:** your working hours and days, on your business's clock (9 AM to 5 PM, Monday to Friday, to start).

Before anything else in your day, it saves your own lists (`src/auto/lists.ts`; docs/outreach.md, decision 60): your
friends list, the friend requests you've got, the ones you've sent (it presses **View sent requests** on your friend
requests page, and nothing else), and your groups (Save my groups, `src/jobs/groups.ts`). The first time, your day
waits until all four are saved and your groups are checked (Check my groups, `src/jobs/groups-check.ts`, up to 4), and
it says so ("Saving your friends list first…"); one that goes wrong is tried again in a few minutes. Then it works out
Tidy up's suggestions and checks your friends for good fits once. After that it saves the requests again each morning,
and your friends list and groups once a week; the groups are checked by the daily group checks. While it gets ready,
the panel's Next up shows each step as a checklist (Save your friends list, Save friend requests you got, Save friend
requests you sent, Save your groups, Check your groups, Work out who to unfriend, Check your friends for good fits):
each is ticked once done, and the one under way shows its progress ("Reading your friends… 1,240 friends so far.",
"3 of 8 groups checked."). The runner keeps the step under way (`beforeNow`) and the lists as HandsFreeOS last said
(`lists`) in its state for it; HandsFreeOS and the phone show the same checklist from `outreach.live`. Each beat says
the step under way (`doing`), so they show its count under that step, sent every few seconds while it runs (0.30.0).

With **Once a day** ticked, the first thing it does each working day, or after **Start my day**, is fill your list, a
job at a time, a minute or few apart, in its window (`src/auto/daily.ts`, `src/jobs/`): it saves the friend requests
you've got (Friend requests, loading a few screens of them); checks up to 4 of your groups for your people (Check my
groups); while your **Groups** pick is **Join more good groups when mine run low** and your groups have less than a week of
people left to reach, asks to join up to 3 good groups (the only thing it presses here); the admins and moderators of up to 3 of your Work these
groups (the ones with fewest saved first), read to the end, then ten screens of their members, carrying on from where
the last read of each list left off (0.125.0, decision 148: it scrolls past what it read before, saving nothing, and
starts at the top again once a list runs out or it has gone 40 screens down) (a group whose admins
don't load to the end waits for another day, so nobody who runs it is suggested); Find posts in those groups; Read
my chats, up to 60 a day; Check my friends, the day's 40; Find partners (0.64.0, decision 81), up to 15 people who
could partner with you, read as the checks read friends with how many follow them, for the AI's partner check
(`src/jobs/partners.ts`), while your business has a playbook whose goal is Find partners. Before it reads anyone,
Find partners does today's searches for partners (0.65.0, stage 4 of the partners plan, `src/jobs/partner-search.ts`):
up to two a day, with the partner playbooks' words, each the same way once a week at most: Facebook's post search,
whose writers may be creators your customers follow, and its people search, who may run businesses with the same
customers, three screens of each. It sends everyone each showed, with the lines under their names, to HandsFreeOS,
which keeps the ones not found already to read next. And, last, it asks for
today's helpful post and reads who commented on and reacted to yours up in the last fortnight (`helpfulDaily` in
`src/jobs/helpful.ts`): each a warm lead on your list. Its line says what each found. They only read and save, as the
same asks from HandsFreeOS do, but for asking to join.

Then, in your hours, every hour or two at random, it opens up to 5 of your best groups sorted by new posts, reads two
screens of each and sends them for the AI (`watchPosts` in `src/jobs/posts.ts`), between the day's steps. One the AI
calls strong, someone asking now for what you offer, pushes to your phone and goes first on your list, and it
comments on it first. When you let it post on its own, it puts up today's helpful post once the AI has written it.

In your hours it goes down the list at random times spread over the day, in this order: requests to confirm, posts to
like, friend requests, then comments. **Start my day** starts it now and goes a minute or few apart, hours or not;
**Stop for today** stops it until your next hours. It works in a window of its own beside yours, which it opens
without taking you away from what you're doing, and closes when there's a long wait. For each one it opens their
profile or the post, checks it's them and where you stand, presses **Confirm**, **Like** or **Add friend**, or types
the AI's first comment draft into the post's own box and sends it, then checks it worked and notes it as the
extension's own. Anything not as expected is passed over for the day, with why in the panel's line. It keeps your
daily limits (the list never holds more than they have room for), stops for the day on any Facebook warning, and works
only while Chrome is open, you're signed in and noting is on (`src/auto/run.ts`, `src/auto/plan.ts`,
`src/networks/facebook/auto.ts`, `src/panel/status.ts`). On Today in HandsFreeOS what it does says **Done on its own**, and
your phone's morning push leaves those out. What you ask of it from HandsFreeOS goes first: the runner waits for it
and carries on after.

Your partners' steps (0.64.0, decision 81) come from Today's own part for them (`partners`), after your customers' of
each sort: a like on a post of theirs while it may like on its own (**Warm up a partner**, as a like before a friend
request, with no friend request after it), then their messages, which it drafts and which each wait for your OK on
their own, never **Approve all**: the ask about partnering, follow-ups, the details with your partner link after a
yes, and replies. Once you OK one, it sends it like any message (`workLeft` in `src/auto/plan.ts`); LinkedIn's runner
does the same there.

### On its own on LinkedIn (0.41.0)

LinkedIn's runner (`src/auto/linkedin.ts`; the plan's "LinkedIn, part by part", 5) is its own: its own line and turn
with LinkedIn's asks (`src/auto/turns.ts`), its own window, alarm (`hfos-auto-linkedin`) and state
(`hfos.auto.linkedin`, whose line the panel shows under LinkedIn), so Facebook's runner never waits on it, nor it on
Facebook's. Your LinkedIn choices in HandsFreeOS say what it does (`settings.networks.linkedin`).

- **In your working hours, or once you start its day** (0.96.0, decision 95): it starts on its own in your working
  hours, on your business's clock, at a random time in their first minutes and spread out over them, as Facebook's
  does (`networkDay` in `src/auto/plan.ts`). Start my day for LinkedIn, in HandsFreeOS or on the phone, starts it
  straight away at a person's pace; the beat brings it (`days.linkedin` in `outreach.live.beat`'s answer). Before
  then its line says when it starts ("Starts on its own on LinkedIn at 10:00 AM…"). Stop for today on LinkedIn ends
  what it's doing at its next page, and a LinkedIn ask under way too, until your working hours on a later day. It
  works only while LinkedIn is on and Chrome allows it, noting is on, this computer is the one that works, and your
  LinkedIn Sending choice isn't Off.
- **Lists first** (decision 60): before LinkedIn's first day it saves your connections, then the invitations you've
  got and those you've sent, each to its end, works out the old invitations to withdraw and checks your connections
  once (`src/auto/lists.ts`, `outreach.lists` with `platform: 'linkedin'`); then the invitations each morning and the
  connections weekly.
- **Once a day,** with **Once a day** on for LinkedIn: your invitations, your connections checked (40 profiles a day:
  each look is seen), your chats read for the AI (60 a day), posts found with LinkedIn's post search, with your
  playbooks' words (`outreach.posts.words`), Find partners (0.64.0), which first does today's searches for partners
  (0.65.0, `src/jobs/linkedin/partner-search.ts`): post search, the latest first, keeping whoever wrote the posts
  (never a company's page) with the headline under their name, and people search, two pages of it by its address, as
  LinkedIn limits a free account's people searches; and, last, today's helpful post for your feed asked for
  (`outreach.helpful.ask` with `platform: 'linkedin'`) and who commented on or reacted to those up in the last
  fortnight read (each a warm lead on LinkedIn's Today, `outreach.helpful.engaged`). From 0.95.0 the post search goes
  with your playbooks' own phrases, then come **Who reacted and commented** on good posts (`post_people`) and, last,
  **Check the people found** (`found_checks`), its profiles read inside the day's 40 (above, "From 0.95.0").
- **Today's helpful post,** when your LinkedIn posting choice is **On its own**: put up on your own feed once the AI
  has written it, as an OK'd one is (`src/jobs/linkedin/helpful.ts`).
- **Your LinkedIn list for today** (`outreach.today` with `platform: 'linkedin'`), the kinds it does on its own:
  a look at their profile and a like on the first post of theirs nothing rules out (never one about grief, illness or
  trouble; one liked already counts), a day before the invitation, and from 0.95.0, for someone found by topic, the
  post it found them by; an invitation to connect **without a note**
  (Chris: Connect, or Connect under More, then **Send without a note**; a box that asks for more, like their email, is
  left for you); a comment on a good post, from 0.99.0 drafted to wait for your OK at first and then written in the
  post's own box (below, "Comments", decision 102); and the messages, drafted after a look-up of
  their profile and their company's page, and sent once OK'd in LinkedIn messaging, in their conversation or the window
  their profile's **Message** opens, typing only into that conversation's box (`src/networks/linkedin/auto.ts`). From
  0.94.1 a window over the page is theirs only when everyone its header, the part around its own **Close**, links to
  outside its messages is them (a window whose Close it can't tell is nobody's), a conversation in messaging only
  when it links to them the way HandsFreeOS keeps them or their profile shows them (else their profile's
  **Message** opens it), and it checks the box is still theirs just before sending.
  Invitations they sent you are left for you to accept. Old invitations are withdrawn when you tick them (your ask),
  and from 0.97.0 on their own once a day as you choose (above, "Tidying up on its own").
- **At LinkedIn's pace:** 2 to 6 minutes between steps, inside LinkedIn's limits, which HandsFreeOS keeps (its list
  holds only what they have room for, the week's 80 invitations among them).
- **A LinkedIn warning** stops it for the day, and only it: Facebook's runner goes on.

Each step is noted as the extension's own (`auto`), as LinkedIn's. A step it couldn't do goes to your Needs you, as
Facebook's do.

### On its own on Alignable (0.77.0)

Alignable's runner (`src/auto/alignable.ts`; partners stage 6c, part 5) is its own too, as LinkedIn's is: its own line
and turn with Alignable's asks, its own window, alarm (`hfos-auto-alignable`) and state (`hfos.auto.alignable`, whose
line the panel shows under Alignable). Your Alignable choices in HandsFreeOS say what it does
(`settings.networks.alignable`).

- **In your working hours, or once you start its day** (`days.alignable`; 0.96.0, decision 95), as LinkedIn's, while
  Alignable is on and Chrome allows it, noting is on, this computer is the one that works, and your Alignable Sending
  choice isn't Off. Stop for today ends what it's doing at its next page, and an Alignable ask under way too, until
  your working hours on a later day.
- **Lists first:** before Alignable's first day it saves your connections and the connection requests you've got,
  each to its end, then checks your connections once (`src/auto/lists.ts`); then the requests each morning and the
  connections weekly.
- **Once a day,** with **Once a day** on for Alignable: your connection requests, your connections checked (30
  business pages a day to start), from 0.84.0 your chats read for the AI with who wrote last noted (60 a day, as on
  Instagram), Find partners (Alignable's search for businesses, `/biz/search`, a few screens,
  each business kept by Alignable's id, then those found read for the AI's partner check:
  `src/jobs/alignable/partner-search.ts`), and your town's posts and forum questions read for the AI. From 0.95.0
  **Your groups** (`my_groups`) go first of all; after your town's posts come **Search for businesses** (`search`),
  **Check groups**, **Join groups**, **Group members** and **Posts in your groups** (`group_checks`, `join`,
  `members`, `group_posts`); then who engaged with you, and, last, **Check the businesses found** (`found_checks`),
  all above in "From 0.95.0".
- **Your Alignable list for today** (`outreach.today` with `platform: 'alignable'`), the kinds it does on its own: a
  look at their business page and a like on a recent post of theirs when the page shows one (never one weeks old,
  never one about grief, illness or trouble), or the look alone when it doesn't; a connection request with their
  page's own Connect, only the one carrying Alignable's id for their business, after which it opens their page again
  to see the request went (its Connect gone, or from 0.94.0 their page showing you're connected now); from 0.94.0
  never to a business you're connected with already, by their page's own Remove Connection
  (`/biz/connections/<their id>`, saying so), which it passes over saying "you’re connected already" and keeps as one
  of your connections (a list of one, as Save my connections keeps them), so Today doesn't offer it again; and the
  messages, drafted after a look-up of their page and sent once OK'd in their
  conversation (`/biz/conversations?with_business_id=…`), typed only into its own box and sent with its own Send
  (`src/networks/alignable/auto.ts`). From 0.95.0 a business found by topic gets its like on the post it was found by,
  when it was, and a good post gets a comment (`src/auto/comments.ts`): the AI drafts it, it waits in Needs you till
  you OK it or the comment hold is past, then it goes in the post's own reply form at the top, only while that's empty,
  with that form's Send. A forum answer waits for your OK every time. Before 0.95.0 comments and forum answers were
  yours to post. Recommendations are only ever yours. Requests they sent you are left for you to accept. From 0.97.0
  old requests are withdrawn, the ones you tick and once a day on their own as you choose (above, "Tidying up on its
  own"): HandsFreeOS knows the ones it sent or noted, which stay waiting until your connections show them.
- **At Alignable's pace:** 2 to 6 minutes between steps, inside Alignable's limits, which HandsFreeOS keeps.
- **An Alignable warning** stops it for the day, and only it. If Alignable asks you to sign in, it stops for now and
  tries again in a few minutes.

Each step is noted as the extension's own (`auto`), as Alignable's. A step its page doesn't let it do goes to your
Needs you; it never guesses.

### On its own on Instagram (0.82.0, growing from 0.83.0)

Instagram's runner (`src/auto/instagram.ts`; the Instagram plan's part 14) is its own too: its own line and turn with
Instagram's asks, its own window, alarm (`hfos-auto-instagram`) and state (`hfos.auto.instagram`, whose line the panel
shows under Instagram). Your Instagram choices in HandsFreeOS say what it does (`settings.networks.instagram`).

- **In your working hours, or once you start its day** (`days.instagram`; 0.96.0, decision 95), as LinkedIn's, while
  Instagram is on and Chrome allows it, noting is on, this computer is the one that works, and your Instagram Sending
  choice isn't Off. Stop for today ends what it's doing at its next page, and an Instagram ask under way too, until
  your working hours on a later day.
- **Lists first:** before Instagram's first day it saves your newest followers (the newest 200, from 0.86.0), works out
  who to unfollow (those who didn't follow back in your business's wait, for you to tick under Friends → Tidy up), then
  checks your followers once (`src/auto/lists.ts`); then the followers new since, weekly.
- **Once a day,** with **Once a day** on for Instagram: your followers new since the last save (Instagram shows the
  newest first, so someone you followed who followed back lately gets their first message), then up to 30 accounts you
  followed looked at for who follows you back (from 0.85.0, `src/jobs/instagram/follow-backs.ts`), your followers
  checked (20 accounts a day to start), your chats read for the AI with who wrote last noted (60 a day), and Find
  partners: Instagram's search (`/explore/search/keyword/?q=`) with your partner playbooks' words, whoever posted what
  it shows for creators (by the name each post's own link carries, else a few of those posts opened) and the accounts
  it shows for businesses (`src/jobs/instagram/partner-search.ts`), then those found read for the AI's partner check.
  From 0.83.0 its creators come from the hashtag of the words too (“local businesses” is #localbusinesses), and its
  businesses, once a run, from the accounts Instagram suggests to you (`/explore/people/`). From 0.95.0, after your
  hashtags and who engaged with you, **Who liked and commented** on good posts (`post_people`) and, last, **Check the
  people found** (`found_checks`), both above in "From 0.95.0".
- **Your hashtags and places** (0.83.0, from 0.95.0 your playbooks' own; `src/jobs/instagram/posts.ts`), once a day.
  From 0.95.0 a customer playbook has hashtags of its own (**Hashtags on Instagram**, the AI's to start, yours to
  change), and HandsFreeOS gives the day's 5 in turn (`outreach.posts.words`). A playbook the AI hasn't written them
  for yet has them made from its area and its Words to search for groups, local ones first (Austin and plumbing make
  #austinplumbing). It opens each hashtag's page and about 10 of its posts in turn, at a person's pace, each read for
  who posted it, its caption, its likes and its place; then the pages of up to 2 places in your area those posts were
  tagged at, 4 posts each, read the same way. The posts go to HandsFreeOS in no group (`outreach.posts.save`, found by
  a search): a hashtag's with its hashtag, kept whatever they say; a place's only when they say a playbook's words or
  ask for help. The AI checks each. From 0.95.0 a good one's author is checked by the AI from their own account first
  (`found_checks`), and only a good fit goes on your list: a like on that post, which it does, then a follow a day
  after, and the post gets a comment the AI drafts (below).
- **Who engaged with you** (0.83.0, `src/jobs/instagram/engaged.ts`), once a day: your notifications
  (`/notifications/`), who started following you and who liked or commented on your posts, sent as warm leads
  (`outreach.engaged.save`), never what anyone wrote. Whoever followed you is on your list to follow back at once,
  unless the notification's own button says you follow them already; whoever liked or commented gets a like of theirs
  back, then a follow.
- **Your Instagram list for today** (`outreach.today` with `platform: 'instagram'`), the kinds it does on its own: a
  look at their account and a like on one of their recent posts, on that post's own page, the first nothing rules out
  (never one about grief, illness or trouble), and a second while the day's likes have room past the warm-ups still to
  come; or the look alone when it can't see a post (a private account); a follow a day after, with their account's own
  Follow, after which it reads their account again to see it says Following (or Requested, for a private account); and
  the messages, drafted after a look-up of their account and sent once OK'd in their chat, by its id when it's kept,
  else from their account's Message, typed only into that chat's own box (`src/networks/instagram/auto.ts`); from
  0.94.1 a chat over the page is theirs only by its own link to them outside its messages, never the page's, and it
  checks the box is still theirs just before sending. The one message to someone's Requests goes as one text, never
  split. From 0.95.0 someone found by topic gets their like on the post it found them by (on their latest only when
  that one's gone), and a good post gets a comment (`src/auto/comments.ts`): the AI drafts it, it waits in Needs you
  till you OK it or the comment hold is past, then it goes on the post's own page, in its own box, with that box's
  Post. Before 0.95.0 comments were yours to post. Unfollowing is the ones you tick, and from 0.97.0 once a day on its
  own as you choose (above, "Tidying up on its own"); follow requests from private accounts are yours to confirm.
- **At Instagram's pace:** 3 to 8 minutes between steps, slower than LinkedIn's, inside Instagram's low limits, which
  HandsFreeOS keeps.
- **An Instagram warning** ("Action blocked", "Try again later") stops it for the day, and only it; HandsFreeOS halves
  your Instagram limits for a week and takes follows off your list for two days. If Instagram asks you to sign in, it
  stops for now and tries again in a few minutes.

Each step is noted as the extension's own (`auto`), as Instagram's. A step its page doesn't let it do goes to your
Needs you; it never guesses.

### On its own on Threads and X (0.137.0)

Threads' and X's runners (`src/auto/follows.ts`, decision 163) are built once for both and kept apart, each with its
own line and turn with its network's asks, its own window, alarm (`hfos-auto-threads`, `hfos-auto-x`) and state
(`hfos.auto.threads`, `hfos.auto.x`). Your choices for each in HandsFreeOS say what it does.

- **When:** in your working hours, or once you start its day, while it's on for you and Chrome allows it, noting is on,
  this computer is the one that works, and its Sending choice isn't Off. Stop for today ends it at its next page.
- **Lists first:** before its first day it saves your newest followers (the newest 200) and works out who to unfollow
  (`src/auto/lists.ts`).
- **Every hour, its main work,** while **Every hour: search … for posts on your topic** is on (the `collect` choice):
  its search with the hour's phrases from your playbooks (**Words to search Threads with**, **Words to search X with**,
  through `outreach.posts.words`), newest first, the posts under 2 days old and not your own sent for the AI's check
  (`src/jobs/follows/search.ts`), then your notifications read for replies to your comments (`replies.ts`), each kept
  for an answer the AI drafts. The next search is 54 to 66 minutes on (`watchAt`), and the search and the list take
  turns, so neither waits the whole hour.
- **Once a day,** with the same choice on: your newest followers, the accounts you followed looked at for who followed
  back, unfollowing who didn't once the wait is over as you chose (decision 98), who replied to good posts
  (`post-people.ts`), the people found checked from their own profiles for good fits, and your own profile on the 1st.
- **Your list for today** (`outreach.today` for the network): the warm-up (decision 161: a look at their profile and a
  like on the post they were found by, or on their reply to a good post on the reply's own page, then one of their
  latest while the day's likes have room; the visits after, while they decide), a follow a day after with their
  profile's own Follow, and comments on good posts and answers to replies, drafted by the AI and posted once OK'd or past
  the hold, only in that post's own box (`src/auto/comments.ts`). A comment pitches only when a post asks for what the
  business offers. On X, message drafts are never taken up (`followWorkLeft`); on Threads, from 0.141.0, they are, as
  on Instagram (decision 167, below).
- **At a careful pace:** 3 to 8 minutes between steps, inside the kit's limits (30 comments and 80 likes a day, halved
  while the account is new and for a week after a warning), which HandsFreeOS keeps.
- **A warning** stops that network for the day, and only it. If it asks you to sign in, it stops and says so.

### The day's first messages, nearly guaranteed (0.114.0)

Before 0.114.0 it checked 40 people a day on Facebook and LinkedIn, all at once in the morning, and searched once a day
whatever the day needed (the owner's report of 29 Oct 2026: 12 first messages in three days against about 55 a day).
From 0.114.0 (docs/outreach.md, decision 126):

- **Checks a batch at a time.** While a network needs more good fits, HandsFreeOS lets it check up to that network's
  most (150 a day on Facebook, 60 on Instagram and Alignable; LinkedIn stays at its 40, decision 184). The once-a-day
  checks take their usual
  batch, and when HandsFreeOS gave all it asked for and today has room for more, the job ends with `again`: it isn't done
  for the day, and the next batch goes 35 to 60 minutes later (`afterDaily`, `againAt` in the runner's state,
  `moreToCome` in `src/jobs/checks.ts`). The day's last line says more checks come later.
- **Finds people again while short.** Once the day's reading is done and today's list still says the network needs
  more good fits (its goal's `more`), the runner does its finding jobs once more, up to twice a day and 90 minutes
  apart, each round asking HandsFreeOS for the next search words (`roundDue`, `nextRound`, and `round` on a job):
  Facebook's groups, joining and members, then its checks; LinkedIn's post search and who reacted; Instagram's
  hashtags, an account like yours and who liked; Alignable's search, groups and members. Joining a group goes ahead
  on such a day though people left to reach aren't low.
- **Never a message to someone who isn't a friend yet** (answer 3c): more requests to more good fits are the lever.

### Your messages, kept open and read every minute (0.113.0)

Before 0.113.0 a reply was seen when the once-a-day chats read came round, or when you had a chat page on screen, and
its draft waited behind every step on the list (the owner's report of 29 Oct 2026: a prospect's Instagram reply seen an
hour late). From 0.113.0 (docs/outreach.md, decision 125, `src/auto/watch.ts`):

- **A window of its own keeps your messages open.** While Chrome is open, you're signed in, this is the computer that
  works and noting is on, a window opens beside yours and minimizes itself, with one tab for each network that's on and
  works on its own (not Off): Messenger, LinkedIn's messaging, Instagram's messages, Alignable's and, from 0.141.0,
  Threads'. Its tabs are kept
  from being put to sleep (`autoDiscardable`).
- **Read every minute, where it stands.** Nothing is pressed, scrolled or typed there. On Facebook, LinkedIn,
  Instagram and Threads the tab's script says who wrote last (`hfos-replies-now`, the same reader as any tab's, decision 22), and
  the background sends it to HandsFreeOS as that network's (`src/hfos/replies.ts`), so your phone hears who wrote back.
  Alignable's list doesn't say who wrote last, so when a conversation's last line changes, Alignable's runner reads
  its chats again at their next turn, opening only the ones that changed (`alignableChatsAgain`).
- **A reply is drafted next.** When HandsFreeOS keeps a reply as new (it answers a message of yours), that network's
  runner goes now, not at its next step's time, and drafts the reply before anything else (`onReplied`, `replied` in
  the runner's state, `REPLY_KINDS` in `src/auto/plan.ts`). A reply always comes first on the list now, before the
  messages you OK'd and the steps, and someone who writes back again the same day gets their reply drafted again. Your
  Replies choice still says whether it waits for your OK, and the network's day still says whether the runner works.
- **Loaded afresh now and then:** every 20 minutes (Alignable's every 5), when a page went elsewhere (a sign-in page
  is left be for 5 minutes), and when a page doesn't answer.
- **Closing it is yours.** A tab you close stays closed for an hour, and every tab does when you close the window. A
  network turned off, Off, or warned today has its tab closed; noting off, signing out or another computer working
  closes the window.

### The list between the morning's reading (0.112.0)

Before 0.112.0 each network did all of its once-a-day reading, and the saves before the day, before the first step on
its list. That reading takes an hour or two on Facebook, so the day's likes, requests and the messages you OK'd waited
behind it (the owner's report of 29 Oct 2026: an hour in, 4 likes and nothing else). From 0.112.0 (docs/outreach.md,
decision 123) a part of the reading and a step on the list take turns, on every network: after each once-a-day job, or
a save before the day, the next go does the first step left on that network's list, then the next go reads again, a
person's few minutes apart till the reading is done (`listTurn` in `src/auto/plan.ts`, `readLast` in the runner's
state). A day's first go reads. The first full save of your lists and the first check of your groups still hold the
whole day, as the list can't be worked out without them (`holdsTheDay` in `src/auto/lists.ts`). On Instagram, LinkedIn
and Alignable a read put off till you're away counts as the reading's turn, so the list goes next. With nothing on the
list, the reading goes on. Nothing in HandsFreeOS changes for it.

### Reading for AI Social Media Content Creator, on Instagram, Facebook and LinkedIn (0.127.0)

A second add-on uses the same extension: AI Social Media Content Creator (`socialcontent`, docs/socialcontent.md)
studies creators in the business's niche and finds the posts that did far better than the posts around them. Its
reading lives in `src/research/`, apart from everything of Social Outreach's (decision 1 in docs/socialcontent.md):

- **Only on the reading computer.** An owner or admin picks whose computer reads in the add-on's Settings. Its alarm
  (`hfos-research`) wakes each minute and asks HandsFreeOS for the next thing to read (`socialcontent.work.next`);
  only that person's computer gets any. It does one thing at a time, in a window of its own beside yours, and closes it
  when nothing waits.
- **What it reads on Instagram:** for a niche, the accounts behind the posts Instagram's search page shows for each
  search (its own answer, `fbsearch/web/top_serp`: a hashtag's page sends there now), behind its hashtag's top posts,
  and whose names match its words (without the #), then up to 30 of their profiles (`socialcontent.creators.found`).
  When none of those answers has anyone new, what the search page holds itself is read (the tab's `held` hand,
  `src/research/held.ts`): the accounts in the data it came with, then the search answers it loaded (from the page's
  resource timings), asked for again; then who posted the posts it links, each post's answer for a few of them. Its
  grid draws only on screen, so when its links aren't there yet the window comes in front and scrolls, only while you've
  been away for 2 minutes (decision 120). When not one search showed anyone, it's reported (`read.find`, with the
  answers the page loaded, by their names only) and the search ends saying so, never as done with nobody (0.128.0).
  Also a creator's profile; and a studied creator's posts back 12 months (60 days past the last read on a weekly
  re-read), 12 at a time, saved as it goes. When Instagram's answer for a profile says it isn't there (404), the
  profile page itself is read instead (the tab's `profileHeld` hand: the data the page came with, then its description
  for followers, name and bio, and their account's number from the page's own name for itself). Their posts are asked
  for by that number, then by their name (`/api/v1/feed/user/<name>/username/`); when neither list comes, the posts
  the page holds are saved, else each post its grid links to is asked for one at a time (0.130.0), scrolled in front
  while you're away for up to 50 (0.131.0). When they last posted comes from the codes of
  the posts the page's grid links to (a post's number begins with when it was made, `postedAtOf`); the grid may draw
  late or only on screen, so it looks again a moment later, then in front only while you've been away (decision 120).
  A search where no profile read said when they last posted is reported (0.128.2). Profiles that wouldn't open at all are counted
  (`notOpened`); when none of a search's profiles opened, or most didn't, it's reported (`read.find`, with Instagram's
  status and words) and the search ends saying so, never as done (0.128.1)
  (`socialcontent.posts.save`). It reads the answers Instagram's own pages load, asked for from inside the reading tab
  on your signed-in account (`src/research/instagram.ts`), opening each page as you would.
- **What it reads on Facebook and LinkedIn** (`src/research/page-read.ts`): the same three things, from the pages
  themselves, with Social Outreach's readers for each network (`readPage`, through the tab's `read` hand) and a
  `scroll` hand to load more, as a person scrolls. For a niche, its post search's authors, then its people search
  (Facebook's pages search); a profile; and someone's posts (a Facebook profile itself, a LinkedIn member's recent
  activity) until they're past `since` or 3 screens bring nothing new. Reactions count as likes; neither network shows
  views. A LinkedIn post's time comes from its activity number; a Facebook one's from what it printed. A sign-in page
  says to sign in. LinkedIn company pages' posts come later.
- **What it's doing** (`Progress` in `src/research/read.ts`, `socialcontent.work.progress`): each read says what it's
  at ("Searching Instagram for “#crm”", "Reading profiles: 3 of 20"), the searches done, and how many accounts the
  searches showed and profiles and posts it read, at once when what it's at changes, else at most every 15 seconds. The
  Creators page shows it as it goes. Asking for work also says the extension's version, so the page shows when the
  reading computer last checked in.
- **Watching a standout video** (Instagram's, when the business turned watching on or tried it,
  `src/research/watch.ts`): it opens the post, asks Instagram for its video (`/api/v1/media/<id>/info/`), fetches the
  file from Instagram's video servers only (the background fetches it when the tab can't, which is why
  `*.cdninstagram.com` and `*.fbcdn.net` are among the host permissions), takes up to 12 frames and the first 2 minutes
  of its sound as a small WAV, and sends them to the worker's `socialcontent.post.watch`. Nothing is shown, played or
  kept on the computer.
- **Its own hands in its own tab.** `research.js` (`src/research/page.ts`) is loaded only into its reading tab, by
  Chrome's `executeScript`, and called the same way, so Social Outreach's script in the tab never hears it. It asks
  only for the answers in `INSTAGRAM_READS`, never posts, and presses nothing: the AI helper's moves are Close,
  Escape, a scroll or a wait.
- **A person's pace, shared warnings.** 6 to 12 seconds between pages and 3 to 7 between answers, at most 400 of
  them on a network a day. A warning is kept where Social Outreach keeps its own (`src/hfos/warned.ts`), so both stop
  on that network for the day.
- **When a read goes wrong** (`src/research/read.ts`), the AI helper looks, as it does for Social Outreach's steps
  (decision 142): a view of the page with everything a person wrote hidden goes to the worker's
  `socialcontent.helper.look`, which sorts what it sees and takes one move at a time to clear the way (never a sign-in,
  a follow or a like), and the read is tried once more when it cleared something. Then a problem report goes to Admin
  → Problem reports (addon `socialcontent`, job `read.find`, `read.profile` or `read.posts`): Instagram's answer's
  status and the names of its parts, the page's outline and what the helper did, never a name. Signed out, or a page it
  can't read, rests that network's reading for 30 minutes; the day's room used or a warning, till tomorrow. Searches
  for new creators use at most 300 of a network's 400 a day (`RESEARCH_SEARCH_STEPS_A_DAY`, 0.129.0): past that, the
  search stops for the day and the rest is kept for reading creators someone ticked or added, and it tells HandsFreeOS
  where searches still have room (`searchOn`), so it isn't given a search it can't do.

### A reply with nothing to answer (0.126.2)

The problem check of 4 Nov 2026 found an Instagram draft where "the AI had nothing to write". Instagram's list of chats
shows rows by name alone, and one said someone wrote back a couple of minutes after a read of their chat had found the
person's message last. The reply went on Today with no chat to open, so the extension never read it again before the
AI answered: from the chat as last kept, ending with the person's own message, the AI had nothing to say, and the step
was reported. From 0.126.2:

- A reply seen by its name alone goes on Today with the chat a read kept for them (core's `outreach.today`), so the
  extension opens it and reads it before the AI answers, on Facebook, LinkedIn and Instagram.
- On Instagram the chat brought in is kept, with its row's time in the list beside it, as Read my chats keeps one.
  Before, it was read and never kept, as Instagram shows no times on its messages.
- When that chat ends with the person's own message, the step ends there: no draft, nothing reported, and the read
  takes them off Today's replies (`yoursLast` in `src/hfos/saves.ts`).

### Facebook searches your keywords every hour (0.161.0)

The owner, 3 Dec 2026: people ask for CRM recommendations every day, and outreach should find them "within the hour
they are posted". Threads and X already search every hour; Facebook's post search ran only in the morning's Find posts.
The owner picked "Yes, hourly on Facebook too" (decision 198 in docs/outreach.md). From 0.161.0:

- The look at the newest posts in your best groups (decision 49) goes about every hour, 50 to 70 minutes apart
  (`WATCH_EVERY_MINUTES` in core's `posts.ts`), where it was every hour or two.
- After the groups, even with no group to look at, it asks HandsFreeOS for the hour's keywords
  (`outreach.posts.words` with `watch`: 6 of the playbooks' keywords an hour, in turn) and searches Facebook's posts
  with each, Recent posts first, two screens of each (`watchKeywords` in `src/auto/daily.ts`). The posts go to
  HandsFreeOS as found by Facebook's search, with the keyword: one asking for what you offer, or weighing tools, goes
  to the AI's check, and a strong one pushes to your phone.
- A warning stops it as any job's does, and Stop for today stops it between searches. The morning's Find posts still
  searches your phrases and a few keywords.

### LinkedIn people "wrote back" as their conversation opened (0.160.6)

The check of 2 Dec 2026 on 0.160.4 found LinkedIn's conversations read right, but the same five people the owner had
messaged, and who hadn't answered, counted as "wrote back" again, each a few seconds after Read my chats opened their
conversation. Who wrote back in the conversation open comes from `lastFromThem` (`src/networks/linkedin/replies.ts`),
read whenever the page changes. While LinkedIn changes the conversation for another, the page can show the last one's
messages, or messages with nothing over them, under the new one's address; LinkedIn's newer look draws everyone's on
the left, so a message placed by its side counted as theirs. From 0.160.6:

- The conversation open counts as theirs only when its last message's run is named by LinkedIn as the person it's
  with: their name or their link over it (`readChatTold` in `src/networks/linkedin/chat.ts`). Never by the side a
  message sits on, nor under someone else's name.
- The list of conversations still says who wrote back as before ("Dana: …", never "You: …").

### Instagram posts went up with no caption (0.160.5)

Every Content Creator post on Instagram from 16 Nov to 2 Dec 2026 went up with its picture but no caption and no
hashtags, though the extension typed them and the caption box showed them, count and all. Instagram's caption box
(Lexical) hands its words to the post only when it loses the focus. A person's press on Share moves the focus first, so
it never shows for a person; a script's click on Share doesn't, so Instagram shared the empty caption it last kept.
Tried in Instagram's own Create new post on 2 Dec 2026 (closed with Discard): the caption it would share stayed empty
until the box was left, then held every word. #622 had blamed the hashtags. From 0.160.5
(`src/research/post-here.ts`, `igLeaveCaption`):

- After the words are in, the caption box is left (`blur`), then Share is pressed.
- A window behind the person's may not let the box take the focus, so it's never left either: then the box is told it
  was left, as its page would tell it, which Instagram takes the same way. The steps say which (`caption:left`,
  `caption:told`).

### Your own LinkedIn messages read as theirs (0.160.4)

The check of 1 Dec 2026 on 0.160.3 found LinkedIn chats reading the open conversation, but the owner's own messages
were kept as the other person's, with the name over the run, its pronouns and the quick-reaction emoji in front, so
the AI drafted replies to the owner's own words. LinkedIn's newer conversations (the owner's outline of 30 Nov 2026)
put the day ("Oct 3", "Today") right beside the line for screen readers at the top of a run, so the two read as one
line ("Oct 3 Chris Gee sent the following message at 4:05 PM", as the test pages' you), and the run's sender was "Oct
3 Chris Gee", never you. From 0.160.4 (`src/networks/linkedin/chat.ts`):

- Who sent a run comes from the line for screen readers read without the times, else the fullest name on the run's
  links to the sender ("View Dana’ profile" on the picture gives only "Dana").
- The name over a run is left out of the message with its pronouns, how far they are and the time after it, and so is
  the menu of quick reactions.
- Your name and theirs match with pronouns or a nickname in brackets after either.

### LinkedIn's list of conversations read as the open one (0.160.3)

The owner's screenshot of 30 Nov 2026 showed LinkedIn people on Needs you who "wrote back" with the same words each
time: "Ernest Cochran Sponsored · We honor your service by making education more accessible. Press return to go to
conversation details", a sponsored row of LinkedIn's list of conversations. The open conversation's reader
(`src/networks/linkedin/chat.ts`) takes the longest list on the page that leads to no conversation when nothing labels
the messages, and LinkedIn's newer list (decision 150), whose rows link to none, is longer than most conversations. So
every row of the list, ads too, went in as a message in each chat Read my chats opened: every LinkedIn chat kept since
6 Nov was the list, and nobody's real messages. People were put in your hands by the person's own rows ("You: …"),
and the AI marked some "said no" on another person's row. From 0.160.3:

- The list of conversations (labelled Conversation List, `inChatList` in `src/networks/linkedin/chats.ts`) is never
  the conversation, nor where its name comes from; a row with LinkedIn's "Press return to go to…" line is never a
  message; and LinkedIn's own headings (Conversation List, Messaging, New message) are never who it's with.
- An ad in the list ("Sponsored • …") is no conversation: Read my chats doesn't open it, and it's never a reply.
- HandsFreeOS keeps no such row from any version (`chatListRow` in core's `chat-collect.ts`), and a chat kept with them
  goes by what's read next.

### Threads' found checks turned away on the first person (0.160.2)

The plan check of 29 Nov 2026 found Threads' **Check the people found** ending every time, about three times a day
since at least 21 Nov, on "Some fields need attention. Fix the ones marked and try again." Of 46 people found on
Threads, 3 had been looked at and none read by the AI, so Threads had no good fits and did no likes, follows or
replies, only reading. Threads' and X's `profileLines` (`src/jobs/follows/read.ts`) sent each post as `Post: ` and 300
characters, 306 in all, and a bio or link whole, past the 300 a line `outreach.check.look` takes (`LOOKUP_LINE_MOST`).
The one turned away ended the whole job, and stayed first in line for the next. From 0.160.2:

- Threads' and X's profile lines are each cut with `line()` (`src/networks/facebook/lookup.ts`), as Instagram's,
  LinkedIn's and Alignable's are, and a blank bio or post sends no line.
- The found checks (`src/jobs/found-checks.ts`) cut what any network's reader gives before it goes (`linesToSend`).
- Someone whose look HandsFreeOS still turns away (a line it can't take, or someone no longer kept) is sent again as
  not shown, so they're tried another week, and the job goes on to the next. The words at the end say how many. A
  sign-in that ended, Social Outreach turned off, or HandsFreeOS out of reach still ends the job.

### An Instagram Likes box with only you in it (0.160.1)

The problem checks of 19, 20 and 25 Nov 2026 found "Nobody read in the post’s Likes box" on Instagram three times. Each
time the box had opened over the post (a reel in the reels player the last time) and listed one row: the person's own,
with no button beside it, which the reader rightly never reads (`likersOn`). Nobody else was in it to read, so nothing
was wrong, but each went to the problem reports as a fault.

From 0.160.1 the read says when the Likes box shows the person (`likedByYou`, from `likedByYouIn` in
`src/networks/instagram/read.ts`), and Who liked and commented notes nobody read only when the box showed nobody at
all (`src/jobs/instagram/post-people.ts`). The post's commenters still go to HandsFreeOS, and nobody as having liked it.

### Buttons on Today's Plan need no new build

Step 3 of decision 195 (`docs/outreach.md`): Do now, Skip today and Move to a time, pressed on a row of Today's Plan
in the web or phone app. Nothing in the extension changed for it.

- **Skip today, and Move to a time:** HandsFreeOS leaves that person off the list it gives the extension
  (`outreach.today`) for the day, or till the time. A runner never sees them, whoever plans its go, on any build.
- **Do now, and a change to a once-a-day read:** only where HandsFreeOS decides the order (`PLAN_DECIDES`), as the
  move it sends when the runner asks (`planNext`). A runner that plans its own go isn't offered them.
- **It takes hold at the runner's next go.** Nothing wakes a runner for a change. Its pace between steps, its own
  checks and every limit are as they were.

### Facebook asks HandsFreeOS what to do next (0.160.0)

Step 2 of decision 195 (`docs/outreach.md`) for the last network: Facebook's runner asks as LinkedIn's (0.159.0),
Instagram's (0.158.0), Alignable's (0.157.0) and Threads' and X's (0.156.0) do, below, and does the move it's sent.
Every network's runner asks now. HandsFreeOS decides for Facebook by itself (`PLAN_DECIDES` in core's
`plan-next.ts`), with no new build: where it doesn't decide, the runner asks, is told to plan for itself, and does
exactly what it did before.

- **Its own checks come first, unchanged** (`go` in `src/auto/run.ts`): Sending not Off, the computer that works,
  Stop for today not pressed, no warning today, noting on, and nothing the person asked in line. While one holds it,
  it never asks.
- **Then it asks** (`planNext`), in its hours and outside them, with where its day is up to and whether a comment
  research of theirs reads now. None of its reads waits for the person to be away, so nothing is ever passed over.
- **It does the move as it does its own** (`asTold`): a step before its day (`beforeGo`), a once-a-day read
  (`dailyGo`), the newest posts in their groups (`watchGo`, decision 49), a wait (`waitAsTold`, `idleGo`), or the
  piece of its list's work HandsFreeOS picked, from the list sent with the answer (`workNext`). The same pages, the
  same pace, and every limit, which HandsFreeOS keeps. A wait that comes with a move is never shorter than a
  person's pace at its least. Its own planning runs the same functions, so a move sent and a move planned are done
  by the same lines.
- **A referral to do is a move it's sent** (`refer`, done by `referGo`, decision 185): looked for every half hour
  in its hours, once the day's reading is done. One done, the go ends there at its pace. With none due it looks
  again in 30 minutes, and asks HandsFreeOS once more in the same go, with the same clock and pace, for what goes
  meanwhile.
- **Today's helpful post is too** (`post`, done by `postGo`, decision 50), in its hours only, the same way: up, or
  it couldn't go, the go ends there; with none written yet it asks once more. A go asks three times at most, and
  looks for each once, whatever it's sent.
- **Nothing new goes outside its hours:** a referral, the helpful post or the newest posts sent then, after Start my
  day too, is a move it turns down. Outside its hours it waits without a word, as it always has.
- **It plans the go itself, as it always has,** whenever HandsFreeOS doesn't decide for it, doesn't answer in 15
  seconds, can't be reached, or sends a move it can't do: a read or a list that isn't Facebook's, a piece of work
  that isn't on its list, the hour's search, or a wait for the screen.
- **One order changed, with nothing to see:** outside its hours it asks whether a comment research of theirs reads
  before it fetches the list, where it asked after. A reply to someone who wrote back still goes first.
- **Tested both ways** (`test/facebook-plan-next.test.ts`): what a go does with each kind of move, the moves it
  turns down, and 72 situations of a day (10 about a referral, 18 about the helpful post, 9 about the newest posts)
  where the go HandsFreeOS's rules decide is compared with the go the runner plans by itself: what it read, the page
  it opened, what it said, what it kept, and when it goes next. Each compared go is checked to have done the move it
  was sent, not turned it down.

### LinkedIn asks HandsFreeOS what to do next (0.159.0)

Step 2 of decision 195 (`docs/outreach.md`) for the next network: LinkedIn's runner asks as Instagram's (0.158.0),
Alignable's (0.157.0) and Threads' and X's (0.156.0) do, below, and does the move it's sent. HandsFreeOS decides for
LinkedIn by itself (`PLAN_DECIDES` in core's `plan-next.ts`), with no new build: where it doesn't decide, the runner
asks, is told to plan for itself, and does exactly what it did before.

- **Its own checks come first, unchanged** (`go` in `src/auto/linkedin.ts`): the computer that works, LinkedIn on
  and allowed by Chrome, Sending not Off, no warning today, noting on, Stop for today not pressed, and nothing the
  person asked in line. While one holds it, it never asks.
- **Then it asks** (`planNext`), in its hours and outside them, with what only this computer knows: whether the
  person is away, the reads put off till they are, and whether a comment research of theirs reads now.
- **It does the move as it does its own** (`asTold`): a step before its day (`beforeGo`), a once-a-day read
  (`dailyGo`), a wait with its own words (`waitAsTold`, `idleGo`), or the piece of its list's work HandsFreeOS picked,
  from the list sent with the answer (`workNext`). The same pages, the same pace, and every limit, which HandsFreeOS
  keeps. A wait that comes with a read is never shorter than LinkedIn's least.
- **Today's helpful post is a move it's sent** (`post`, done by `postGo`), where the person lets LinkedIn post on its
  own (decision 50): put up as its own go puts it up, once the day's reading is done. Up, or it couldn't go, the go
  ends there at its pace. With none written yet it looks again in 30 minutes, and asks HandsFreeOS once more in the
  same go, with the same clock and pace, for what goes meanwhile. It looks for the post once a go, whatever it's
  sent. Outside its hours, with its day not started, a post sent is one it turns down.
- **A save of their lists is tried whenever it's due,** as Alignable's is: its tab opens away from the front and
  puts a save off by itself when a page needs the screen (decision 120), so a wait for the screen (`wait: screen`) is
  one this runner turns down.
- **It plans the go itself, as it always has,** whenever HandsFreeOS doesn't decide for it, doesn't answer in 15
  seconds, can't be reached, or sends a move it can't do: a read or a list that isn't LinkedIn's, a piece of work
  that isn't on its list, the hour's search or the newest posts.
- **Tested both ways** (`test/linkedin-plan-next.test.ts`): what a go does with each kind of move, the moves it
  turns down, and 38 situations of a day (14 about the helpful post) where the go HandsFreeOS's rules decide is
  compared with the go the runner plans by itself: what it read, the page it opened, what it said, what it kept, and
  when it goes next. Each compared go is checked to have done the move it was sent, not turned it down.

### Instagram asks HandsFreeOS what to do next (0.158.0)

Step 2 of decision 195 (`docs/outreach.md`) for the next network: Instagram's runner asks as Alignable's (0.157.0) and
Threads' and X's (0.156.0) do, below, and does the move it's sent. HandsFreeOS decides for Instagram by itself
(`PLAN_DECIDES` in core's `plan-next.ts`), with no new build: where it doesn't decide, the runner asks, is told to plan
for itself, and does exactly what it did before.

- **Its own checks come first, unchanged** (`go` in `src/auto/instagram.ts`): the computer that works, Instagram on
  and allowed by Chrome, Sending not Off, no warning today, noting on, Stop for today not pressed, and nothing the
  person asked in line. While one holds it, it never asks.
- **Then it asks** (`planNext`), in its hours and outside them, with what only this computer knows: whether the
  person is away, the reads put off till they are, and whether a comment research of theirs reads now.
- **It does the move as it does its own** (`asTold`): a step before its day (`beforeGo`), a once-a-day read
  (`dailyGo`), a wait with its own words (`waitAsTold`, `idleGo`), or the piece of its list's work HandsFreeOS picked,
  from the list sent with the answer (`workNext`). The same pages, the same pace, and every limit, which HandsFreeOS
  keeps. A wait that comes with a read is never shorter than Instagram's least.
- **Who it may message is unchanged.** A piece of work is found on the same list for today (`outreach.today`), which
  holds a first message only for someone who follows the person (decision 159), and it's sent by the same code, with
  the same checks in their chat. HandsFreeOS picking the order adds nobody to that list.
- **Saving their followers waits for them to be away,** as on Threads and X (`savesAway` in core's `runners.ts`,
  true for Instagram): a first day waits with its own words (`wait: screen`), a later save is left till then while the
  rest of the day goes on, and a save sent while they're at their computer is one this runner turns down (decision
  120).
- **It plans the go itself, as it always has,** whenever HandsFreeOS doesn't decide for it, doesn't answer in 15
  seconds, can't be reached, or sends a move it can't do: a read or a list that isn't Instagram's, a piece of work
  that isn't on its list, the hour's search or the newest posts.
- **Tested both ways** (`test/instagram-plan-next.test.ts`): what a go does with each kind of move, the moves it
  turns down, and 26 situations of a day where the go HandsFreeOS's rules decide is compared with the go the runner
  plans by itself: what it read, the page it opened, what it said, what it kept, and when it goes next. Each compared
  go is checked to have done the move it was sent, not turned it down.

### Alignable asks HandsFreeOS what to do next (0.157.0)

Step 2 of decision 195 (`docs/outreach.md`) for the next network: Alignable's runner asks as Threads' and X's does
(0.156.0, below), and does the move it's sent. HandsFreeOS decides for Alignable by itself (`PLAN_DECIDES` in core's
`plan-next.ts`), with no new build: where it doesn't decide, the runner asks, is told to plan for itself, and does
exactly what it did before.

- **Its own checks come first, unchanged** (`go` in `src/auto/alignable.ts`): the computer that works, Alignable on
  and allowed by Chrome, Sending not Off, no warning today, noting on, Stop for today not pressed, and nothing the
  person asked in line. While one holds it, it never asks.
- **Then it asks** (`planNext`), in its hours and outside them, with what only this computer knows: whether the
  person is away, the reads put off till they are, and whether a comment research of theirs reads now.
- **It does the move as it does its own** (`asTold`): a step before its day (`beforeGo`), a once-a-day read
  (`dailyGo`), a wait with its own words (`waitAsTold`, `idleGo`), or the piece of its list's work HandsFreeOS picked,
  from the list sent with the answer (`workNext`). The same pages, the same pace, and every limit, which HandsFreeOS
  keeps. A wait that comes with a read is never shorter than Alignable's least.
- **A save of their lists is tried whenever it's due, here.** Threads and X never begin one while the person's at
  their computer; Alignable's tab opens away from the front and puts the save off by itself when a page needs the
  screen. So HandsFreeOS sends Alignable the save either way (`savesAway` in core's `runners.ts`), and a wait for the
  screen, which is only Threads' and X's, is one this runner turns down.
- **It plans the go itself, as it always has,** whenever HandsFreeOS doesn't decide for it, doesn't answer in 15
  seconds, can't be reached, or sends a move it can't do: a read or a list that isn't Alignable's, a piece of work
  that isn't on its list, the hour's search or the newest posts, which aren't Alignable's.
- **`changeKept` moved** to `src/hfos/plan.ts`, beside `planNext`, as every runner that asks keeps a move's change
  the same way.
- **Tested both ways** (`test/alignable-plan-next.test.ts`): what a go does with each kind of move, and 23 situations
  of a day where the go HandsFreeOS's rules decide is compared with the go the runner plans by itself: what it read,
  the page it opened, what it said, what it kept, and when it goes next. Each compared go is checked to have done the
  move it was sent, not turned it down.

### Threads and X ask HandsFreeOS what to do next (0.156.0)

The second step of decision 195 (`docs/outreach.md`): the app decides and the extension does, a network at a time.
Threads' and X's runner goes first, as the smallest. Every other network's runner plans for itself as before.

HandsFreeOS decides for Threads and X by itself (`PLAN_DECIDES` in core's `plan-next.ts`), with no new build: where
it doesn't decide, the runner asks, is told to plan for itself, and does exactly what it did before.

- **Its own checks come first, unchanged** (`go` in `src/auto/follows.ts`): this is the computer that works, the
  network is on and Chrome allows it, its Sending isn't Off, no warning today, noting on, Stop for today not pressed,
  and nothing the person asked in line. While one of those holds it, it never asks.
- **Then it asks** (`planNext` in `src/hfos/plan.ts`, `outreach.plan.next`): where its day is up to, its own clock,
  and what only this computer knows: whether the person is away (decision 120), the reads put off till they are,
  whether a comment research of theirs reads now (decision 194), and that nothing they asked is in line. It waits up
  to 15 seconds for the answer.
- **It does the move it's sent, as it does its own** (`asTold`): its hour's search, a step before its day, a
  once-a-day read, a wait with its own words for each kind, or the piece of its list's work HandsFreeOS picked, from
  the list sent with the answer. The same read, the same press, its own pace between steps, and every daily limit,
  which HandsFreeOS keeps. A wait that comes with a read is never shorter than its pace's least.
- **What the move changed in its day is kept** (`changeKept`): a round of finding again begun, and who still waits
  for an answer. Each job's line stays its own.
- **It plans the go itself, as it always has,** whenever HandsFreeOS doesn't decide for it (another network, a
  computer on standby), doesn't answer in time, can't be reached, or sends a move this build can't do: a read that
  isn't this network's, a piece of work that isn't on its list, or a save of the person's lists while they're at their
  computer, which it never does whatever it's sent.
- **Tested both ways** (`test/follows-plan-next.test.ts`): what a go does when it's sent each kind of move, and 19
  situations of a day where the move HandsFreeOS's rules send is compared with the one the runner picks by itself.

### It tells HandsFreeOS where each network's day is up to (0.155.0)

The owner, 25 Nov 2026: the web and phone apps should hold the schedule, and the extension should only do what it's
sent, so the app can show "what it plans to do when". Decision 195 in `docs/outreach.md`, built in five steps. This is
the first: the plan shows on Today, and nothing the extension does changes.

- **The day's rules are HandsFreeOS's own now.** What `src/auto/plan.ts` worked out (what's next, the gaps, the
  turns, the day) moved to core unchanged (`packages/core/src/addons/outreach/plan-rules.ts`), with each network's
  kinds, once-a-day jobs, their names and its pace (`runners.ts`). `src/auto/plan.ts` and the runners import them
  from there, so the app plans with exactly the rules the runners follow.
- **Where each day is up to** (`outreach.plan.note`, `src/hfos/plan.ts`): what's done, what was tried, the
  once-a-day jobs and what waits for its next batch, and when it goes next. It goes a couple of seconds after a
  runner's state changes in a way the plan can see (a step tried, a job ended, its next time moved), never for a new
  line alone, and after each beat that's answered, for one that couldn't go. What HandsFreeOS kept is remembered by a
  short mark while the browser is open (`hfos.plan.sent`, session storage), so the same is never sent twice.
- **Only from the computer that works**, as HandsFreeOS keeps nothing else: one standing by has a day it isn't
  working. No message and nobody's words go in it.
- **Comment research** is left out for everyone it doesn't run for (its "No comment research is running." line), so
  the plan never shows it to them.

### The comment research reads first, and outside your hours (0.154.0)

The owner ran the research again on Facebook and LinkedIn at 4:36 PM on 24 Nov 2026, and by morning it had read
nothing. It was the 15th of Facebook's 16 once-a-day jobs, and the runner had reached the 9th when the working hours
ended at 6 PM; outside them nothing but replies goes. A research lasts 3 days, so a busy day could leave it unread.
The owner, 24 Nov: "i just want the research to run now so it can finish". Decision 194 in `docs/outreach.md`.

- **First while one runs** (`researchNext` in `src/jobs/comment-research.ts`, asked by every runner before the day's
  other once-a-day jobs): whenever its batch is due, today's comment research goes before the rest. Each batch is a
  couple of searches and a few posts on each, then it waits 35 to 60 minutes (`again`), and the other jobs and the
  list take turns meanwhile, as before. A read put off till the person is away (Instagram's, decision 120) is passed
  over as ever.
- **Outside the working hours too**, as it only reads: on every network, at the same pace, once any reply that goes
  any time has gone (decision 133). Never after Stop for today or a warning, while noting is off, or while an ask of
  theirs is in line. The runner wakes for its next batch, or, once today's share is read, every hour
  (`RESEARCH_LOOK_MS`, `lookForResearch`), so the next day's share starts soon after the day turns.
- **Nobody else's day changes.** For anyone who didn't start one, the first look of the day asks HandsFreeOS once,
  keeps that none runs, and says nothing, as before (`researchRuns`); it's only asked earlier in the day.
- Nothing else goes outside the hours: no step, no first message, no other once-a-day job.

### The business's link as the first comment under its own post (0.153.0)

AI Social Media Content Creator's "Your link" (`docs/socialcontent.md`; the owner, 24 Nov 2026): the business sets its
link on the Playbook page and picks, for each network, whether it goes in the post, in the bio, or in the first
comment once the post is up. A post whose link goes in the first comment comes with it (`comment` on core's
`socialcontent.post.next`), and once the post is up the extension writes it under the post from the person's own
account, a Facebook Page's post too (the owner's pick) (`firstComment` in `src/research/posting.ts`, the `comment`
hand in `src/research/post-comment.ts`):

- **On the post's own page** when its link is known (LinkedIn's **View post**, the profile's or Page's newest posts,
  Instagram's own newest): the post's own box to comment in, as Social Outreach's comments go
  (`writeComment` on Facebook and LinkedIn, `writeTheirComment` on Instagram with the person's own name).
- **Facebook without its link** (a new post's time link stays empty until it's pointed at): on the profile or Page,
  the post that starts with its words, its **Comment** pressed to open it over the page, then that box. With no post
  opened over the page nothing is written, so it's never another post's box.
- **Once, never again:** `socialcontent.post.went` says whether it went (`comment` for each place), and the post's
  sheet says so, with **Copy link** when it didn't. A comment that didn't go sends a problem report with job
  `comment.profile`, `comment.page` or `comment.feed`.
- **Threads and X** need none of this: the link goes as the last reply in the post's own chain.
- Older builds put the post up and leave its first comment out: the sheet says it didn't go.

### Two friend requests Facebook says no to in a row, and no more that day (0.151.2)

From 20 Nov 2026 Facebook answered Add friend with a box of its own over the profile: a heading of a few words, a line
and one button that isn't Confirm, and the request didn't go (none of 8 on 22 Nov, the owner's problem reports). Its
words aren't a warning's, so the day went on, every request after met the same box, and each went to the problem
reports as "Facebook didn’t take it", with the box's words hidden from them.

From 0.151.2 (decision 192, the owner's pick of 22 Nov 2026):

- A profile's read says the heading of each box over the page, in Facebook's words (`boxesOver` in
  `src/networks/facebook/page.ts`). A box there after Add friend that wasn't before is Facebook's answer, and the step
  says so: "Facebook didn’t take it, and showed a box: “(its heading)”". The support desk sorts that report as
  Facebook's limit, as nothing in HandsFreeOS is there to fix.
- After 2 friend requests in a row that Facebook said no to that way, no more friend requests go that day
  (`REFUSED_IN_A_ROW`, `refusedAfter` and `withoutRequests` in `src/auto/plan.ts`), and the panel and the day's feed
  say so. A request that goes starts the count again. Likes, comments, messages and confirming their requests go on,
  no limit is halved, and the next day starts with requests on.
- Not taken with no new box, it still says "Facebook didn’t take it" for the AI helper to look at, and a box with a
  warning's words still stops the day, as before.

### The comments under the post itself, on Facebook and LinkedIn (0.151.1)

The first comment research on every network (decision 172) ended with 44 comments kept on Facebook, 6 of them
different, and none on LinkedIn after 109 posts (found 22 Nov 2026, from the owner's page outlines). Both readers
looked in the wrong place. Decision 191 in `docs/outreach.md`.

- **Facebook opens a post on its own address in a box over the page.** The page behind it is a feed of other people's
  posts, with their comments, hidden. The readers read that feed. Now the post in the box is the page's post
  (`postOver` and `pagePost` in `src/networks/facebook/posts.ts`): its comments (`readComments`), who wrote it
  (`postWriter`), who reacted (`readReactions`, which never takes the post's own box for the box of who reacted), the
  look at it before a comment (`lookStep`) and what the page reader says of it (`readPage`). A post drawn on the page
  itself, with nothing over it, is read as before.
- **Facebook's own marks stay out of the words.** It writes "by author" for screen readers on the comments of whoever
  wrote the post, sometimes as its own piece and sometimes inside the words: neither is kept (`wordsOf`). An emoji it
  draws as a picture is put back from the picture's name.
- **Who wrote the post goes with the comments** (`writer` in the tab's answer), so the research leaves the writer's own
  comments out by the post it really read.
- **LinkedIn draws a post's comments beside the post's box on its own page,** not in it: the list holds the post, then
  the faces of who reacted, then each comment. They're read from the part of the page around the post that holds no
  other post (`commentsPlaceOf` in `src/networks/linkedin/posts.ts`), never past the page's main part. In a feed,
  where each post's comments are in its own box, nothing changes.
- **Both wait for the comments to be drawn** (`commentsOnceDrawn`): the research reads a post the moment its page
  opens, and the comments come a moment later. It looks for up to 4 seconds, and not at all when the post says it has
  none. Nothing is pressed.
- A research reads on Facebook and LinkedIn from this version (`RESEARCH_SINCE`): HandsFreeOS hands an older one
  nothing to read there. Staff run those two again.

Fixtures: `post-over-page-2026-11.html` and `linkedin-post-2026-11.html`, both made up. Tests:
`test/facebook-post-over-page.test.ts` and `test/linkedin-post-beside.test.ts`.

### A Facebook post that isn't there any more (0.150.3)

A comment on a good post in their groups (decision 20) went to the problem reports as "couldn’t find the box to
comment in" when the post's own page showed only Facebook's **This content isn't available right now**, with Go to
Feed, Go back and Help Center (the owner's problem report of 21 Nov 2026): whoever wrote the post deleted it, or hid
it, after it was found, and the AI had already been asked for a comment. From 0.150.3 the reader says so on a post's
page that shows that heading and no post (`unavailable` in `src/networks/facebook/page.ts`), and the comment is passed
over before anything is drafted, with nothing reported or handed over, as a profile that isn't available is (0.139.3).

### An Instagram reel made with others, its account Verified (0.150.3)

A visit's like on a reel someone made with other accounts never went when the reel's account was Verified (the owner's
problem reports of 15 and 20 Nov 2026, "Couldn’t like (their name)’s post on this visit"). The reels player writes
"<account> ✓ and 2 others" over the reel, and Instagram draws the tick with its own title inside it
(`<title>Verified</title>`), so the tick read as words between the account and "and", and the reel was taken for
someone else's. From 0.150.3 an icon's title is passed over (`wordsOf` in `src/networks/instagram/read.ts`), and the
reel off their grid is liked, as one with no tick already was (0.140.2).

The same morning's other reports aren't changed: two Facebook warm-ups found nothing right to like (a profile whose
only posts were a cover photo and a profile picture with no Like, and one with a cover photo and a fundraiser the AI
passed over), an Instagram Likes box listed nobody, a Facebook friend request met a box of Facebook's the outline
can't say, and two drafts met a busy AI.

### Instagram's Turn on Notifications closed before a post (0.150.2)

The owner's Content Creator post on Instagram of 21 Nov 2026 didn't go up: "Instagram didn't show the box to write a
post". Its problem report showed Instagram's **Turn on Notifications** over the page, with **Turn On** and **Not Now**,
and the page under it hidden from screen readers, so Create, under it, was never pressed.

From 0.150.2, before it looks for Create, a dialog Instagram shows over the page with a **Not Now** is closed with it
(`igCloseAsks` in `src/research/post-here.ts`, step `ask:not_now`), up to three in a row, so **Save your login info**
and the like are closed the same way. Never **Turn On**, never anything but Not Now, and never a dialog holding a file
field or words, so a post someone started is left as it is.

### Events near you on Facebook, once a week (0.150.0)

The owner's pick 7a of 20 Nov 2026 (docs/outreach.md, decision 188): "Local Facebook events: read once a week like
Alignable's, and the hosts and people going get the AI's check, with nothing pressed, plus a Today card listing the
events so you can go in person."

- **Once a week, before the followers and the day's checks** (`events` in `DAILY_JOBS`, `readFacebookEvents` in
  `src/jobs/events.ts`): HandsFreeOS says whether it's due and what to search for (core's `outreach.events.next` with
  `platform: 'facebook'`: "networking Boise, ID", then "business Boise, ID", from the person's town or the business's
  address). With no town known it says how to set one and tries next time.
- **Facebook's event search** (`/search/events/?q=…`, `readEventCards` in `src/networks/facebook/events.ts`): each event
  once by its own page (`eventFromUrl`), with its name and what its card says of when and where. Up to 5 coming up that
  weren't read before are opened, 15 to 30 seconds apart.
- **Each event's page** (`readEventPage`, page kind `event`): its name, its day's line in everyday capitals with the
  moment it starts (`src/networks/event-when.ts`), its place, its hosts (the "Event by …" line and Meet your hosts) and
  the guests its page shows, read a screen or two down. Nothing is pressed: no Going, Interested, Invite or Share, and no
  See all.
- **Sent to HandsFreeOS** (`outreach.events.read` with `events`): the events go on Today's Events near you, and the
  people who aren't the person's friends are checked by the AI like friends, the good fits going on Today for a friend
  request. A search with no events, or an event that showed nobody, is noted with its outline.
- **Alignable's weekly read sends its events too** (`alignableEventSeen` in `src/jobs/alignable/events.ts`): name, its
  card's line as when or where, and its hosts, so Alignable's events show on Today the same way.
- **Check Facebook** opens an event search and its first event, and notes how many events and people each showed.

### Referrals done for you on Facebook (0.149.0)

The owner's picks of 18 and 20 Nov 2026 (docs/outreach.md, decision 185): under Autopilot, a referral on a Facebook post
goes without an OK, and one the person OK'd with **Do it for me** on Today goes the same way.

- **One a go, in the working hours** (`referNext` in `src/auto/run.ts`): the runner asks HandsFreeOS for what's due
  (core's `outreach.referrals.due`) every half hour (`REFER_AGAIN_MS`, `referDue` in `src/auto/plan.ts`) and does the
  first: a referral, else an ask after two. One done is a step, with a person's pace after it.
- **The comment tags whom it names** (`writeTaggedComment` and `typeTagging` in `src/networks/facebook/auto.ts`, the
  tab's `hfos-tag-comment`): the words before their name, then @ and their whole name, and the row of Facebook's list
  that shows it is picked; then the rest. When no row shows their name, or picking it didn't take, what was typed for
  the tag is taken back out a character at a time and their name goes as the comment said it (the owner's 1a). Where
  in the comment their name is comes from core's `mentionParts`.
- **Noted as a comment** on the post's writer, so it counts toward the day's comments (2a); HandsFreeOS keeps it as
  posted at once (`more`), so a computer that stops before the heads-up never posts the comment twice.
- **The heads-up, then** in their chat, typed as an OK'd message is (`typeMessage`, shared with `sendMessage` now), and
  noted as a message. None when they had one this week.
- **How it went** goes to HandsFreeOS (`outreach.referral.posted`, `outreach.refer_ask.sent`): what couldn't go waits on
  Today for the person, with why; a post that doesn't let them comment is put aside.

### LinkedIn reads 40 profiles a day at most, a minute or two apart (0.148.1)

The owner asked why LinkedIn showed its security check on 19 Nov 2026. That day the extension read 98 LinkedIn
profiles (97 the day before), and the check came 2 minutes after it read 42 people found, 15 to 30 seconds apart: on a
day short of good fits, decision 126 let LinkedIn's checks go to 150. The owner picked "40 a day, and slower"
(docs/outreach.md, decision 184):

- **40 a day at most** (`checksMost: 40` in LinkedIn's kit), even on a day short of good fits. The checks of
  connections, the people found and the partners share them, as before.
- **A minute or two between profiles** (`checkPaceOf('linkedin')` in core's `checks.ts`), in the checks of connections
  (`src/jobs/linkedin/checks.ts`), the people found (`src/jobs/found-checks.ts`) and the partners
  (`src/jobs/partners.ts`). The other networks keep their 15 to 30 seconds.
- **10 at a time** (`checksBatchOf`). Check my connections and Check the people found each read 10, then end with
  `again` while today has room, so the next 10 go 35 to 60 minutes later and the day's 40 spread through it. The day's
  last line says "It reads more profiles later today, a few at a time."

Likes, comments, invitations and messages keep their own limits.

### LinkedIn's security check that came late, and a hashtag search still loading (0.148.1)

Two of the owner's problem reports of 19 Nov 2026 (0.147.11):

- **LinkedIn's security check.** Three warm-ups in 40 minutes said "LinkedIn showed a different page" and were handed
  over, each with LinkedIn's security check (/checkpoint/challenge/…) in the window by the time it was outlined. The
  step had read the page before LinkedIn went on to its check, so the check's warning never stopped LinkedIn for the
  day, and the next step met it again. From 0.148.1 a step that didn't go reads the page once more after a moment
  (`warnedLate` in `src/auto/linkedin.ts`): a LinkedIn warning there stops LinkedIn for the day, noted as LinkedIn's,
  as one read in time does, and the step isn't handed over.
- **A hashtag's search still loading.** A hashtag's page, which Instagram sends to a search
  (/explore/search/keyword/?q=%23…), showed nothing but Instagram's loading mark when it was read, and was noted as
  "No posts on the page." (also on 1 and 3 Nov). Its list ended at once, as the page had nowhere to scroll. From
  0.148.1 a page whose main part shows only the loading mark has more to come (`scrollDialog` in
  `src/networks/instagram/browse.ts`), so it's read again after the list's pause, up to its usual screens.

The third report that day, "Nobody read in the post’s Likes box.", isn't changed: the box showed only the person
themselves, who liked the post, with Instagram's line about two more it didn't list.

### Warm-up visits before the first message (0.148.0)

A playbook now ticks the ways it may start a chat, and the AI picks one for each person (decision 183 in
`docs/outreach.md`). With Warm up on, someone who accepts fast, or was a friend already, gets a few days of visits
before Say hi, as someone deciding on a request does: Today lists a `warm_up` with `keepWarm.hi`, and the extension
visits their page and likes 1 or 2 of their newest posts. From 0.148.0 the activity line says "before your first
message" for those, not "while they decide on your request" (`visitLine` in core's `keep-warm.ts`). An older build does
the same visits with the old line.

### A song on a post read as a Facebook warning (0.147.14)

On 18 Nov 2026 (0.147.11) the extension liked a friend's post and stopped on Facebook for the day, with "Facebook warned
you" and the owner's limits halved for a week. There was no warning: the post had the song "Good Times Go By Too
Fast" on it, and the line under its author (the date, which Facebook scrambles letter by letter with an invisible
U+034F between them, then the song and its artist) matched "too fast". The post was neither an article nor in a feed,
as 2026 posts often aren't, so the reader (`src/networks/facebook/warnings.ts`) didn't know it was a post. From
0.147.14:

- A post is left out wherever it is: an article or a feed's as before, a 2026 post found by its own controls
  (`postBoxes`), or a post opened in a dialog over the page, which holds its Like, its menu or its box to comment in
  (`holdsPost` in `src/networks/facebook/posts.ts`). An alert inside a post, under its comment box, is still read.
- A phrase needs Facebook's own wording: "going too fast" or "doing this too often", never "too fast" or "too often"
  on their own.
- A line with Facebook's scrambled letters in it is never a warning.

The owner chose to have the false warning cleared in HandsFreeOS (19 Nov). It was the only Facebook warning ever noted,
for any business.

### A reel's comments' box found when it's an input with no type (0.147.13)

On 0.147.11 a comment on a reel of 18 Nov 2026 stopped at "couldn’t find the post’s own box to comment in". Its
problem report's outline showed the reels player with the reel's Comment pressed (open) and its comments drawn in a
box over the page, ending in "Add a comment…": an input beside Emoji, in no form, where the post's page has a textarea
in its form. The boxes `boxesSaying` looks through (`src/networks/looking/looks.ts`) took an input only when it says
it's a text box (`type="text"`), though an input with no type is one too. The outline doesn't show an input's type, so
that's the likely cause rather than a sure one. From 0.147.13 an input with no type counts, as the reader's own count
of boxes already did, on every network. Post shows beside the box once something's written, and is found there as
before. If a reel's comment still stops there on 0.147.13, the box was found and its Post wasn't.

### LinkedIn posts keep their blank lines, typed in again (0.147.12)

The owner's Content Creator posts on LinkedIn still went up with no blank lines after 0.141.5 (18 Nov 2026: "linkedin
is still not adding line breaks to the posts"). A test in LinkedIn's own Start a post box, closed without posting,
showed why. The box is Tiptap, on ProseMirror, and drops the blank lines from pasted words, as 0.141.5 guessed. But
LinkedIn's page lets no script but its own read pasted HTML (Trusted Types): the box threw the web page's copy away
(ProseMirror's "ProseMirrorClipboard" policy is refused), so the plain words went back in, without their blank lines.
Chrome's own typing (`insertText`) kept every one there, each an empty paragraph, as pressing Enter twice makes.

From 0.147.12, when a box shows the pasted words but none of their blank lines (`lostBlankLines`), it's emptied and
the words typed in (`typeAgain` in `src/networks/post-text.ts`); the web page's copy is gone (`postHtml`). A box that
won't empty keeps the words as they went in. One that takes no typing, or shows fewer lines from it than the paste
gave, gets the plain words pasted back, so a post never goes in twice, empty, or worse than the paste. Boxes that kept
the blank lines get one paste, as before: Facebook's and Instagram's (Lexical), X's (Draft.js) and Quill's, tried
again in Chromium.

### What the first Check X found (0.147.11)

The owner's first Check X (18 Nov 2026, 0.147.9) read 7 pages and found Follow and Like, but "Not working: commenting":
the box to reply in under a post took the word written in it, and no Reply was found beside it. X wraps that box more
than 14 parts deep below its Reply, and `sendFor` (`src/networks/x/spec.ts`) looked only 14 parts up, so the runner
would never have sent a comment on X either. From 0.147.11 it looks up from the box as far as it takes, never past the
box over the page, the post's own cell or the column, so it's never another box's Reply.

The same Check found nobody on the person's page of followers: the account is new, and X shows "Looking for
followers?" (its `emptyState`) where the list would be. That read as a list that didn't show, so the first save of
their followers, which holds X's whole day (`holdsTheDay`), would have failed every 15 minutes, as Threads' did from 13
to 16 Nov. From 0.147.11 the reader says so (`listEmpty`, `listEmptyIn` in the spec): the save says "No followers on X
yet, so nobody to save." and the day starts, and Check X no longer lists the page as one it read nothing on.

X names each picture's part for whose it is (`UserAvatar-Container-<username>`), and the outline kept those test ids as
they were. From 0.147.11 a network's spec can name such test ids (`testIdName`): the username is hidden as {1}, {2}…,
the same number as a link to them.

### A LinkedIn profile that says "1st" beside the real degree, read as not connected (0.147.9)

On 0.147.5 an invitation of 17 Nov 2026 was passed over as "you’re connected already", and reported. Its problem
report's outline showed a profile whose main button is Follow, then Message and More, with "· 1st" and "· 2nd" both
under the name: LinkedIn's newer top card can say "· 1st" beside the real one. That was known from the owner's Check
LinkedIn of 17 Oct 2026, but only where Connect shows in the top card. Here Connect is under More, whose menu isn't on
the page until it's pressed, so the "· 1st" was taken as theirs. From 0.147.9 (`readProfile` in
`src/networks/linkedin/profile.ts`) the other degree is theirs whenever both show, so the runner opens More and sends
the invitation, and Check LinkedIn tries Connect there too. Someone truly connected (only "· 1st", or Remove connection)
is passed over as before, and from 0.147.9 never reported: there's nothing left to do (decision 145), as on Facebook
and Alignable. Their own profile is passed over the same way. Their invitation waiting is still the person's to
accept.

### A Facebook chat's messages without the "Sent 33m ago" under them (0.147.8)

The owner's screenshots of 17 Nov 2026 showed Facebook chats on Needs you with one check-in six times over, each
saying "Sent 18h ago", "Sent 23h ago" and on, though it went once. Messenger puts that line under the person's last
message, and `messageIn` (`src/networks/facebook/chat.ts`) read it as part of the message, so each read brought the
same message with new words and core kept it again. Facebook's line at the top of an encrypted chat now starts "New
messages and calls are secured…", and it was kept as theirs.

From 0.147.8 `NOTICE` leaves off "Sent …", "Seen …" and "Delivered …" lines and the new encryption line. A row with
only that line is the person's message with no words in it (a picture, a sticker, a like or a file): it's read as
theirs, as core's `WORDLESS`, so their chat still ends with them (`yoursLast`) and nothing of theirs is answered twice.
Core's `withoutStatus` does the same for what an older extension sends, and migration 028800 cleaned what was kept.

### Check if it posted, pressed by the person, comes in front right away (0.147.10)

On 0.147.9, 18 Nov 2026, the owner pressed Check if it posted on two Facebook Page posts. The newer one, the Page's
first post, was found; the one under it came back "Facebook didn’t load your Page’s posts, so it couldn’t check". Its
Page post report of the evening before (0.147.5) showed why: the posting window was behind the owner's (`shown`
false), and there Facebook draws its newest post and leaves the rest "Loading..." however long it's scrolled and
waited on. Looking in front was kept to while the person is away (decision 120), and they were at their computer,
having just pressed it.

From 0.147.10 a look the person asked for (core's `asked` on the post `socialcontent.post.look_next` hands out, set by
Check if it posted and Check again) comes in front right away, as a Check does: `lookOn` passes it to the research
tab's `inFront`, and `WorkTab.inFront` takes `now` for that one read, then puts their window back. A look on its own,
10 minutes after a post that may have gone up, still waits for them to be away. `lookDrawn` waits 10 seconds
(`POSTS_HIDDEN_MS`) rather than 30 on a window Chrome doesn't show, as nothing more draws there.

### A Facebook post found by its words, with no link and cut short with "…" (0.147.6)

On 0.147.5 the owner's Page post of 17 Nov 2026 (12 PM Chicago) was still marked "didn’t find the post on your Page
after", though it was the first post on the Page. Its problem report's outline showed the Page's four newest posts
drawn, the first with the post's five pictures and its first sentence (15 words), then "…" and See more. Two things
kept it from counting:

- **No link.** Facebook leaves a new post's own time link empty until it's pointed at, and a new post has no comments
  whose time links give it away, so the post read had no link. `foundPost` passed any post without a link by. The
  profile's posts never had links for the same reason (every one kept as `link: null`).
- **The "…".** The first 60 letters of the post were compared with the start of the words Facebook showed, and those
  ended "lead?…", so neither started the other.

From 0.147.6 a post is found by its words alone (`postShown` in `src/jobs/helpful.ts`, used by `lookOn` in
`src/research/posting.ts`), with its link when the page shows one. The "…" Facebook ends cut-short words with is left
off before comparing (`startsLike`). `PostLook` says `found` apart from `link`, so a Page post found without a link
counts as posted after Publish, and Check if it posted marks it found. Check if it posted looks further back than the
look after posting (`POSTS_LOOKED_BACK`, 12, against 4), for a post that failed days ago. The tab's `drawPosts` hand
scrolls on while fewer than asked for are drawn and the page hasn't ended.

### Every way Threads shows to open its box, tried in turn (0.147.5)

On 0.147.4 two Threads posts of 17 Nov 2026 (05:38 and 05:44 UTC) still stopped at "Threads didn’t show the box to write
a post", this time with nothing pressed. Threads shows several ways to start a post, and which a page shows varies: on
16 Nov the box at the top of the feed, **New thread** in the side menu, and **Create** at the page's foot; on 17 Nov no
Create. The extension knew only two of them: the feed's box by a label it doesn't have (it's labelled "Empty text field.
Type to compose a new post." while it shows "What's new?"), and Create. So on 16 Nov it pressed Create, and on 17 Nov
nothing. From 0.147.5 (`threadsStarts` in `src/research/post-short.ts`) each way is found by its label or the words it
shows, and they're tried in turn, best first (the feed's box, New thread, Create): the next only when the one before
opened nothing to write in, closing what it did open, as Escape does.

### Threads' New thread box found when it opens as a menu (0.147.4)

The problem check of 17 Nov 2026 (01:23 UTC) found two Threads posts of 16 Nov (19:54 and 23:19 UTC, on 0.142.0) that
stopped at "Threads didn’t show the box to write a post". Each page showed the box open: Create, at the page's foot, had
opened New thread with its box to write in, Add to thread and Post. Threads now draws that box as a menu, not as a box
over the page (a dialog), so the posting hands never found it. From 0.147.4 a menu holding a box to write in counts as
the box over the page; a menu without one, such as More's, never does (`dialogOf` in `src/research/post-short.ts`).

### A Facebook Page's posts waited on before a post counts as not there (0.147.3)

Four of the owner's Facebook Page posts (15 Nov 2026, 11:03 AM and 4:17 PM; 16 Nov, noon and 5:15 PM CT) were marked
"It pressed Publish for your Page in Meta Business Suite, but didn't find the post on your Page after." Every report's
outline showed the Page's posts as two empty boxes saying only "Loading...": the Page was read the moment it opened,
and Facebook draws a profile's or a Page's posts only once they're scrolled near, and nothing at all in a window hidden
behind another (two of the four were hidden). None of the six Facebook profile posts ever made had its link found
either, for the same reason. So a post that may well have gone up was marked as not, inviting Post it now and a second
copy. From 0.147.3 (`lookOn` in `src/research/posting.ts`, the tab's `drawPosts` hand, Facebook's `postsDrawing`):

- **The posts are drawn first.** While the post isn't among those drawn, the first post still loading is scrolled into
  view (or the page one screen down while none shows yet), and the page is read again every 1.5 seconds, by the clock,
  until the newest four are drawn, for up to 30 seconds.
- **Then in front, while the person is away.** When they never drew, it looks once more with its window in front, only
  once the person has been away two minutes (decision 120); otherwise it goes on without.
- **"Couldn't check", not "not there".** When it still couldn't see them, the post says Facebook didn't load the
  Page's posts after Publish, so it couldn't check. Check if it posted (`src/research/look.ts`) says the same, and
  marks nothing found.
- LinkedIn's own posts and the other networks are read as before: their pages draw their posts with the page.

### Alignable group members read from the top once the list ran out (0.147.1)

The problem check of 16 Nov 2026 (19:24 UTC) found "Alignable showed no members of a group." on a members page that
showed 79. Each read of a group's members carries on from where the last got to (decision 148), scrolling past those
screens first and keeping nothing from them. The last read had stopped 4 screens down just as the list ended, so this
one scrolled past the end with nothing kept, said there were no members, and saved no depth, so every read after would
have done the same. From 0.147.1, when the list runs out before where the last read got to, nothing is reported and the
group's depth goes back to the top for the next read (`readMembers` in `src/jobs/alignable/groups.ts`). A members page
that really shows no one still says so.

### Posts on time with the posting window behind yours (0.146.0)

The owner's 12 PM posts of 16 Nov 2026 went up nearly two hours late: LinkedIn at 1:52 PM and Instagram at 1:53 PM.
They waited behind the 12 PM Facebook post, which took 1 hour 50 minutes, as Facebook posts had taken 44, 43 and 198
minutes on 14 and 15 Nov while the computer was on and Social Outreach worked all along. The posting window sits beside
the person's, mostly behind it while they work, and Chrome slows the timers of a page it hides: to once a second, and
once it has been hidden five minutes, to once a minute. The posting hands counted their waits in looks, so Business
Suite's 90 seconds after Publish were 225 looks of 400 ms, and at one look a minute nearly four hours. Posts go up one
at a time, so every post due after it waited too.

From 0.146.0 (`src/steady.ts`):

- **Waits go by the clock** (`waitFor`, `within`) in the posting hands (`src/research/post-here.ts`,
  `src/research/post-short.ts`) and in `putPostIn` (`src/networks/post-text.ts`): a wait is never longer than it says by
  more than one slowed look, however Chrome paces the page.
- **The background wakes a hidden posting window** (`pause`): while the page is hidden it asks the background as well
  (`hfos-wake`), whose timers Chrome doesn't slow, and goes on at whichever wakes it first. The background answers only
  for the posting and reading window's own tabs; anywhere else, or in view, the page's own timer wakes it as before.
- **Facebook goes last of the posts due at the same time** (`socialcontent.post.next` in core): it goes to two places
  and waits on Business Suite, so the rest never wait behind it. Soonest first is unchanged.

### The look at a post, and the comment research, on every network (0.144.0)

Decision 172 in docs/outreach.md, the owner's picks of 16 Nov 2026 ("1a 2a 3b 4a"): what decision 166 started on
Instagram goes on every network built: Facebook, LinkedIn, Alignable, Threads and X.

**The AI sees the post on every network.** A comment's draft opens the post's own page first and its picture, or its
video's frames, go with the draft, as on Instagram (above, 0.140.0):

- **The post's own part of its page**, as a comment there goes: Facebook's and LinkedIn's first post box on the post's
  own page, theirs by its writer's link (`lookStep` in each one's `work.ts`), never a comment under it; Alignable's
  discussion's post, by its id, never an answer; and on Threads and X the post the page is, by its address, never one
  it quotes (`theirPostPart` in `src/networks/alignable/auto.ts` and `src/networks/follows/auto.ts`).
- **Each network's own picture servers**, the only places a photo is fetched from (`PICTURE_HOSTS`): Meta's for
  Facebook and Threads, `licdn.com` for LinkedIn, `twimg.com` for X, and Alignable's own addresses. The manifest lists
  the new ones (`PICTURES` in `scripts/build.mjs`). A picture Alignable keeps anywhere else isn't looked at.
- **Facebook's comment** on a good post now opens the post before the AI writes, not after (`comment` in
  `src/auto/run.ts`). Warm-up comments are written by the like picker, from what it reads of their posts, as before.
- **Nothing else changes:** it's kept nowhere, nothing is pressed, and anything that doesn't work gives none, so the
  comment is written from the post's words as before.

**The comment research on every network** (`comment_research`, one of each network's once-a-day jobs, before the
profile read). One **Start the research** in Social Outreach → Settings → General → **Comment research** starts all six,
each with its own row, its own about 2,000 comments over 3 days, and its own guide that staff use on its own.

- **One driver for all** (`readCommentsFor` in `src/jobs/comment-research.ts`): asks HandsFreeOS for the batch, reads
  each search's posts, sorts each post's comments (core's `sortComments`) and sends the words alone, then the next batch
  35 to 60 minutes later (`again`). For anyone who didn't start one it does nothing and says nothing (`researchRuns`,
  asked by each runner before the job's turn).
- **What each network reads** (each one's `comment-research.ts`):
  - Instagram: everyday hashtags, as before.
  - Facebook, Threads and X: everyday search words (dinner, my dog, road trip and so on), each searched as the network
    ranks it, the busiest posts first, and the posts with comments opened.
  - LinkedIn: work search words (new jobs, wins, tips, hiring, events, asking for a recommendation), each post's own
    link from its menu's Copy link to post, caught on the page (`withLinks`).
  - Alignable: the posts in your town's group and in the groups you're in, a few screens of each.
- **A post read once isn't read again** for that research, in a later batch or day: which posts were read is kept in
  the extension's storage as short numbers made from their addresses (`postKey`), never the addresses, up to 1,000.
- **Only the comments are read.** Facebook's and LinkedIn's box of who reacted is never opened (`hfos-engaged` with
  `reactions: false`); Instagram's View more comments is pressed once, as before; nothing else is pressed, and nothing
  is written. Never the post writer's own comments, nor yours.

### LinkedIn posts keep their blank lines (0.141.5)

The owner's Content Creator post on LinkedIn of 15 Nov 2026 went up with every paragraph straight under the one before,
the hashtags too, though its words had a blank line between each (`postText`). LinkedIn's box takes pasted words a
line to a paragraph but drops the blank lines, as a ProseMirror box does; Facebook's and Instagram's (Lexical), X's
(Draft.js) and a Quill box keep them, which a test in Chromium with each showed. The same words copied from a web page
come with its paragraphs (HTML), an empty one for each blank line, and LinkedIn's kind of box keeps those.

From 0.141.5, when a box shows the pasted words but none of their blank lines (`lostBlankLines` in
`src/networks/post-text.ts`, reading the box's lines as a person sees them), it's emptied and the words are pasted
again with a web page's paragraphs (`postHtml`). A box that won't empty keeps the words as they went in, and one that
ignores the second paste gets the plain words back, so a post never goes in twice or empty. Boxes that kept the blank
lines get one paste, as before. It's every post `putPostIn` puts up: the Content Creator's on LinkedIn, and helpful
posts on LinkedIn, as well as anywhere else a box turns out to drop them. LinkedIn's real box ignored that second
paste, so from 0.147.12 the words are typed in instead: "LinkedIn posts keep their blank lines, typed in again".

### A look at reels before their comment, and no report when there's nothing to say (0.141.3)

The problem check of 16 Nov 2026 (01:23 UTC) looked again at "the AI had nothing to say on it", on Facebook's comments
and Instagram's drafts (10 from 13 to 15 Nov). Each came right after the AI wrote, its drafts all taken out by the
checks (decision 165), and no comment is the right answer when there's nothing real to say:

- From 0.141.3 a comment the AI had nothing to say on is passed over (`skip`, `NOTHING_TO_SAY` in
  `src/auto/comments.ts`, and Facebook's group posts in `src/auto/run.ts`): nothing reported, and one tried again is
  cleared. A reply to a question in a group still says so as before.
- **Instagram reels**: the look before a comment's draft (decision 166) found no part on the reels player
  (/reels/<code>/), which has no article and no link to the reel itself, so the AI had only the reel's words, which
  for a reel are mostly in its video. From 0.141.3 `theirPostPart` (`src/networks/instagram/auto.ts`) gives the reel
  the player opened on, while its account's links name them or they made it with its author (`openedReelOf`, as a
  comment goes there), and never the next reel under it.

### Comments on reels in the reels player, and Facebook posts closed to comments (0.141.1)

The problem check of 15 Nov 2026 (19:23 UTC) found two comments that couldn’t go:

- **Instagram**: "couldn’t find the post’s own box to comment in", on a reel. A reel's link opens the reels player
  (/reels/<code>/), which has no link to the reel itself and shows no box to comment in till the reel's own Comment
  opens its comments. From 0.141.1 a comment there goes on the reel the player opened on, while its account's links
  name them or they made it with its author (as a like goes, `openedReelOf`), by pressing its Comment (known by its
  icon, named by its count) and writing in the one box to comment in that shows (`writeTheirComment` in
  `src/networks/instagram/auto.ts`). The next reel is never touched.
- **Facebook**: "couldn’t find the box to comment in". The post's bar had its Like, React and Share but no Comment, and
  there was no box anywhere: Facebook draws a post that way when whoever posted it limited who can comment. From
  0.141.1 `writeComment` says `closed` then (`commentsClosed` in `src/networks/facebook/auto.ts`), and the step passes
  the post over ("it doesn’t let you comment on it") with nothing handed over or reported; a comment the person OK'd
  is told to HandsFreeOS as not sent, with that why. A post with its Comment but no box still says it couldn't find
  one.

### A reel's Likes box in the reels player (0.140.4)

The problem check of 15 Nov 2026 found a good post's likers that weren't read: "Couldn’t open the post’s Likes box." It
was a reel, which opens in the reels player (/reels/<code>/), the next reel drawn under it. Its bar reads Unlike (or
Like), its count of likes, then its Comment, Repost and Share, each with its own count. The Comment's count is in the
same button as its icon, so the button was named "3", not Comment, and the count of likes before it was never taken
for one. From 0.140.4 a bar's Comment is known by its own icon too (`isCommentControl` in
`src/networks/instagram/read.ts`), so the reel it opened on has its count of likes pressed, and read, as a post's is.

### Posts made with others on Instagram, and Facebook posts with no Like (0.140.2)

The problem check of 14 Nov 2026 found warm-up likes that never went, two on each network:

- **Instagram, a post made together.** Both posts on their grid were made with other accounts: Instagram writes
  "(someone) and 2 others" over them, the others behind a button or a link that lists them, and its own link names
  nobody. The like looked only at the first account, someone else, so it never pressed. From 0.140.2 a post is theirs
  too when they made it with its author (`madeWithOf` in `src/networks/instagram/read.ts`): named beside the author's
  link ("sam.lee and dana.reyes"), or among the others behind its button while the post is the one picked as theirs by
  its own address. In the reels player as well. A post that names someone else beside its author still isn't liked.
- **Facebook, a post with no Like.** The 0.139.1 outlines keep the words on a post's buttons, and they showed what the
  13 Nov guess ("Like (name)'s post") got wrong: the only button was "Share (name)'s post", beside who reacted, on a
  cover photo update with no Like or Comment at all. From 0.140.2 a post whose bar shows its Share and no Like is never
  offered to pick (`noLikeShown` in `src/networks/facebook/auto.ts`); a post whose bar isn't drawn yet still is, as its
  Like may come. When every post of theirs the page drew has no Like, the posts answer says there's nothing to like
  (`none`, as for Facebook's no-posts line): the warm-up passes as a skip with nothing reported, and a visit counts as
  one with no new post to like.

### A look at the post before its comment, and the comment research (0.140.0)

Decision 166 in docs/outreach.md, the owner's picks of 14 Nov 2026. Two things, both Instagram's till 0.144.0 took them
to every network (above).

**The AI sees the post.** A comment used to be written from a post's words alone, so a post whose words lean on its
picture or video ("It be like that 😂") got a comment about nothing in it, or none. From 0.140.0, with the post's own
page open for its comment (`draftComment` in `src/auto/comments.ts`, through the runner's `see`):

- **The tab finds the post's own picture or video** (`hfos-post-look`, `src/networks/post-look.ts`): the biggest one
  drawn in the post's own part of the page (Instagram's `theirPostPart`), never a face beside a name or a tile that
  opens another post.
- **A photo** comes back as its address. The background fetches it from Instagram's own picture servers and nowhere
  else (`PICTURE_HOSTS` in `src/auto/post-look.ts`: `cdninstagram.com` and `fbcdn.net`, which the manifest lists), with
  no cookies, and makes it a small JPEG, about 768 wide.
- **A video** gives up to 3 frames drawn from the page's own player: where it is now, then two fifths and four fifths
  of the way through, and it's put back where it was. A player that can't be read gives its cover instead.
- **It goes with the draft's request** (`hfos-draft`'s `look`) and is kept nowhere: not in the extension's storage,
  not in HandsFreeOS. Nothing is pressed and nothing is shown.
- **A look never stops a comment.** Anything that doesn't work gives none, and the comment is written from the post's
  words as before. A network whose picture servers aren't in `PICTURE_HOSTS` is never looked at.

**The comment research** (`comment_research`, `src/jobs/instagram/comment-research.ts`) is HandsFreeOS's own study of
how real people comment. HandsFreeOS staff start it in Social Outreach → Settings → General → **Comment research**,
and only the browser of whoever started it reads for it:

- **For everyone else it does nothing and says nothing.** The runner asks HandsFreeOS whether there's one to read for
  (`hfos-comment-research-next`) before the job gets a turn; with none, the job is marked done for the day with no
  line, no window and no step (`researchRuns` in `src/auto/instagram.ts`).
- **Where it sits in the day:** one of Instagram's once-a-day jobs, after **Check the people found** and before the
  profile read, in batches 35 to 60 minutes apart (`again`) until the day's share is read: a third of about 2,000
  comments a day, for 3 days.
- **A batch** is 2 everyday hashtags HandsFreeOS names (food, pets, cars, trips and so on: none about the business),
  5 posts on each opened in turn, and the comments each shows, with its **View more comments** pressed once. Nothing
  else is pressed, and nothing is written.
- **What leaves the browser** is each comment's words alone, sorted here first (core's `sortComments`) and again in
  HandsFreeOS: never who wrote it, the post, its caption or its address; no @name, link, email or phone number; never
  the post writer's own comments, nor yours; and nothing that reads like a bot's or an advert's ("DM me", "link in
  bio", promos, giveaways, crypto). How many were left out is sent as a number (`hfos-comment-research-save`).
- **At a person's pace,** with its window in front only while you're away from your computer (decision 120), and it
  stops for the day on any Instagram warning.
- **When it's read all it set out to,** HandsFreeOS sums it up and the card shows what it found. Nothing changes in
  anyone's comments until staff press **Use in everyone’s comments** there.

### A profile Facebook won't show (0.139.3)

The problem check of 14 Nov 2026 found a message that said it "couldn’t find “Message” on their profile". Their
profile showed Facebook's own page for something it won't show: "This content isn't available right now", a line on
why, Go to Feed and Go back, and no name. That's what someone sees after the person blocked them, or closed or hid
their profile. From 0.139.3 the profile reader says so (`unavailable`, from a heading in the main column with those
words, only when no name was found, as a shared post that's gone carries them too), and every step that opens their
profile (a message, a like, a friend request) passes them over with "Facebook says their profile isn’t available right
now", as a skip: nothing went wrong, so nothing is reported, and a message OK'd for them isn't sent.

### Event hosts, Facebook's new Like, a liked post's Likes box, and chat windows closed first (0.139.1)

The problem check of 13 Nov 2026 found three things the readers didn't know yet, and one the owner picked a fix for:

- **An Alignable event showed nobody** (five events in one week's read). A group's event draws its hosts in a part of
  their own (`hosts`), twice (a wide screen's and a narrow one's), under a one-word label that isn't a heading, and its
  guests only as faces and a count. A row around a host's links spanned both copies and took in the event's name, so
  no host was read and the event had no name. From 0.139.1 (`hostsShown` in `src/networks/alignable/read.ts`) each
  host is read from that part once, by their business: their name from its title, their business and town under it,
  and their business's id from their Connect; the event's name is its details' heading. Only with the event's details
  shown, as a list of events has a part like it on each tile. A link that opened Alignable's own search of events
  (/events/<kind>, with its filters and a tile for each) is no event: the week's read passes over it without a report,
  and keeps it as read.
- **A Facebook like on a visit didn't go** (three on 13 Nov, more from 10 Nov). On a post with no count in it,
  Facebook labels the post's Like with whose post it is, "Like Dana Reyes's post" (the outlines showed three or four
  words before "'s post", the post's only button), which wasn't a Like the reader knew, so it was never pressed. From
  0.139.1 it's a Like ("Unlike Dana Reyes's post" once pressed), never a comment's ("Like Dana Reyes's comment"). Page
  outlines keep the words around a name on a post's buttons now ("React with Like to [2 words]'s post"), and
  Facebook's own mark on its Like, so the next change of words shows.
- **An Instagram post's Likes box wasn't opened** on a post the person had liked: its bar says Unlike, then the count,
  and only a Like before the count was looked for. From 0.139.1 an Unlike counts too.
- **A Facebook message found five chat windows open, none theirs**, so nothing was sent, and chat windows left open sat
  over the posts a like went to. From 0.139.1 (the owner's pick, noted under decision 26 in `docs/outreach.md`),
  `closeChatWindows` in `src/networks/facebook/auto.ts` closes every small chat window left open over the page, by its
  own Close chat, before their profile's Message is pressed and before a like (on their profile, or a group's post).
  The chats stay in Messenger. A window with writing in its box is left open, as the person may be writing there.

### Likes on reels, in the reels player on Instagram (0.136.1)

The problem check of 12 Nov 2026 found no warm-up like on an Instagram reel had ever gone: each said "Couldn’t like
(their name)’s post on this visit". Their grid links a reel at /<name>/reel/<code>/, and Instagram opens it in the reels
player at /reels/<code>/, which draws the reel with the next one under it, no article around either, its account's links
(to /<name>/reels/) over its video, and a Comment button named by its count ("2") beside the icon labelled Comment. So
no author was found and the Like wasn't taken for the post's. From 0.136.1 (`openedReelOf` in
`src/networks/instagram/auto.ts`) the reel is the part around the first post Like out to where it holds an account's
link, while it holds no other Like; its account must be theirs, and a Comment is found by its icon too. The next reel
is never liked, and a player where the first reel isn't theirs likes nothing.

### Each creator's latest likes and comments, for picking who to study (0.136.0)

AI Social Media Content Creator sets itself up from 12 Nov 2026 (decisions 28 to 33 in `docs/socialcontent.md`): it
studies the best 10 creators on each network, the closest to what the business does with the best likes and comments
for their followers. From 0.136.0, every Instagram profile it reads (for a search, a profile or a creator's posts)
sends their latest posts with it, as `recent`: up to 12, newest first and pinned ones last, each with its likes,
comments, views (videos) and its first 200 characters of words (`creatorFrom` and `recentFrom` in
`src/research/instagram.ts`). They come from the profile's own answer, or from the posts its page holds when that
answer isn't there, so nothing more is opened. HandsFreeOS keeps 6 for its AI to read and works out the middle of
their likes and comments for their followers.

HandsFreeOS reads a shortlisted creator's profile again before picking them only while the reading computer runs
0.136.0 or later (`RECENT_FROM_VERSION`): an older build sends no `recent`, so it would ask again and again.

### Warm-ups while they decide (0.135.0)

The owner's rule of 11 Nov 2026 (decision 161 in `docs/outreach.md`): nobody gets a message before they follow the
business back (Instagram) or accept the request (Facebook, LinkedIn, Alignable). While they decide, the extension
keeps them warm instead. From 0.135.0 a warm-up on Today that carries `keepWarm` is a visit, every few days at random
(1 to 3 days apart, on no set rhythm) till their wait ends:

- It opens their page (their recent activity on LinkedIn, their business page on Alignable) and likes 1 or 2 of their
  newest posts (`keepWarm.likes`, which HandsFreeOS picks at random), the ones nothing rules out (never grief, illness or trouble, `neverLike`) and that
  aren't liked already, so each visit adds new likes (`visitPicks` in core's `addons/outreach/keep-warm.ts`). On
  Alignable only posts from the last four weeks count.
- Each like is noted as the extension's own, with the post's link and words. The first a visit liked comes back on
  Today for one short comment, as any comment does: Facebook's go on their own, and the others wait for your OK while
  that network's comments do.
- Nothing new to like: HandsFreeOS hears it (`outreach.warm_up.missed`) and the visit counts. A like that won't go
  stops the visit, and the AI helper looks at why.
- No friend request, invitation or follow comes after a visit: theirs went already.

HandsFreeOS lists visits only while your working computer runs 0.135.0 or later (`KEEP_WARM_SINCE`): an older build
would like one post and say a request comes next. When the wait ends with no answer, the tidying unfollows them or
withdraws the request on its own, 20 a day, and they're left alone unless they follow back or write first.

### A message after one that didn't go, on Facebook (0.134.3)

The problem checks of 10 and 11 Nov 2026 found the same person's message failing twice, a day apart, with "couldn’t
find a chat open with them". HandsFreeOS kept them by username, and their chat window links to them by number. The
first try left that window open, and Facebook keeps a window from page to page, so on the next try their Message only
brought it up again: nothing new opened, and a window open before proves nothing by its name, as a namesake's could be
the one. From 0.134.3, when a window open before showed their name, the one window showing it is taken whether it opened
now or was left open (`openedWindowLinks` in `src/networks/facebook/auto.ts`), and as for a window that opens without
the cursor (0.114.1), nothing is typed on that: the runner opens the number it links to, and only when Facebook shows
that profile at their username does the message go there, by that number, which HandsFreeOS keeps from then. Two
windows with their name, or a number whose profile is someone else's, still send nothing. Once it has gone, the window
is closed (0.134.1).

### Posts keep their paragraphs (0.134.2)

The AI writes a helpful post in short paragraphs with a blank line between them, but Chrome's insertText with the whole
post lost every line break in Facebook's box: the owner's post in a roofing group on 10 Nov 2026 went up as "…and just
wait.Turns out most folks…", one block with no space after each full stop. Instagram's box is the same kind (Lexical).
From 0.134.2 a post with line breaks is pasted into the box, as a person pasting it would, and the box keeps each
paragraph and the blank lines (`putPostIn` in `src/networks/post-text.ts`). A plain box (a textarea), or one that takes
no paste, is typed in as before. It's every post the extension puts up: a helpful post in a Facebook group, on
LinkedIn and on Alignable, and the business's own posts (`src/research/post-here.ts`). Comments and messages are typed
as before: they're one paragraph, and Enter would send them.

The run-together post also couldn't be found again: its words didn't start like the ones kept, so neither its link nor
who engaged with it was read. Posts are compared now with no spaces or line breaks at all (`foundPost` in
`src/jobs/helpful.ts`, LinkedIn's `startsLike` and Alignable's `linkToIt`), so the run-together ones up in the last
fortnight are found by the next daily read, and their comments and reactions become warm leads.

### Chat windows closed after a message (0.134.1)

Facebook keeps every small chat window open from page to page, and the extension never closed the ones its messages
opened, so they piled up over each profile it worked on. The problem check of 11 Nov 2026 found 6 open and 5 more in
the corner when a message couldn't tell which chat was the person's, and nothing was sent; the AI helper on a warm-up
the same evening found the windows in its way. Now, once a message's last text has gone, its window is closed by its
own Close chat (`closeWindow` in `src/networks/facebook/auto.ts`, asked for with `close` on the last part's
`hfos-message`). Windows it didn't send in, and Messenger's own chat page, are left as they are.

### Profiles with no posts, and drafts the AI answered with nothing (0.130.1)

The problem check of 10 Nov 2026 (early) found two things on 0.129.0:

- **Warm-ups on profiles with no posts.** Two warm-ups said there was no post to like on profiles where Facebook's
  own line under Posts says there are none to show (hidden from you, or never posted). Nothing went wrong there, so
  it's no longer a problem report: Facebook's post reader says so (`saysNoPosts` in `src/networks/facebook/auto.ts`,
  its words in `NO_POSTS_WORDS`, which page outlines now keep), and the warm-up ends as found done (decision 145's
  `skip`) while their friend request still goes without a like.
- **A draft the AI answered with nothing.** About 1 of every 25 of the AI's answers for outreach came back with no
  words at all, and a Facebook draft then said the AI couldn't write it. The worker now asks once more before it says
  so (`askedTwice` in `apps/worker/src/addons/outreach/today.ts`).

### Reading how the business's own posts did (0.134.0)

AI Social Media Content Creator's part 11 (`docs/socialcontent.md`, "Its own posts' numbers"). About 2 and 7 days
after one of the business's own posts went up, the reading window reads its numbers (`src/research/own.ts`), each
minute after posting and before any reading:

- It asks for the next post whose read is due (`socialcontent.own.next`) on the networks it posts on with no warning
  today, and opens the post by its link in each place it went up.
- **Instagram:** the post's own answer by the number in its link (`mediaIdOf`, `mediaInfoPath`, read by `postOf` as
  a creator's post is): views on a video, likes, comments and shares.
- **Facebook and LinkedIn:** the post's own page, by the network's reader (`shownOf`); the post is the one that starts
  the way its words do (`ownPostOf`, past "…" and See more), else the first. Its reactions count as likes, with its
  comments; neither shows views or shares there.
- It says what each place showed (`socialcontent.own.read`), or why it couldn't be read ("didn't show the post at its
  link"). A warning keeps the network's words for the day, for both social add-ons, and says nothing: the read is
  asked for again later, since one handed out is put off half an hour.

### One work window, a tab for each network (0.147.0)

Decision 171 (the owner: "limit it to only what it needs"). With every network and Content Creator on, a build before
this one could have about 19 windows open: a runner window per network, kept between steps when the next was under 5
minutes away, another for each ask beside it, one per network for Content Creator, and windows nothing remembered
after Chrome restarted the background or a new build loaded. Now two at most (`src/opened.ts`):

- **The work window.** Each runner's tab, each ask's (but those in your own window: getting your file, cancelling old
  requests) and Content Creator's are tabs of one window beside yours, opened when it isn't open (one at a time, so two
  networks starting at once never open two). The working tab is the one shown while no other network's page is read
  in front; a read that needs the screen brings the window in front with its tab, as before (decision 120).
- **The messages window,** minimized, as before (decision 125).
- **Each tab closes the moment its work is done:** a runner's at the end of each go (no more `KEEP_WINDOW_MS`),
  Content Creator's after each thing it does, an ask's at its end. The window closes with its last tab.
- **Nothing left open.** Closing a work tab closes the tabs and pop-ups its pages opened (`closeWorkTab`, by Chrome's
  opener). A tab of yours in the work window keeps it open, and the next work opens a window of its own. Each window
  and tab is kept in Chrome's storage with a mark for this run (`hfos.run`, in session storage, which Chrome forgets
  when it starts again and when a new build loads), so a background Chrome stopped while idle finds its window again;
  and a new run first closes what an earlier one left (`ready`, `leftovers`): a window it kept that still holds a tab
  it opened, or one at the size it opens its own at (1100 wide, up to 900 tall), only when every tab in it is a
  network's page and you're not in it. That also closes what builds before this one left, once this one loads.
- A runner takes over a tab after its background restarted only when this run opened it (`isOurs`), never one of
  yours that came to have its number after Chrome started again.

### Steps that couldn't go, and sign-in lines only on a sign-in page (0.142.0)

Decision 170's status card says when a network is stuck on one step, so the feed now tells a step that couldn't go
from one passed over:

- A job's line (a list saved, the day's reading, an hour's search, newest posts) goes to HandsFreeOS as `failed` when
  it couldn't do what it set out to (`jobKind`), else as `job`.
- A step handed to the person (a button or box it couldn't find, a different page) goes as `failed` (`outcomeKind`),
  one passed over (a profile it can't open, found done already) as `passed`. A helpful post that couldn't go up is
  `failed`.
- HandsFreeOS takes `failed` from migration `20261027027900`; an older API refuses it, so this build goes on a
  computer only once the API that takes it is live.

"Check you're signed in" now goes only with a page that really asked the person to sign in (`signedOutEnd`, Instagram's
and Alignable's "asked you to sign in"), or one that sent the window somewhere else. A page that didn't show a menu,
a profile or a list says what it didn't show, then "Ask again in a few minutes" (`ASK_AGAIN`), or that it tries again
on its own; a list that showed nobody asks again only if the person has some.

### The person's followers on Threads open now (0.141.4)

The owner's Check Threads on 16 Nov 2026 (0.141.3) found Follow and pressed their count of followers, and still no box
showed. Tried in the owner's own Chrome that night, with their OK: a click on the button around the count opens the
box of their followers (with Followers and Following tabs, a search box, and a row for each person with Following or
Follow back), and scrolling it draws more. But Threads wraps that button in two parts whose words are just the same
("441 followers"), and those come first on the page, so `followersIn` took the outer one and the press landed around the
button, which opens nothing. From 0.141.4 it takes the innermost part that says it, and presses the button around that.

This mattered more than Check showed: Threads' first day waits on its first save of the person's followers
(`holdsTheDay`), so since Threads was turned on it had searched, followed and liked nothing, and only tried that save
again every 15 minutes. Its line no longer tells a signed-in person to check they're signed in: it says the box didn't
open from their count. And a profile with 0 followers has nobody to save, so its day starts.

### Following, and the person's followers, on Threads (0.141.2)

The owner's Check Threads on 15 Nov 2026 (0.141.1) said each profile it looked at was followed already, so Follow
was never tried, and read none of the person's 441 followers; the runner's Your newest followers had failed every 15
minutes that day. Threads' side menu now lists the person's feeds, Following among them, as a link like the rest, and
the profile reader took the first control saying Following anywhere on the page for the profile's own. So the header
was the whole page: every profile read as followed, its bio took in the posts under it, and its name was the bar's.
From 0.141.2 the header (`headerOf` in `src/networks/threads/spec.ts`) starts from a button that isn't a link, never
takes in a side menu, and its controls and words leave out side menus and posts (`NOT_HEADER`). "Follows you" beside
their name, which Threads shows (its `BarcelonaProfileFollowsYouPill`), says they follow back, as Follow back does.

The count of followers is a button that opens their box. After a click alone on it nothing showed, so it's now pressed
as a pointer presses (over, down, up, then the click), and Check Threads brings its window in front first and waits
longer for the box. If it still doesn't show, Check notes `checkup.followers` with whether the count was there to
press, beside the page's outline.

### Messages on Threads (0.141.0)

The owner, 15 Nov 2026: "i want threads to work like instagram where if they follow back then we can message them and
we warm up for 2 weeks and then unfollow if they don’t follow back". The follow, the warm-up and the unfollow after the
wait were there already; Threads has had messages on the web since May 2026 (`/messages/`, a chat at
`/messages/t/<number>/`), so from 0.141.0 it messages there as on Instagram (docs/outreach.md, decision 167; the
owner's picks 1a 2a 3a):

- **Its first message once they follow back,** or to a good fit who follows you already, written by the AI from their
  profile and sent as your Sending choice says, then follow-ups, within 10 first messages and 15 follow-ups a day
  (halved while the account is new and after a warning). Never to someone who doesn't follow you: HandsFreeOS refuses
  one (decision 159).
- **Only in their own chat:** opened by its number when it's kept, else by Message on their profile, which Threads
  shows once they follow you. It types only in that chat's own box while it's empty, sends with Send (or Enter where
  none shows), and takes out what it typed when anything's off (`src/networks/follows/chats.ts`).
- **Replies read every minute,** in the window that keeps your messages open (`src/auto/watch.ts`), and answered any
  time of day, as on every network (decision 133). Once a day, while Collect is on, your chats are read for the AI
  (**Read my chats**, `src/jobs/follows/chats.ts`, 60 a day).
- **Check Threads** opens your messages and the newest chat too, and looks for its box and who it's with, never typing
  in it: the other person would see you typing.

The readers were built from Threads' code and Messenger's usual markup, before anyone's Check outlined them, so the
first Check Threads tunes them. Nothing changes on X.

### The reply box emptied on Threads (0.140.8)

The owner's second Check Threads (15 Nov 2026, 0.140.7) found the Like and the box under the post, wrote its word
there and found the arrow to send it, then said "the reply box didn't empty again". Threads' editor (Lexical) ignores
Chrome's select-all-and-delete, and takes a replacing only once it has seen the selection, a moment after it's made.
Now a box is emptied with `emptyIn` (`src/networks/looking/looks.ts`): Chrome's delete first, then, while there's still
writing, all of it selected again and replaced with nothing 150 milliseconds on (longer each try, three tries), only
ever with the focus in the box. Check Threads and X take their word out with it, and the runner takes out what it typed
with it when there's no button to send it by. Instagram's boxes, plain ones, are emptied as before.

### Liking and replying on Threads (0.140.7)

The owner's Check Threads on 15 Nov 2026 (0.140.5) said liking and commenting weren't working: "no Like on the post"
and "no box to reply in, and no Reply on the post". Its outline showed why. Threads names its posts' Like, Reply,
Repost and Share icons by a `title` on the icon with a <title> inside, not an aria-label, and the kit looked only for
aria-labels, so no post's Like or Reply was found (nor its counts). It also draws a box to reply in under a post on
the post's own page, named only "Empty text field. Type to compose a new post.", its "Reply to …" a placeholder beside
it, so it wasn't taken for one. Now (`src/networks/threads/spec.ts`):

- **An icon's name** is its aria-label, else the `title` on it, else the <title> inside it (`iconName`). A post's
  Reply is named Reply, or Comment where Threads shows that (signed out).
- **The box under the post** is the one to reply in on a post's own page: the box drawn to write in there, outside any
  box over the page. What's written is sent with the arrow beside it named Reply, which shows once it has words, and
  never with anything past the box's own part (the post's own Reply only opens another box). With no box under the
  post, its own Reply opens one over it, sent with its Post, as before.

### Check if it posted (0.140.6)

A post marked as didn't post may have gone up all the same: Facebook was still publishing two Page posts on 14 Nov
2026 when the extension gave up. From 0.140.6 the reading window looks for it on the network, where it hadn't gone
up, by its first words (`src/research/look.ts`): the top of the person's Facebook profile or the business's Page,
their own LinkedIn posts, their newest Instagram posts as Instagram's page loads them, or the top of their Threads or
X profile.

- Each minute, after posting and before reading its own posts' numbers, it asks for the next post to look for
  (`socialcontent.post.look_next`): one a person pressed **Check if it posted** on in HandsFreeOS, or one that may
  have gone up, once, 10 minutes after it was marked as didn't post.
- It says what it found (`socialcontent.post.looked`). Found everywhere, the post is marked as posted, with its
  links, so its numbers are read. Not found, HandsFreeOS says so and when it looked, and the person can try again or
  mark it as posted.
- A network's warning stops it there for the day, for both social add-ons, as posting does. A Facebook Page post with
  no Page link in Settings → Posting says to add it.

### A Page's posts: Instagram off, and looked for on the Page (0.140.5)

Twice on 14 Nov 2026 (0.139.3) a post for the owner's Page was marked as didn't post: "It pressed Post on your Page,
but Facebook didn't show the post going up". Its problem reports showed Business Suite still on Create post 30 seconds
after Publish, with its "publishing" spinner up, and Post to holding the Page's Instagram account as well as the Page:
Business Suite picks Instagram for a Page that has it linked, and Post to (2026) is a list of accounts with each
picture badged by its network, not the tick `instagramOff` looked for. Now:

- **Instagram comes off Post to** before Publish: the list is opened, each picked account badged Instagram (or named
  so) is unpicked, and the list is closed (`instagramOff` in `src/research/post-here.ts`, steps `instagram:list` and
  `instagram:off`, or `instagram:kept` when it's still there). Instagram has its own post (part 10), so nothing goes
  up there twice.
- **Business Suite gets 90 seconds** after Publish, and it counts as gone up once its Create post is gone too (it
  leaves for the posts list).
- **Still unsure, it looks on the Page**, as a person would: the Page's newest posts are read for the post's first
  words, at once and again 45 seconds later (`putUpAt` in `src/research/posting.ts`). Found, it's posted, with its link.
  Not found, it says it pressed Publish and didn't find the post on the Page, so the person looks before Post it now.

### Instagram posts keep their shape (0.140.1)

The owner's Instagram carousel went up on 14 Nov 2026 with its slides cut to squares: the words at the bottom of the
first slide were cut off. The pictures are made 1080 by 1350 (4:5, the tallest Instagram shows in full), but Create
new post's cropping starts on a square, and Next was pressed straight past it. Now, on the step that shows cropping's
**Select crop** (an icon with no words, found by its label), it's pressed and **Original** picked, else **4:5**
(`igKeepShape` in `src/research/post-here.ts`), once, before Next. A shape that never shows leaves Instagram's
square and goes on. Posts already made need nothing new: their pictures are 4:5 already, and the next one that goes up
keeps its shape.

### The first posts on Instagram, LinkedIn and a Facebook Page (0.139.2)

The owner's first OK'd posts, on 13 Nov 2026 with 0.139.0, went up only on their Facebook profile. The problem
reports' outlines said why each of the others stopped, and each is fixed in `src/research/post-here.ts`:

- **Instagram:** Create's menu is on the page all along, hidden till Create is pressed, and its icons carry a title
  that reads as they do, so its Post read "PostPost" and was never picked. A control's words are now what a person
  sees in it, with an icon's title only when it has nothing else (`wordsOf`), and only what showed before Create
  counts as not the kind to pick.
- **LinkedIn:** its newer box's **Add media** opens a window of its own, with a place to drop pictures and **Upload
  from computer**, then **Next** back to the box. The window that opens is found (`addInMediaWindow`): the files go
  in through the field its button asks for (the picker held back, as ever), else dropped on its drop place, then
  **Next**.
- **The Page:** a Page of Facebook's newer kind has two numbers, the one in its link (`profile.php?id=…`), which
  Business Suite said wasn't available, and the Page's own (`delegate_page`). The `pageIds` hand gives every number
  the page says, the Page's own first (`pageIdsHere`), and `posting.ts` tries Business Suite with each in turn, up to
  three, while it shows no box at all; nothing is typed in one that didn't open.

### Studying creators on Threads and X (0.139.0)

AI Social Media Content Creator's part 17 (`docs/socialcontent.md`, "How it works"; decision 41 in
`HANDSFREEOS_CONTENT_CREATOR_IMPLEMENTATION_PLAN.md`). Threads and X join the networks it reads (`RESEARCH_NETWORKS`
in `src/research/run.ts`), by their pages and the readers their kits already have for Social Outreach
(`src/networks/follows`, the `found` of the tab's `read`), in `src/research/follow-read.ts`:

- **Find creators:** for each of the niche's searches, the network's top posts for it (X's Top, not Latest; Threads'
  default search), scrolled twice, whose writers are gathered with when they posted; then on X its people search
  (`&f=user`). Those known and the person's own account are passed over. Up to `most` profiles are then opened and
  read, and sent ten at a time.
- **A profile:** its name (none when it's the username), its bio with its link, its followers, when they last posted
  (from the posts it shows) and their latest posts' likes and replies (`recent`, as Instagram's are sent).
- **Their posts,** back to `since`: their profile, scrolled until the last of their posts on screen is older than
  `since`, or three screens bring nothing new. Only their own posts, never a repost or a reply to someone else. The
  first post is taken as pinned when it went up before the one under it, and never stops the scrolling. A post's key
  is its number on X (`status/<id>`) and its code on Threads (`post/<code>`); its likes and replies are kept, views
  aren't read.
- A sign-in page says to sign in; a page that doesn't show what's read has the AI helper look, then a report, as on
  Facebook and LinkedIn. Older builds never take Threads or X work: they ask only for the networks they read.

### Putting the business's own posts up on Threads and X (0.138.0)

AI Social Media Content Creator's part 16 (`docs/socialcontent.md`, "Posting"; decision 41 in
`HANDSFREEOS_CONTENT_CREATOR_IMPLEMENTATION_PLAN.md`). Threads and X join the networks it posts on, from the reading
window on that network (`src/research/post-short.ts`, called from `postHere`):

- **X:** x.com/compose/post opens X's box over the page: the words in its first box (`tweetTextarea_0`, only while
  it's empty), the pictures in its file field, then each post of the chain after **Add post** (`addButton`;
  `tweetTextarea_1`, `_2`…), then **Post** (**Post all** with a chain; `tweetButton`). Its link comes from the note
  "Your post was sent" (its **View**).
- **Threads:** its home page's "What's new?" (else **Create** in the side menu) opens its box over the page: the words
  in its first box, the pictures, each post of the chain after **Add to thread**, then its own **Post**. Its link comes
  from the note that it posted (its **View**).
- **Else its link** comes from the top of the person's own profile (their name from the menu's link to it) by its
  first words. A **Post** the network keeps off (the words run past what it takes) is never pressed: it's said.
- **How it did** (`src/research/own.ts`): the post's own page, by the network's reader, gives its likes and replies.
- Older builds never take a Threads or X post: they ask only for the networks they post on.

### Putting the business's own posts up on Instagram (0.133.0)

AI Social Media Content Creator's part 10 (`docs/socialcontent.md`, "Posting"). Instagram joins Facebook and LinkedIn:
an OK'd Instagram post goes up from the reading window on Instagram's home page (`instagramPost` in
`src/research/post-here.ts`):

- **Create** in the side menu, then **Post** when Instagram asks which kind (only a **Post** that showed after Create
  was pressed, never a comment's).
- **The pictures, or the person's video,** into Create new post's file field (else **Select from computer** with the
  file picker held back, else dropped on it). **OK** when Instagram says a video goes up as a reel, then **Next** past
  cropping and editing.
- **The words** in the caption box, only while it's empty, then **Share**, and waiting for "Your post has been
  shared" (up to about 3 minutes for a video; "couldn't be shared" ends it). Instagram's words are read piece by piece
  (`wordsIn`), as its boxes put them side by side with no space between.
- **Its link** comes from the person's own newest posts, as Instagram's page asks for them (their name from the
  Profile link in its side menu, the `me` hand), by its first words.
- A post's files are handed to the tab up to 40 MB together, within what Chrome passes to a page in one go; a video is
  up to 25 MB, core's most for a file.

### Putting the business's own posts up (0.132.0)

AI Social Media Content Creator's part 9 (`docs/socialcontent.md`, "Posting"). Each minute, before any reading, the
reading computer asks HandsFreeOS for the next OK'd post whose time has come (`socialcontent.post.next`) on the
networks it posts on with no warning today (Facebook and LinkedIn; Instagram from 0.133.0), and puts it up from
its reading window (`src/research/posting.ts`):

- **Its pictures** (or the person's video) are fetched from HandsFreeOS's storage on the person's own sign-in, and
  handed to the tab as files.
- **Facebook, the profile:** the home feed's "What's on your mind" box; words typed, pictures added, **Next** when
  Facebook asks for it, then **Post**. Its link comes from the top of their own profile, by its first words.
- **Facebook, the Page:** the Page's numbers from its page (its own first, from 0.139.2), then Meta Business Suite's
  Create post for it
  (`business.facebook.com`, in the manifest from 0.132.0), so the person's own profile is never switched to the Page
  while Social Outreach works as them. A tick for Instagram that's on there is turned off (Instagram has its own post).
- **LinkedIn:** the feed's **Start a post**, then LinkedIn's **Next** or **Done** after its picture editor, then
  **Post**; the link from **View post**, else from their own posts.
- **Adding the files** (`src/research/post-here.ts`) tries the box's own file field, pasting them into the words, the
  box's photo button with the computer's file picker held back (`holdPicker` in `src/research/tab.ts`, in the page's
  own world, so no window opens on the person's screen), then dropping them on the box, until the box shows them.
- **Never twice:** once Post is pressed in a place, it's never pressed there again on its own; a post that may have
  gone up is the person's to look at (`socialcontent.post.went` keeps each place it went up). A network's warning
  stops posting and reading there for the day, for both social add-ons, and the post goes back to waiting.
- **When a place doesn't work,** the post says why on the Calendar (with **Post it now** to try again) and a problem
  report goes to Admin → Problem reports with job `post.profile`, `post.page` or `post.feed`: what it did (`steps`),
  and the page's outline. Never a name.

Built from the networks' usual words and roles, not yet from page outlines of these boxes: the first reports will
say what to fix.

### Up to 50 of a creator's posts from their grid (0.131.0)

On 10 Nov 2026 the first posts reads on 0.130.0 worked, one post at a time, but read only the 12 posts their profile
first shows: standouts were judged against too few. From 0.131.0, while the furthest of their grid's posts is still
since the read's start and fewer than 50 are, their profile is brought in front and scrolled (`moreLinked` in
`src/research/instagram-read.ts`), as Instagram's grid draws more only on screen, and only while you've been away
(decision 120). Up to 10 screens; two that show nothing new end it. Their page gives back up to 90 of its grid's
links (`HELD_MOST.profilePosts`). Each post read is one of the day's steps, so a read cut off by the day's room
saves what it read.

### Their posts, when Instagram's list of them isn't there (0.130.0)

On 10 Nov 2026 both ticked creators' posts reads ended in 10 seconds with nothing saved: Instagram's answer for their
profiles isn't there any more (404), so their profile came from their page, with no account number to ask for their
posts by, and the read stopped there ("no account id"). From 0.130.0 a posts read has more ways, in turn:

- **By their number,** from Instagram's answer or, when it isn't there, from the name their profile page gives itself
  in its own scripts (`"profilePage_<number>"`, `profilePageId` in `src/research/held.ts`).
- **By their name** (`postsByNamePath`), as Instagram's profile page asks when it has no number: the same answer, read
  on page by page the same way.
- **One at a time** when neither list comes: the posts the page's data holds, else each post its grid links to
  (`/api/v1/media/<number>/info/`, the number from its code), newest first back to the read's start, at most 24 (50 from 0.131.0). Two
  that don't come in a row, before any did, end it.

A way that doesn't come while another does has no helper and no report. When no post came at all, a problem report
(`read.posts`) says what each way answered. (Until 0.131.0 a read done one at a time was reported too; it's the
usual way now, so it isn't.) Their grid's posts
all being older than the read's start finishes with nothing new, no report.

### Ticked creators read the same day (0.129.0)

On 9 Nov 2026 two Instagram creators ticked to study in the afternoon weren't read that day: six searches for new
creators were ahead of them in the queue, and the searches used the whole day's room on Instagram. HandsFreeOS now
hands out reading a ticked or added creator before any search, and from 0.129.0 searches stop at 300 of the day's 400
pages and answers on a network, so the rest is there for the creators someone ticks. A search stopped that way says
so ("Searching Instagram for new creators stopped for today…") and doesn't stop the network for the day.

### Chats still loading, LinkedIn's framed messaging, and profiles in professional mode (0.128.4)

The problem check of 9 Nov 2026 (evening) found three things on 0.128.2:

- **A Facebook chat still drawing its box.** A message found no chat open with them: their new chat's window showed
  the card about them and Facebook's loading mark where the box goes. Writing a message (`writeMessage` in
  `src/networks/facebook/auto.ts`) now waits up to ten seconds more while a chat window over the page is still drawing
  its box (`chatLoading`), after its first five.
- **LinkedIn's conversation in its frame, the tab still at their profile.** Two messages found no box to write in:
  their profile's Message opened a whole messaging page in LinkedIn's interop frame while the tab's address stayed
  their profile's, so no window over the page was theirs. On their profile, the box in the frame's messaging page now
  counts when the frame's open conversation is plainly with them (`messageBoxFor` in `src/networks/linkedin/auto.ts`).
- **Profiles in professional mode.** Two friend requests said Facebook couldn't tell where things stand on profiles
  with followers instead of friends, whose row beside Message held a button of the owner's choosing, Message and
  Follow, and no Add friend. Those buttons ("Book now", "Call now": `PROFILE_ACTION_WORDS` in
  `src/networks/facebook/vocabulary.ts`) now count with Follow and Search as saying nothing about where you stand, so
  such a profile is passed over (decision 156), and the page outline shows them.

### Their other posts, still loading on Facebook (0.128.3)

The problem check of 9 Nov 2026 found three Facebook warm-ups (decision 33) on 0.126.5 saying none of someone's posts
were right to like when only one had been read: each page showed one of their posts drawn and two or more of Facebook's
loading boxes below it, still loading, after the read's four scrolls. So the AI picked from that one post alone. The
wait on a loading box from 0.126.6 now goes on while fewer posts are drawn than the read takes (six), anyone's, not only
while none is. With six or more drawn, or nothing loading, it's done with after the scrolls, as before.

### Their posts, still loading on Facebook (0.126.6)

The problem check of 8 Nov 2026 found a Facebook warm-up (decision 33) saying someone had no post to like while their
profile was still loading its posts: the page showed only Facebook's loading boxes where the posts go, after the read's
four scrolls. Reading their posts (`readTheirPosts` in `src/networks/facebook/auto.ts`) now waits on a loading box, in
view, a little longer (five more looks, a second and a half apart) while no post is drawn yet, anyone's. A profile that
says it has no posts has no loading box, so it's done with after the scrolls, as before.

### Their comment, past a post's first 15 on Instagram (0.126.5)

The problem check of 8 Nov 2026 found the like on someone's comment (decision 116) missing their comment again, as on
4 Nov. Both reports' pages showed 15 of the post's comments (of 77, and of 272), with nothing to press for more: only
Instagram's mark for more on the way after them, as its newer layout draws more once the comments are scrolled down to
it. So a comment past the first 15 was never seen, and their latest post was liked instead. Showing more of a post's
comments once (`moreComments` in `src/networks/instagram/browse.ts`) now scrolls them down to that mark where there's
no View all comments or Load more comments to press, for the comment like and for reading a good post's people
(decision 92) alike.

### Events near you on Alignable's own Events page (0.126.4)

The problem check of 6 Nov 2026 found the week's read of events near the owner showing none, as on 29 Oct. Both of the
town's addresses it tried (/<town>/events, then /groups/<town>/events) only showed the town's group, with no events on
it, while Alignable's menu links Events to /biz/events. That page is now tried last (`EVENTS_AT` in
`src/jobs/alignable/events.ts`, and the same stop in Check Alignable). Its readers are still guesses: if it lists
nothing either, the report carries its outline, so the next check can read the real page.

### Facebook's main part, never one in its top bar (0.126.4)

The problem check of 7 Nov 2026 found a friend request saying Facebook showed a different page. The person was kept by
number, Facebook opened their profile at their username, so only the name could say it was them, and the read found no
name and no post though the page showed both, on the links by the tabs and on the post. The readers looked in the
page's first part marked main, and the only place one can come before the real one is the top bar, which an outline
leaves out. Every Facebook reader and press now takes the page's own main part, never one inside the top bar (`mainOf`
and `mainIn` in `src/networks/facebook/dom.ts`). That person had no Add friend, so the request now passes them over
(decision 156) instead of handing them to the AI helper and Needs you.

### No Add friend, Connect in More's menu, and posts with nothing to open (0.126.3)

The problem check of 4 Nov 2026, 19:23 UTC, found four problems on 0.126.2. From 0.126.3:

- **Facebook, no Add friend at all.** Ten friend requests to seven people said Facebook "couldn't tell where things
  stand". Their profiles have no friend button: only Message and Facebook's menu, or Message, Follow and Search. Facebook
  leaves Add friend out for someone who takes requests only from friends of friends, or who only lets people follow
  them. The profile reader says so now (`noAddFriend`, only when every other button beside Message is one it knows),
  and the request is passed over with that line: nothing reported, nothing handed to the person, and a step tried again
  is cleared. A button beside Message it doesn't know still reads as a page it couldn't read, so a renamed friend button
  is never passed over. The runner also tells HandsFreeOS (`outreach.request.closed`, decision 156 in
  docs/outreach.md), so Today never picks them for a friend request, or a like before one, again. If HandsFreeOS can't
  be told, the request is still passed over.
- **LinkedIn, Connect in More's menu.** More's menu now shows outside the profile's top card, so after pressing More the
  runner never saw Connect, and the AI helper pressed it each time. The runner now looks in the menu More opened, on
  the page or in LinkedIn's interop box (`menuItem`), and never presses one whose link invites someone else. Ignore
  under More goes the same way.
- **LinkedIn, no reactions to open.** A good post minutes old with no reactions was reported as "No reactions count on
  the post". It's reported only when HandsFreeOS saw reactions on the post.
- **Alignable, a group's discussion.** Who liked a good post on a group's own discussion page
  (/groups/<group>/<discussion>) was never opened: only /biz/discussions/<id> counted. Both do now, and the page its
  count may lead to (/biz/business_likes?resource=<id>) is read as the list of who liked it.

### Two misreads the problem check found (0.126.1)

The scheduled problem check (docs/operations.md, "The daily problem check") found two steps that kept failing on the
owner's computer on 3 Nov 2026, each from a page the extension misread, not from anything the network refused:

- **Facebook: a friend request "couldn't tell where things stand"** on profiles with no username. Their tabs link to
  the profile by its number too, and with no name in the page's title, a tab whose word Facebook's own list doesn't know
  (Check-ins, `sk=map`) was taken for the person's name, so Add Friend with their real name after it didn't count as
  theirs. Links in the tabs are never taken for a name now (`TABS` in `src/networks/facebook/profile.ts`).
- **LinkedIn: "LinkedIn didn't take the invitation"** after Connect. Its box "Add a note to your invitation?" now shows
  inside the interop box's shadow root, where the page's own look-ups never reach, so Send without a note was never
  pressed. The boxes over the page are looked for there too now (`boxesOver` in `src/networks/linkedin/auto.ts`), for
  Connect's box and for Ignore's.

Each is an entry in core's `PROBLEM_FIXES` (packages/core/src/support/problem-fixes.ts), so the desk's reports of them
from older versions clear once this is live.

### Every reply caught, and LinkedIn's chats read again (0.126.0)

The owner, 3 Nov 2026: "some messages on the different platforms being we are receiving aren't being recognized",
above all in chats the tool started (docs/outreach.md, decision 150). The live data showed each reply caught in the
end, but a second message never buzzed, and LinkedIn's Read my chats had read 4 chats ever. From 0.126.0:

- **A newer message is news.** Each sighting carries the chat's last line as the list or the open chat shows it
  (`last` on `ReplySighting`, `lineOf` in `src/networks/facebook/replies.ts`, Instagram's and LinkedIn's readers). The
  background keeps a short fingerprint of each (`withNewer`, `lineHash`, `hfos.replyLines` in `src/hfos/replies.ts`),
  never the words, for a week, and one that changed goes at once marked `newer`, ahead of the rest, even when the chat
  was sent a minute ago. Only that it changed is sent (`repliesInput`), never the line.
- **Replies a chats read finds are drafted next too.** HandsFreeOS answers Read my chats with who wrote back
  (`replied` from `outreach.chats.collect`), and Instagram's and Alignable's chats jobs with theirs, and the runner
  for that network goes now, as for the watch's (`heardReplies`, `onReplied` in `src/hfos/replied.ts`).
- **LinkedIn's rows are pressed.** LinkedIn's newer list links to no conversation, so the page read gives its rows
  (`rows`, `listedRows`), and Read my chats presses each not read lately by the name it shows (`pressRow`, and
  `hfos-open-chat` with `name`, in `src/networks/linkedin/chats.ts` and `browse.ts`), waits for that conversation to
  open, and sends it by its own id. A row that doesn't open waits for a day with something new. The list scrolls from
  its last row (`lastRow`).
- In HandsFreeOS, Facebook list replies are matched by the chat number a chat read kept, else by the one name, a
  reply after a friend or connection request or a comment counts, and a reply's draft keeps the chat it answers.

### Alignable's monthly connection limit (0.124.0)

The owner, 2 Nov 2026: Alignable's connection requests kept failing, and the box after Connect said they'd "reached
my monthly connection limit" and asked them to upgrade (docs/outreach.md, decision 147). The AI helper pressed its
Not now, and the request never went. From 0.124.0:

- **Alignable's page read says so** (`limit` on what its readers found, `monthlyLimitOn` in
  `src/networks/alignable/read.ts`): Alignable's words in a box over the page first, else anywhere shown on the page
  but what someone wrote. A box drawn ahead of time and hidden never counts.
- **Connect looks for it before Alignable's warnings** (`monthlyLimit` in `src/auto/alignable.ts`), as the page shows
  it after the press and when their page opens again. It tells HandsFreeOS (`outreach.requests.pause`), which keeps
  new connection requests, and the likes before them, off Today's list till the 1st of next month. The panel says so
  ("Alignable says you’ve reached your monthly limit, so new connection requests wait till Dec 1…").
- **Never a warning or a stop.** Likes, comments, messages and the rest of Alignable's day go on, nothing is halved,
  and the AI helper doesn't look. One tried again (Retry) goes back to the person, as any step that didn't go.
- **Start again** under Today's note, in the app, ends it sooner after an upgrade on Alignable; still at the limit,
  the next Connect pauses them again.

### Pop-ups you can read at a glance (0.123.1)

The owner, 2 Nov 2026, with a screenshot of two cut-off phone pushes: "the mobile notifications we getting are kind of
hard to understand at a quick glance" (docs/outreach.md, decision 146). Chrome's pop-ups take the phone's new words
from core (`eachPushWords`, `bundlePushWords`, `handOverPushWords` in `waiting-words.ts`): the network and what
happened in the title ("LinkedIn message to OK", "Alignable step for you", "Facebook reply needs you"), who in the
message, and "Click to…" where the phone says "Tap to…". A comment waiting now pops up as a comment, not a message.
Words only: nothing else changed.

### Retry all, and again after each update (0.123.0)

The owner, 1 Nov 2026: "any failures we should have a retry all option because we should be fixing those issues after
updates" (docs/outreach.md, decision 145). Retry and Retry all on Steps it needs you for now take any step, not only a
message or comment that didn't go (`outreach.need.retry`). A request, a confirm, a like before a request, or a comment
the extension writes itself goes back on Today's list with `retry` on its item. From 0.123.0:

- **Tried once more for each time it's put back.** The step's key carries when it was put back (`itemKey` in
  `src/auto/plan.ts`), so it goes again though it was tried today. Done, it's noted as any step is, which clears it.
  Found done already (connected, invited, asked, friends already: `skip` on the outcome), it's cleared
  (`outreach.need.clear`, `clearRetried` in `src/auto/retry.ts`). Anything else hands it back to Steps it needs you
  for (`handsOver`).
- **Once after each update, on its own.** The first go of a new version for a business presses Retry all
  (`retryAfterUpdate`, kept in `hfos-retried-for` in `chrome.storage.local`), so what failed before a fix is tried
  with it. Not a message or comment that didn't go (`sends: false`): one that went after all would go twice, so
  those wait for the person's Retry.
- **Done already isn't a failure.** A step found done already sends no problem report, and isn't handed over.
- **Facebook's "couldn't tell where things stand"** is handed over, and the AI helper looks first: a profile whose
  buttons it can't read is likely a new layout.
- **The helper says why it didn't look** (`notLooked` on the report's helper part): this computer's 80 looks used, the
  page unread, the AI not asked (with HandsFreeOS's words: its limit, the balance, busy), or HandsFreeOS not answering.
- **Alignable's Connect** reads their page as the press left it before opening it again: still theirs and still
  showing Connect, the AI helper looks there, while a box asking one more thing still shows.

### The AI helper, when a step doesn't go (0.122.0)

The owner's report of 1 Nov 2026: a like and an Alignable connection request didn't go, and nothing said why
(docs/outreach.md, decision 142). From 0.122.0, when a step on Today's list doesn't go on any network:

- **A learned way first.** For a step whose button the helper may press (Add friend, Confirm, Connect, Accept,
  Follow), the ways every computer trusts (`outreach.helper.ways`, kept an hour) are tried in the tab: one presses only
  when exactly one thing on the page fits it (`pressWay` in `src/networks/helper-view.ts`).
- **Then it looks.** The tab makes a view of the page (`helperView`: numbered controls with the network's own words,
  everything a person wrote as "[2 words]", the person as "(their name)"), the worker's AI says what it sees and one
  move (`outreach.helper.look`), and the tab takes it (`HelperHands.move`): a click that only clears the way, a scroll,
  Escape, a wait, or a press of the step's own button. Up to 8 moves a step, 80 looks a day on a computer
  (`hfos-helper-looks` in `chrome.storage.local`).
- **Inside a step** (`stepHelp` in `src/auto/helper.ts`), on a page the runner checked is theirs, it may press the
  step's button where the runner couldn't find it; the step's own check says whether it went, and a way that worked is
  noted (`outreach.helper.way`). LinkedIn's invitation box after the helper's Connect is sent as it is
  (`hfos-connect` with `sent`). Anywhere else (`helpAfter`) it only clears and says, and a step it cleared the way for
  is tried once more.
- **The report** carries the runner's own words as its note, the outline, and what the helper did; its id goes with
  the step's Needs you, for HandsFreeOS staff's See what it saw.

### Facebook's post search, with your playbooks' phrases (0.121.0)

The owner's report of 1 Nov 2026: the posts it found to comment on weren't about the playbook (docs/outreach.md,
decision 141). From 0.121.0 the once-a-day **Find posts** on Facebook, after the groups (or with none to go through),
asks HandsFreeOS for the day's phrases (`outreach.posts.words` with Facebook: the playbooks' own **Words to search
Facebook's posts with**, five a day in turn) and searches Facebook's posts with each, with Facebook's Recent posts
filter on (`recentPostSearch` in `src/jobs/posts.ts`). It reads three screens of each at a person's pace, pointing at
the posts' times first as in the groups (decision 138), and sends them in no group, found by search, with the phrase
(`facebookSearchPostsSave` in `src/hfos/saves.ts`). A post Facebook says is from past a week ago is left out. Nothing
is pressed. A playbook whose phrases the AI hasn't written yet, or that the person emptied, adds no search: Facebook's
search never falls back on the signs' words. The day's line says both: "Looked through 3 groups… Searched Facebook's
posts for 5 phrases: 12 posts sent for the AI to check."

### Counted, and on the ticker as it happens (0.120.0)

HandsFreeOS now counts everything the extension does on its own and shows what it's doing that very second on a
ticker along the bottom of every Social Outreach page (docs/outreach.md, decision 140). The counting happens in
HandsFreeOS as each save arrives, so older builds are counted too. From 0.120.0:

- **The ticker, every few seconds.** While a ticker of yours is on screen, HandsFreeOS says so on the beat's answer
  (`watched`) and over the live channel (`outreach.live.watched`), and the line goes every 4 seconds
  (`WATCHED_LINE_SECONDS`) instead of every 20. Once nobody's watching it's back to every 20 at the next beat.
- **Its own answers to requests say so** (`auto` on `outreach.friend.note`): a request the runner confirmed, or one the
  AI said to turn down (decision 136), counts as the extension's; one you answered yourself, or one gone before it got
  there, doesn't.

### Every job gets its turn, Facebook's new Like, and Alignable's Directory (0.119.0)

On Friday 30 Oct 2026 nearly every daily goal was missed (docs/outreach.md, decision 138). From 0.119.0:

- **Jobs take turns on each network** (`inTurns` in `src/auto/plan.ts`). After replies, the messages you OK'd and what
  waits on you, the job tried least today goes next: confirming requests, friend requests, warm-up likes, comments,
  partners and messages to write. A like that keeps failing no longer holds up requests, comments or messages. A
  warm-up like still comes before its own request.
- **Facebook's Like** is now "React with Like to …'s post" (`likeStateOf` in `src/networks/facebook/posts.ts`). The
  runner presses only a Like it can tell isn't pressed, and finds a post Facebook swapped out after scrolling by going
  back to the top a screen at a time (`pickedAgain` in `src/networks/facebook/auto.ts`).
- **LinkedIn's Copy link to post** is caught in every frame of the tab, from the clipboard's own writing and from the
  "Link copied" note's link (`src/networks/copies.ts`, `src/networks/linkedin/post-links.ts`). If it still finds no
  link, the problem report keeps the page's outline.
- **LinkedIn's short links** (`https://lnkd.in/p/…`, what Copy link gives now) are followed by the background, without
  cookies, to the post's own address (`src/jobs/linkedin/short-links.ts`). This is why 0.119.0 asks for
  `https://lnkd.in/*`; Chrome may ask you to allow it.
- **Facebook group posts' links** fill in only when the mouse goes over their time, so the runner points at each one in
  the feed and waits a moment before reading it (`pointAtTimes` in `src/networks/facebook/browse.ts`).
- **Alignable group members** are read from the group's Directory, /biz/groups/<group>/members (`membersPage` in
  `src/networks/alignable/read.ts`), and a feed post's Like counts as done once it shows Liked.
- **Every day, new messages on working days** (decision 139). With Keep working on other days on (under Working hours,
  on to start), each network works every day in your hours. First messages, follow-ups, Reconnect and partner asks wait
  for a ticked day (`newMessagesWait` on Today, read by `workLeft`); likes, requests, comments and replies go on.

Not yet tried on the owner's computer.

### The day the clocks go forward (0.119.1)

Before 0.119.1 a network's next start after its hours counted days as 24 hours (`nextStart` in `src/auto/plan.ts`). The
Sunday the clocks go forward is 23 hours long, so from 11 PM the Saturday before, the runners slept till Monday's
hours and skipped that Sunday, while Today and the panel said Sunday. Now the next start is today's while it's ahead,
else the first later day's by the business's calendar (`startAfterToday`), the same day the words name.

### Requests you get, answered as the AI says, on every network (0.118.0)

From 0.118.0 (docs/outreach.md, decision 136) HandsFreeOS's AI reads the profile of everyone who sends you a request,
against your playbooks, and says Confirm, Delete or Not sure. Your Confirm or Delete on Friend requests to decide goes
first. The extension then answers them on LinkedIn and Alignable too, not just Facebook:

- **LinkedIn:** an invitation to accept is on Today's list, and the runner presses Accept in the top card of their
  profile (`answerInvitation` in `src/networks/linkedin/auto.ts`), checks Accept is gone, and notes it as your answer.
  One to delete goes once a day after withdrawing, up to 30: Ignore in the same top card (under More when it isn't
  beside Accept), and the box's own Ignore where LinkedIn asks (`src/jobs/linkedin/ignore.ts`).
- **Alignable:** both go on My Network's Requests, on the row about that business, found by Alignable's id for it:
  Accept, or Decline (`src/networks/alignable/answer.ts`, `src/jobs/alignable/answer.ts`). It opens Requests again to
  see the row went. Alignable's Decline hasn't shown on a Check yet, so a row it can't answer is noted with the page's
  outline.

As on Facebook, nobody in Contacts, nobody you've chatted with, no partner and nobody on Don't pitch is deleted unless
you pressed Delete, and nobody on Never contact is answered. Not yet tried on the owner's computer. Builds before
0.118.0 leave LinkedIn's and Alignable's requests to you.

### LinkedIn's new conversation, Instagram's Follow Back first (0.117.1), and Alignable's new Messages (0.117.2)

On the owner's sends of 30 Oct 2026, on 0.117.0, every LinkedIn message through Message on a profile said "couldn't
find the box to write in", and some Instagram messages said "couldn't find Message on their account" (docs/outreach.md,
decision 135).

LinkedIn's Message takes the tab to the new conversation's page only once it has loaded its messaging, which can be after
the runner's pause, and the look for the box kept the profile's address it began with, so it never took that page's box
for theirs. Now each look goes by the page's address as it is then (`writeMessage` in `src/networks/linkedin/auto.ts`),
waiting up to 15 seconds after a Message that's a link. When they've written before, LinkedIn shows their past messages
over the box instead of a card about them: the box is theirs when the page's address names whom the Message pressed
named (`recipient`; `openMessage` gives the link, the runner passes it as `opened`).

Instagram shows Message only on accounts you follow, so a follower you hadn't followed back had only Follow Back. When
their account shows no Message and they follow you, the runner follows them back, notes it as a follow, then presses
Message (`followBack` in `src/auto/instagram.ts`). Nobody who doesn't follow you is followed.

Alignable's messages broke the same day (0.117.2): since midday on 30 Oct 2026 (between the 15:35 and 19:02 UTC
outlines) it draws a conversation's header with no test id of its own (it was `channel-header-loaded`) and its Send as
`messaging-send-desktop` (it was `messaging-send-external`). With no header to read, every message said "Alignable showed
a different conversation". The conversation's header is now the first header on the way up from its box to write in
(`chatHeader` in `src/networks/alignable/read.ts`), never Messages' list's own header nor the site's menu, and either
Send counts (`MESSAGE_SEND`), for the runner's sends, Read my chats, who wrote back, and noting the person's own.

### Replies seen by name, and answered any time (0.117.0)

Instagram's list of chats links to none of them, and neither does LinkedIn's newer list of conversations, so before
0.117.0 the messages pages kept open (0.113.0) saw no reply on Instagram, and on LinkedIn only the conversation open
on the page: a reply waited for the once-a-day chats read or for you to open the chat (the owner's report of 30 Oct
2026). From 0.117.0 (docs/outreach.md, decision 133) a row whose last line is theirs goes to HandsFreeOS by the name
it shows, never what they wrote, and HandsFreeOS takes it only when exactly one person you messaged on that network
goes by that name. Reactions, "You: …", Instagram's "Active 2h ago" and "Seen", InMails, ads and group chats are left
out. Facebook and Alignable read as they did.

Replies also go outside your working hours now: a reply to someone who wrote back is drafted at once, and sent once
you OK it (or on its own, as Replies says), hours or not. Nothing new goes outside them: first messages, follow-ups,
reconnects, likes and requests wait for the hours, OK'd or not. While a reply waits for your OK outside the hours, the
runner looks for it every 2 minutes. Stop for today and a warning still stop everything.

### Retry, spaced out, and fewer false "didn't take" (0.116.0)

A message or comment that didn't go waits on Steps it needs you for in HandsFreeOS, which from now has **Retry** on each
and **Retry all** over two or more (docs/outreach.md, decision 132). Each goes again as a new send, OK'd as it was, the
oldest now and each next one 3 to 7 minutes after the one before. Till its time its person is off the list for today,
and the list says when the next may go (`retryAt`); a runner with nothing else to do looks again then (`listSays` and
`retryWake` in `src/auto/plan.ts`), and still does one thing at a time at its network's pace.

The owner's sends of 30 Oct 2026, on 0.114.0, had LinkedIn and Alignable say "didn't take the message" of messages that
were in the conversation: LinkedIn drew its box afresh as it sent, and Alignable left the writing in its box. From
0.116.0 a message went once its box empties or once what was typed shows once more where the box is (`timesShown` in
`src/networks/facebook/dom.ts`), and what's left in the box after is taken out, so the next message finds it empty.

And on LinkedIn's newer messaging, Message on someone's profile opens a new conversation (`/messaging/thread/new/
?recipient=…`) drawn in the interop frame, which loads all of LinkedIn's messaging first: it said "couldn't find the box
to write in" every time. Now it waits up to 15 seconds for the box there, and takes it as theirs by the card over it
linking to them (`composeLinks` in `src/networks/linkedin/auto.ts`), as the address may name them by the other kind of
member id. Only a card linking to someone else, or an id of the same kind that isn't theirs, stops it.

### Each person kept by their network's own id (0.115.0)

Names and the names in addresses change, and a network's own id for someone doesn't (the owner, 30 Oct 2026). From
0.115.0 (docs/outreach.md, decision 131) the extension keeps and goes by that id wherever a network shows one:

- **LinkedIn:** a check of someone's profile (Check my connections, Research, and the checks of people found by topic)
  sends the member id its top card links to them by beside the name in their address (`seen` in
  `outreach.check.look`), and HandsFreeOS keeps whichever of the two it lacked. Today's list carries the id kept
  (`platformId`), so the runner goes by it: two links are one member when their ids agree, whatever the names in their
  addresses say, and never when they differ (`sameMember`, `keptMember`); Sales Navigator's id for a member isn't
  LinkedIn's, so between those two it goes by the name. A kept conversation that links to them by id is theirs with no
  look at their profile first, and when the name in their kept address shows someone else, or nobody, their profile is
  opened by id once (`openProfile`).
- **Alignable:** a check of a business's page sends its id and its address in its town the same way, and the runner
  goes straight to the conversation by the id kept, with no look at its page first for it.
- **Facebook:** a chat window's link gives their number, kept from 0.114.1 once a message goes (above).
- **Instagram** shows no id for an account in its links, only the name in its address, so it stays by that. Its chats
  are kept by their own key, which doesn't change.

### A post's link from its menu on LinkedIn's post search (0.112.0)

LinkedIn's newer post search links no post (the owner's Check LinkedIn of 29 Oct 2026), and a post with no link can't be
kept, so from 27 Oct its post search saved nothing. From 0.112.0 (docs/outreach.md, decision 123), on each screen of the
search, each person's post with no link, up to 8, gets its own from its menu: it presses the post's **Open control menu
for post by …**, then **Copy link to post**, then reads the link the page copied (`src/networks/linkedin/post-links.ts`,
`withLinks` in `src/jobs/linkedin/posts.ts`). That's all it presses.

- **Your clipboard is never written to.** Before any press it runs a small piece in the page's own world (`catchCopies`
  in `src/tab.ts`, `src/networks/copies.ts`) that keeps what the page copies on the page while the extension waits for
  it, and passes every other copy through as always. When that can't run, nothing is pressed.
- **No post's menu is pressed twice** in a search, link or not. A company's post is passed over, as before.
- **When it doesn't work,** after two posts in a row whose menu had no Copy link to post, or gave no link, it stops and
  notes the page in HandsFreeOS with its outline, taken while the menu was open (decision 74), once a search. Check
  LinkedIn does it for one post, so a Check shows whether it works.

### Replies Knowledge doesn't answer (0.111.0)

From 0.111.0 (docs/outreach.md, decision 122) what the AI writes reads the business's Knowledge and profile, as the AI
Teammate does. When someone asks something none of it answers, the AI says what (`unanswered` on the draft), its
draft says you'll check, and the extension hands that on with the reply (`outreach.send.queue`), so the reply waits
for you under Waiting for you with "Knowledge has no answer to …", whatever your Replies setting. The extension does
nothing else differently. A build before 0.111.0 sends none, so only what Replies holds waits.

### Cancelling from Sent requests (0.110.1)

From 0.110.1 a request you sent is cancelled from your friend requests, not from the person's profile (the owner's
report of 29 Oct 2026: on a profile, Cancel request couldn't always be found, so each one came to Needs you). The
ticked ones, Cancel all's and tidying on its own all go this way (`src/jobs/tidy.ts`):

- It opens your friend requests and presses **View sent requests**, as saving the ones you've sent does.
- For each one, it finds their row by the link to their profile, never by a name alone, scrolling the list for it
  (up to 60 screens, letting Facebook load more at the bottom once), and presses the **Cancel request** beside them
  (`src/networks/facebook/sent.ts`). When Facebook opens a box to be sure, it presses that box's **Cancel request**
  (or **Confirm**), never its **Cancel**.
- It checks their row no longer says Cancel request, and notes it in HandsFreeOS as before.
- Someone the whole list doesn't show has their profile opened instead, to see where things stand: friends now, or no
  request waiting.
- One it can't cancel comes to Needs you with "Under Sent requests, press “Cancel request” beside their name", or is
  passed over when it's working on its own.

**Check Facebook** tries cancelling there too, after View sent requests: a Cancel request beside someone, never
pressed.

Not yet tried on the owner's computer.

### Cancel all, and deleting requests you get (0.110.0)

From 0.110.0 (docs/outreach.md, decision 121):

- **Cancel all** under Old friend requests in HandsFreeOS marks every request of yours still waiting, however new,
  leaving out the ones the extension sent unless you untick that. The extension cancels the oldest of them straight
  away, up to the day's limit (30 on Facebook), and the rest once a day with the other once-a-day jobs, the way
  tidying on its own goes (`src/jobs/own-tidy.ts`), whatever you picked for tidying. LinkedIn's and Alignable's
  withdraw them the same way. Stop in HandsFreeOS clears the marks.
- **Requests you get, on Facebook,** go as you pick in Settings: confirm who fits (as before), confirm them all,
  delete them all, or confirm who fits and delete the rest. Confirming goes through your day as before. Deleting goes
  once a day, up to 30: on their profile it presses Respond, then Delete request (`decline` in
  `src/networks/facebook/tidy.ts`), checks the profile says Add friend after, and notes it as your answer
  (`hfos-friend-note`), even while noting is off. HandsFreeOS never picks someone in Contacts, someone you've chatted
  with, a partner, or anyone on Don't pitch or Never contact.

Not yet tried on the owner's computer. Builds before 0.110.0 still cancel Cancel all's requests, as tidying on its
own, but never delete a request.

### Its window waits till you're away (0.109.0)

From 0.109.0 (docs/outreach.md, decision 120) a read that needs the screen no longer pulls its window over your work.
Chrome draws nothing in a covered or minimized window, and some pages load only what's drawn: Instagram's boxes of
followers and likes, LinkedIn's box of who reacted, your profile's sections.

- **It comes in front only once you're away:** no key pressed and the mouse not moved for 2 minutes, as Chrome's idle
  state says (`src/away.ts`, the `idle` permission, which shows no warning). A locked or dark screen doesn't count.
- **It steps back the moment you're back,** giving you your window again (or just going behind, when you weren't in
  Chrome). What it was reading goes on unseen till its next page or step, which then waits again.
- **The runners on Instagram, LinkedIn and Alignable pass over what waits** (`src/auto/on-screen.ts`): a once-a-day
  job that met the screen while you were there is put off, never kept as done, and tried again once you're away, or
  10 minutes on. Likes, follows, requests and messages go on unseen meanwhile, and the day's last line says what waits.
  LinkedIn's helpful post is asked for as before; who engaged with it is its own job now (`engaged`).
- **An ask waits too,** saying so on its line in HandsFreeOS, and Stop ends it. **A Check comes in front right away,**
  as you pressed it to watch, and a step handed to you still comes to the front in its tab.
- **Its window opens beside yours,** at your window's right and the same height, without taking your attention.

Not yet tried on the owner's computer. A browser without Chrome's idle state (Safari may not have it) reads in front
as before.

Also from 0.109.0 (decision 119), so a draft can name each of someone's businesses: Instagram's reader keeps each line
of a bio, the @mentions in it and up to 3 of its links off Instagram ("Link: …", never the Threads badge), and their
check reads 8 of their posts, not 4; Facebook's check and look-up read 4 posts, not 2, and LinkedIn's 6 lines of the
About, not 3.

### More from finding people by topic (0.108.0)

From 0.108.0 (docs/outreach.md, decision 116):

- **A commenter's comment is liked first.** Someone found by their comment on a good post gets their warm-up on that
  comment, on the post's own page: their comment found again by who wrote it (`hfos-their-comment`), then only its own
  Like pressed (`hfos-like-comment`), never the post's or another comment's, and never one about grief, illness or
  trouble. On Instagram View all comments is pressed once when theirs isn't shown; on LinkedIn "Load more comments"
  never is; on Alignable it's their answer's Like. With none there, their latest post is liked in its place, and the
  page is noted with its outline once a day. The follow, invitation or connection request comes a day after, as for a
  post.
- **Up to 3 screens of a Likes or reactions box,** about 45 people: Instagram's Likes box scrolled twice, LinkedIn's
  reactions box scrolled (else its own Show more results pressed) twice.
- **Who liked and answered good posts on Alignable** (`post_people`, `src/jobs/alignable/post-people.ts`): once a day
  after the groups' posts, 5 good posts, each on its own page, its answers read, then its box of who liked it opened by
  its count, read up to 3 screens and closed again. Each business is checked by the AI from its own page first.
- **Found checks a day** is the business's setting now (10 to 100, starting at 30), which the extension reads from
  HandsFreeOS.

Guessed markup till the owner's next Check: the comment Like on all three networks, and Alignable's box of who liked a
post.

### Alignable's search in the towns near yours (0.107.0)

From 0.107.0 (docs/outreach.md, decision 115) Alignable's **Search for businesses** keeps the businesses in the towns
within 25 miles of yours too, the closest first. It sends HandsFreeOS your town as your business page's address writes
it (`hfos-finds-towns`, only on a day with a local search) and gets back the towns near it, from the US Census
Bureau's list, and today's one of them: the day's first local search goes again there, each town in turn from the
closest. Outside the US, or with a HandsFreeOS that can't say yet, it keeps to your town as before.

### Staying active in your groups on Facebook (0.106.0)

From 0.106.0 (docs/outreach.md, decision 114) Facebook's once-a-day jobs stay active in your groups, after finding
posts (`active`, `src/jobs/active.ts`). HandsFreeOS names up to 3 of your groups that fit and that no teammate works,
a different few each day, and how many posts to like there: 3 to 5 in all, within the day's likes. In each it opens
the newest posts, reads up to 10 (`hfos-group-feed`), and likes recent ones there at a person's pace
(`hfos-like-group-post`): never your own, one you liked already, an old one or one about sad news. Each is noted as a
like of yours. The recent posts there that ask something go to HandsFreeOS, which keeps one a day for a reply
(`hfos-active-reply`): Today lists it ("Answer a question in your group"), the AI writes a short, friendly answer with
no pitch and no link, and it waits for your OK at first, as comments do, then goes under the question on its page and
is noted as a comment. A Facebook warning stops it for the day.

### Your followers on Facebook (0.105.0)

From 0.105.0 (docs/outreach.md, decision 113) Facebook's once-a-day jobs read your followers once a week, after your
chats and before the day's checks (`followers`, `src/jobs/followers.ts`). It opens /me/followers, which Facebook sends
on to your profile's Followers tab, and reads it a screen at a time, up to 300, pressing nothing. Each follower goes to
HandsFreeOS as yours (`hfos-followers-save`), nobody in Contacts. Those who aren't your friends are checked by the AI
like friends, after your friends and inside the day's checks, and the good fits come onto Today for a friend request
("Follows you on Facebook"), with a like of one of their posts first while Like a post first is on. Stopped part-way,
what it read is kept and the list is read again next time. **Check Facebook** opens your followers after your friends.

### Events near you on Alignable (0.104.0)

From 0.104.0 (docs/outreach.md, decision 112) Alignable's once-a-day jobs read the events near you once a week, after
the week's helpful post (`events`, `src/jobs/alignable/events.ts`). It opens the events in the town your business
page's address names (/<town-st>/events, then your town group's /groups/<town-st>/events), and up to 5 events not
read before, one at a time at a person's pace. Who's hosting each and who's going go to HandsFreeOS as found
("Hosting or going to the Alignable event “Spring Business Mixer” in Austin, TX"), never your own business, and each
gets the AI's check from their own page before anything is done for them. Nothing on an event is pressed, so you're
never signed up: no RSVP, Going, Interested or Share. HandsFreeOS keeps which events were read, so none is read
twice. **Check Alignable** opens your town's events and the first event's page after its groups, pressing nothing.

### Their story liked as a warm-up on Instagram (0.103.0)

From 0.103.0 (docs/outreach.md, decision 111) an Instagram warm-up likes their story when their account shows one,
up to 20 a day. After reading their latest posts on their account, it opens their story's own page
(/stories/<name>/), presses View story where Instagram asks first, watches it a few seconds, presses the viewer's own
Like (`hfos-like-story`, `src/networks/instagram/auto.ts`), and closes it. The story is one of the warm-up's likes, so
a post of theirs is liked beside it only while the day's likes have room, and it's noted as a like with the story's
address, so the follow still comes a day later. The ring round their picture is read on their account, never a
highlight's. **Check Instagram** opens the story of the account it looks at, when there is one, and finds its Like
without pressing it (`story`).

### Accounts like yours on Instagram (0.102.0)

From 0.102.0 (docs/outreach.md, decision 110) Instagram's once-a-day jobs read accounts like yours after your hashtags
(`like_yours`, `src/jobs/instagram/like-yours.ts`): accounts whose followers are your kind of customer, up to 5, picked
by the AI or added in **Settings → Instagram → Accounts like yours**. While fewer than 5 are kept, once a week it runs
HandsFreeOS's searches (your area's chamber of commerce, its events, a business with the same customers, your niche
there) and sends the accounts each showed, never your own, for the AI to pick from. Each day it reads one kept account,
the one read longest ago: its latest 3 posts, sent for the AI's check, so who liked and commented on them is read next
(`post_people`); then the box of its followers, opened by its count of followers as a person opens it
(`hfos-open-their-followers`, only on another account's page), and up to 25 of them, never you or anyone you follow,
sent as people found who follow it, each checked by the AI from their own account before any like or follow. Nothing
is followed, liked or written there; it presses only the account's count of followers and the box's Close, and stops
on any Instagram warning.

### The week's helpful post on Instagram and Alignable (0.101.0)

From 0.101.0 (docs/outreach.md, decision 109) Instagram's and Alignable's once-a-day jobs ask HandsFreeOS for the
week's helpful post after reading who engaged (`weekly_post`, `src/jobs/weekly-post.ts`). The AI writes one a week on
each, for your own account; asked again in the week, the line says it's on Today, or when the next one comes. Nothing
is pressed on Instagram: Today shows the caption and the picture to take, and you post it from your phone. On Alignable
your OK sends your computer a `post` ask (`src/jobs/alignable/helpful.ts`): on your signed-in home page (/biz) it opens
the box to write a post (Start a post, Share an update and the like), writes the post in only while the box is empty,
and presses that box's own Post (`src/networks/alignable/compose.ts`). It never writes in a box to comment, reply,
answer or message in. Alignable's composer wasn't in the owner's outlines, so **Check Alignable** looks for it on the
home page (`post`), never writing in it.

### Birthdays and new jobs, once a day (0.100.0)

From 0.100.0 (docs/outreach.md, decision 108) Facebook's and LinkedIn's once-a-day jobs read who has news, after
tidying (`occasions`, `src/jobs/occasions.ts`): on Facebook its Birthdays page (`/events/birthdays/`), whose birthday it
is today, under its "Today's birthdays" (`src/networks/facebook/birthdays.ts`); on LinkedIn a few screens of Catch up
(`/mynetwork/catch-up/all/`), its birthdays and new jobs, the new job in LinkedIn's words
(`src/networks/linkedin/catch-up.ts`). What they show goes to HandsFreeOS (`hfos-occasions-save`), which keeps it only
for the people already kept. Today then offers a short note to those you've chatted with or who fit a playbook, which
always waits for your OK. Nothing is pressed or written on either page, and a warning stops it.

### Your profile, read on its own on the 1st (0.98.0)

From 0.98.0 (docs/outreach.md, decision 99) each network's once-a-day jobs end with `profile`: once your latest read
there is from before this month's 1st by your computer's clock, or there's none, it reads your own profile as **Read
my profile** does and has the AI check it, marked as read on its own (`own` on `hfos-profile-check`;
`src/jobs/own-read.ts`). A computer off on the 1st reads it the first day it works that month. Nothing is put in,
pressed or handed to you: what the AI suggests waits for your OK in Get ready, and Today says how many changes wait.
Other days it ends saying your profile was read this month.

### Tidying up on its own (0.97.0)

From 0.97.0 (docs/outreach.md, decision 98) each network's once-a-day jobs tidy up too (`tidy`), as you choose under
that network on Social Outreach's **Settings** tab (**Tidy up on its own**): **Off** (only the ones you tick on the
Friends tab), the old requests (to start), or on Facebook the old requests and friends to unfriend. HandsFreeOS picks
who (core's `own` in `outreach.friends.tidy`): the oldest requests nobody answered in your business's wait (3 weeks to
start), up to 20 a day; and friends to unfriend only where the AI found they aren't a fit and you've never chatted, up
to 10 a day; each inside today's limit with the ones you ticked, halved while a limit is, and none on a day Facebook
warned you. The extension goes through them with the same job as your ticks (`src/jobs/own-tidy.ts`), but hands
nobody to you: a step it can't do, it passes over. On each network:

- **Facebook** (after Friend requests): Cancel request under Sent requests (from 0.110.1), then Unfriend on each
  profile (`src/jobs/tidy.ts`).
- **LinkedIn** (after Invitations): Withdraw on Sent invitations (`src/jobs/linkedin/withdraw.ts`).
- **Instagram** (after Who followed you back, so nobody who followed back goes): Unfollow, never anyone who wrote
  back or a customer (`src/jobs/instagram/unfollow.ts`).
- **Alignable** (after Connection requests; new in 0.97.0, ticked too as **Withdraw old connection requests**): on
  each business's own page, by Alignable's id for it, the way to take the request back among its own buttons
  (`src/networks/alignable/withdraw.ts`): a **Cancel request** of its own, or **Request Sent** (or **Pending**) pressed
  as a button to open one, never as a link, which could ask again; then the box's own **Withdraw**, **Cancel request**
  or **Yes**, never a bare **Cancel**. It went once their page shows their own **Connect** again. No Check has shown
  Alignable's markup for a request that waits yet, so a page it can't work is noted with its outline (decision 74,
  `tidy.<why>`) for the next Check to show the real controls; not yet tried on the owner's account.

## What it tells HandsFreeOS

Signed in, the extension tells HandsFreeOS how things stand on your computer, so Social Outreach's **Live** tab on the
web and the phone shows it as it happens (decision 41 in docs/outreach.md, `src/hfos/live.ts`):

- **This computer.** Each install makes an id once and keeps it in its storage (`hfos.computer`), with a plain name,
  "Chrome on Windows" or "Chrome on Mac", that you can rename on the Live tab, or remove there when you don't use it.
  Chrome empties that storage when the extension is removed, so from 0.88.0 a new id says it's fresh until its first
  beat is answered, and HandsFreeOS gives it the place of your computer by the same plain name rather than a new one
  (decision 85). Only the computer you used last works:
  opening or coming back to the panel, a step of your own on Facebook, signing in, or Start my day or Stop for today
  pressed there makes it the one. On the others the runner stands by, and the panel says which computer works and
  how to work from this one instead. Nothing hands over by itself.
- **The beat** (`outreach.live.beat`): every minute while Chrome is open and you're signed in (the `hfos-beat` alarm),
  and a couple of seconds after the runner's state changes, a step is taken or you use the computer. It sends what the
  runner is doing (working, waiting for the next step, stopped, paused, standing by), its line and when the next step
  is, and the steps it took since (`hfos.live.steps`, each with its own id, kept until HandsFreeOS has it). A line alone
  goes at most every 20 seconds, and a line longer than 300 characters is cut short, so a beat is never refused for its
  wording. A beat that changes nothing keeps no record and tells nobody. With no beat for 3
  minutes the Live tab says your computer is offline and when it was last seen. Signing out sends a last beat that says
  so.
- **Your day:** **Start my day** and **Stop for today** in the panel are kept in HandsFreeOS (`outreach.day.start`,
  `outreach.day.stop`), and pressed in the app they reach this computer within seconds over the live channel; the
  answer to each beat says where the day stands (`hfos.live`). Offline, a press here waits (`hfos.live.press`), keeps
  its moment and goes with the next beat; a newer press wins. HandsFreeOS refuses Start my day after a Facebook warning
  that day, or while you do everything yourself, and the panel says why; Stop for today always stops here. A warning
  seen here is never undone here. A press here updates the answer kept at once. When a beat's answer says the day
  stopped or another computer works now, a once-a-day job under way ends at its next page, and the runner looks again
  as soon as the step under way is done.
- **Whose:** every line, waiting press and answer kept says whose it is (you and the business), so none goes as
  someone else's or to another business after signing in as someone else.

## Needs you: the number and the pop-ups

**Needs you** is on Today in HandsFreeOS, on the web and the phone (decisions 40, 42, 59 and 72 in docs/outreach.md,
`outreach.waiting`, the list once called Waiting for you): something you asked of your computer that needs you
(**Carry on**, **Skip**, **Stop**), replies handed over to you, messages waiting for your OK, each under the chat so
far (with **Approve all**), steps the extension couldn't do and hands to you (**I did it** or **Let it go**), and
friend requests to decide (**Leave it**). Since 0.44.0 the extension never lists it or answers any of it (decision
72, "The extension shows progress and activity only"): it counts it and tells you of it. The background keeps the
count (`src/hfos/waiting.ts`), and the panel says it in a line (`src/panel/needs.ts`):

- **The number on its icon** is everything waiting (`chrome.action.setBadgeText`, "99+" past 99). It's asked again a
  moment after a change of yours heard on the live channel (a message drafted, OK'd or sent, a step noted or handed
  over, a request answered), one HandsFreeOS made itself (a download brought in), or a change to your pushes, hours
  or training wheels by anyone (an owner may change yours); when the panel opens, after signing in, and every 10
  minutes with nothing heard (the `hfos-beat` alarm). Signed out, or with Social Outreach turned off or out of your
  reach, there's none; with no connection, the last number stays.
- **The panel's line**, under Next up: "3 things need you in HandsFreeOS" ("1 thing needs you in HandsFreeOS"), the
  icon's number, as a link to Needs you (`outreachPath(…, 'waiting')`, which opens Today, at its `#needs-you`, from
  `src/hfos/needs-you.ts`). Nothing shows when none wait, or while the count kept isn't for who's signed in and the
  business they save to, so picking another business never shows the last one's.
- **Chrome's pop-ups** (the `notifications` permission) follow your **pushes** setting, as your phone does: one for
  what's new at most every 2 hours in your working hours (to start), or one for each, with more than 3 at once going as
  one. A reply handed over pops up at once either way, and isn't told again in the bundled one; friend requests never
  pop up. Only the computer that works shows them (src/hfos/live.ts); the first look after signing in tells of what's
  there, replies too, in one pop-up at most. A click, or **Open in HandsFreeOS**, opens Needs you in HandsFreeOS in a
  new tab, never the side panel, at the part the thing waits in and the thing itself, brought into view and ringed
  (0.163.0, docs/outreach.md decision 202): a comment at Comments, a message at Messages, a step at Steps, a reply
  handed over at Replies. Each pop-up's id says where (`hfos-waiting-comment-<sendId>`, `popUpTarget`); a bundled one
  opens at the part of what waits first, from the last look. A step an ask hands you pops up the same way
  (`hfos-waiting-ask-<askId>`), and opens at its Carry on.
- **Steps it hands to you:** when the runner can't find a button or the box, Facebook shows a different page, or
  Facebook doesn't take a step, it hands the step to you (`outreach.need.note`, from the same waiting list as the
  steps it notes, so it keeps its moment offline), and still tries again another day. A message that didn't go is
  handed over by HandsFreeOS itself. The step noted later, however it was done, takes it off.
- **What it keeps:** the last list (`hfos.waitingFor`) and what a pop-up told of (`hfos.waitingFor.told`), each saying
  whose it is (you and the business). `hfos.waiting` is the steps waiting to be sent (src/hfos/noting.ts), not this;
  Today's count of them leaves out the steps handed to you.

## Each network's warnings

Any warning it sees ("You’re temporarily blocked", "going too fast", a security check; on LinkedIn the weekly
invitation limit, a restricted account, a security check, the search limit), in the tab in front of you or one it
works in, is noted in HandsFreeOS as that network's, once a day for the same words (`src/hfos/looked.ts`,
`outreach.warning.note` with its `platform`, decision 25). The extension then stops on that network for the day:
nothing done on its own there, and no ask there (bringing in your Facebook file still works). It keeps each network's
warnings apart (`hfos.warned`, by network, `src/hfos/warned.ts`; one kept by a build before networks is Facebook's), so
it stops even when HandsFreeOS can't be reached, and a Facebook warning seen on another of your computers stops it
there too. For 7
days your daily limits there are halved, and for 2 friend requests or invitations are off your list. A red note says
so: Facebook's under **Right now**, another network's in its own line in the panel (`src/panel/networks.ts`), and on
the web.

**A warning on one network never stops another** (Chris's rule): a LinkedIn warning stops only LinkedIn, and
Facebook's runner and asks go on; a Facebook warning leaves LinkedIn as it was.

## Load it in Chrome

People on a business's team follow the setup in HandsFreeOS (Social Outreach sends a first-timer there; Settings →
Set up again, or the Carry on line on any tab, opens it), which has the download and these steps in plain
words (decision 71). HandsFreeOS hands out the build itself, made with every deploy: the web app's `build` (and
`dev`) first runs `scripts/download.mjs`, which builds the extension for the HandsFreeOS the web app talks to (its
`NEXT_PUBLIC_` settings, so Vercel's for a deploy and the local stack's on your computer) and zips it with
`manifest.json` at the top to `apps/web/public/downloads/hfos-social.zip`. Nothing to release or commit: set the
version with `pnpm --filter @hfos/extension run stamp 0.151.1` and the next deploy hands it out
(`test/download.test.ts` covers it). The script changes `package.json`'s version and writes `release.json`, when that
version was made, which the download's button says beside the version as "Updated Nov 22, 1:00 AM" on each person's
own clock (decision 189); a version changed by hand fails the test until `pnpm --filter @hfos/extension run stamp`
is run. The web app lists the
extension among its dev dependencies for that alone: Vercel skips a deploy that touches nothing the web app depends
on, so without it a change to the extension only would never be handed out. The zip keeps its name
from version to version: Chrome knows an extension loaded by hand by its folder, so people unzip a newer one over the same folder
and press the reload arrow, and stay signed in. A business that keeps its own copy pastes its https link under Social
Outreach → Settings → General → **Where your team gets the extension** (on the web or the phone), and
everyone's download is that one instead. When a business starts Social Outreach fresh, the extension
forgets what it kept on the computer for it (chats read, steps not yet sent, the setup opened) the next time it loads
its settings (`forgetOnFreshStart`). The API refuses any build older than 0.94.1 with an ask to update
(`OLDEST_EXTENSION` in packages/core/src/mobile.ts, docs/outreach.md decision 94); the API's `MIN_EXTENSION_VERSION`
can raise that, never lower it.

To load your own build:

1. Build it: `pnpm --filter @hfos/extension build`. It lands in `apps/extension/dist/chrome`. To sign in, the build
   needs HandsFreeOS's publishable Supabase key in `HFOS_SUPABASE_PUBLISHABLE_KEY` (see "Where it signs in" below);
   without it the extension can't sign in.
2. Open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and pick that folder.
3. Pin it from the puzzle-piece menu, open facebook.com, and press its button: the side panel opens beside the page.
4. To bring in your Facebook or LinkedIn file from your downloads, press **Details** on its card and turn on **Allow
   access to file URLs**.
5. For LinkedIn, Instagram or Alignable: turn it on in HandsFreeOS (Social Outreach → Settings). There's nothing to
   allow in Chrome. Reload any of its tabs that was open before.

After a rebuild, press the reload arrow on the extension's card. A Facebook tab that was open before the extension was
loaded gets the reader when it's next reloaded, or the first time the extension asks it to read.

`node scripts/build.mjs --watch` rebuilds on every change.

## Where it signs in

The build writes where it signs in and saves into the bundle, from these settings in the environment, or in `.env.local`
or `.env` beside `package.json` (both gitignored; `.env.example` lists them):

| Setting                         | Left out                                      |
| ------------------------------- | --------------------------------------------- |
| `HFOS_API_URL`                  | `https://api.handsfreeos.com`                 |
| `HFOS_WORKER_URL`               | `https://hooks.handsfreeos.com`, for drafts   |
| `HFOS_WEB_URL`                  | `https://app.handsfreeos.com`                 |
| `HFOS_SUPABASE_URL`             | `https://ybupfghakoszfcxhyrby.supabase.co`    |
| `HFOS_SUPABASE_PUBLISHABLE_KEY` | none: the build reads pages and can't sign in |

The publishable key is public, like the web app's `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and still stays out of the
repo. **Point it at your own computer:** `pnpm env:local` writes `.env.local` with your local stack's values, so a
build after it signs in to the API on port 4000.

## When it reads a page wrong

**Copy page outline** and **Save page outline**, under **Something look wrong on this page? Tell us** at the foot of
the panel, give the structure of the page beside it, on a network that's on, as plain text: tags, roles, the network's
own words and labels, and the shape of every link (`src/networks/outline.ts`, with each kit's words: Facebook's
`outline.ts`, LinkedIn's `outline.ts`).
Everything a person wrote becomes `[2 words]`, and the people, groups and chats that links lead to become `{1}`, `{2}`…, the same number each time the
same one comes up. With the reader's counts at the top, that's enough to see what Facebook changed and fix the reader.

Since 0.48.0 the extension also sends this itself (decisions 74 and 75, `src/jobs/report.ts`): a problem report in
HandsFreeOS, read by HandsFreeOS's staff on the support desk's **Problem reports** page (`/admin/problems`), of each
page a job read, with what the readers found (counts and the network's own section names) and whether Chrome showed
the page, and the outline when something was missing: every read of your own profile, a step handed to you, an ask
that didn't finish, a step of the day that didn't go, on any network, and every page and step of **Check LinkedIn**. The beat says which
networks Chrome lets it on, so HandsFreeOS can say what to press when an ask waits on one.

## Rules worth knowing before changing anything

- **A kit per network.** Everything that differs between networks is in its kit (`src/networks/`): its sites, its
  addresses, its readers, its steps, its outline. A tab's network is found by its address, never by what the tab
  says, and every save says its network (`platform`), with its links and ids checked against core's kit
  (`NETWORKS[platform].link`, `src/hfos/saves.ts`).
- **Two add-ons, never mixed.** Social Outreach's work is everything outside `src/research/`; AI Social Media
  Content Creator's reading is `src/research/`, calling only `socialcontent.*`, its own helper action and core's
  problem report. They share the extension, each network's pace and its day's warnings, never each other's data, tabs
  or asks. Research's hands (`research.js`) are never a registered content script.
- **A network that's off runs nothing.** Its sites are the extension's from install (decision 85), but its script is
  registered only while it's on in HandsFreeOS and Chrome still lets it there (`src/networks/scripts.ts`).
  Nothing of the extension's is ever listed in `web_accessible_resources`: LinkedIn's pages look for extensions by the
  files they show. `test/manifest.test.ts` holds this.
- **LinkedIn, said plainly.** Its terms forbid software that automates it, and it restricts accounts it thinks are
  automated. So on LinkedIn the extension notes only what the person presses, reads only as they go or when they ask
  from HandsFreeOS (at a person's pace, in a window of its own, stopping on any warning), and builds nothing to get
  around its limits or its checks. What it does on its own there stays the person's choice, off to start, at
  LinkedIn's lower limits, and only on a day they started on LinkedIn. Finding people by topic (0.95.0, decision 92)
  keeps to the same: its found checks are profiles read inside the day's 40, never more; a post's reactions box is
  read as far as it first shows, never scrolled; Load more comments is never pressed; and the 15 invitations a day and
  80 a week stay as they were.
- **Pressing on LinkedIn only for what's asked.** LinkedIn's tab presses three things, each only on its own page:
  **Show more results** at the foot of a list that stopped loading (`scrollList`); on your own profile, **Edit intro**,
  then only the **Headline** field and that box's **Save** (`writeHeadline`); and on Sent invitations, **Withdraw** on
  the row of someone you ticked, found by their profile link (`withdrawFor`, `sameMember`), then the box's own
  **Withdraw**. Anything not as expected it stops at and hands to you. `test/linkedin-asks.test.ts` walks each on
  made-up pages, as written and with bare boxes. On its own (`src/networks/linkedin/auto.ts`), it presses Like only on
  a post they wrote, never a comment's (in LinkedIn's newer layout, the post bar's reaction button, found by where it
  is); Connect and **Send without a note**, never typing a note; a comment only in the post's own box, never a
  reply's, sent only with a button among the box's own that says Comment or Post (or "Post comment", "Submit
  comment"), never one past a link; and a message only in the box of the conversation with them, never one with
  writing in it. `test/linkedin-auto.test.ts` walks each, both ways. Your helpful post it types only into the box **Start a
  post** opens, while it's empty, and puts up with that box's own **Post**; who engaged it reads from your post and
  the box its reactions count opens, which it closes (`src/networks/linkedin/compose.ts`,
  `test/linkedin-helpful.test.ts`). From 0.95.0, on a good post its search found, it presses only that post's
  reactions count, reads the box it opens as far as it first shows, never scrolled, and closes it with its own
  Dismiss; it never presses Load more comments; and someone found there gets their like on that post's own page, its
  own Like as above (`test/linkedin-post-people.test.ts`). For your file, on Get a copy of your data alone
  (`dataPage`), it picks the data files, ticks only Connections, Invitations, Messages and Profile, and presses
  **Request archive** or **Download archive**; the password it leaves to you. `test/linkedin-file.test.ts` walks each,
  both ways.
- **Pressing on Alignable on its own, only on its own page** (`src/networks/alignable/auto.ts`). Like only on a post
  their business wrote, never its count or an answer's; Connect only on their business page, the link carrying
  Alignable's id for it, only while it says Connect, and never while their page shows their own Remove Connection
  (`/biz/connections/<their id>`, saying so: 0.94.0); a message only in their conversation's own box
  (`full-view-write-message`, on the page whose address names their business by its id), never one with writing in
  it, sent with its own Send (`messaging-send-external`). From 0.95.0 (decision 92) two more: a group's Join only on
  that group's own page (or its About or members page), its own and never one on another group's card, only while it
  says Join; and a comment once you OK'd it or the comment hold is past, only on the discussion's own page whose post
  is the one asked for, only in its own reply form at the top (`discussion-comment-reply-form`, never one under an
  answer), only while that form's box is empty, sent with that form's own Send. A forum answer goes only once you OK'd
  it. It never recommends there. Each is found by Alignable's test ids, its links' addresses and its words, never class
  names. `test/alignable-runner.test.ts` and `test/alignable-readers.test.ts` walk each, both ways.
- **Pressing on Instagram on its own, only on its own page** (`src/networks/instagram/auto.ts`). Like only on a post
  whose own link names them, on that post's own page, and only the post's own Like (in the bar with its Comment, never
  a comment's, which sits by its Reply), while it says Like; Follow (or Follow Back) and Message only under their name
  on their own account; a message only in the box of the chat with them (on its page, or over their account), never
  one with writing in it, sent with the box's own Send. From 0.95.0 (decision 92) a comment once you OK'd it or the
  comment hold is past: only on the post asked for, on its own page, when its own link names them; only in the post's
  own box, never one among its comments, only while it's empty; typed as a person types (`writeIn`), then sent with
  that box's own Post. On a good post's page it also opens the Likes box by its count of likes and closes it with its
  own Close (or Escape), and presses View all comments (or Load more comments) once. It never unfollows there on its
  own. Each is found by Instagram's own words, labels and link addresses, never class names.
  `test/instagram-runner.test.ts`, `test/instagram-comment.test.ts` and `test/instagram-readers.test.ts` walk each,
  both ways.
- **A comment or a Join only where a site says it does one** (decision 92, `src/networks/looking/kit.ts`). The tab
  answers `hfos-comment` and `hfos-join` only for a site whose kit declares them (`auto.comment`, `auto.join`):
  Instagram's comment, and Alignable's comment and Join. Anywhere else it says the extension doesn't do that there.
- **Each network on its own.** A warning or a stop on one network never affects another: each network's warnings are
  kept apart (`hfos.warned`), each network's asks and runner have their own line, tab and turn, and each runner
  looks only at its own network's.
- **Two windows at most** (decision 171, `src/opened.ts`). Work goes in a tab of the one work window, never a window of
  its own (`WorkTab` placed `window`), and the tab closes the moment that work is done. The messages window is the only
  other. Every window and tab it opens is noted (`noteWindow`, `noteTab`) so a new run can close what it left, and
  nothing closes a window the person is in or one holding a page that isn't a network's.
- **Addresses first.** Each kit's `urls.ts` (`src/networks/facebook/urls.ts`, `src/networks/linkedin/urls.ts`)
  decides what kind of page it is and what each link points to. The networks change their page code every week and
  their addresses hardly ever, so anything a link can tell, a link tells.
- **Never a class name.** Facebook's and LinkedIn's are scrambled and change constantly. The readers use links, roles,
  ARIA labels, headings and the network's own words (each kit's `vocabulary.ts`), in English for now.
- **Found by its link.** A person, group or chat is found by the link to it, and read from the largest box around that
  link that holds no link to anything else of the same sort (`collectLinked` in `src/networks/facebook/dom.ts`).
- **Page order, not the boxes around things.** An outline leaves out the bare boxes Facebook wraps around everything,
  so a reader never counts on what sits directly inside or beside an element: it goes by what comes before or after
  it on the page (`isBefore`, `elementsAfter`). `test/boxes.test.ts` reads every test page again with a bare box around
  each element and expects the same.
- **Reading only when asked, and noticing only the person.** The content script reads when the background asks (a
  job, the runner), and in the tab in front of the person it looks at the page as it settles for Facebook's warnings
  and, as the switches say, the chat open and a group's posts (`lookFor`); never in the extension's own work tabs.
  Besides that it only listens for the person's own clicks and Enter presses (`isTrusted`, never the page's), works out from the page
  around them whether one was a step and who to (`src/networks/facebook/actions.ts`), and tells the background. It never reads
  what was written, writes to the page, clicks, scrolls or sends anything, but for the next rules. What it does on its
  own keeps the owner's decisions: off by default, the daily limits, and a stop for the day on any Facebook warning.
- **The messages kept open are only read** (decision 125, `src/auto/watch.ts`). Their window stays minimized, and
  nothing on their pages is pressed, scrolled or typed; each is read where it stands once a minute, and loaded afresh
  at most every few minutes. A tab the person closed stays closed for an hour. A reply goes like every other message:
  drafted by the network's runner, inside its day, waiting for an OK as the person's Replies choice says.
- **Scrolling groups only when asked, slowly.** **Find posts** (`src/jobs/posts.ts`) only scrolls a group's own
  feed (`scrollFeed`, `groupFeedPage`), a screen at a time, 6 to 12 seconds apart: it opens nothing and presses
  nothing. Once a day, on its own, it also scrolls your friend requests and a group's members the same way
  (`scrollList`, `peopleListPage`, `src/jobs/people.ts`), 4 to 9 seconds apart, and your friends list and groups
  when asked (`scrollPage`, only on those pages). The look-up before drafting (`src/jobs/lookup.ts`) only opens and
  reads two pages in a window of its own, then closes it; none of these go on a day Facebook warned you.
- **Opening chats only when asked, slowly.** **Read my chats** (`src/jobs/chats.ts`) clicks the chat links in
  Messenger's own list and scrolls that list (`src/networks/facebook/browse.ts`), nothing else: never a button, never a box to
  type in. One chat every 7 to 14 seconds, at most 150 a run (60 once a day on its own), and it stops at once on a
  Facebook warning.
- **Instagram's followers: the newest only, and follow-backs from their accounts** (the owner, 21 Oct 2026). Save my
  followers only scrolls the box of followers, 8 to 15 seconds a screen (`SCROLL_PACE_MS`), and reads only the newest:
  200 the first time, then those new since the last save, 200 at most (`saveFollowers`). What it saves only adds and
  updates: nobody it didn't read is ever taken for gone or unfollowed. Who followed back is seen on their own account,
  30 a day at most, at the checks' pace, pressing nothing (`lookForFollowBacks`). `test/instagram-asks.test.ts` holds
  both.
- **Pressing only on the download pages and your own username and name pages, only when asked.**
  `src/networks/facebook/fetch.ts` presses Facebook's buttons only on Accounts Center's download pages and the chats
  (`fetchPage`), only for an ask the person made in HandsFreeOS, and only what's in the box on top, never behind it.
  It never types there: a password or PIN box on the page makes it wait for the person. Each step lists the words it
  may go by, the likeliest first, and one it can't find is handed to the person rather than guessed.
  `test/fetch.test.ts` walks a made-up Accounts Center, and again with bare boxes. The only other pages of Accounts
  Center it acts on are the username and name pages of your own Facebook and Instagram profiles (decision 89: your
  Facebook username's from 0.93.0, the rest from 0.94.0), only for a **Put these in** you pressed, and only the one
  with that profile's number in its address, on its own network's Accounts Center: your Facebook profile's on
  accountscenter.facebook.com, never Instagram's, and your Instagram profile's on accountscenter.instagram.com, never
  Facebook's, found as only the Profiles row that shows the Instagram account you're signed in to (`profileRowOn`).
  On a username page it types only into **Username**, only the
  new username you picked (on Instagram only while it holds that account's username or the new one), and presses
  **Done** only once the network allows it; after Done it presses **Change username** or **Confirm** once, only in
  the box on top, only when that box has nowhere to type or tick and doesn't offer to change the other profile too,
  and before reading its words, as they may say how long till the next change. On a name
  page it types only the name you picked: on Facebook into **First name** and **Last name** (its first word, then the
  rest), each found by its label, with **Middle name** left empty, then presses **Review change** once Facebook allows
  it, never picks how your name is shown (that stays as it is), and presses **Done** (or **Save changes**) once
  Facebook allows it; on Instagram into its one **Name**, then **Done**. After Done, on either, it presses **Change
  name** or **Confirm** once, on the same terms as the username's. It never ticks or unticks an offer, ticked on the
  page, to change the other profile's username or name too (`syncOn`, by the tick's label and its row), and never
  presses a box after Done that offers to change the other profile's username or name (`othersToo`): either is handed
  to you, so one network's never lands on the other. Any other box either network opens it leaves to you, and its own
  name page never counts as one. Check Facebook types a word in **Username** and puts yours back, and never presses
  Done. It never types a password or a code: a password, PIN or code box, "Confirm it's you" with ways to pick, or
  Instagram's "Verify your account", in a box, an alert or a heading, makes it wait for you (`askingHere`), and the
  network asking for one isn't taken for a warning there; nor is its
  refusal of a name or username, which ends the ask with its words, "Try again later" beside it included. Instagram's
  own "Try Again Later" box, saying nothing of a name or a username, is its warning there (`centerWarnings`), as on
  its own pages. `test/facebook-profile-edit.test.ts`, `test/accounts-center.test.ts` (through
  `test/center-pages.ts`) and `test/instagram-profile-edit.test.ts` walk made-up username and name pages.
- **Pressing on your own profile only for Put these in** (0.93.0, decision 89). Only on your own profile (one with
  **Edit profile**), only for a **Put these in** you pressed. On the About tab's editor: **Edit bio** or **Add bio**,
  else the Bio row's own **Edit** (or **Add**), found by its title "Bio" with at most one line of words between them,
  never one past another row's words (`bioRow`, `rowControl`); it writes only in the one box that opens, once it's
  the bio's by its name or the bio it holds (`bioBoxFits`; else that box's **Cancel** closes it), and presses only
  that box's own **Save** (`writeBioSteps`). On Contact and basic info: **Add a website** (or Add a link, `ADD_LINK`),
  the address in the one box it opens, and that box's own **Save** (`writeLink`). It never presses **Add a social
  link**, and never removes or changes a link that's there, but one you switched on from 0.98.0 (below). Check
  Facebook opens the same boxes, writes a word and takes it out, and closes them with their **Cancel**, never Save.
  Anything not as expected is handed to you.
  `test/own-profile.test.ts` and `test/facebook-profile-edit.test.ts` walk each on made-up pages, and with bare
  boxes.
- **Every part of your own profile, only for Put these in** (0.98.0, decision 99). Each form is filled by its fields'
  labels (`src/networks/fill.ts`): a field it can't find leaves the part unwritten and hands it to you, with where to
  press and what to put in and the page's outline. On Facebook (`src/networks/facebook/parts.ts`): **Add a workplace**
  on Work and education, its Company, Position and Description, **I currently work here**, and its **Save**; a post's
  **Actions for this post** menu, for **Pin post** on the post picked only, never **Unpin**; and a link's own
  **Edit** or **⋯**, then **Delete** and the box's confirm, only for a link you switched on. On LinkedIn
  (`src/networks/linkedin/parts.ts`): **Edit your custom URL** on public profile settings; **Edit contact info**, then
  **Add website**, its address and type, and **Save**; **Add position** (or the + by Experience) and its form's Title,
  Company, start month and Description, with **I am currently working in this role** ticked and notifying your
  network unticked; **Add featured**, then **Add a link**, the address, **Add** and **Save**; and a post's control
  menu for **Feature on top of profile**, never **Remove from Featured**. On Alignable
  (`src/networks/alignable/parts.ts`): the Elevator Pitch's box, My Ideal Customer's and the ideal partner's **Add** or
  **Edit**, and **Add a service**, each with its own **Save**; a code it emails is typed in HandsFreeOS. It types only
  what you OK'd, and says a part is in only once your profile shows it. `test/profile-every-part.test.ts` walks each
  on made-up pages.
- **Instagram's Edit profile form only for your bio** (decision 80, from 0.62.0). Only on your own form
  (/accounts/edit/), only for a **Put this one in** or **Put these in** you pressed: it writes only in the **Bio**
  box, only the bio you picked, and presses only the form's **Submit**, never Website, Gender or anything else there,
  and only once Instagram turns it on. The bio is kept on Instagram's "Profile saved.", or with Submit off a moment
  and the bio still in its box (`writeBioSteps`). From 0.94.0 a warning on the form ends the ask before anything is
  handed over, and a bio that doesn't show on the form read again after isn't said to be in. Its username and name are
  changed on Instagram's Accounts Center instead (above). Anything not as expected is handed to you.
  `test/instagram-profile-edit.test.ts` and `test/profile-everywhere.test.ts` walk a made-up form.
- **Pressing on profiles only for the people ticked, or HandsFreeOS picked.** Cancelling and unfriending
  (`src/networks/facebook/tidy.ts`) press only on a profile (`tidyPage`) the person ticked on the Friends tab, or from
  0.97.0 one of today's `own` picks as they chose (decision 98), and only those still on its lists, after checking
  it's them (`sameProfile`) and where things
  stand. The first press is a button under their name, never a link or the Friends tab (`buttonsOnly`); Unfriend and
  Confirm are pressed only in Facebook's box on top (`inBox`). It re-reads the profile after and hands anything else
  to the person, or passes it over on its own. `test/tidy.test.ts` walks a made-up profile's menu and box, and again
  with bare boxes. Alignable's withdraw (`src/networks/alignable/withdraw.ts`) presses only that business's own
  controls (`amongTheirOwn`), never a waiting link, and in the box never a bare Cancel; `test/tidy-own.test.ts` walks
  a made-up business page.
- **On its own, only from the list, only what you let it.** The runner (`src/auto/run.ts`) does only the kinds on
  your list for today that the list says it does for you (its `auto`), in the window it opened, one step per alarm
  (`chrome.alarms`), with its state in the extension's storage. It presses Add friend and Confirm the way tidying
  presses (`AUTO_PLANS`, a button under their name, Confirm in the menu Respond opens), Like only on the first post
  on the profile that's theirs and isn't liked yet, and types a comment only in the post's own box, never a reply's,
  sending it with its button or Enter (`src/networks/facebook/auto.ts`). Its presses aren't the person's, so the content
  script doesn't notice them; the runner notes each one itself, marked `auto`. It sends a message only once
  HandsFreeOS says it's OK'd (`outreach.send.*`, `workLeft`): it drafts it with the AI after looking the person up in
  its own window, queues it, and sends what's OK'd in their chat in Messenger, or the chat window their profile's
  **Message** opens, typing only into that chat's box and leaving one with writing in it alone (`writeMessage`). From
  0.94.1 it types only into a chat that shows it's with them, never a window left open from the person before, and
  sends nothing when there's none (`messageBoxFor`): a chat that links to a profile counts only by a key HandsFreeOS
  keeps too, their number or their username, never by a name someone else may share; a small chat window goes by its
  own header, the part around its **Close chat**, and one that links to nobody by the name Facebook showed for them,
  only when it opened as their **Message** was pressed, Facebook put the cursor in its box then (a window that pops up
  for a message coming in doesn't take it), and no chat open as it was pressed showed a name that may be theirs.
  Messenger's chat links by number, so for someone kept by username it opens their profile's **Message** instead,
  and when that takes the tab to their chat in Messenger, it takes their number from it once it shows their name.
  Facebook's chat windows link by number too, and put no cursor in a window that opens while the runner's is behind
  the person's (the owner's report of 30 Oct 2026, when every send through a profile's **Message** to someone kept by
  username stopped there). So from 0.114.1, when the one window that opened on **Message** with their name links to
  them only by a number, it opens that number's profile, and only when Facebook shows it at their username does it
  press **Message** again there and type into the window that links to that number (`openedWindowLinks`,
  `theirKey`); else it sends nothing, and says it couldn't make sure the chat was theirs. The number is noted with
  the message, so HandsFreeOS keeps it.
  Just before sending it checks again that the box is still theirs and no other box took the writing, and if not
  takes the writing out of every box it went in and sends nothing (`not_theirs`); writing it can't take out of a box
  that held the person's own is named in its line, for them to delete. When
  the person sends a few short texts (their voice, on to start), each part between blank lines goes as its own text, a
  few seconds apart, as long as typing it takes (`messageParts`, `partPauseMs`); once one has gone the message counts
  as sent, and its line says if a later one didn't. A message it couldn't send is reported as not sent, with why, and
  never tried again that day. Before a reply is drafted it opens their chat and brings its latest messages into
  HandsFreeOS (`bringInChat`, 0.33.0), since a reply seen in the list carries no words: the AI reads what they
  answered, and a yes comes back drafted as the next step, the video or the link, and is queued as that. A reply's
  draft says whether the AI found it simple, which with **Replies** (b) lets it go by itself; HandsFreeOS decides
  (`goesAsItIs`), and holds back any reply to someone who needs the person.
  `test/auto.test.ts` walks a made-up profile, post, chat and chat window, and `test/facebook-send.test.ts` the
  runner's sending, from Messenger or their profile's **Message**.
- **A warning stops the day.** The extension keeps the day's warnings itself (`hfos.warned`), so the runner and the
  asks on Facebook refuse to start, or stop, even when HandsFreeOS can't be reached.
- **Asks one at a time on each network, from HandsFreeOS only.** Only the computer that works takes one, and only the
  person's own; each network's line takes its own (`platform`), and an ask and a step of the runner's never go at once
  on one network (`inTurn`, by network). Its line goes at most every 20 seconds, its end
  keeps its moment and command id, and a step handed over waits half an hour at most. The panel's only button for an
  ask is **Stop**, for the one under way; it never starts one, and Carry on and Skip are pressed in HandsFreeOS.
- **The panel shows progress and activity only** (decision 72). It lists nothing waiting for the person and answers
  none of it: no message to OK, chat so far, reply, step to do or friend request. It says how many things need them,
  with a link to Needs you in HandsFreeOS, and a pop-up opens it there. `test/panel.test.ts` holds this.
- **Saving only when asked in HandsFreeOS; steps noted as they happen.** Nothing is saved until the person asks for it
  in HandsFreeOS, or lets the extension work on its own, but for what the two switches send as they go. The four
  steps are the exception, noted with `outreach.touch.save` as they're taken, and adding nobody to Contacts. Both go
  through the add-on's commands like any other client: `x-hfos-client: extension`, its version in
  `x-hfos-app-version`, and a command id and moment on every save, so the API can hold old builds to
  `MIN_EXTENSION_VERSION` and the audit log says "via browser extension".
- **Friends are each person's; Don't pitch is the business's.** Where your Facebook stands with someone (friends,
  asked, deleted) is kept for you alone, while the Don't pitch list is shared and says who added each person
  (`outreach.friend.set`). Older news never undoes newer: a list saved before an answer leaves the answer standing.
- **A step is counted once.** It gets its command id and moment when it's noted and keeps both while it waits, so
  sending it again gets the first answer (`src/hfos/noting.ts`). Waiting steps live in the extension's storage and
  go oldest first; one HandsFreeOS refuses is let go and shown as **Not saved**, with why.
- **Steps are found like pages are read:** by the button's label, the links around it and page order, never class
  names. `test/actions.test.ts` takes each step on the hand-written pages, and again with bare boxes around everything;
  `test/linkedin-actions.test.ts` does LinkedIn's both ways in one.
- **A step is noted once it went.** Where a page shows only a moment later whether a press sent anything (LinkedIn's
  Connect and its box, Enter in a LinkedIn box, the newer layout's reaction button and the comment box's own buttons),
  the kit says what to look at, and the tab looks then (`maybe` in `src/networks/kit.ts`).
- **The background worker holds the sign-in.** It keeps the Supabase session in the extension's own storage and
  makes every call to HandsFreeOS (`src/hfos/session.ts`); the panel asks it (`src/hfos/messages.ts`), and it
  answers only the extension's own pages. The offscreen page answers only the extension's messages meant for it.
  One holder means panels in two windows never refresh the sign-in at once.
- **Cut to fit before sending.** `src/hfos/saves.ts` builds each save from the read, cut to what the commands take
  (`packages/core/src/addons/outreach/limits.ts`, which has no zod so the extension stays small), and keeps a chat's save
  under the API's 256 KB limit by sending the newest messages that fit.
- **Each reader checks itself.** When a page should have something and the reader finds none, it says so and asks for
  the outline (`src/networks/facebook/page.ts`).
- **An outline never holds what a person wrote.** `test/outline.test.ts` checks that no name, message or id survives.
- **No remote code.** Everything ships in the bundle; the stores forbid downloading code.
- **No real pages in the repo.** The pages in `test/fixtures` are written by hand to look like Facebook's and
  LinkedIn's, with made-up people. A saved real page holds other people's names and messages, so tune the readers from
  outlines instead: `linkedin-feed-2026-10.html` and `linkedin-own-profile-2026-10.html` rebuild the owner's two
  outlines of 16 Oct 2026 element for element, with made-up words and links where the outline hid them (their own
  outlines come out as his did). HTML written by hand can't hold a link inside a link, as LinkedIn's pages do: a page
  writes the inner one as `<span data-as="a" href="…">`, made a link when the tests load it (`test/load.ts`).
  `test/linkedin-newer.test.ts` holds the readers and the steps on them.

## Where things are

| Path                                        | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/networks/`                             | A kit per network (`kit.ts`, `index.ts`), which are on (`on.ts`), each network's script kept in step, an older registration moved onto the kit's current sites (`scripts.ts`), the outline (`outline.ts`)                                                                                                                                                                                                                                 |
| `src/networks/facebook/`                    | Facebook's kit: one reader per kind of page, the steps, the addresses, its words, the outline, the download steps, the runner's and asks' (`work.ts`)                                                                                                                                                                                                                                                                                     |
| `src/networks/accounts-center/`             | Accounts Center's username and name pages for your own Facebook and Instagram profiles: the addresses, your profile among Profiles, what Meta asks first and its warnings (`pages.ts`), the writers (`username.ts`, `name.ts`) and the tab's asks there (`work.ts`)                                                                                                                                                                       |
| `src/networks/linkedin/`                    | LinkedIn's kit: its readers, the steps you take there (`actions.ts`), who wrote back, its words, its warnings, its outline, and the asks' steps (`work.ts`)                                                                                                                                                                                                                                                                               |
| `src/content.ts`                            | The script in each tab of a network that's on, by its kit: reads the page when asked, looks at the tab in front of you, and notices your steps                                                                                                                                                                                                                                                                                            |
| `src/panel/`, `public/`                     | The side panel: `account.ts` signing in, `status.ts` Next up and Done today, `networks.ts` Allow on LinkedIn and its warning, `needs.ts` how many things need you in HandsFreeOS                                                                                                                                                                                                                                                          |
| `src/asks/run.ts`                           | What you ask of it from HandsFreeOS: taking each ask, doing it with its job, handing steps to you, and how it ended                                                                                                                                                                                                                                                                                                                       |
| `src/hfos/asks.ts`                          | The asks' side of HandsFreeOS: take, progress, end (waiting with no connection), reply and stop                                                                                                                                                                                                                                                                                                                                           |
| `src/jobs/`                                 | The jobs that go page by page: the file and bringing it in, tidying, the look-up, friends, groups and members, Find posts, Read my chats, checks (also of those found: `found-checks.ts`); LinkedIn's in `linkedin/`, Alignable's in `alignable/`, Instagram's in `instagram/` (hashtags in `posts.ts`, warm leads in `engaged.ts`, `follow-backs.ts`, `post-people.ts`, the comment research's reading in `comment-research.ts`)         |
| `src/jobs/accounts-center.ts`               | Put these in's username and name on Accounts Center, for Facebook's job (`profile.ts`) and Instagram's (`looking.ts`): finding your profile, waiting while Meta asks you something, its refusals in words, and each hand-over                                                                                                                                                                                                             |
| `src/offscreen.ts`, `public/offscreen.html` | The offscreen page that opens the zips in your downloads for Bring them in                                                                                                                                                                                                                                                                                                                                                                |
| `src/hfos/looked.ts`                        | What the tab in front of you read as you went: warnings noted, chats and posts sent                                                                                                                                                                                                                                                                                                                                                       |
| `src/auto/`                                 | On its own: what it does next and when (`plan.ts`, its rules core's `plan-rules.ts` and `runners.ts`), each network's runner (`run.ts`, `linkedin.ts`, `alignable.ts`, `instagram.ts`), the once-a-day jobs (`daily.ts`), lists first (`lists.ts`), taking turns with asks (`turns.ts`), comments through `sends` (`comments.ts`), and the look at a post before one (`post-look.ts`, with the tab's half in `src/networks/post-look.ts`) |
| `src/hfos/`                                 | HandsFreeOS: the sign-in and calls (background), the saves, the steps noted, Facebook's times, its zips in downloads                                                                                                                                                                                                                                                                                                                      |
| `src/hfos/follow.ts`                        | Your settings from HandsFreeOS, and the live channel's news: loaded at sign-in and each step, and followed live                                                                                                                                                                                                                                                                                                                           |
| `src/hfos/setup.ts`                         | The first run: telling HandsFreeOS it's signed in, and opening HandsFreeOS's setup for a first-timer                                                                                                                                                                                                                                                                                                                                      |
| `src/hfos/live.ts`                          | What it tells HandsFreeOS: this computer, the beat, the feed of steps, Start my day and Stop for today, and which computer works                                                                                                                                                                                                                                                                                                          |
| `src/hfos/plan.ts`                          | Where each network's day is up to, told to HandsFreeOS as it changes, for the plan on Today (decision 195)                                                                                                                                                                                                                                                                                                                                |
| `src/hfos/waiting.ts`                       | What needs you: the number on the icon and Chrome's pop-ups, which open Needs you in HandsFreeOS (its address and words in `src/hfos/needs-you.ts`)                                                                                                                                                                                                                                                                                       |
| `src/tab.ts`, `src/away.ts`                 | The tab a job works in, in view or in a window of its own, and whether you're away, for a read that needs the screen (decision 120)                                                                                                                                                                                                                                                                                                       |
| `src/research/`                             | AI Social Media Content Creator's reading (0.127.0): the runner (`run.ts`), its tab and hands there (`tab.ts`, `page.ts`), its calls (`hfos.ts`), pace, warnings, the AI helper and reports (`read.ts`), Instagram's answers and reads (`instagram.ts`, `instagram-read.ts`), Facebook's and LinkedIn's pages (`page-read.ts`) and watching a video (`watch.ts`)                                                                          |
| `src/background.ts`                         | Opens the side panel, answers its asks, notes the steps the tabs tell it, follows your settings and your day, beats, and wakes the runner and the asks                                                                                                                                                                                                                                                                                    |
| `scripts/stamp.mjs`, `release.json`         | When this version was made, for the download's "Updated" in HandsFreeOS: run it with every change of the version (decision 189)                                                                                                                                                                                                                                                                                                           |
| `scripts/build.mjs`                         | Bundles with esbuild and writes `manifest.json`, with the version from `package.json` and LinkedIn's site as optional                                                                                                                                                                                                                                                                                                                     |
| `test/`                                     | The readers and steps on the hand-written pages, the addresses, the outline's hiding, the saves, the jobs and the asks                                                                                                                                                                                                                                                                                                                    |

## Next

LinkedIn, part by part (HANDSFREEOS_SOCIAL_NETWORKS_IMPLEMENTATION_PLAN.md): its asks are in (0.40.0), what it does
on its own there (0.41.0), getting and bringing in its file (0.42.0), and growing, with the helpful post on your own
feed (0.43.0). Joining groups (decision 31; docs/outreach.md, the rest of decisions 26 to 35) is built, tidying
on its own on every network (decisions 29 and 98, 0.97.0), every part of your profile put in, read on its own on the
1st (decision 99, 0.98.0), LinkedIn's comments waiting for your OK at first (decision 102, 0.99.0), birthdays and new jobs read once a
day (decision 108, 0.100.0), the week's helpful post on Instagram and Alignable (decision 109, 0.101.0), accounts like yours on Instagram
(decision 110, 0.102.0), their story liked as a warm-up on Instagram (decision 111, 0.103.0), and the events near
you on Alignable read once a week (decision 112, 0.104.0), and your Facebook followers checked like friends once a
week (decision 113, 0.105.0), staying active in your groups (decision 114, 0.106.0), and Alignable's search in the
towns within 25 miles of yours (decision 115, 0.107.0), and liking a commenter's comment, 3 screens of a Likes box and
Alignable's likers (decision 116, 0.108.0), and drafts naming each of someone's businesses and its window waiting
till you're away (decisions 119 and 120, 0.109.0), and Cancel all and deleting requests you get (decision 121,
0.110.0), and cancelling from Sent requests (0.110.1), and replies Knowledge doesn't answer waiting for you
(decision 122, 0.111.0), and the list taking turns with the morning's reading and a post's link on LinkedIn's
post search from its menu (decision 123, 0.112.0), and your messages kept open and read every minute, a reply drafted
first (decision 125, 0.113.0), and checks in batches and searching again while a network is short of the day's first
messages (decision 126, 0.114.0), and the AI's look at a post before its comment and HandsFreeOS's comment
research (decision 166, 0.140.0); Social
Outreach's onboarding is built, in HandsFreeOS (decisions 36 and 45). Safari on Mac
follows in Phase 2.

Finding people by topic (0.95.0, decision 92) was checked by the owner's Check Instagram, Check LinkedIn and Check
Alignable on 28 Oct 2026: every new step works on Instagram and Alignable. On LinkedIn the box of who reacted opened
and drew nobody, because another window had gone over the Check's and LinkedIn draws its rows only on screen. So since
0.95.1 a Check's window comes back in front for its next page or step when another goes over it, and Who reacted
reads each post (and your own posts' reactions) with its window in front. Still to come, as decision 92 left it:
Alignable's Groups tab. Liking a commenter's comment, reading 3 screens of a Likes or reactions box and likers on
Alignable came in 0.108.0 (decision 116). Alignable's searches in nearby towns came in 0.107.0 (decision 115). LinkedIn's comments waiting at first came in 0.99.0 (decision 102).
