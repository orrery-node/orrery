// What a link to a node's page shows when it is shared: its place, its name, and its light among the others.
import { NAME } from '../brand';
import { faceFacts, faceName, LEAN, lights, nameSize, RINGS, type Face } from '../lib/node-face';

export function NodeCard({ face }: { face: Face }) {
  const name = faceName(face);
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: '#000', color: '#f7f7f7', fontFamily: 'Instrument Sans' }}>
      <svg width="1200" height="630" viewBox="0 0 1200 630" style={{ position: 'absolute', left: 0, top: 0 }}>
        <g transform="translate(884 226)">
          {RINGS.map((r) => (
            <ellipse key={r.rx} cx="0" cy="0" rx={r.rx} ry={r.ry} fill="none" stroke="#3a3a3a" strokeWidth="1.5" transform={`rotate(${LEAN})`} />
          ))}
          <circle cx="0" cy="0" r="17" fill="#f7f7f7" />
          {lights(face.listed).map((l) => (
            <circle key={`${l.x} ${l.y}`} cx={l.x} cy={l.y} r={l.r} fill={l.me ? '#14f195' : '#a8a8a8'} />
          ))}
          {lights(1).map((l) => <circle key="ring" cx={l.x} cy={l.y} r={l.r + 11} fill="none" stroke="#14f195" strokeWidth="2" />)}
        </g>
      </svg>
      <div style={{ display: 'flex', position: 'absolute', left: 0, top: 270, width: 1200, height: 360, background: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, #000 22%)' }} />
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: '100%', height: '100%', padding: '56px 72px' }}>
        <div style={{ display: 'flex', fontSize: 46, letterSpacing: '-0.03em', color: '#a8a8a8' }}>{`Node no. ${face.place} on ${NAME}`}</div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', width: 1056, marginBottom: 34, fontSize: nameSize(name), letterSpacing: '-0.04em', lineHeight: 1.05, wordBreak: 'break-word' }}>{name}</div>
          <div style={{ display: 'flex', borderTop: '1px solid #2e2e2e', paddingTop: 26 }}>
            {faceFacts(face).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, gap: 8, paddingRight: 24 }}>
                <div style={{ display: 'flex', fontSize: 24, color: '#a8a8a8' }}>{k}</div>
                <div style={{ display: 'flex', fontSize: 33, letterSpacing: '-0.02em' }}>{v}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
