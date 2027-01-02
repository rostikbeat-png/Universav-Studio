import { useState } from 'react';
import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';
import { Knob } from '../Knob';
import { MidiInput, PlayKeys } from './LivePlay';
import { panText } from './TrackLabel';

const { actions, tr } = studio;

// Left of the notes: the instrument of the track.
export function DockInstrument() {
  const { icon, group, sound } = actions.instrumentView();
  return <div className="dockInstrument">
    <button className="instrumentCard" onClick={actions.openInstruments}>
      <StudioIcon name={icon} size={26}/><b>{tr("Інструмент")}</b><em>{sound}</em>{group !== sound && <small>{group}</small>}
    </button>
    <div className="dockPlay"><PlayKeys/><MidiInput/></div>
  </div>;
}

// Right of the notes: loudness and place of the track.
export function DockMix() {
  const { vol, pan, panCurve } = actions.instrumentView();
  return <div className="dockMix">
    <Knob label={tr("Гучність")} caption={tr("Гучність")} value={vol} min={0} max={1.35} step={.01} rest={.7} size={52}
      text={actions.decibels} onPreview={value => actions.previewLevel('vol', value)} onCommit={value => actions.trackLevel('vol', value)}/>
    <Knob label={tr("Панорама")} caption={tr("Панорама")} value={pan} min={-1} max={1} step={.01} rest={0} size={52} curve={panCurve ? tr("Панорамою керує крива автоматизації") : undefined}
      text={panText} onPreview={value => actions.previewLevel('pan', value)} onCommit={value => actions.trackLevel('pan', value)}/>
  </div>;
}

export function InstrumentPicker() {
  const { groups, current } = actions.instrumentList();
  const [group, choose] = useState(groups.find(g => g.items.some(item => item.id === current))?.id ?? groups[0].id);
  const shown = groups.find(g => g.id === group)!;
  return <div className="instrumentPicker v">
    <div className="pills" role="tablist">{groups.map(({ id, label }) =>
      <button key={id} role="tab" aria-selected={id === group} className={id === group ? 'on' : ''} onClick={() => choose(id)}>{label}</button>)}</div>
    <div className="instrumentGrid">{shown.items.map(({ id, label }) =>
      <div key={id} className={id === current ? 'instrumentItem on' : 'instrumentItem'}>
        <IconButton name="play" label={tr("Слухати") + ' · ' + label} onClick={() => actions.previewInstrument(id)}/>
        <button className="ghost" aria-pressed={id === current} data-start={id === current || undefined} onClick={() => actions.useSound(id)}>{label}</button>
      </div>)}</div>
    <small className="mutedText">{tr("Ноти, гучність і ефекти доріжки залишаться. Інші записи інструментів є в бібліотеці ліворуч.")}</small>
  </div>;
}
