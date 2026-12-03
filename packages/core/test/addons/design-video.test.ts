/**
 * Design Studio's part 16b (docs/designstudio.md, "A video"), with no database and no browser: what a video of a
 * design is before a picture of it is drawn. What's checked is what a person would notice: a post comes out at its
 * own pixels, a small page is brought up and a big one down, both sides are always even (a video maker refuses an odd
 * one), the shape is the page's, a video has the pictures its seconds ask for, one that's too long is said so before
 * anything is made, and the words say what to do about each thing that can stop one.
 */
import { describe, expect, it } from 'vitest';
import { blankDoc } from '../../src/addons/design/doc';
import { filmOf, secondsShown, withPageTimed } from '../../src/addons/design/film';
import { pageSizeOf } from '../../src/addons/design/sizes';
import {
  VIDEO_FPS,
  VIDEO_KINDS,
  VIDEO_LONG_MOST,
  VIDEO_SECONDS_MOST,
  VIDEO_SHORT_AIM,
  VIDEO_TYPES,
  videoFrameAt,
  videoFrames,
  videoSizeOf,
  videoTooLong,
} from '../../src/addons/design/video';
import { DESIGN_WORDS, designFileName } from '../../src/addons/design/words';

const L = DESIGN_WORDS.download;

describe('how big a video comes out', () => {
  it('leaves a design made to post at its own pixels', () => {
    expect(videoSizeOf({ width: 1080, height: 1350 })).toEqual({ width: 1080, height: 1350 });
    expect(videoSizeOf({ width: 1080, height: 1080 })).toEqual({ width: 1080, height: 1080 });
    expect(videoSizeOf({ width: 1080, height: 1920 })).toEqual({ width: 1080, height: 1920 });
    expect(videoSizeOf({ width: 1920, height: 1080 })).toEqual({ width: 1920, height: 1080 });
  });

  it('brings a small page up until its shorter side is full HD’s', () => {
    // A letter flyer, 8.5 × 11 in, is 816 × 1056 on the page.
    const flyer = pageSizeOf({ unit: 'in', width: 8.5, height: 11 });
    expect(flyer).toEqual({ width: 816, height: 1056 });
    expect(videoSizeOf(flyer)).toEqual({ width: 1080, height: 1398 });
    // A business card, 3.5 × 2 in.
    expect(videoSizeOf(pageSizeOf({ unit: 'in', width: 3.5, height: 2 }))).toEqual({
      width: 1890,
      height: 1080,
    });
  });

  it('brings a big page down until its longer side is full HD’s', () => {
    expect(videoSizeOf({ width: 3000, height: 3000 })).toEqual({ width: 1920, height: 1920 });
    expect(videoSizeOf({ width: 4000, height: 2250 })).toEqual({ width: 1920, height: 1080 });
  });

  it('never lets a long thin page pass full HD the long way', () => {
    // A banner: bringing its short side up to 1080 would make it 3240 wide.
    expect(videoSizeOf({ width: 1500, height: 500 })).toEqual({ width: 1920, height: 640 });
    expect(videoSizeOf({ width: 400, height: 4000 })).toEqual({ width: 192, height: 1920 });
  });

  it('is always even both ways, at least 2, and the page’s own shape', () => {
    const pages = [
      { width: 1081, height: 1351 },
      { width: 333, height: 777 },
      { width: 1919, height: 1079 },
      { width: 96, height: 96 },
      { width: 5000, height: 37 },
      { width: 96, height: 4800 },
      { width: 816, height: 1056 },
      { width: 1200, height: 628 },
    ];
    for (const page of pages) {
      const size = videoSizeOf(page);
      expect(size.width % 2).toBe(0);
      expect(size.height % 2).toBe(0);
      expect(size.width).toBeGreaterThanOrEqual(2);
      expect(size.height).toBeGreaterThanOrEqual(2);
      expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(VIDEO_LONG_MOST);
      // Within a pixel each way of the page's shape, which is all an even size can cost.
      const scale = Math.min(
        VIDEO_LONG_MOST / Math.max(page.width, page.height),
        Math.max(1, VIDEO_SHORT_AIM / Math.min(page.width, page.height)),
      );
      expect(Math.abs(size.width - page.width * scale)).toBeLessThanOrEqual(1);
      expect(Math.abs(size.height - page.height * scale)).toBeLessThanOrEqual(1);
    }
  });

  it('is the size of the page a film starts on', () => {
    const doc = blankDoc();
    const film = filmOf(doc, { width: 1080, height: 1350 });
    expect(videoSizeOf(film.frame)).toEqual({ width: 1080, height: 1350 });
  });
});

describe('the pictures a video is made of', () => {
  it('has thirty for every second', () => {
    expect(VIDEO_FPS).toBe(30);
    expect(videoFrames(5)).toBe(150);
    expect(videoFrames(10)).toBe(300);
    expect(videoFrames(2.5)).toBe(75);
    expect(videoFrames(VIDEO_SECONDS_MOST)).toBe(VIDEO_SECONDS_MOST * 30);
  });

  it('has one at least', () => {
    expect(videoFrames(0)).toBe(1);
    expect(videoFrames(0.001)).toBe(1);
  });

  it('shows each a thirtieth of a second after the last, the first at the start', () => {
    expect(videoFrameAt(0)).toBe(0);
    expect(videoFrameAt(30)).toBe(1);
    expect(videoFrameAt(45)).toBe(1.5);
    // The last picture of a film is inside it: a page that's given way to is never drawn past its end.
    for (const seconds of [1, 5, 7.3, 30, 180]) {
      const last = videoFrameAt(videoFrames(seconds) - 1);
      expect(last).toBeLessThan(seconds);
      expect(seconds - last).toBeLessThanOrEqual(1 / VIDEO_FPS + 1e-9);
    }
  });
});

describe('a video that’s too long', () => {
  it('is one past three minutes', () => {
    expect(VIDEO_SECONDS_MOST).toBe(180);
    expect(videoTooLong(180)).toBe(false);
    expect(videoTooLong(180.5)).toBe(true);
    expect(videoTooLong(5)).toBe(false);
  });

  it('is told from a design’s own seconds', () => {
    // Seven pages of thirty seconds are three and a half minutes.
    let doc = blankDoc();
    const page = doc.pages[0]!;
    doc = {
      ...doc,
      pages: Array.from({ length: 7 }, (_, i) => ({ ...page, id: `pagetoolong${i}` })),
    };
    for (const p of doc.pages) doc = withPageTimed(doc, p.id, { seconds: 30 });
    const film = filmOf(doc, { width: 1080, height: 1350 });
    expect(film.seconds).toBe(210);
    expect(videoTooLong(film.seconds)).toBe(true);
    // One of its pages alone is fine.
    expect(videoTooLong(filmOf(doc, { width: 1080, height: 1350 }, { only: true }).seconds)).toBe(
      false,
    );
  });

  it('says how long it may be, how long this is, and what to do', () => {
    const said = L.videoTooLong(secondsShown(215), secondsShown(VIDEO_SECONDS_MOST));
    expect(said).toContain('3 min');
    expect(said).toContain('3 min 35 s');
    expect(said).toContain('Motion');
    expect(said).toContain('one page');
  });
});

describe('a video’s file and its words', () => {
  it('comes as an MP4 or a WebM', () => {
    expect(VIDEO_KINDS).toEqual(['mp4', 'webm']);
    expect(VIDEO_TYPES).toEqual({ mp4: 'video/mp4', webm: 'video/webm' });
    expect(designFileName('Grand opening', 'mp4')).toBe('Grand opening.mp4');
    expect(designFileName('Grand opening', 'webm')).toBe('Grand opening.webm');
    expect(designFileName('  ///  ', 'mp4')).toBe('Design.mp4');
  });

  it('names its button, and leaves the others as they were', () => {
    expect(L.go('video')).toBe('Download video');
    expect(L.go('png')).toBe('Download PNG');
    expect(L.go('jpg')).toBe('Download JPG');
    expect(L.go('pdf')).toBe('Download PDF');
  });

  it('says how big and how long it comes out', () => {
    expect(L.videoComesOut(1080, 1350, secondsShown(10))).toBe('1,080 × 1,350 pixels, 10 s long');
    expect(L.videoComesOut(1920, 1080, secondsShown(95))).toBe(
      '1,920 × 1,080 pixels, 1 min 35 s long',
    );
    expect(L.videoAll(3)).toBe('All 3 pages, one after another');
    expect(L.videoWorking(42)).toBe('Making your video… 42%');
  });

  it('says what to do when a browser can’t make one, or makes the other kind', () => {
    expect(L.videoCant).toContain('Chrome or Edge');
    expect(L.videoWebm).toContain('WebM');
    expect(L.videoWebm).toContain('MP4');
    expect(L.videoStill).toContain('Motion');
    expect(L.videoFailed).toContain('try again');
  });
});
