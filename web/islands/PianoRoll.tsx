import type { CSSProperties } from 'react';
import { studio } from '../studio';

const { actions, tr } = studio;

export function PianoRoll() {
  const { fingerprint, start, end, height, small, pitches, key, scale, tone, notes, picked } = actions.rollView();
  const length = end - start;
  const rows = pitches.map((label, n) => {
    const degree = (n - key + 120) % 12;
    return { n, label, root: degree === 0, lit: scale.includes(degree), black: [1,3,6,8,10].includes(n % 12) };
  }).reverse();
  const visible = [];
  for (const [i, { s, n, v, d }] of notes.entries()) {
    if (s < start || s >= end) continue;
    visible.push({
      i, name: pitches[n], selected: picked.has(i) ? ' picked' : '',
      left: (s - start) * 100 / length + '%', top: (127 - n) * height, width: 100 * d / length + '%',
      v, force: Math.round(v * 127),
    });
  }
  const style = {
    '--nh': height + 'px', '--grid': 100 / length + '%', '--rw': length * (small ? 27 : 13) + 'px',
  } as CSSProperties;
  return <div id="roll" data-fingerprint={fingerprint} style={style}>
    <div className="rollInner">
      <div className="rollTop"><div className="keyHead">{tone}</div><div className="subMarks">
        {Array.from({ length: length / 4 }, (_, j) => {
          const bar = start / 16 + Math.floor(j / 4);
          return <button key={j} className={j % 4 ? '' : 'strong'} onClick={() => actions.editorBar(bar)}>
            {j % 4 ? j % 4 + 1 : bar + 1 + '.1'}</button>;
        })}
      </div></div>
      <div className="rollGrid">
        <div className="keyCol">{rows.map(({ n, black, root, label }) =>
          <button key={n} data-sound={'key-' + n} tabIndex={-1} className={'pkey' + (black ? ' black' : '') + (root ? ' tonic' : '')}
            onClick={() => actions.audition(n)}>{label}</button>)}</div>
        <div id="field" onPointerDown={event => actions.rollDown(event, false)} onContextMenu={event => event.preventDefault()}>
          {rows.map(({ n, lit, root }) => <div key={n} data-pitch={n}
            className={'pitchRow' + (lit ? ' lit' : '') + (root ? ' root' : '')}/>)}
          {visible.map(({ i, name, selected, left, top, width, v, force }) =>
            <div key={i} data-index={i} data-sound={'note-' + i} className={'mnote' + selected} title={name + ' · ' + force}
              style={{ top, left, width, opacity: .57 + .43 * v }}><span>{name}</span><i/></div>)}
          <div id="needle"/>
        </div>
      </div>
      <div className="vLane"><div className="keyHead">{tr("Сила")}</div>
        <div className="vGrid" onPointerDown={event => actions.rollDown(event, true)} onContextMenu={event => event.preventDefault()}>
          {visible.map(({ i, selected, left, v, force }) =>
            <div key={i} data-index={i} className={'vStem' + selected} title={String(force)}
              style={{ left, height: v * 88 + '%' }}/>)}
        </div>
      </div>
    </div>
  </div>;
}
