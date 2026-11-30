/**
 * LinkedIn's newer list of conversations beside the open one (the owner's screenshot, 30 Nov 2026): the list, which
 * links to no conversation and is longer than most of them, was read as the open conversation's messages, so every row
 * in it, a sponsored one too, went in as a message in each chat (src/networks/linkedin/chat.ts, chats.ts). The rows are
 * as the owner's page outline of 30 Oct 2026 drew them: a heading with the name, the time, the last line in a
 * paragraph, and LinkedIn's line for screen readers.
 */
import { describe, expect, it } from 'vitest';
import { readChat } from '../src/networks/linkedin/chat';
import { inChatList, listedRows } from '../src/networks/linkedin/chats';
import { readReplies } from '../src/networks/linkedin/replies';
import { classifyUrl } from '../src/networks/linkedin/urls';
import { load } from './load';

const URL = 'https://www.linkedin.com/messaging/thread/2-MadeUpThreadDana0001==/';

const row = (name: string, said: string, active = false) =>
  `<li><div><div><div><div><img alt="${name}"></div>
    <div><div><h3><span>${name}</span></h3><time>Nov 17</time></div><div><p>${said}</p></div></div>
    <span>${active ? '. Active conversation' : ''}. Press return to go to conversation details</span></div>
    <div><button type="button"><span>Open the options list in your conversation with ${name}</span></button></div>
    </div></li>`;

/** Dana's conversation open beside a newer list longer than it, with an ad near the top, as LinkedIn shows it. */
function page(): Document {
  const doc = load('linkedin-chat.html', URL);
  const people = [
    'Sam Lee',
    'Avery Lane',
    'Kim Baker',
    'Jordan Price',
    'Riley Stone',
    'Morgan Hale',
    'Casey Ford',
    'Taylor Quinn',
    'Jamie Cole',
  ];
  doc.querySelector('ul[aria-label="Conversation List"]')!.innerHTML =
    row('Dana Reyes', 'Dana: Tuesday works. Talk then!', true) +
    row('Ernest Cochran', 'Sponsored • We honor your service by making education more accessible') +
    people.map((name) => row(name, `You: Hey ${name.split(' ')[0]}, how is it going?`)).join('') +
    row('Al Lerberg', 'Al: No');
  // LinkedIn names the list above it too.
  doc
    .querySelector('ul[aria-label="Conversation List"]')!
    .insertAdjacentHTML('beforebegin', '<div><h2>Conversation List</h2></div>');
  return doc;
}

describe('LinkedIn’s list of conversations beside the open one', () => {
  it('is never the conversation: only its own messages are read, with who it’s with', () => {
    const doc = page();
    const chat = readChat(doc, classifyUrl(URL), URL, { sideOf: () => null });
    expect(chat.name).toBe('Dana Reyes');
    expect(chat.messages.map((m) => [m.from, m.text])).toEqual([
      ['me', 'Hi Dana, thanks for connecting. I saw your post about water heaters.'],
      ['me', 'Do you handle commercial jobs too?'],
      ['them', 'Hi Chris! Yes, we do a few office buildings.'],
      ['them', 'Happy to talk. Is Tuesday good?'],
      ['me', 'Tuesday at 10 works for me.'],
      ['them', 'Tuesday works. Talk then!'],
    ]);
    expect(chat.messages.some((m) => /sponsored|press return/i.test(m.text))).toBe(false);
  });

  it('reads nothing when the list is all there is, and never names the chat after it', () => {
    const doc = page();
    doc.querySelector('._tp')!.remove();
    const chat = readChat(doc, classifyUrl(URL), URL, { sideOf: () => null });
    expect(chat.messages).toEqual([]);
    expect(chat.name).not.toBe('Conversation List');
  });

  it('knows a part of the page in it by the label', () => {
    const doc = page();
    const list = doc.querySelector('ul[aria-label="Conversation List"]')!;
    expect(inChatList(list.querySelector('h3')!)).toBe(true);
    expect(inChatList(doc.querySelector('._tp ul')!)).toBe(false);
  });

  it('leaves the ad out of its rows, and out of who wrote back', () => {
    const doc = page();
    const names = listedRows(doc.body).map((r) => r.name);
    expect(names).not.toContain('Ernest Cochran');
    expect(names).toContain('Al Lerberg');
    const replies = readReplies(doc, URL, { sideOf: () => null });
    expect(replies.map((r) => r.name).sort()).toEqual(['Al Lerberg', 'Dana Reyes']);
    expect(replies.find((r) => r.name === 'Dana Reyes')?.last?.line).toBe(
      'Dana: Tuesday works. Talk then!',
    );
  });
});
