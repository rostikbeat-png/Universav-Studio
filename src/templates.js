import { tr } from './i18n.js';
import { blankProject, create, seed } from './music.js';

// A generated start is written by the rules of the studio (create() in music.js), without a model and without the
// network. The song has only its sections: the tracks wait for the user.
const templates = [
  { id: 'hiphop', style: 4, title: 'Хіп-хоп біт' },
  { id: 'trap', style: 0, title: 'Треп біт' },
  { id: 'lofi', style: 5, title: 'Lo-fi біт' },
  { id: 'house', style: 8, title: 'House трек' },
  { id: 'ambient', style: 14, title: 'Ембієнт' },
  { id: 'song', title: 'Пісня з вокалом', bpm: 96, sections: [['i', 4], ['v', 8], ['h', 8], ['v', 8], ['h', 8], ['b', 4], ['h', 8], ['f', 4]] },
];

function build({ style, title, bpm, sections }) {
  const x = style === undefined ? blankProject() : create(style, seed());
  if (sections) {
    let start = 0;
    x.bpm = bpm;
    x.sections = sections.map(([id, bars]) => ({ id, start: (start += bars) - bars, bars }));
  }
  x.name = tr(title);
  return x;
}

// What the dialog shows and plays is exactly the project that it opens.
let drafts = [];
function newDrafts() {
  drafts = templates.map(template => ({ ...template, x: build(template) }));
  return drafts;
}

export { drafts, newDrafts };
