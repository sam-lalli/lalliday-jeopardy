import { CLUE_SECONDS } from '../shared/types.js';
import type { Action, GameConfig, GameState } from '../shared/types.js';

export interface Outcome {
  state: GameState;
  ok: boolean;
  reason?: string;
}

export function initialState(config: GameConfig): GameState {
  return {
    phase: 'board',
    scores: Object.fromEntries(config.teams.map((t) => [t, 0])),
    used: config.values.map((col) => col.map(() => false)),
    active: null,
    turnChosen: false,
    turn: config.teams[0],
    answering: null,
    steal: false,
    timerEndsAt: null,
    lastResult: null,
  };
}

const reject = (state: GameState, reason: string): Outcome => ({ state, ok: false, reason });
const accept = (state: GameState): Outcome => ({ state, ok: true });
const otherTeam = (config: GameConfig, team: string) => config.teams.find((t) => t !== team) ?? team;

function markUsed(used: boolean[][], cat: number, idx: number): boolean[][] {
  return used.map((col, c) => (c === cat ? col.map((u, i) => (i === idx ? true : u)) : col));
}

/** The answering team missed (judged wrong or timed out): pass it over once, then reveal. */
function miss(state: GameState, config: GameConfig): GameState {
  const { cat, idx } = state.active!;
  const team = state.answering!;
  const value = config.values[cat][idx];
  const scores = config.penalty ? { ...state.scores, [team]: state.scores[team] - value } : state.scores;
  if (!state.steal) {
    return { ...state, scores, answering: otherTeam(config, team), steal: true, timerEndsAt: null };
  }
  return {
    ...state,
    scores,
    phase: 'reveal',
    used: markUsed(state.used, cat, idx),
    timerEndsAt: null,
    lastResult: 'incorrect',
  };
}

/** Pure transition function. Never mutates `state`; returns it unchanged (ok:false) when an action is illegal. */
export function reduce(state: GameState, action: Action, config: GameConfig): Outcome {
  const valueAt = (cat: number, idx: number) => config.values[cat]?.[idx];
  const validCard = (cat: unknown, idx: unknown): boolean =>
    Number.isInteger(cat) && Number.isInteger(idx) && valueAt(cat as number, idx as number) !== undefined;

  switch (action.type) {
    case 'selectClue': {
      if (state.phase !== 'board') return reject(state, 'wrong phase');
      if (!state.turnChosen) return reject(state, 'choose first team');
      if (!validCard(action.cat, action.idx)) return reject(state, 'bad card');
      if (state.used[action.cat][action.idx]) return reject(state, 'card already used');
      return accept({
        ...state,
        phase: 'clue',
        active: { cat: action.cat, idx: action.idx },
        answering: state.turn,
        steal: false,
        timerEndsAt: action.now + CLUE_SECONDS * 1000,
        lastResult: null,
      });
    }

    case 'judge': {
      if (state.phase !== 'clue' || !state.active || !state.answering) return reject(state, 'wrong phase');
      if (action.result === 'incorrect') return accept(miss(state, config));
      if (action.result !== 'correct') return reject(state, 'bad result');
      const { cat, idx } = state.active;
      return accept({
        ...state,
        phase: 'reveal',
        scores: { ...state.scores, [state.answering]: state.scores[state.answering] + valueAt(cat, idx)! },
        used: markUsed(state.used, cat, idx),
        timerEndsAt: null,
        lastResult: 'correct',
      });
    }

    case 'award': {
      // Manual award after both teams missed (or a skip): host gives the value to either team.
      if (state.phase !== 'reveal' || !state.active) return reject(state, 'wrong phase');
      if (state.lastResult !== 'incorrect' && state.lastResult !== 'skipped') return reject(state, 'already scored');
      if (!config.teams.includes(action.team)) return reject(state, 'bad team');
      return accept({
        ...state,
        answering: action.team,
        scores: { ...state.scores, [action.team]: state.scores[action.team] + valueAt(state.active.cat, state.active.idx)! },
        lastResult: 'correct',
      });
    }

    case 'timeout': {
      if (state.phase !== 'clue' || state.steal || state.timerEndsAt === null) return reject(state, 'no timer running');
      if (action.now < state.timerEndsAt) return reject(state, 'timer not finished');
      return accept(miss(state, config));
    }

    case 'skip': {
      if (state.phase !== 'clue' || !state.active) return reject(state, 'wrong phase');
      return accept({
        ...state,
        phase: 'reveal',
        used: markUsed(state.used, state.active.cat, state.active.idx),
        timerEndsAt: null,
        lastResult: 'skipped',
      });
    }

    case 'backToBoard': {
      if (state.phase !== 'reveal') return reject(state, 'wrong phase');
      return accept({
        ...state,
        phase: 'board',
        active: null,
        answering: null,
        steal: false,
        timerEndsAt: null,
        lastResult: null,
        turn: otherTeam(config, state.turn),
      });
    }

    case 'setTurn': {
      if (!config.teams.includes(action.team)) return reject(state, 'bad team');
      return accept({ ...state, turn: action.team, turnChosen: true });
    }

    case 'reopenCard': {
      if (!validCard(action.cat, action.idx)) return reject(state, 'bad card');
      if (!state.used[action.cat][action.idx]) return reject(state, 'card not used');
      if (state.active && state.active.cat === action.cat && state.active.idx === action.idx) {
        return reject(state, 'card is active');
      }
      return accept({
        ...state,
        used: state.used.map((col, c) => (c === action.cat ? col.map((u, i) => (i === action.idx ? false : u)) : col)),
      });
    }

    case 'newGame':
      return accept(initialState(config));

    default:
      return reject(state, 'unknown action');
  }
}

export function applyAction(state: GameState, action: Action, config: GameConfig): GameState {
  return reduce(state, action, config).state;
}
