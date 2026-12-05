#!/usr/bin/env node
/**
 * Runs the Supabase CLI with the conveniences this repo needs. Usage: node scripts/supabase.mjs <args...>
 *   - points Docker at Colima when that is the Docker on this machine and DOCKER_HOST is unset
 *   - on `start`: creates .env from .env.example when missing (config.toml reads env() values from it)
 *     and generates the gitignored ES256 signing key the local Auth server signs tokens with
 *   - on `start`: tries again after a pause when an image download fails, or in CI when a port is taken
 *     (see `start` below)
 */
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const env = { ...process.env };
const colimaSock = join(homedir(), '.colima/default/docker.sock');
if (!env.DOCKER_HOST && existsSync(colimaSock)) env.DOCKER_HOST = `unix://${colimaSock}`;

function reportSpawnError(error) {
  console.error(
    error.code === 'ENOENT'
      ? 'The Supabase CLI is not installed. Install it with: brew install supabase/tap/supabase'
      : error.message,
  );
}

function run(args) {
  const r = spawnSync('supabase', args, { cwd: root, env, stdio: 'inherit' });
  if (r.error) {
    reportSpawnError(r.error);
    return 1;
  }
  return r.status ?? 1;
}

/**
 * Like `run`, but also keeps the end of what the CLI printed. Only output that isn't going to a terminal is read,
 * so the CLI sees exactly the streams it always did and keeps its progress bars and colours in a terminal.
 */
function runReading(args) {
  return new Promise((resolve) => {
    const read = (stream) => (stream.isTTY ? 'inherit' : 'pipe');
    const child = spawn('supabase', args, {
      cwd: root,
      env,
      stdio: ['inherit', read(process.stdout), read(process.stderr)],
    });
    let tail = '';
    const passOn = (to) => (chunk) => {
      to.write(chunk);
      tail = (tail + chunk).slice(-65536);
    };
    child.stdout?.on('data', passOn(process.stdout));
    child.stderr?.on('data', passOn(process.stderr));
    child.on('error', (error) => {
      reportSpawnError(error);
      resolve({ status: 1, tail });
    });
    child.on('close', (status) => resolve({ status: status ?? 1, tail }));
  });
}

/**
 * `supabase start` downloads every image the stack needs before it starts any of them, and a registry can refuse
 * downloads for a long time: on 2026-09-23 ghcr.io answered `toomanyrequests` to every CI run for over an hour, and
 * the CLI's own three tries, 4 and 8 seconds apart, all fell inside it, so the job failed before lint or a single test
 * had run. So when the CLI fails saying an image didn't download, stop whatever did start and try again a minute
 * later, up to ten times. Any other failure, such as a broken migration, ends it at once as before.
 *
 * Many short tries beat a few long waits. ghcr.io counts its limit per minute, and every image that finished
 * downloading stays for the next try, so each try asks only for what is left. That day, four tries 1, 2 and 4 minutes
 * apart finished six of the eight images; the 2- and 4-minute waits got no further than the 1-minute one. An image
 * that fails part-way starts over, though, so against a registry that keeps refusing, the big ones never arrive
 * whole: ci.yml lets the CLI try other registries for that.
 *
 * Telling a download failure from the rest means reading the CLI's output, which happens in CI and wherever else it
 * is piped. In a terminal nothing is read and nothing is retried: the person watching sees it fail and runs it again.
 */
const PULL_FAILED = /failed to pull docker image/i;
const TRIES = 10;
const PAUSE_SECONDS = 60;

/**
 * In CI, a port the stack listens on can be taken by one of the runner's own outgoing connections, which Linux gave
 * that port number before ci.yml reserved the stack's ports. It happened to 54422 (the database) and 54424 (mail) in
 * 11 jobs in 8 hours on 3 and 4 Dec 2026, each failing before a single test had run. Such a connection is gone within
 * a minute or so, so stop, say who held the port, and try again after a minute, three tries in all. On a laptop a
 * taken port is usually another stack that's still running, which waiting doesn't fix, so it ends at once there.
 */
const PORT_TAKEN = /failed to bind host port \S*:(\d+)\/tcp: address already in use/i;
const PORT_TRIES = 3;

/** Prints every socket on the port and the process holding it, so a log says what took it. Linux runners only. */
function showWhoHolds(port) {
  console.log(`What holds port ${port}:`);
  spawnSync('sudo', ['-n', 'ss', '-tanpe', `sport = :${port}`], { stdio: 'inherit' });
}

async function start(args) {
  let pulls = 0;
  let ports = 0;
  for (;;) {
    const { status, tail } = await runReading(args);
    if (status === 0) return 0;
    const port = process.env.CI ? PORT_TAKEN.exec(tail)?.[1] : undefined;
    let message;
    if (port) {
      showWhoHolds(port);
      if (++ports === PORT_TRIES) return status;
      message = `Port ${port} was taken when the stack started (try ${ports} of ${PORT_TRIES}), so trying again in ${PAUSE_SECONDS} s.`;
    } else if (PULL_FAILED.test(tail)) {
      if (++pulls === TRIES) return status;
      message = `A Supabase image didn't download (try ${pulls} of ${TRIES}), so trying again in ${PAUSE_SECONDS} s.`;
    } else {
      return status;
    }
    console.log(process.env.GITHUB_ACTIONS ? `::warning::${message}` : message);
    // A runner is thrown away afterwards, so it starts again from nothing; a laptop keeps its local database.
    run(process.env.CI ? ['stop', '--no-backup'] : ['stop']);
    await sleep(PAUSE_SECONDS * 1000);
  }
}

const args = process.argv.slice(2);
if (args[0] === 'start') {
  const envFile = join(root, '.env');
  const example = join(root, '.env.example');
  if (!existsSync(envFile) && existsSync(example)) {
    copyFileSync(example, envFile);
    console.log(
      'Created .env from .env.example (Google OAuth values stay empty until you fill them in).',
    );
  }
  const keys = join(root, 'supabase/signing_keys.json');
  if (!existsSync(keys)) {
    console.log('Generating a local ES256 signing key: supabase/signing_keys.json (gitignored).');
    writeFileSync(keys, '[]\n');
    const status = run(['gen', 'signing-key', '--algorithm', 'ES256', '--append']);
    if (status !== 0) process.exit(status);
  }
  process.exit(await start(args));
}
process.exit(run(args));
