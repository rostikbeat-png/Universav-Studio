import { memo } from 'react';
import { studio } from './studio';

type IconName = Parameters<typeof studio.actions.mountIcon>[1];

export const StudioIcon = memo(function StudioIcon({ name, size }: { name: IconName; size?: number }) {
  return <i style={{ display: 'contents' }} ref={node => {
    if (node) studio.actions.mountIcon(node, name, size);
  }} />;
});

export function IconButton({ id, name, label, onClick, active, disabled, extra = "" }: {
  id?: string; name: IconName; label: string; onClick: () => void; active?: boolean; disabled?: boolean; extra?: string;
}) {
  return <button type="button" id={id} className={(active ? 'square on' : 'square ghost') + (extra ? ' ' + extra : '')} title={label}
    aria-label={label} disabled={disabled} onClick={onClick}><StudioIcon name={name} /></button>;
}
