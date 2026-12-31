import { localDesk } from './account.js';
import { tr } from './i18n.js';
import { closeProject } from './io.js';
import { $ } from './music.js';
import { documentStore, editorNavigation, hosted } from './state.js';
import { modal } from './ui.js';

// What the dialog shows. `members` is null when only a copy can be given away: offline,
// before the first save, or in a project of somebody else. `listed`: opened from the list, not from the editor.
let share = { hosted: false, listed: false, members: null };

async function sharing(id) {
  const next = { hosted, listed: !!id, id, members: null };
  if (hosted) {
    await localDesk.flush();
    next.id = id ?? localDesk.active()?.id;
    const row = localDesk.rows().find(r => r.id === next.id);
    if (row?.shared) Object.assign(next, { role: row.role, ownerName: row.ownerName });
    else if (next.id) {
      next.members = await localDesk.api('library/members', 'POST', { id: next.id });
      if (!id && next.id !== localDesk.active()?.id) return;
    }
  }
  share = next;
  modal(tr('Поділитися проєктом'), '<studio-share style="display:contents"></studio-share>');
}
const shareView = () => share;
async function changeShare(op, email, role) {
  const { id } = share, members = await localDesk.api('library/' + op, 'POST', { id, email, role });
  localDesk.reloadRows().catch(() => {});
  if (share.id !== id) return;
  share.members = members;
  if ($('err')) $('err').textContent = '';
  document.querySelector('studio-share')?.refresh();
}
async function leaveProject(id) {
  const row = localDesk.rows().find(r => r.id === id);
  if (!row || !confirm(tr('Вийти з проєкту? Повернути доступ зможе лише власник. ') + row.name)) return;
  await localDesk.api('library/leave', 'POST', { id });
  if ($('modal').open) $('modal').close();
  if (localDesk.active()?.id === id) {
    localDesk.forget();
    closeProject();
  }
  await localDesk.reloadRows();
}

// A listener sees that the project is read only and may take a copy.
function paintListenOnly() {
  const box = $('listenOnly'), show = documentStore.active && editorNavigation.tab !== 'projects' && !!localDesk?.readOnly?.();
  if (!show) return box?.remove();
  if (box) return box.firstElementChild.refresh();
  const note = document.createElement('div');
  note.id = 'listenOnly';
  note.className = 'ac-listen';
  note.setAttribute('role', 'status');
  note.innerHTML = '<studio-listen-only style="display:contents"></studio-listen-only>';
  document.body.append(note);
}

export { changeShare, leaveProject, paintListenOnly, shareView, sharing };
