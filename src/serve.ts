import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';

import {
  applySessionEnergy,
  hoursSince,
  LOW_ENERGY,
  moodScore,
  moodTier,
  stageFor,
  xpForLevel,
} from './engine.js';
import {
  BrainError,
  episodes,
  getMemory,
  graph,
  projectRoot,
  recall,
  recentMemories,
  type Scope,
} from './brain.js';
import { BRAIN_CSS, BRAIN_HTML, BRAIN_JS } from './brain-ui.js';
import { PERSONALITIES } from './personality.js';
import { MOOD_EMOJI } from './render.js';
import { peek } from './state.js';
import type { BuddyState } from './types.js';

export const DEFAULT_PORT = 8787;

/**
 * Loopback, always. This used to take `--host 0.0.0.0` so an ESP8266 desk display
 * could poll it over the LAN; that idea was dropped when the server started
 * serving memories, which are credentials-class data and must never be one flag
 * away from the network. There is no option to change it.
 */
export const HOST = '127.0.0.1';

export interface StatusPayload {
  name: string;
  personality: string;
  bio: string;
  stage: { id: string; name: string; emoji: string };
  level: number;
  xp: number;
  xpForLevel: number;
  progress: number;
  totalXp: number;
  energy: number;
  lowEnergy: boolean;
  mood: { tier: string; emoji: string; label: string; score: number };
  streak: number;
  longestStreak: number;
  observations: number;
  bornAt: string;
  lastSeenAt: string;
  idleHours: number;
  lastReaction: string;
  generatedAt: string;
}

const round = (n: number, places = 0) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

/**
 * Derives the same numbers the status card shows, on a copy.
 *
 * `applySessionEnergy` mutates, and the value it produces is a function of
 * `lastSeenAt` and now — so a reader can compute the live figure itself and
 * must not persist the result. Everything here is a pure view over stored
 * state; nothing it does is visible to the buddy.
 */
export function buildStatus(state: BuddyState, now: Date): StatusPayload {
  const view: BuddyState = { ...state };
  applySessionEnergy(view, now);

  const score = moodScore(view, now);
  const tier = moodTier(score, view.energy);
  const stage = stageFor(view.level);
  const need = xpForLevel(view.level);
  const personality = PERSONALITIES[view.personality];

  return {
    name: view.name,
    personality: view.personality,
    bio: view.bio,
    stage: { id: stage.id, name: stage.name, emoji: stage.emoji },
    level: view.level,
    xp: view.xp,
    xpForLevel: need,
    progress: need > 0 ? round(Math.min(1, view.xp / need), 4) : 0,
    totalXp: view.totalXp,
    energy: round(view.energy, 1),
    lowEnergy: view.energy < LOW_ENERGY,
    mood: {
      tier,
      emoji: MOOD_EMOJI[tier],
      label: personality?.moods[tier] ?? tier,
      score: round(score),
    },
    streak: view.streak,
    longestStreak: view.longestStreak,
    observations: view.observations,
    bornAt: view.bornAt,
    lastSeenAt: view.lastSeenAt,
    idleHours: round(hoursSince(view.lastSeenAt, now), 2),
    lastReaction: view.lastReaction,
    generatedAt: now.toISOString(),
  };
}

const BASE_HEADERS = {
  // Nothing here is cacheable: a mood goes stale, and a memory may since have been purged.
  'cache-control': 'no-store',
  // Deliberately no Access-Control-Allow-Origin anywhere. Adding one would let
  // any page the user happens to visit read this off their loopback.
  'x-content-type-options': 'nosniff',
  'cross-origin-resource-policy': 'same-origin',
  'referrer-policy': 'no-referrer',
};

/**
 * Memory text is written by whoever wrote the file, which includes repositories
 * the user merely cloned. It reaches the page only as text nodes, and this policy
 * is the backstop if that ever slips: no inline script, no inline style, nothing
 * from anywhere but this origin.
 */
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; " +
  "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function sendAsset(res: ServerResponse, type: string, body: string): void {
  res.writeHead(200, {
    ...BASE_HEADERS,
    'content-type': `${type}; charset=utf-8`,
    'content-length': Buffer.byteLength(body),
    'content-security-policy': CSP,
    'x-frame-options': 'DENY',
  });
  res.end(body);
}

const LOOPBACK_PEERS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * Brain routes answer only a loopback peer that named this server by its
 * loopback name.
 *
 * Binding 127.0.0.1 keeps the network out, but not a web page: DNS rebinding
 * lets any site point its own hostname at 127.0.0.1 and then read this server
 * as same-origin. The one thing it cannot fake is the Host header — the browser
 * sends the attacker's hostname — so a Host other than 127.0.0.1:<port> or
 * localhost:<port> is refused. It is answered 404, not 403, so a probe learns
 * nothing about what is here.
 */
export function brainAllowed(req: IncomingMessage): boolean {
  const peer = req.socket.remoteAddress ?? '';
  if (!LOOPBACK_PEERS.has(peer)) return false;
  const port = req.socket.localPort;
  const host = (req.headers.host ?? '').toLowerCase();
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return false;
  // A page on another origin can still fire no-cors requests at the real Host: it
  // cannot read the answer, but each one forces a reindex and its timing hints at
  // what is stored. Browsers say where a request came from; only the UI itself
  // ('same-origin') and a typed address or bookmark ('none') get through. Clients
  // that send no Sec-Fetch-Site (curl, tests) are not browsers and pass.
  const site = req.headers['sec-fetch-site'];
  return site === undefined || site === 'same-origin' || site === 'none';
}

const SCOPES: readonly Scope[] = ['all', 'default', 'global', 'project'];

function brainRoute(path: string, url: URL, res: ServerResponse, now: Date): boolean {
  if (path === '/' || path === '/brain') {
    sendAsset(res, 'text/html', BRAIN_HTML);
    return true;
  }
  if (path === '/brain.js') {
    sendAsset(res, 'text/javascript', BRAIN_JS);
    return true;
  }
  if (path === '/brain.css') {
    sendAsset(res, 'text/css', BRAIN_CSS);
    return true;
  }
  if (!path.startsWith('/api/brain/')) return false;

  const root = projectRoot();
  const rest = path.slice('/api/brain/'.length);
  if (rest === 'search') {
    const q = (url.searchParams.get('q') ?? '').slice(0, 500);
    const asked = url.searchParams.get('scope') as Scope | null;
    const scope = asked && SCOPES.includes(asked) ? asked : 'all';
    send(res, 200, recall({ query: q, scope, limit: 50, root, now }));
    return true;
  }
  if (rest === 'recent') {
    send(res, 200, recentMemories(60));
    return true;
  }
  if (rest === 'graph') {
    send(res, 200, graph(root, now));
    return true;
  }
  if (rest === 'episodes') {
    const n = Number(url.searchParams.get('limit') ?? 200);
    send(res, 200, episodes(Number.isFinite(n) ? n : 200));
    return true;
  }
  const m = /^memory\/(\d{1,12})$/.exec(rest);
  if (m) {
    const detail = getMemory(Number(m[1]), { scope: 'all', root, now });
    if (detail) send(res, 200, detail);
    else send(res, 404, { error: 'not_found' });
    return true;
  }
  return false;
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(json),
    ...BASE_HEADERS,
  });
  res.end(json);
}

export function handle(req: IncomingMessage, res: ServerResponse, now = new Date()): void {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    send(res, 405, { error: 'method_not_allowed', allow: ['GET', 'HEAD'] });
    return;
  }

  if (path === '/healthz') {
    send(res, 200, { ok: true, generatedAt: now.toISOString() });
    return;
  }

  // /status names the user's buddy and says when they were last at the keyboard.
  // Its only consumer is now the UI, so it sits behind the same Host check:
  // a rebinding page has no more business reading presence than memories.
  if (!brainAllowed(req)) {
    send(res, 404, { error: 'not_found' });
    return;
  }

  if (path !== '/status') {
    try {
      if (brainRoute(path, url, res, now)) return;
    } catch (err) {
      if (!(err instanceof BrainError)) throw err;
      send(res, 400, { error: 'refused', message: err.message });
      return;
    }
    send(res, 404, { error: 'not_found' });
    return;
  }

  const { state, unreadable } = peek();
  if (unreadable) {
    // Distinct from no_buddy on purpose: this one means "there is a buddy and
    // something is wrong", which is a different thing for a display to show
    // and a different thing for the user to go and fix.
    send(res, 503, { error: 'unreadable', message: 'The buddy database could not be read.' });
    return;
  }
  if (!state) {
    // No buddy yet is not a server fault — it is a state the display should be
    // able to show ("no buddy") rather than a crash or an empty body.
    send(res, 503, { error: 'no_buddy', message: 'No buddy has hatched yet.' });
    return;
  }

  send(res, 200, buildStatus(state, now));
}

export interface ServeOptions {
  port?: number;
}

export function createStatusServer(): Server {
  const server = createServer((req, res) => {
    try {
      handle(req, res);
    } catch (err) {
      // The detail goes to the operator's terminal, not to the caller — an error
      // string is an uncontrolled channel out of internal state, and any page in
      // the user's browser can at least make the request.
      process.stderr.write(
        `[serve] request failed: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`,
      );
      send(res, 500, { error: 'internal' });
    }
  });

  // A stalled client must not hold a connection indefinitely.
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  // Each request opens its own SQLite handle and `busy_timeout = 5000` lets one
  // block for five seconds behind a write, so unbounded connections can pile
  // up. A browser tab needs a handful; this leaves room for a curl.
  server.maxConnections = 32;
  return server;
}

export function serve(opts: ServeOptions = {}): Promise<Server> {
  const port = opts.port ?? DEFAULT_PORT;
  const server = createStatusServer();

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => {
      server.removeListener('error', reject);
      resolve(server);
    });
  });
}
