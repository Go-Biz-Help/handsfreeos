import * as fs from 'node:fs';
import * as path from 'node:path';

import { SHOWCASE, SHOWCASE_HIDDEN } from './showcase';

/**
 * The iPhone widgets' pictures (apps/mobile/widget-pictures) draw the showcase day from a saved copy, because they
 * run on a Mac with no JavaScript. This keeps that copy the same as what core builds today. To refresh it, run this
 * file with UPDATE_WIDGET_PICTURES=1, then `pnpm exec prettier --write widget-pictures/showcase.json`.
 */

const FILE = path.join(__dirname, '../../../widget-pictures/showcase.json');

describe('the widget pictures’ copy', () => {
  it('is what core builds for the showcase day', () => {
    const fresh = { named: SHOWCASE, hidden: SHOWCASE_HIDDEN };
    if (process.env.UPDATE_WIDGET_PICTURES === '1')
      fs.writeFileSync(FILE, `${JSON.stringify(fresh, null, 2)}\n`);
    expect(JSON.parse(fs.readFileSync(FILE, 'utf8'))).toEqual(JSON.parse(JSON.stringify(fresh)));
  });
});
