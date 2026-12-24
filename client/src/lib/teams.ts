import type { PublicState, Team, TeamId } from '../../../shared/types';

// Full class names so Tailwind can see them.
export const TEAM_STYLE = {
  red: { bg: 'bg-candy', dark: 'bg-candy-dark', fg: 'text-white', border: 'border-candy' },
  white: { bg: 'bg-white', dark: 'bg-gray-300', fg: 'text-fir', border: 'border-white' },
} as const;

export const styleOf = (team: Team | undefined) => TEAM_STYLE[team?.color ?? 'white'];
export const teamOf = (s: PublicState, id: TeamId) => s.teams.find((t) => t.id === id);
