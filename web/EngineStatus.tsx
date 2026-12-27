import type { EngineSummary } from './producer';

export function EngineStatus({ engines, expanded = false }: { engines: EngineSummary; expanded?: boolean }) {
  return (
    <details className="engineStatus" open={expanded}>
      <summary>{engines.title}</summary>
      <div className="v" style={{ gap: 6, paddingTop: 7 }}>
        {engines.entries.map(e => <small key={e.id} className={e.available ? 'providerState ready' : 'providerState'} data-engine={e.id}>
          <span /><b>{e.label}</b> · {e.description}
        </small>)}
        <small>{engines.hint}</small>
      </div>
    </details>
  );
}
