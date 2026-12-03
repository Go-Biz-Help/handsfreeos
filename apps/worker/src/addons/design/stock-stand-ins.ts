/**
 * The stand-in library for free videos and music (development and the browser tests, never production): a few
 * videos and songs whatever words are asked for (kept to a shape, a category, a kind of music or an instrument when
 * one is asked), and three categories, each answered the way the library's own API answers, with a real file behind
 * it small enough to sit here. So a design that brings one in keeps a clip or a sound that plays, with no
 * key and no network.
 *
 * The files are a two-second WebM in each shape (a block of color with a square crossing it) and a two-second tone
 * as an MP3, made once with ffmpeg and kept here as text.
 */

const WIDE_WEBM = [
  'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAL/EU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZU',
  'rmtTrIHYTbuMU6uEElTDZ1OsggEeTbuMU6uEHFO7a1OsggLp7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1M',
  'YXZmNjAuMTYuMTAwV0GNTGF2ZjYwLjE2LjEwMESJiECfQAAAAAAAFlSua8GuAQAAAAAAADjXgQFzxYj1+4+VFTj8KZyBACK1nIN1',
  'bmSIgQCGhVZfVlA4g4EBI+ODhAvrwgDgibCBoLqBWpqBAhJUw2f8c3OgY8CAZ8iaRaOHRU5DT0RFUkSHjUxhdmY2MC4xNi4xMDBz',
  'c9ZjwItjxYj1+4+VFTj8KWfIoUWjh0VOQ09ERVJEh5RMYXZjNjAuMzEuMTAyIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6',
  'MDIuMDAwMDAwMDAwAB9DtnVBROeBAKPWgQAAgDAGAJ0BKqAAWgAARwiFhYiFhIgCAgJ1qgP4A/oCBsqT4Iaqk13EOqpNdxDqqTXc',
  'Q6qk13EOqpNdxBgA/vuwK/+48Ux5KN/3Hl/+HH1GFB/4X8CjmIEAyAARAgABEBAAGAAYWC/0AAiAgQAAAKOYgQGQABECAAEQEAAY',
  'ABhYL/QACICBAAAAo5iBAlgAEQIAARAQABgAGFgv9AAIgIEAAACjmIEDIAARAgABEBAAGAAYWC/0AAiAgQAAAKOYgQPoABECAAEQ',
  'EAAYABhYL/QACICBAAAAo5iBBLAAEQIAARAQABgAGFgv9AAIgIEAAACjl4EFeADxAQABEBAUYABhYL/QACICBAAAo5iBBkAAEQIA',
  'ARAQABgAGFgv9AAIgIEAAACjmIEHCAARAgABEBAAGAAYWC/0AAiAgQAAABxTu2uRu4+zgQC3iveBAfGCAZ/wgQM=',
].join('');

const TALL_WEBM = [
  'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAL1EU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZU',
  'rmtTrIHYTbuMU6uEElTDZ1OsggEeTbuMU6uEHFO7a1OsggLf7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1M',
  'YXZmNjAuMTYuMTAwV0GNTGF2ZjYwLjE2LjEwMESJiECfQAAAAAAAFlSua8GuAQAAAAAAADjXgQFzxYgcLcmiA4/5bJyBACK1nIN1',
  'bmSIgQCGhVZfVlA4g4EBI+ODhAvrwgDgibCBWrqBoJqBAhJUw2f8c3OgY8CAZ8iaRaOHRU5DT0RFUkSHjUxhdmY2MC4xNi4xMDBz',
  'c9ZjwItjxYgcLcmiA4/5bGfIoUWjh0VOQ09ERVJEh5RMYXZjNjAuMzEuMTAyIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6',
  'MDIuMDAwMDAwMDAwAB9DtnVBOueBAKPMgQAAgHAFAJ0BKloAoAAARwiFhYiFhIgCAgJ08kDoLGqpNdxDqqTXcQ6qk13EOqpNdxDq',
  'qTXcQ6YA/vnmzGf/6Jr//0TX//omv/obgKOYgQDIABECAAEQEAAYABhYL/QACIVrYAAAo5iBAZAAEQIAARAQABgAGFgv9AAIhWtg',
  'AACjmIECWAARAgABEBAAGAAYWC/0AAiFa2AAAKOYgQMgABECAAEQEAAYABhYL/QACIVrYAAAo5iBA+gAEQIAARAQABgAGFgv9AAI',
  'hWtgAACjmIEEsAARAgABEBAAGAAYWC/0AAiFa2AAAKOXgQV4APEBAAEQEBRgAGFgv9AAIhWtgACjmIEGQAARAgABEBAAGAAYWC/0',
  'AAiFa2AAAKOYgQcIABECAAEQEAAYABhYL/QACIVrYAAAHFO7a5G7j7OBALeK94EB8YIBn/CBAw==',
].join('');

const TONE_MP3 = [
  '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',
].join('');

/**
 * Where the stand-in library's files "are": addresses shaped like a library's own, under a name that's set aside so
 * it never leads anywhere. The worker answers them itself, and a browser that asks for a still there gets nothing.
 */
const AT = 'https://free-media.invalid/stand-in';

/** A stand-in video, as the library's API answers one, and its file. */
interface StandInVideo {
  readonly raw: Readonly<Record<string, unknown>>;
  readonly file: Buffer;
  readonly color: string;
  /** Which of the stand-in categories it's in. */
  readonly category: string;
}

/** The stand-in categories, as the library's API answers them. */
export const STAND_IN_CATEGORIES: readonly Readonly<Record<string, unknown>>[] = [
  { id: 'hfos-cat-work', name: 'business', title: 'Business', slug: 'business', order: 1 },
  { id: 'hfos-cat-city', name: 'city', title: 'City', slug: 'city', order: 2 },
  { id: 'hfos-cat-food', name: 'food', title: 'Food', slug: 'food', order: 3 },
];

const video = (
  id: string,
  title: string,
  tall: boolean,
  color: string,
  category: string,
): StandInVideo => ({
  raw: {
    id,
    title,
    description: title,
    is_vertical: tall,
    is_premium: false,
    aspect_ratio: tall ? '9:16' : '16:9',
    // Text, as the library's own website writes a video's length (its docs show a number; a song's is one).
    duration: '2.000000',
    max_width: tall ? 90 : 160,
    max_height: tall ? 160 : 90,
    poster: `${AT}/${id}/poster.jpg`,
    thumbnail: `${AT}/${id}/thumbnail.jpg`,
    urls: {
      mp4: `${AT}/${id}/video.webm`,
      mp4_preview: `${AT}/${id}/preview.webm`,
      mp4_download: `${AT}/${id}/video.webm?download=1`,
    },
  },
  file: Buffer.from(tall ? TALL_WEBM : WIDE_WEBM, 'base64'),
  color,
  category,
});

export const STAND_IN_VIDEOS: readonly StandInVideo[] = [
  video('hfos-stand-in-v1', 'A plumber fixing a sink', false, '#1f5fd0', 'hfos-cat-work'),
  video('hfos-stand-in-v2', 'Sunrise over a quiet street', false, '#1f5fd0', 'hfos-cat-city'),
  video('hfos-stand-in-v3', 'Pouring a cup of coffee', true, '#16855b', 'hfos-cat-food'),
];

/** A stand-in song, as the library's API answers one, and its file. */
interface StandInSong {
  readonly raw: Readonly<Record<string, unknown>>;
  readonly file: Buffer;
}

const song = (
  id: string,
  name: string,
  genres: readonly string[],
  moods: readonly string[],
  instruments: readonly string[],
  tempo: string,
): StandInSong => ({
  raw: {
    id,
    name,
    title: name,
    isPremium: false,
    duration: 2.1,
    genres,
    moods,
    instruments,
    tempo,
    urls: {
      preview: `${AT}/${id}/preview.mp3`,
      previewDownload: `${AT}/${id}/preview.mp3?download=1`,
      masterDownload: `${AT}/${id}/master.wav`,
    },
  },
  file: Buffer.from(TONE_MP3, 'base64'),
});

export const STAND_IN_SONGS: readonly StandInSong[] = [
  song('hfos-stand-in-s1', 'Morning Light', ['Acoustic'], ['Calm', 'Hopeful'], ['Guitar'], 'Low'),
  song('hfos-stand-in-s2', 'Open Road', ['Pop'], ['Upbeat'], ['Drums', 'Bass'], 'High'),
];
