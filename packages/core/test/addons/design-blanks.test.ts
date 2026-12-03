/**
 * A customer's details on a design (src/addons/design/blanks.ts): the blanks a box of words can hold, and how a
 * drawing reads once they're filled for one customer.
 */
import { describe, expect, it } from 'vitest';
import { TEMPLATE_VARIABLES } from '../../src/workflows/templates';
import {
  BLANK_EXAMPLES,
  blankLabel,
  blanksIn,
  blanksInWords,
  blankTag,
  DESIGN_BLANKS,
  EMAIL_BLANKS,
  filledDoc,
  fillWords,
  MAILING_ADDRESS,
  wordsForEmail,
} from '../../src/addons/design/blanks';
import { blankDoc, type DesignDoc } from '../../src/addons/design/doc';
import { newPage, newText, withLayer, withPage } from '../../src/addons/design/things';

const PAGE = { width: 576, height: 384 };
const MARIA = {
  'person.first_name': 'Maria',
  'person.last_name': 'Lopez',
  'person.name': 'Maria Lopez',
  'person.address': '120 Elm St, Apt 4',
  'person.city': 'Dallas',
  'person.state': 'TX',
  'person.zip': '75201',
  'company.name': 'Lopez Bakery',
};

describe('the blanks a design can hold', () => {
  it('keeps every blank it ever had, by what’s between its braces', () => {
    // Saved drawings hold these: one renamed or removed would stop filling on designs already made.
    expect(DESIGN_BLANKS.map((b) => b.path)).toEqual([
      'person.first_name',
      'person.last_name',
      'person.name',
      'person.email',
      'person.phone',
      'person.address',
      'person.city',
      'person.state',
      'person.zip',
      'company.name',
      'lead.title',
      'record.name',
    ]);
    expect(blankLabel('person.zip')).toBe('ZIP code');
    expect(BLANK_EXAMPLES['person.first_name']).toBe('Maria');
  });

  it('writes the ones a campaign email fills the way core does', () => {
    const core = new Set(TEMPLATE_VARIABLES.map((v) => v.path));
    for (const path of EMAIL_BLANKS) expect(core.has(path), path).toBe(true);
    expect(blankTag('person.first_name')).toBe('{{person.first_name}}');
  });

  it('finds them in words, once each, and leaves other braces alone', () => {
    expect(
      blanksInWords(
        'Hi {{ person.first_name }}, {{person.first_name | default:"friend"}} of {{company.name}}! {{smile}} {{appointment.title}}',
      ),
    ).toEqual(['person.first_name', 'company.name']);
  });
});

describe('filling some words for one customer', () => {
  it('puts their details in the blanks, and leaves the rest as typed', () => {
    expect(fillWords('Thank you, {{person.first_name}}!', MARIA)).toEqual({
      text: 'Thank you, Maria!',
      missing: [],
    });
    // Braces that aren't a blank of ours stay as they were typed.
    expect(fillWords('{{smile}} {{person.name}}', MARIA).text).toBe('{{smile}} Maria Lopez');
    expect(fillWords('No blanks here.', MARIA)).toEqual({ text: 'No blanks here.', missing: [] });
  });

  it('writes a default for someone with nothing on file, and says nothing is missing', () => {
    expect(fillWords('Hi {{person.first_name | default:"neighbor"}},', {})).toEqual({
      text: 'Hi neighbor,',
      missing: [],
    });
    expect(fillWords('{{person.first_name | upper}}', MARIA).text).toBe('MARIA');
  });

  it('closes up around a blank they have nothing for', () => {
    expect(fillWords('Dear {{person.first_name}}, thank you.', {})).toEqual({
      text: 'Dear, thank you.',
      missing: ['person.first_name'],
    });
    expect(fillWords('{{person.first_name}}, thank you.', {}).text).toBe('thank you.');
    expect(fillWords('For {{person.first_name}} {{person.last_name}} only', {}).text).toBe(
      'For only',
    );
  });

  it('prints a mailing address with no empty lines', () => {
    expect(fillWords(MAILING_ADDRESS, MARIA).text).toBe(
      'Maria Lopez\n120 Elm St, Apt 4\nDallas, TX 75201',
    );
    // No street on file: its line goes, and the rest stays in place.
    const { text, missing } = fillWords(MAILING_ADDRESS, {
      'person.name': 'Sam Lee',
      'person.city': 'Austin',
      'person.zip': '78701',
    });
    expect(text).toBe('Sam Lee\nAustin, 78701');
    expect(missing).toEqual(['person.address', 'person.state']);
    // Nothing at all: nothing is printed, rather than a comma by itself.
    expect(fillWords(MAILING_ADDRESS, {}).text).toBe('');
  });

  it('leaves a line with nothing missing exactly as typed', () => {
    expect(fillWords('  Spaced   out ,  on purpose\n{{person.city}}', {}).text).toBe(
      '  Spaced   out ,  on purpose',
    );
  });
});

describe('a drawing filled for one customer', () => {
  function card(): DesignDoc {
    let doc = withLayer(
      blankDoc(),
      newText(PAGE, 'heading', { text: 'Thank you, {{person.first_name}}!', font: 'Inter' }),
    );
    doc = withLayer(doc, newText(PAGE, 'body', { text: 'From all of us.', font: 'Inter' }));
    doc = withPage(doc, newPage(doc.pages[0]));
    return withLayer(
      doc,
      newText(PAGE, 'body', { text: MAILING_ADDRESS, font: 'Inter' }),
      doc.pages[1]!.id,
    );
  }
  const words = (doc: DesignDoc) =>
    doc.pages.map((p) => p.layers.flatMap((l) => (l.kind === 'text' ? [l.text] : [])));

  it('says which blanks it holds, across its pages', () => {
    expect(blanksIn(card())).toEqual([
      'person.first_name',
      'person.name',
      'person.address',
      'person.city',
      'person.state',
      'person.zip',
    ]);
    expect(blanksIn(blankDoc())).toEqual([]);
  });

  it('reads with their details on every page, and is otherwise the same drawing', () => {
    const doc = card();
    const filled = filledDoc(doc, MARIA);
    expect(filled.missing).toEqual([]);
    expect(words(filled.doc)).toEqual([
      ['Thank you, Maria!', 'From all of us.'],
      ['Maria Lopez\n120 Elm St, Apt 4\nDallas, TX 75201'],
    ]);
    // Nothing moved, and a box with no blank is the very same box.
    expect(filled.doc.pages[0]!.layers[1]).toBe(doc.pages[0]!.layers[1]);
    expect({ ...filled.doc.pages[0]!.layers[0]!, text: '' }).toEqual({
      ...doc.pages[0]!.layers[0]!,
      text: '',
    });
    // The design itself still holds its blanks.
    expect(words(doc)[0]![0]).toBe('Thank you, {{person.first_name}}!');
  });

  it('says what a customer had nothing for, once each', () => {
    const filled = filledDoc(card(), { 'person.name': 'Sam Lee' });
    expect(filled.missing).toEqual([
      'person.first_name',
      'person.address',
      'person.city',
      'person.state',
      'person.zip',
    ]);
    expect(words(filled.doc)).toEqual([['Thank you!', 'From all of us.'], ['Sam Lee']]);
  });
});

describe('a box of words on its way into a campaign email', () => {
  it('keeps the blanks a campaign fills, as typed, and takes the others out', () => {
    expect(
      wordsForEmail('Hi {{person.first_name | default:"there"}}, see you in {{person.city}}.'),
    ).toBe('Hi {{person.first_name | default:"there"}}, see you in {{person.city}}.');
    expect(wordsForEmail('For {{person.first_name}} at {{company.name}}')).toBe(
      'For {{person.first_name}} at',
    );
    expect(wordsForEmail(MAILING_ADDRESS)).toBe('{{person.name}}\n{{person.city}},');
    expect(wordsForEmail('No blanks, and {{smile}} stays.')).toBe(
      'No blanks, and {{smile}} stays.',
    );
  });
});
