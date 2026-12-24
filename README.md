# Holiday Jeopardy

Two-team Jeopardy for a party, run from one host screen (put it on the TV). Teams take turns picking a card. The team on the clue has 15 seconds; if they miss or time out, the other team gets one untimed steal.

Open `/admin` (PIN required). `/` and `/board` redirect there.

## How a round works

0. At the start of a game (and after New game) pick which team goes first on the on-screen selector.
1. The team whose turn it is (highlighted in the score bar) picks a card. A 15 second timer starts for that team.
2. Click **Correct** to award the value to the team on the clue. **Incorrect**, or the timer running out, passes the clue to the other team with no timer.
3. If the other team is wrong too (or you hit **Skip**), the answer is revealed and you choose: **Award** the points to either team, or **Skip (no points)**.
4. **Back to board** marks the card used and hands the next pick to the other team.
5. After all 15 cards, the winner (or a tie) is shown.

Host extras: re-open a used card, New game.

## Run locally

```bash
npm install
cp .env.example .env     # set ADMIN_PIN
npm run dev              # server on :3000, Vite on :5173
```

Production (one port):

```bash
npm run build
npm start                # http://localhost:3000/admin
```

Other scripts: `npm test` (game logic), `npm run typecheck`.

## Config (`.env`)

| Var | Default | Meaning |
| --- | --- | --- |
| `ADMIN_PIN` | `1234` (with a warning) | PIN for `/admin` |
| `PORT` | `3000` | Server port |
| `WRONG_ANSWER_PENALTY` | `false` | Deduct the clue value from a team that misses |

## Editing clues

Edit `content/clues.json`: 2 teams (colors `red` or `white`), exactly 5 categories, 3 clues each worth 100, 300, 500 in that order. Optional `image` must be `/media/<file>` with the file in `client/public/media/`. The server validates on boot and exits with a readable error if anything is wrong. Restart after editing.

## Notes

- Game state is snapshotted to `data/state.json` after each change, so a restart mid-game restores scores, used cards and the running timer. Delete the file or use New game to start fresh.
- The timer is run by the server, so refreshing the host page doesn't reset it.
- Answers stay on the server until a clue is revealed.
- Hosting needs a long-lived Node process (laptop, Render, Fly.io, Railway). Hosts that wipe disk on restart lose the snapshot.
