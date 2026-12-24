import { useEffect, useRef } from 'react';
import type { PublicState } from '../../../shared/types';
import { styleOf } from './teams';

export function Lights() {
  const colors = ['#ff3b3b', '#ffd23f', '#3bd16f', '#4aa8ff', '#ff8a3b'];
  return (
    <div className="lights" aria-hidden>
      {Array.from({ length: 28 }, (_, i) => (
        <b key={i} style={{ ['--c' as string]: colors[i % colors.length], animationDelay: `${(i % 5) * 0.45}s` }} />
      ))}
    </div>
  );
}

/** Canvas snowfall: three depth layers, per-flake sway, and a slowly shifting wind. */
export function Snow({ count = 160 }: { count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let w = 0, h = 0, raf = 0, last = performance.now();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // depth: 0 = far (small, slow, faint), 1 = near (big, fast, soft)
    const flakes = Array.from({ length: count }, () => {
      const depth = Math.pow(Math.random(), 1.6);
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        depth,
        r: 1 + depth * 4.5,
        vy: 25 + depth * 70 + Math.random() * 15, // px/s
        phase: Math.random() * Math.PI * 2,
        swayAmp: 10 + Math.random() * 25,
        swayFreq: 0.4 + Math.random() * 0.8,
        alpha: 0.35 + depth * 0.55,
      };
    });

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const t = now / 1000;
      // gentle wind that swells and fades
      const wind = Math.sin(t * 0.15) * 18 + Math.sin(t * 0.43) * 8;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.x += (wind * (0.4 + f.depth) + Math.cos(t * f.swayFreq + f.phase) * f.swayAmp * 0.5) * dt;
        if (f.y - f.r > h) { f.y = -f.r * 2; f.x = Math.random() * w; }
        if (f.x > w + 10) f.x = -10;
        if (f.x < -10) f.x = w + 10;
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
        g.addColorStop(0, `rgba(255,255,255,${f.alpha})`);
        g.addColorStop(0.55, `rgba(255,255,255,${f.alpha * 0.7})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, [count]);

  return <canvas ref={ref} className="snow" aria-hidden />;
}

export function ScoreBar({ s, big = false }: { s: PublicState; big?: boolean }) {
  return (
    <div className="flex gap-2 w-full">
      {s.teams.map((t) => (
        <div
          key={t.id}
          className={`flex-1 rounded-xl px-3 py-2 flex items-center justify-between ${styleOf(t).bg} ${styleOf(t).fg} ${big ? 'text-3xl py-4' : 'text-sm'} ${
            s.game.turn === t.id && !s.gameOver ? 'ring-4 ring-gold' : 'opacity-80'
          }`}
        >
          <span className="font-semibold truncate">{s.game.turn === t.id && !s.gameOver ? '▶ ' : ''}{t.name}</span>
          <span className="font-bold tabular-nums ml-2">{s.game.scores[t.id] ?? 0}</span>
        </div>
      ))}
    </div>
  );
}

export function WinnerBanner({ s, big = false }: { s: PublicState; big?: boolean }) {
  const t = s.winner && s.winner !== 'tie' ? s.teams.find((x) => x.id === s.winner) : null;
  return (
    <div className="text-center">
      <div className={big ? 'text-7xl' : 'text-5xl'}>🏆🎁🎄</div>
      <h2 className={`font-display font-bold text-gold mt-2 ${big ? 'text-7xl' : 'text-3xl'}`}>
        {t ? `${t.name} wins!` : "It's a tie!"}
      </h2>
      <p className={`mt-2 opacity-80 ${big ? 'text-3xl' : ''}`}>You are the greatest alive! 🎄</p>
    </div>
  );
}
