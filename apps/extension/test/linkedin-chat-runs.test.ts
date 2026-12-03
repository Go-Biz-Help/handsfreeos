/**
 * Runs of messages in LinkedIn's newer conversations, as the owner's outline of 30 Nov 2026 drew them: the day
 * ("Oct 3", "Today") and the line for screen readers sit side by side at the top of the run's row, so they read as one
 * line, "Oct 3 Chris Gee sent the following message at 4:05 PM", and the owner's own runs were taken for someone
 * else's ("Oct 3 Chris Gee" isn’t Chris Gee). The name over a run carries pronouns ("Chris Gee (They/Them)"), and each run
 * has a menu of quick reactions (👏 👍 😊) in it, and both went in with the message. People here are made up.
 */
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { readChat } from '../src/networks/linkedin/chat';
import { readReplies } from '../src/networks/linkedin/replies';
import { classifyUrl } from '../src/networks/linkedin/urls';

const URL = 'https://www.linkedin.com/messaging/thread/2-MadeUpThreadDana0001==/';
const ME = 'https://www.linkedin.com/in/chris-gee-12/';
const DANA = 'https://www.linkedin.com/in/ACoAAFakeDanaReyes123';

/** The quick reactions, the emoji keyboard and the options LinkedIn puts beside each run's first message. */
const tools = `<div>
  <ul role="menu">
    <li role="none"><div role="menuitem" aria-label="React with clapping hands" title="Clapping hands"><span>👏</span></div></li>
    <li role="none"><div role="menuitem" aria-label="React with thumbs up" title="Thumbs up"><span>👍</span></div></li>
    <li role="none"><div role="menuitem" aria-label="React with smiling face with smiling eyes" title="Smiling face"><span>😊</span></div></li>
  </ul>
  <div><button aria-label="Open Emoji Keyboard" aria-expanded="false" type="button"><svg aria-hidden="true"></svg><span>Open Emoji Keyboard</span></button></div>
  <button aria-label="Reply to this message" title="Reply to this message"><svg role="none" aria-hidden="true"></svg></button>
  <div aria-label="Open the options list for this message"><button aria-expanded="false" type="button"><svg role="img" aria-label="Options"></svg></button><div aria-hidden="true"></div></div>
</div>`;

/** A run's first row: the day above it when it's the day's first, the line for screen readers, the sender, the text. */
function run(options: {
  day?: string;
  name: string;
  first: string;
  profile: string;
  pronouns: string;
  at: string;
  said: string;
  screenReaders?: boolean;
}): string {
  const { day, name, first, profile, pronouns, at, said, screenReaders = true } = options;
  return `<li>
    ${day ? `<time>${day}</time>` : ''}
    ${screenReaders ? `<span>${name} sent the following message at ${at}</span>` : ''}
    <div>
      <a href="${profile}"><span>View ${first}’ profile</span><img alt="${name}" title="${name}"></a>
      <div>
        <span><a href="${profile}"><span>${name}</span></a><svg role="img" aria-label="Verified"></svg></span>
        <span>${pronouns}</span>
        <time>${at}</time>
      </div>
      <div>${tools}<div dir="ltr"><p>${said}</p></div></div>
    </div>
  </li>`;
}

const more = (said: string) => `<li><div><div dir="ltr"><p>${said}</p></div></div></li>`;

function page(rows: string): Document {
  const html = `<!doctype html><html><body>
    <header><nav><button type="button"><img alt="Chris Gee"><span>Me</span></button></nav></header>
    <main>
      <div><h2>Conversation List</h2>
        <ul aria-label="Conversation List">
          <li><div><h3><span>Dana Reyes</span></h3><p>Dana: Tuesday works.</p><span>. Active conversation. Press return to go to conversation details</span></div></li>
          <li><div><h3><span>Sam Lee</span></h3><p>You: Thanks Sam</p><span>. Press return to go to conversation details</span></div></li>
        </ul>
      </div>
      <div>
        <div><a href="${DANA}"><h2>Dana Reyes</h2></a></div>
        <div><ul><li></li><li><div></div></li>${rows}<li></li></ul></div>
        <form><div role="textbox" aria-label="Write a message…" contenteditable="true"><p><br></p></div></form>
      </div>
    </main></body></html>`;
  return new JSDOM(html, { url: URL }).window.document;
}

const chris = { name: 'Chris Gee', first: 'Chris', profile: ME, pronouns: '(They/Them)' };
const dana = { name: 'Dana Reyes', first: 'Dana', profile: DANA, pronouns: '(She/Her)' };
const sam = {
  name: 'Sam Lee',
  first: 'Sam',
  profile: 'https://www.linkedin.com/in/ACoAAFakeSamLee456',
  pronouns: '(He/Him)',
};

describe('a run of messages in LinkedIn’s newer conversations', () => {
  const read = (rows: string) =>
    readChat(page(rows), classifyUrl(URL), URL, { sideOf: () => null }).messages.map(
      ({ from, sender, text, when }) => [from, sender, text, when],
    );

  it('is yours when you sent it, with the day beside the line for screen readers', () => {
    expect(
      read(
        run({
          ...chris,
          day: 'Oct 3',
          at: '4:05 PM',
          said: 'Hey Dana, how is the plumbing business going?',
        }),
      ),
    ).toEqual([['me', null, 'Hey Dana, how is the plumbing business going?', 'Oct 3 at 4:05 PM']]);
  });

  it('is theirs when they sent it, without their name, pronouns or the reactions', () => {
    expect(
      read(
        run({ ...chris, day: 'Oct 3', at: '4:05 PM', said: 'Hey Dana, how is it going?' }) +
          run({ ...dana, day: 'Today', at: '9:50 AM', said: 'Busy! Thanks for asking.' }) +
          more('Are you free Tuesday?') +
          run({ ...chris, at: '9:51 AM', said: 'Tuesday works.' }),
      ),
    ).toEqual([
      ['me', null, 'Hey Dana, how is it going?', 'Oct 3 at 4:05 PM'],
      ['them', 'Dana Reyes', 'Busy! Thanks for asking.', 'Today at 9:50 AM'],
      ['them', 'Dana Reyes', 'Are you free Tuesday?', 'Today at 9:50 AM'],
      ['me', null, 'Tuesday works.', 'Today at 9:51 AM'],
    ]);
  });

  it('goes by the fullest name on its links when there’s no line for screen readers', () => {
    expect(
      read(
        run({ ...dana, day: 'Today', at: '9:50 AM', said: 'Busy!', screenReaders: false }) +
          run({ ...chris, at: '9:51 AM', said: 'Glad to hear it.', screenReaders: false }),
      ),
    ).toEqual([
      ['them', 'Dana Reyes', 'Busy!', 'Today at 9:50 AM'],
      ['me', null, 'Glad to hear it.', 'Today at 9:51 AM'],
    ]);
  });
});

/**
 * Who wrote back, by the conversation open (src/networks/linkedin/replies.ts): the owner's check of 2 Dec 2026 found
 * the same five people "wrote back" a moment after Read my chats opened each of them, though the conversations, read
 * then, held only the owner's own messages. While LinkedIn changes the conversation for another, the page can show the
 * last one's messages, or messages with nothing over them, under the new one's address.
 */
describe('a reply in the conversation open', () => {
  const fromOpen = (rows: string, side: 'left' | 'right' | null = null) =>
    readReplies(page(rows), URL, { sideOf: () => side })
      .filter((s) => s.threadKey)
      .map((s) => s.name);

  it('is theirs when LinkedIn names them over their last message', () => {
    expect(
      fromOpen(
        run({ ...chris, day: 'Oct 3', at: '4:05 PM', said: 'Hey Dana, how is it going?' }) +
          run({ ...dana, day: 'Today', at: '9:50 AM', said: 'Busy! Thanks for asking.' }) +
          more('Are you free Tuesday?'),
      ),
    ).toEqual(['Dana Reyes']);
  });

  it('is nobody’s when the last message is yours', () => {
    expect(
      fromOpen(run({ ...chris, day: 'Oct 3', at: '4:05 PM', said: 'Hey Dana, how is it going?' })),
    ).toEqual([]);
  });

  it('is nobody’s when only the side it sits on says whose it is', () => {
    expect(fromOpen(more('Hey Dana, how is it going?'), 'left')).toEqual([]);
  });

  it('is nobody’s when someone else’s messages show under their conversation', () => {
    expect(
      fromOpen(run({ ...sam, day: 'Today', at: '9:50 AM', said: 'See you Thursday!' })),
    ).toEqual([]);
  });
});
