import fs from 'node:fs';
import path from 'node:path';
import type { GameState } from '../shared/types.js';

export function saveState(file: string, state: GameState): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, file); // atomic, so a crash never leaves a half-written file
  } catch (e) {
    console.error('Could not save state:', (e as Error).message);
  }
}

/** Returns the saved state if it exists and matches the board shape, else null. */
export function loadState(file: string, teams: string[], shape: number[]): GameState | null {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8')) as GameState;
    const okShape =
      Array.isArray(s.used) && s.used.length === shape.length && s.used.every((c, i) => c.length === shape[i]);
    const okTeams = teams.every((t) => typeof s.scores?.[t] === 'number');
    if (!okShape || !okTeams || !teams.includes(s.turn) || !('timerEndsAt' in s) || typeof s.turnChosen !== 'boolean') return null;
    return s;
  } catch {
    return null;
  }
}
