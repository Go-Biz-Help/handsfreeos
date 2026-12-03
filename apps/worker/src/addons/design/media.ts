/**
 * What the worker reads of a video or a song it holds whole (docs/designstudio.md, "Free videos and music"): what
 * kind of file it is, how long it runs and how big its pictures are, a still of a video's first picture, and a song
 * as an MP3. The measuring and the making are ffmpeg's, which the worker's image has (apps/worker/Dockerfile). Where
 * it isn't there (a laptop, the browser tests) each of those answers null, and whoever asked goes by what it was told
 * about the file instead.
 */
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

/** The kinds of file this tells apart, by how each one starts. */
export type MediaKind = 'mp4' | 'webm' | 'mp3' | 'wav' | 'ogg' | 'flac';

/**
 * The kind of file these bytes are, told from their first few and never from a name or from what a server called
 * them. Null for anything else. An M4A is an MP4 with only sound in it: `mp4` here, and which it is comes of what's
 * in it (`readMedia`).
 */
export function mediaKindOf(bytes: Buffer): MediaKind | null {
  if (bytes.length < 12) return null;
  const at = (from: number, text: string) =>
    bytes.subarray(from, from + text.length).toString('latin1') === text;
  if (at(4, 'ftyp')) return 'mp4';
  if (bytes.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  if (at(0, 'RIFF') && at(8, 'WAVE')) return 'wav';
  if (at(0, 'OggS')) return 'ogg';
  if (at(0, 'fLaC')) return 'flac';
  // An MP3 starts with its tag, or straight in with a frame: eleven set bits, then a layer that isn't "none".
  if (at(0, 'ID3')) return 'mp3';
  if (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0 && (bytes[1]! & 0x06) !== 0) return 'mp3';
  return null;
}

const WAIT_MS = 40_000;
const SAID_MOST = 2000;
const OUT_MOST = 256 * 1024;

/** Runs one of ffmpeg's programs; what it printed when it finished cleanly, otherwise why it didn't. */
function run(
  command: string,
  args: readonly string[],
): Promise<{ ok: true; out: string } | { ok: false; why: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let said = '';
    child.stdout.on('data', (chunk: Buffer) => {
      if (out.length < OUT_MOST) out += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (said.length < SAID_MOST) said += chunk.toString('utf8');
    });
    const timer = setTimeout(() => child.kill('SIGKILL'), WAIT_MS);
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ok: false, why: e.message });
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve({ ok: true, out });
      else if (signal) resolve({ ok: false, why: `stopped after ${WAIT_MS / 1000} s (${signal})` });
      else resolve({ ok: false, why: said.trim().slice(0, SAID_MOST) || `exited with ${code}` });
    });
  });
}

/** The bytes as a file ffmpeg can open, for as long as `work` takes: its folder is removed after, whatever happens. */
async function asFile<T>(
  bytes: Buffer,
  work: (dir: string, input: string) => Promise<T>,
): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'hfos-design-'));
  try {
    const input = join(dir, 'in');
    await writeFile(input, bytes);
    return await work(dir, input);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

const number = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v),
  z.number().finite(),
);
const Probed = z.object({
  streams: z
    .array(
      z.object({
        codec_type: z.string().optional(),
        width: number.optional(),
        height: number.optional(),
        duration: number.optional().catch(undefined),
      }),
    )
    .default([]),
  format: z.object({ duration: number.optional().catch(undefined) }).default({}),
});

/** What's in a file: how long it runs, in seconds, and its pictures' size when it has pictures. */
export interface MediaRead {
  readonly seconds: number;
  /** Its pictures' size in their own pixels, as the file says it. Null for one with only sound. */
  readonly picture: { readonly width: number; readonly height: number } | null;
  readonly sound: boolean;
}

async function probe(input: string): Promise<MediaRead | null> {
  const got = await run('ffprobe', [
    ...['-v', 'error', '-of', 'json'],
    ...['-show_entries', 'format=duration:stream=codec_type,width,height,duration'],
    input,
  ]);
  if (!got.ok) return null;
  let json: unknown;
  try {
    json = JSON.parse(got.out);
  } catch {
    return null;
  }
  const read = Probed.safeParse(json);
  if (!read.success) return null;
  const pictures = read.data.streams.find(
    (s) => s.codec_type === 'video' && (s.width ?? 0) > 0 && (s.height ?? 0) > 0,
  );
  const sound = read.data.streams.some((s) => s.codec_type === 'audio');
  // The whole file's length, or the longest of what's in it when the file itself doesn't say.
  const seconds =
    read.data.format.duration ?? Math.max(0, ...read.data.streams.map((s) => s.duration ?? 0));
  if (!(seconds > 0) || (!pictures && !sound)) return null;
  return {
    seconds,
    picture: pictures ? { width: pictures.width!, height: pictures.height! } : null,
    sound,
  };
}

/** What's in these bytes. Null when ffmpeg isn't here, or can't read them. */
export function readMedia(bytes: Buffer): Promise<MediaRead | null> {
  return asFile(bytes, (_dir, input) => probe(input)).catch(() => null);
}

/** A video as the worker read it: what's in it, and a still of its first picture as a JPEG. */
export interface VideoRead extends MediaRead {
  readonly picture: { readonly width: number; readonly height: number };
  /** Its first picture, no more than `side` pixels on its longer side. Null when it couldn't be taken. */
  readonly still: Buffer | null;
}

/**
 * Reads a video: how long and how big, and a still taken a hair in (where every video has a picture), the way the
 * editor takes one of a clip a person adds. Null when ffmpeg isn't here, or these aren't a video it can read.
 */
export function readVideo(bytes: Buffer, side: number): Promise<VideoRead | null> {
  return asFile(bytes, async (dir, input) => {
    const read = await probe(input);
    if (!read?.picture) return null;
    const output = join(dir, 'still.jpg');
    const at = Math.min(0.04, read.seconds / 2).toFixed(3);
    // No bigger than `side` on its longer side, and never made bigger than it is.
    const fit = `scale=w='if(gte(iw,ih),min(${side},iw),-1)':h='if(gte(iw,ih),-1,min(${side},ih))'`;
    const made = await run('ffmpeg', [
      ...['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'],
      ...['-ss', at, '-i', input, '-map', '0:v:0', '-frames:v', '1'],
      ...['-vf', fit, '-pix_fmt', 'yuvj420p', '-q:v', '3', '-threads', '1'],
      ...['-f', 'image2', output],
    ]);
    const still = made.ok ? await readFile(output).catch(() => null) : null;
    return { ...read, picture: read.picture, still: still && still.length > 0 ? still : null };
  }).catch(() => null);
}

/**
 * A song in a kind of file a design doesn't keep (a WAV, as music libraries hand out their best copy) as an MP3,
 * which it does. Null when ffmpeg isn't here, or can't read it.
 */
export function toMp3(bytes: Buffer): Promise<Buffer | null> {
  return asFile(bytes, async (dir, input) => {
    const output = join(dir, 'out.mp3');
    const made = await run('ffmpeg', [
      ...['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', input],
      ...['-map', '0:a:0', '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', '-ar', '44100'],
      ...['-threads', '1', output],
    ]);
    if (!made.ok) return null;
    const mp3 = await readFile(output).catch(() => null);
    return mp3 && mp3.length > 0 ? mp3 : null;
  }).catch(() => null);
}
