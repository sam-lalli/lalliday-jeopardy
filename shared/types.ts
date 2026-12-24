export type TeamId = string;
export type TeamColor = 'red' | 'white';
export type Phase = 'board' | 'clue' | 'reveal';
export type Result = 'correct' | 'incorrect' | 'skipped';

export interface Team {
  id: TeamId;
  name: string;
  color: TeamColor;
}

export interface Clue {
  value: number;
  clue: string;
  answer: string;
  image?: string;
}

export interface Category {
  name: string;
  clues: Clue[];
}

export interface Content {
  title: string;
  teams: Team[];
  categories: Category[];
}

export interface GameState {
  phase: Phase;
  scores: Record<TeamId, number>;
  used: boolean[][]; // [category][clueIndex]
  active: { cat: number; idx: number } | null;
  turnChosen: boolean; // false until the host picks which team goes first
  turn: TeamId; // team that picks the next card; alternates after every clue
  answering: TeamId | null; // team currently on the active clue
  steal: boolean; // true once the clue has passed to the other team (no timer)
  timerEndsAt: number | null; // epoch ms, only for the first attempt
  lastResult: Result | null;
}

/** Static config the pure game logic needs (no answers, no clue text). */
export interface GameConfig {
  teams: TeamId[];
  values: number[][]; // [category][clueIndex]
  penalty: boolean;
}

export type Action =
  | { type: 'selectClue'; cat: number; idx: number; now: number }
  | { type: 'judge'; result: 'correct' | 'incorrect' }
  | { type: 'award'; team: TeamId }
  | { type: 'timeout'; now: number }
  | { type: 'skip' }
  | { type: 'backToBoard' }
  | { type: 'setTurn'; team: TeamId }
  | { type: 'reopenCard'; cat: number; idx: number }
  | { type: 'newGame' };

export const CLUE_SECONDS = 15;

/** What every client receives. Answers only appear once the clue is in `reveal`. */
export interface PublicState {
  title: string;
  teams: Team[];
  categories: { name: string; values: number[] }[];
  game: GameState;
  serverNow: number;
  clue: { text: string; image?: string; answer?: string } | null;
  gameOver: boolean;
  winner: TeamId | 'tie' | null;
}

export interface AdminState extends PublicState {
  activeAnswer: string | null;
}

export type Ack<T = object> = ({ ok: true } & T) | { ok: false; reason: string };

export function isGameOver(used: boolean[][]): boolean {
  return used.every((col) => col.every(Boolean));
}

export function computeWinner(scores: Record<TeamId, number>): TeamId | 'tie' {
  const entries = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (entries.length < 2 || entries[0][1] === entries[1][1]) return 'tie';
  return entries[0][0];
}
