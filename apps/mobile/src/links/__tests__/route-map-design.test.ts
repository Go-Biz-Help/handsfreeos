import { routeFor } from '../route-map';

/**
 * Design Studio's links on the phone (docs/designstudio.md, "On the phone"): Designs and one design open the phone's
 * screens, with the page a link names. Templates and the editor's other pages stay on the web.
 */

const WS = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DESIGN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

describe('Design Studio’s links', () => {
  it('open Designs on the phone, with what was searched for', () => {
    expect(routeFor(`/app/w/${WS}/a/design`)).toMatchObject({
      kind: 'screen',
      href: `/app/w/${WS}/a/design`,
      businessId: WS,
    });
    expect(routeFor(`/app/w/${WS}/a/design?q=flyer&group=print`)).toMatchObject({
      kind: 'screen',
      href: `/app/w/${WS}/a/design?q=flyer`,
    });
  });

  it('open a design on the phone, on the page the link names', () => {
    expect(routeFor(`/app/w/${WS}/a/design/${DESIGN}`)).toMatchObject({
      kind: 'screen',
      href: `/app/w/${WS}/a/design/${DESIGN}`,
      params: { designId: DESIGN },
    });
    expect(routeFor(`/app/w/${WS}/a/design/${DESIGN}?page=2&assistant=1`)).toMatchObject({
      kind: 'screen',
      href: `/app/w/${WS}/a/design/${DESIGN}?page=2`,
    });
  });

  it('leave Templates to the web', () => {
    expect(routeFor(`/app/w/${WS}/a/design/templates`)).toEqual({
      kind: 'web',
      path: `/app/w/${WS}/a/design/templates`,
      businessId: WS,
    });
  });
});
