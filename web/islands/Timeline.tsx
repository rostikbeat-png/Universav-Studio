import type { CSSProperties } from 'react';
import { Fragment, useLayoutEffect } from 'react';
import { studio } from '../studio';
import { HandPads } from './HandPads';
import { TimelineRuler } from './TimelineRuler';
import { ClipTools, ViewTools } from './TimelineTools';
import { TimelineTracks } from './TimelineTracks';

const { actions, tr } = studio;

export function Timeline() {
  const view = actions.timelineTracks();
  const { total, zoom } = view;
  useLayoutEffect(() => actions.timelineDrawn(view));
  const canvas = {
    minWidth: 'calc(var(--label) + ' + total * 76 * zoom + 'px)',
    width: 'calc(var(--label) + (100% - var(--label)) * ' + Math.max(1, zoom) + ')',
    '--bar': 100 / total + '%',
  } as CSSProperties;
  return <>
    <section className="upper">
      <HandPads/>
      <div id="arr" className="arr"><div className="canvas" style={canvas}>
        <div className="trackRow ruler"><TimelineRuler/></div>
        <TimelineTracks view={view}/>
        {/* One light for every track: it moves with the playhead. */}
        <div id="playline">{view.lanes.map((lane, i) => <Fragment key={i}>
          <i className="strike" style={{ '--c': lane.color } as CSSProperties}/>
          {lane.selected && view.curve && <i className="curveRow"/>}</Fragment>)}
          {view.ghost?.track === view.lanes.length && <i className="strike" style={{ '--c': view.ghost.color } as CSSProperties}/>}</div>
      </div></div>
      <div className="timelineFoot"><ClipTools/><ViewTools/></div>
    </section>
    <div id="resizer" onPointerDown={actions.splitter} onDoubleClick={actions.resetSplit}
      title={tr("Змінити висоту панелей")}/>
  </>;
}
