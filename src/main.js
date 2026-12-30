import { localDesk } from './account.js';
import { importFiles, init } from './io.js';
import { hosted } from './state.js';
import { fail } from './ui.js';

import '../web/main.tsx';

function startStudio() {
  const files = document.getElementById('files');
  files.addEventListener('change', () => importFiles(files).catch(fail));
  (hosted ? localDesk.start() : init()).catch(fail);
}

startStudio();
