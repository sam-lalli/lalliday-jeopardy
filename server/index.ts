import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server, type Socket } from 'socket.io';
import { computeWinner, isGameOver } from '../shared/types.js';
import type { AdminState, Action, Content, GameConfig, GameState, PublicState } from '../shared/types.js';
import { ContentError, loadContent } from './content.js';
import { initialState, reduce } from './game.js';
import { loadState, saveState } from './persist.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 3000;
const PIN = process.env.ADMIN_PIN || '1234';
const PENALTY = (process.env.WRONG_ANSWER_PENALTY ?? 'false').toLowerCase() === 'true';
const isProd = process.env.NODE_ENV === 'production';
const stateFile = path.join(root, 'data', 'state.json');

if (!process.env.ADMIN_PIN) {
  console.warn('! ADMIN_PIN is not set, using the default "1234". Set it in .env before the party.');
}

let content: Content;
try {
  content = loadContent(path.join(root, 'content', 'clues.json'), path.join(root, 'client', 'public', 'media'));
} catch (e) {
  if (e instanceof ContentError) {
    console.error(`\n${e.message}\n`);
    process.exit(1);
  }
  throw e;
}

const config: GameConfig = {
  teams: content.teams.map((t) => t.id),
  values: content.categories.map((c) => c.clues.map((cl) => cl.value)),
  penalty: PENALTY,
};

let state: GameState =
  loadState(stateFile, config.teams, config.values.map((c) => c.length)) ?? initialState(config);

// ---- snapshots -------------------------------------------------------------

function publicState(): PublicState {
  const a = state.active;
  const clue = a ? content.categories[a.cat].clues[a.idx] : null;
  const over = isGameOver(state.used) && state.phase === 'board';
  return {
    title: content.title,
    teams: content.teams,
    categories: content.categories.map((c) => ({ name: c.name, values: c.clues.map((cl) => cl.value) })),
    game: state,
    serverNow: Date.now(),
    clue: clue
      ? { text: clue.clue, image: clue.image, answer: state.phase === 'reveal' ? clue.answer : undefined }
      : null,
    gameOver: over,
    winner: over ? computeWinner(state.scores) : null,
  };
}

function adminState(): AdminState {
  const a = state.active;
  return { ...publicState(), activeAnswer: a ? content.categories[a.cat].clues[a.idx].answer : null };
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, { serveClient: false });

function broadcast() {
  io.emit('state', publicState());
  const admin = adminState();
  for (const s of io.sockets.sockets.values()) if (s.data.isAdmin) s.emit('admin:state', admin);
  saveState(stateFile, state);
}

let timer: NodeJS.Timeout | null = null;

/** Keep exactly one server-side timer in step with state.timerEndsAt. */
function syncTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
  const endsAt = state.timerEndsAt;
  if (endsAt === null) return;
  timer = setTimeout(() => dispatch({ type: 'timeout', now: Date.now() }), Math.max(0, endsAt - Date.now()) + 20);
}

function dispatch(action: Action): { ok: boolean; reason?: string } {
  const out = reduce(state, action, config);
  if (!out.ok) return { ok: false, reason: out.reason };
  state = out.state;
  syncTimer();
  broadcast();
  return { ok: true };
}

// ---- sockets ---------------------------------------------------------------

type AckFn = (res: unknown) => void;
const safeAck = (cb: unknown): AckFn => (typeof cb === 'function' ? (cb as AckFn) : () => {});
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';

function pinOk(pin: unknown): boolean {
  if (typeof pin !== 'string') return false;
  const a = crypto.createHash('sha256').update(pin).digest();
  const b = crypto.createHash('sha256').update(PIN).digest();
  return crypto.timingSafeEqual(a, b);
}

/** Register an event whose handler can never throw or leak out of the socket. */
function on(socket: Socket, event: string, handler: (payload: unknown, ack: AckFn) => void) {
  socket.on(event, (payload: unknown, cb?: unknown) => {
    const ack = safeAck(cb);
    try {
      handler(payload, ack);
    } catch (e) {
      console.error(`Error handling ${event}:`, e);
      ack({ ok: false, reason: 'server error' });
    }
  });
}

function onAdmin(
  socket: Socket,
  event: string,
  build: (payload: unknown) => Action | null,
) {
  on(socket, event, (payload, ack) => {
    if (!socket.data.isAdmin) return ack({ ok: false, reason: 'unauthorized' });
    const action = build(payload);
    if (!action) return ack({ ok: false, reason: 'bad payload' });
    ack(dispatch(action));
  });
}

io.on('connection', (socket) => {
  socket.emit('state', publicState());

  on(socket, 'admin:login', (payload, ack) => {
    if (!isObj(payload) || !pinOk(payload.pin)) {
      socket.data.isAdmin = false;
      return ack({ ok: false, reason: 'wrong pin' });
    }
    socket.data.isAdmin = true;
    socket.emit('admin:state', adminState());
    ack({ ok: true });
  });

  const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null);

  onAdmin(socket, 'admin:selectClue', (p) => {
    if (!isObj(p)) return null;
    const cat = int(p.cat), idx = int(p.idx);
    return cat === null || idx === null ? null : { type: 'selectClue', cat, idx, now: Date.now() };
  });
  onAdmin(socket, 'admin:judge', (p) =>
    isObj(p) && (p.result === 'correct' || p.result === 'incorrect') ? { type: 'judge', result: p.result } : null,
  );
  onAdmin(socket, 'admin:award', (p) => (isObj(p) && typeof p.team === 'string' ? { type: 'award', team: p.team } : null));
  onAdmin(socket, 'admin:skip', () => ({ type: 'skip' }));
  onAdmin(socket, 'admin:setTurn', (p) => (isObj(p) && typeof p.team === 'string' ? { type: 'setTurn', team: p.team } : null));
  onAdmin(socket, 'admin:backToBoard', () => ({ type: 'backToBoard' }));
  onAdmin(socket, 'admin:reopenCard', (p) => {
    if (!isObj(p)) return null;
    const cat = int(p.cat), idx = int(p.idx);
    return cat === null || idx === null ? null : { type: 'reopenCard', cat, idx };
  });
  onAdmin(socket, 'admin:newGame', () => ({ type: 'newGame' }));
});

// ---- static client ---------------------------------------------------------

const dist = path.join(root, 'client', 'dist');
if (isProd) {
  app.use(express.static(dist));
  app.get(/^(?!\/socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  app.get('/', (_req, res) => res.send('API server running. Open the Vite dev URL (npm run dev prints it).'));
}

syncTimer(); // resume a timer that was running when the server stopped

server.listen(PORT, () => {
  console.log(`\nHoliday Jeopardy server on port ${PORT}${PENALTY ? ' (wrong-answer penalty ON)' : ''}`);
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i!.address);
  const port = isProd ? PORT : 5173;
  for (const ip of ips) console.log(`  Host screen: http://${ip}:${port}/admin`);
  console.log('');
});
