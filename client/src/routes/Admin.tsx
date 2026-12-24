import { useCallback, useEffect, useState } from 'react';
import { send, socket } from '../lib/socket';
import { useAdminState, useConnected } from '../lib/useGameState';
import { styleOf, teamOf } from '../lib/teams';
import { Lights, ScoreBar, Snow, WinnerBanner } from '../lib/ui';

const PIN_KEY = 'jeopardy.adminPin';

export default function Admin() {
  const connected = useConnected();
  const s = useAdminState();
  const [authed, setAuthed] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());

  const login = useCallback(async (p: string, remember = true) => {
    const res = await send('admin:login', { pin: p });
    if (res.ok) {
      if (remember) sessionStorage.setItem(PIN_KEY, p);
      setAuthed(true);
      setError('');
    } else {
      sessionStorage.removeItem(PIN_KEY);
      setAuthed(false);
      setError(res.reason === 'wrong pin' ? 'Wrong PIN' : 'Could not reach server');
    }
  }, []);

  // Re-authenticate on every (re)connect using the PIN kept in sessionStorage.
  useEffect(() => {
    const again = () => {
      const saved = sessionStorage.getItem(PIN_KEY);
      if (saved) login(saved);
    };
    if (socket.connected) again();
    socket.on('connect', again);
    return () => void socket.off('connect', again);
  }, [login]);

  // Tick for the countdown. The server sends its own clock so the host's clock can be off.
  const [offset, setOffset] = useState(0);
  useEffect(() => { if (s) setOffset(s.serverNow - Date.now()); }, [s?.serverNow]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, []);

  if (!authed || !s) {
    return (
      <main className="min-h-dvh grid place-items-center p-6">
        <Lights />
        <form
          onSubmit={(e) => { e.preventDefault(); login(pin); }}
          className="w-full max-w-xs flex flex-col gap-4"
        >
          <h1 className="font-display text-3xl text-gold text-center title-glow">🎄 Host login</h1>
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="PIN"
            className="rounded-xl bg-white/10 border border-white/30 px-4 py-3 text-xl text-center outline-none focus:border-gold"
          />
          {error && <p className="text-gold text-center">{error}</p>}
          <button disabled={!pin || !connected} className="rounded-xl bg-gold text-fir font-bold py-3 disabled:opacity-40">
            {connected ? 'Enter' : 'Connecting…'}
          </button>
        </form>
      </main>
    );
  }

  const { game } = s;
  const act = (event: string, payload?: unknown) => send(event, payload);
  const btn = 'rounded-xl px-8 py-4 text-2xl font-bold';
  const phase = game.phase;
  const active = game.active;
  const answering = game.answering ? teamOf(s, game.answering) : undefined;
  const secondsLeft = game.timerEndsAt ? Math.max(0, Math.ceil((game.timerEndsAt - (now + offset)) / 1000)) : null;

  return (
    <main className="relative h-dvh flex flex-col px-4 pb-4 pt-8 gap-3 overflow-hidden">
      <Lights />
      <Snow />
      <header className="relative z-10 flex items-center justify-between gap-3">
        <h1 className="font-display text-3xl md:text-4xl font-bold text-gold title-glow">🎄 {s.title}</h1>
        <div className="flex items-center gap-3 text-sm">
          <span className={`w-2.5 h-2.5 rounded-full ${connected ? 'bg-green-400' : 'bg-red-400 animate-pulse'}`} />
          <button
            className="bg-white/10 rounded-lg px-3 py-1.5"
            onClick={() => { if (window.confirm('Start a new game? Scores and used cards reset. Players stay.')) act('admin:newGame'); }}
          >New game</button>
        </div>
      </header>

      <div className="relative z-10 flex-1 min-h-0">
        {s.gameOver ? (
          <div className="h-full grid place-items-center"><WinnerBanner s={s} big /></div>
        ) : (
          <div className="h-full grid grid-cols-5 grid-rows-[auto_1fr_1fr_1fr] gap-2 md:gap-3">
            {s.categories.map((c) => (
              <div key={c.name} className="cat-head grid place-items-center text-center px-1.5 pt-1.5 pb-3 text-xs md:text-2xl font-bold uppercase tracking-wide">
                {c.name}
              </div>
            ))}
            {[0, 1, 2].map((idx) =>
              s.categories.map((c, cat) => {
                const used = game.used[cat][idx];
                return (
                  <div key={`${cat}-${idx}`} className="relative">
                    <button
                      disabled={used || phase !== 'board'}
                      onClick={() => act('admin:selectClue', { cat, idx })}
                      className={`w-full h-full rounded-lg font-display font-bold text-3xl md:text-6xl ${
                        used ? 'card-used' : 'card-tile'
                      }`}
                    >
                      {used ? '❄' : c.values[idx]}
                    </button>
                    {used && (
                      <button
                        title="Re-open card"
                        onClick={() => act('admin:reopenCard', { cat, idx })}
                        className="absolute top-1 right-1 text-xs bg-white/20 hover:bg-white/40 rounded px-1.5 py-0.5"
                      >↺ re-open</button>
                    )}
                  </div>
                );
              }),
            )}
          </div>
        )}
      </div>

      <footer className="relative z-10">
        <ScoreBar s={s} big />
      </footer>

      {/* Choose who goes first */}
      {!game.turnChosen && (
        <div className="absolute inset-x-3 bottom-3 top-8 z-30 clue-frame flex flex-col items-center justify-center gap-8 p-6">
          <h2 className="font-display text-4xl md:text-6xl text-gold text-center title-glow">🎅 Who goes first?</h2>
          <div className="candy-rule w-64" />
          <div className="flex flex-wrap justify-center gap-6">
            {s.teams.map((t) => (
              <button
                key={t.id}
                onClick={() => act('admin:setTurn', { team: t.id })}
                className={`${styleOf(t).bg} ${styleOf(t).fg} rounded-3xl px-10 py-10 text-3xl md:text-5xl font-bold hover:scale-105 transition`}
              >
                {t.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Active clue with the 15s timer */}
      {s.clue && active && (
        <div className="absolute inset-x-3 bottom-3 top-8 z-20 clue-frame flex flex-col p-4 md:p-8 gap-4">
          <div className="text-xl md:text-3xl text-gold font-bold">
            {s.categories[active.cat].name} · {s.categories[active.cat].values[active.idx]}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center gap-5 text-center">
            {s.clue.image && <img src={s.clue.image} alt="" className="max-h-[35dvh] max-w-full rounded-xl object-contain" />}
            <p className="font-display text-3xl md:text-6xl leading-tight max-w-6xl">{s.clue.text}</p>
            {phase === 'reveal' && s.clue.answer && (
              <p className="text-3xl md:text-5xl font-bold text-gold">{s.clue.answer}</p>
            )}
          </div>
          <div className="min-h-24 text-center flex flex-col items-center gap-2">
            {phase === 'clue' && answering ? (
              <>
                <div className={`${styleOf(answering).bg} ${styleOf(answering).fg} rounded-2xl px-6 py-3 text-2xl md:text-4xl font-bold`}>
                  {game.steal ? `${answering.name}` : `Time to dominate`}
                </div>
                {secondsLeft !== null ? (
                  <div className={`font-display font-bold text-6xl md:text-8xl tabular-nums ${secondsLeft <= 5 ? 'text-candy animate-pulse' : 'text-gold'}`}>
                    {secondsLeft}
                  </div>
                ) : (
                  <div className="text-xl opacity-70">This is your chance, take it!</div>
                )}
              </>
            ) : (
              <div className="text-3xl opacity-80">
                {game.lastResult === 'correct' ? `Correct! +${s.categories[active.cat].values[active.idx]} ${answering?.name ?? ''}` : game.lastResult === 'incorrect' ? '' : 'Skipped'}
              </div>
            )}
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            {phase === 'clue' && <>
              <button className={`${btn} bg-pine`} onClick={() => act('admin:judge', { result: 'correct' })}>Correct</button>
              <button className={`${btn} bg-candy`} onClick={() => act('admin:judge', { result: 'incorrect' })}>Incorrect</button>
              <button className={`${btn} bg-white/20`} onClick={() => act('admin:skip')}>Skip</button>
            </>}
            {phase === 'reveal' && (game.lastResult === 'incorrect' || game.lastResult === 'skipped') && <>
              {s.teams.map((t) => (
                <button key={t.id} className={`${btn} ${styleOf(t).bg} ${styleOf(t).fg}`} onClick={() => act('admin:award', { team: t.id })}>
                  {t.name}
                </button>
              ))}
              <button className={`${btn} bg-white/20`} onClick={() => act('admin:backToBoard')}>Skip</button>
            </>}
            {phase === 'reveal' && game.lastResult === 'correct' && <button className={`${btn} bg-gold text-fir`} onClick={() => act('admin:backToBoard')}>Back to board</button>}
          </div>
          <ScoreBar s={s} big />
        </div>
      )}
    </main>
  );
}
