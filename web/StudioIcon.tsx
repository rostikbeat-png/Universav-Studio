import { bridge } from './bridge';

type IconName = Parameters<typeof bridge.actions.mountIcon>[1];

export function StudioIcon({ name, size }: { name: IconName; size?: number }) {
  return <i style={{ display: 'contents' }} ref={node => {
    if (node) bridge.actions.mountIcon(node, name, size);
  }} />;
}

export function IconButton({ name, label, onClick, active, disabled, extra = "" }: {
  name: IconName; label: string; onClick: () => void; active?: boolean; disabled?: boolean; extra?: string;
}) {
  return <button type="button" className={(active ? 'square on' : 'square ghost') + (extra ? ' ' + extra : '')} title={label}
    aria-label={label} disabled={disabled} onClick={onClick}><StudioIcon name={name} /></button>;
}
