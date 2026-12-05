import { describe, expect, it } from 'vitest';
import { labelIsThisTab, ownShareRepeats } from '../../src/meetings/own-share';

/** A laptop: the browser window not quite the whole 16:10 screen. */
const here = { window: { width: 1280, height: 760 }, screen: { width: 1440, height: 900 } };

describe('your own shared screen, showing the call inside itself', () => {
  it('hides a shared tab only when it is the call’s own', () => {
    expect(
      ownShareRepeats({ surface: 'browser', width: 1280, height: 720, thisTab: true }, here),
    ).toBe(true);
    // Another tab in the same window is the same shape, but it isn't the call.
    expect(
      ownShareRepeats({ surface: 'browser', width: 1280, height: 720, thisTab: false }, here),
    ).toBe(false);
  });

  it('hides a window the shape of the call’s window, whatever its size', () => {
    expect(
      ownShareRepeats({ surface: 'window', width: 2560, height: 1520, thisTab: false }, here),
    ).toBe(true);
    expect(
      ownShareRepeats({ surface: 'window', width: 1270, height: 760, thisTab: false }, here),
    ).toBe(true);
    // A slide show's window, wider than the call's.
    expect(
      ownShareRepeats({ surface: 'window', width: 1920, height: 1080, thisTab: false }, here),
    ).toBe(false);
  });

  it('hides a whole screen the shape of the call’s screen, and shows another one', () => {
    expect(
      ownShareRepeats({ surface: 'monitor', width: 2880, height: 1800, thisTab: false }, here),
    ).toBe(true);
    // A second screen of another shape, with the call on the laptop's.
    expect(
      ownShareRepeats({ surface: 'monitor', width: 1920, height: 1080, thisTab: false }, here),
    ).toBe(false);
  });

  it('hides a window or a screen whose size isn’t known yet', () => {
    expect(ownShareRepeats({ surface: 'monitor', thisTab: false }, here)).toBe(true);
    expect(ownShareRepeats({ surface: 'window', width: 0, height: 0, thisTab: false }, here)).toBe(
      true,
    );
  });

  it('checks all three where the browser doesn’t say what was picked', () => {
    expect(ownShareRepeats({ width: 1440, height: 900, thisTab: false }, here)).toBe(true);
    expect(ownShareRepeats({ width: 1280, height: 760, thisTab: false }, here)).toBe(true);
    expect(ownShareRepeats({ thisTab: true }, here)).toBe(true);
    expect(ownShareRepeats({ width: 1920, height: 1080, thisTab: false }, here)).toBe(false);
    expect(ownShareRepeats({ thisTab: false }, here)).toBe(false);
  });

  it('knows Chrome’s word for the tab the share was asked from', () => {
    expect(labelIsThisTab('current-web-contents-media-stream://ABE75E07')).toBe(true);
    expect(labelIsThisTab('web-contents-media-stream://6:8')).toBe(false);
    expect(labelIsThisTab('screen:0:0')).toBe(false);
    expect(labelIsThisTab(undefined)).toBe(false);
  });
});
