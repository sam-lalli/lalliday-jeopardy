import { describe, expect, it } from 'vitest';
import { applyAction, initialState, reduce } from './game.js';
import type { Action, GameConfig, GameState } from '../shared/types.js';

const config: GameConfig = {
  teams: ['red', 'green'],
  values: Array.from({ length: 5 }, () => [100, 300, 500]),
  penalty: false,
};
const T0 = 1_000_000;

function run(actions: Action[], cfg = config): GameState {
  const start = applyAction(initialState(cfg), { type: 'setTurn', team: cfg.teams[0] }, cfg);
  return actions.reduce((s, a) => applyAction(s, a, cfg), start);
}
const pick = (cat = 0, idx = 1): Action => ({ type: 'selectClue', cat, idx, now: T0 });

describe('first team', () => {
  it('cards cannot be picked until the host chooses who goes first', () => {
    expect(reduce(initialState(config), pick(), config).reason).toBe('choose first team');
  });
  it('chosen team answers the first clue', () => {
    const s = applyAction(initialState(config), { type: 'setTurn', team: 'green' }, config);
    expect(s.turnChosen).toBe(true);
    expect(applyAction(s, pick(), config).answering).toBe('green');
  });
});

describe('selecting', () => {
  it('starts the clue for the team whose turn it is, with a 15s timer', () => {
    const s = run([pick()]);
    expect(s.phase).toBe('clue');
    expect(s.answering).toBe('red');
    expect(s.steal).toBe(false);
    expect(s.timerEndsAt).toBe(T0 + 15_000);
  });
  it('rejects bad cards, wrong phase and used cards', () => {
    const s = run([pick()]);
    expect(reduce(s, pick(1, 0), config).ok).toBe(false);
    expect(reduce(initialState(config), pick(9, 0), config).ok).toBe(false);
    expect(reduce(initialState(config), pick(0, 3), config).ok).toBe(false);
    const done = run([pick(), { type: 'skip' }, { type: 'backToBoard' }]);
    expect(reduce(done, pick(), config).reason).toBe('card already used');
  });
});

describe('judging', () => {
  it('correct: adds value to the answering team, marks used, reveals', () => {
    const s = run([pick(), { type: 'judge', result: 'correct' }]);
    expect(s.scores).toEqual({ red: 300, green: 0 });
    expect(s.phase).toBe('reveal');
    expect(s.used[0][1]).toBe(true);
    expect(s.timerEndsAt).toBeNull();
    expect(s.lastResult).toBe('correct');
  });
  it('incorrect: passes to the other team as an untimed steal', () => {
    const s = run([pick(), { type: 'judge', result: 'incorrect' }]);
    expect(s.phase).toBe('clue');
    expect(s.answering).toBe('green');
    expect(s.steal).toBe(true);
    expect(s.timerEndsAt).toBeNull();
    expect(s.scores).toEqual({ red: 0, green: 0 });
  });
  it('steal correct scores for the other team', () => {
    const s = run([pick(), { type: 'judge', result: 'incorrect' }, { type: 'judge', result: 'correct' }]);
    expect(s.scores).toEqual({ red: 0, green: 300 });
  });
  it('both miss: reveal, card used, nobody scores', () => {
    const s = run([pick(), { type: 'judge', result: 'incorrect' }, { type: 'judge', result: 'incorrect' }]);
    expect(s.phase).toBe('reveal');
    expect(s.used[0][1]).toBe(true);
    expect(s.lastResult).toBe('incorrect');
    expect(s.scores).toEqual({ red: 0, green: 0 });
  });
  it('penalty on: each miss deducts from the team that missed', () => {
    const cfg = { ...config, penalty: true };
    const s = run([pick(), { type: 'judge', result: 'incorrect' }, { type: 'judge', result: 'incorrect' }], cfg);
    expect(s.scores).toEqual({ red: -300, green: -300 });
  });
  it('judge is illegal on the board or in reveal', () => {
    expect(reduce(initialState(config), { type: 'judge', result: 'correct' }, config).ok).toBe(false);
    const r = run([pick(), { type: 'skip' }]);
    expect(reduce(r, { type: 'judge', result: 'correct' }, config).ok).toBe(false);
  });
});

describe('timeout', () => {
  it('ignored before the timer ends', () => {
    const s = run([pick()]);
    const r = reduce(s, { type: 'timeout', now: T0 + 14_999 }, config);
    expect(r.ok).toBe(false);
    expect(r.state).toBe(s);
  });
  it('after 15s passes the clue to the other team', () => {
    const s = applyAction(run([pick()]), { type: 'timeout', now: T0 + 15_000 }, config);
    expect(s.answering).toBe('green');
    expect(s.steal).toBe(true);
    expect(s.timerEndsAt).toBeNull();
  });
  it('does nothing once the steal is on (no timer there)', () => {
    const s = run([pick(), { type: 'timeout', now: T0 + 20_000 }]);
    expect(reduce(s, { type: 'timeout', now: T0 + 99_000 }, config).ok).toBe(false);
  });
  it('a stale timeout cannot hit a later clue', () => {
    const s = run([pick(), { type: 'skip' }, { type: 'backToBoard' }]);
    expect(reduce(s, { type: 'timeout', now: T0 + 99_000 }, config).ok).toBe(false);
  });
});

describe('turns', () => {
  it('alternate after every clue', () => {
    const a = run([pick(), { type: 'judge', result: 'correct' }, { type: 'backToBoard' }]);
    expect(a.turn).toBe('green');
    const b = run([pick(), { type: 'skip' }, { type: 'backToBoard' }, pick(1, 0)]);
    expect(b.answering).toBe('green');
    expect(applyAction(applyAction(b, { type: 'skip' }, config), { type: 'backToBoard' }, config).turn).toBe('red');
  });
  it('host can set whose turn it is', () => {
    expect(run([{ type: 'setTurn', team: 'green' }]).turn).toBe('green');
    expect(reduce(initialState(config), { type: 'setTurn', team: 'x' }, config).ok).toBe(false);
  });
});

describe('manual award', () => {
  const bothMiss: Action[] = [pick(), { type: 'judge', result: 'incorrect' }, { type: 'judge', result: 'incorrect' }];
  it('host can give the points to either team after both miss', () => {
    expect(run([...bothMiss, { type: 'award', team: 'green' }]).scores).toEqual({ red: 0, green: 300 });
    expect(run([...bothMiss, { type: 'award', team: 'red' }]).scores).toEqual({ red: 300, green: 0 });
  });
  it('cannot be awarded twice, or while the clue is live', () => {
    const s = run([...bothMiss, { type: 'award', team: 'red' }]);
    expect(reduce(s, { type: 'award', team: 'green' }, config).ok).toBe(false);
    expect(reduce(run([pick()]), { type: 'award', team: 'red' }, config).ok).toBe(false);
  });
  it('works after a skip too, and rejects unknown teams', () => {
    expect(run([pick(), { type: 'skip' }, { type: 'award', team: 'green' }]).scores.green).toBe(300);
    expect(reduce(run(bothMiss), { type: 'award', team: 'nope' }, config).ok).toBe(false);
  });
  it('skipping (back to board) leaves scores alone', () => {
    expect(run([...bothMiss, { type: 'backToBoard' }]).scores).toEqual({ red: 0, green: 0 });
  });
});

describe('skip and back', () => {
  it('skip reveals with no score change', () => {
    const s = run([pick(), { type: 'skip' }]);
    expect(s.phase).toBe('reveal');
    expect(s.lastResult).toBe('skipped');
    expect(s.used[0][1]).toBe(true);
    expect(s.scores).toEqual({ red: 0, green: 0 });
    expect(reduce(initialState(config), { type: 'skip' }, config).ok).toBe(false);
  });
  it('backToBoard only from reveal and clears the clue', () => {
    expect(reduce(run([pick()]), { type: 'backToBoard' }, config).ok).toBe(false);
    const s = run([pick(), { type: 'skip' }, { type: 'backToBoard' }]);
    expect(s.phase).toBe('board');
    expect(s.active).toBeNull();
    expect(s.answering).toBeNull();
  });
});

describe('manual fixes', () => {
  it('reopenCard frees a used card but not the active one', () => {
    const used = run([pick(), { type: 'skip' }]);
    expect(reduce(used, { type: 'reopenCard', cat: 0, idx: 1 }, config).ok).toBe(false);
    const back = applyAction(used, { type: 'backToBoard' }, config);
    expect(applyAction(back, { type: 'reopenCard', cat: 0, idx: 1 }, config).used[0][1]).toBe(false);
    expect(reduce(back, { type: 'reopenCard', cat: 0, idx: 0 }, config).ok).toBe(false);
  });
  it('newGame resets everything, including the first-team choice', () => {
    const s = run([pick(), { type: 'judge', result: 'correct' }, { type: 'newGame' }]);
    expect(s).toEqual(initialState(config));
  });
  it('does not mutate input state', () => {
    const before = run([pick()]);
    const snap = JSON.stringify(before);
    applyAction(before, { type: 'judge', result: 'incorrect' }, config);
    expect(JSON.stringify(before)).toBe(snap);
  });
});
