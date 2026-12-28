import type { CSSProperties } from 'react';
import { bridge } from '../bridge';
import { TimelineRuler } from './TimelineRuler';
import { TimelineTools } from './TimelineTools';
import { TimelineTracks } from './TimelineTracks';

const { actions, tr } = bridge;

export function Timeline() {
  const view = actions.timelineTracks();
  const { total, zoom } = view;
  const canvas = {
    minWidth: 'calc(var(--label) + ' + total * 76 * zoom + 'px)',
    width: 'calc(var(--label) + (100% - var(--label)) * ' + Math.max(1, zoom) + ')',
    '--bar': 100 / total + '%',
  } as CSSProperties;
  return <>
    <section className="upper">
      <div className="racktop"><TimelineTools/></div>
      <div id="arr" className="arr"><div className="canvas" style={canvas}>
        <div className="trackRow ruler"><TimelineRuler/></div>
        <TimelineTracks view={view}/>
        <div id="playline"/>
      </div></div>
    </section>
    <div id="resizer" onPointerDown={actions.splitter} onDoubleClick={actions.resetSplit}
      title={tr("Змінити висоту панелей")}/>
  </>;
}
