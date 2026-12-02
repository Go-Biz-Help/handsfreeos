import type { ScriptRule } from '@hfos/ai';

/**
 * The scripted Assistant's Design Studio phrase, for the browser suite (apps/web/e2e/design-studio.spec.ts): asked
 * beside the editor, "Put a line on this design that says Free estimates" adds a box of words to the design on
 * screen. Like every change the Assistant makes to a design, it waits for an OK.
 *
 * The rule only picks the tool and reads the design's id off the screen it was asked from ("On screen now: …
 * showing design id …"): the change is the real one, through the kernel.
 */

const UUID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const LINE = /^put a line on this design that says (.+?)\.?$/i;
const designOnScreen = (context: string) => new RegExp(`\\bdesign id ${UUID}`).exec(context)?.[1];

export const designRules: ScriptRule[] = [
  {
    when: LINE,
    calls: (q, context) => {
      const designId = designOnScreen(context);
      return designId
        ? [
            {
              name: 'design_change_design',
              arguments: {
                designId,
                steps: [{ do: 'add_words', text: LINE.exec(q)![1]!, style: 'subheading' }],
              },
            },
          ]
        : [];
    },
    reply: (_q, r) =>
      r['design_change_design']
        ? 'Here’s the change. Nothing on the design changes until you OK it.'
        : 'Open a design first, then ask again.',
  },
];
