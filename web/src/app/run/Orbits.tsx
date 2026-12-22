import type { GenesisRow } from '@/lib/genesis';

// The Genesis list as an orrery: the demo's router in the middle, every listed node on an orbit in the order it
// joined, and the open place the next one takes. Nodes in their first week, the ones asked first, are green.

const W = 560;
const RINGS = [{ rx: 128, ry: 74 }, { rx: 190, ry: 112 }, { rx: 250, ry: 150 }];
const TILT = -14;
const SEATS = [3, 5, 8];

type Seat = { x: number; y: number; ring: number };

/** Where the n-th node sits: the inner orbit fills first, and each orbit spreads its own nodes evenly. */
function seat(n: number, total: number): Seat {
  let ring = 0;
  let i = n;
  while (ring < SEATS.length - 1 && i >= SEATS[ring]) i -= SEATS[ring++];
  const before = SEATS.slice(0, ring).reduce((x, y) => x + y, 0);
  const on = Math.min(SEATS[ring], total - before);
  const a = (-58 + ring * 74 + (360 / on) * i) * (Math.PI / 180);
  return { x: +(Math.cos(a) * RINGS[ring].rx).toFixed(1), y: +(Math.sin(a) * RINGS[ring].ry).toFixed(1), ring };
}

export default function Orbits({ rows }: { rows: GenesisRow[] }) {
  const room = SEATS.reduce((x, y) => x + y, 0) - 1;
  // More nodes than places: the first ones and the newest stay in the picture; the list below has them all.
  const shown = rows.length > room ? [...rows.slice(0, 3), ...rows.slice(rows.length - (room - 3))] : rows;
  const total = shown.length + 1;
  const open = seat(shown.length, total);
  const name = (s: string) => (s.length > 18 ? `${s.slice(0, 17)}…` : s);
  return (
    <figure className="orbits">
      <svg viewBox={`${-W / 2} -200 ${W} 400`} role="img" aria-label={`${rows.length} nodes listed on Solana around the demo's router, and an open place for the next one.`}>
        <g transform={`rotate(${TILT})`}>
          {RINGS.map((r) => <ellipse key={r.rx} rx={r.rx} ry={r.ry} className="orbits__ring" />)}
          {shown.map((r, i) => {
            const s = seat(i, total);
            return r.live ? <line key={r.address} x1="0" y1="0" x2={s.x} y2={s.y} className={r.newcomer && !r.team ? 'orbits__ray is-new' : 'orbits__ray'} /> : null;
          })}
          <line x1="0" y1="0" x2={open.x} y2={open.y} className="orbits__ray is-open" />
          <circle r="13" className="orbits__core" />
          <g transform={`rotate(${-TILT})`}><text y="-22" className="orbits__label">the demo</text></g>
          {shown.map((r, i) => {
            const s = seat(i, total);
            const fresh = r.newcomer && r.live && !r.team;
            return (
              <g key={r.address} transform={`translate(${s.x} ${s.y})`} className={!r.live ? 'orbits__node is-off' : fresh ? 'orbits__node is-new' : 'orbits__node'}>
                <circle r={fresh ? 7.5 : 6} />
                <g transform={`rotate(${-TILT})`}><text y={s.y > 0 ? 27 : -15} className="orbits__label">{name(r.name)}</text></g>
              </g>
            );
          })}
          <g transform={`translate(${open.x} ${open.y})`} className="orbits__open">
            <circle r="10" />
            <g transform={`rotate(${-TILT})`}><text y={open.y > 0 ? 30 : -19} className="orbits__label">yours, no. {rows.length + 1}</text></g>
          </g>
        </g>
      </svg>
    </figure>
  );
}
