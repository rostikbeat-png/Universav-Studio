import { refreshProject } from '../workspace.js';
import { stop } from '../audio.js';
import { producerBeat } from '../producer-beat.js';
import { producerChat } from '../producer-chat.js';
import { producerSounds } from '../producer-sounds.js';
import { homeState } from '../state.js';
import { fail, producerToggle } from '../ui.js';

const producerControls = {
  chatView: () => producerChat.view(),
  chatDraft: text => producerChat.draft(text),
  chatPrompt: text => producerChat.prompt(text),
  chatSubmit: () => producerChat.submit(),
  chatStop: () => producerChat.stop(),
  chatClear: () => producerChat.clear().catch(fail),
  chatExample: text => producerChat.example(text),
  chatNext: (message, index) => producerChat.next(message, index),
  chatChoose: (message, index) => producerChat.choose(message, index),
  chatRetry: message => producerChat.retry(message),
  chatUndo: (message, index) => producerChat.undo(message, index),
  chatDequeue: key => producerChat.dequeue(key),
  chatRunQueued: key => producerChat.runQueued(key),
  chatAnswer: (card, value) => producerChat.answer(card, value),
  chatListen: (card, what) => producerChat.listen(card, what),
  chatGuide: action => producerChat.guide(action),
  chatTool: op => producerChat.tool(op),
  chatOpenCreated: message => producerChat.openCreated(message),
  chatPlace: id => producerChat.place(id),
  chatDrop: place => producerChat.drop(place),
  chatModel: id => producerChat.model(id),
  chatRevoke: () => producerChat.revoke(),
  chatEarlier: () => producerChat.earlier(),
  chatReload: () => producerChat.reload(),
  chatScroll: value => producerChat.scroll(value),
  chatScrolled: () => producerChat.scrolled(),
  chatFocused: () => producerChat.focused(),
  // From the small prompt of a narrow page: the wish goes to the chat and the chat opens.
  openChat(text) { if (text.trim()) producerChat.send(text); producerToggle(); },
  stopListening: () => stop(),
  swapSides() { homeState.leftProducer = !homeState.leftProducer; refreshProject(); },
  listenBeat: (from, rules) => producerBeat.listen(from, rules),
  pauseBeat: () => producerBeat.pause(),
  continueBeat: () => producerBeat.go()?.catch(fail),
  rewriteBeat: step => producerBeat.again(step)?.catch(fail),
  fillBeat: () => producerBeat.fill(),
  saveBeat: () => producerBeat.save().catch(fail),
  rejectBeat: () => producerBeat.reject(),
  finderView: () => producerSounds.actions.finderView(),
  draftSound: text => producerSounds.actions.draftSound(text),
  findSounds: text => producerSounds.actions.findSounds(text),
  hearFound: id => producerSounds.actions.hearFound(id),
  addFound: (id, keys) => producerSounds.actions.addFound(id, keys),
  searchOnlineFound: () => producerSounds.actions.searchOnlineFound(),
  clipView: () => producerSounds.actions.clipView(),
  chooseClip: value => producerSounds.actions.chooseClip(value),
  chooseInstrument: key => producerSounds.actions.chooseInstrument(key),
  prepareInstrument: () => producerSounds.actions.prepareInstrument(),
  hearInstrument: () => producerSounds.actions.hearInstrument(),
  applyInstrument: () => producerSounds.actions.applyInstrument(),
  rejectInstrument: () => producerSounds.actions.rejectInstrument(),
  sliceClip: () => producerSounds.actions.sliceClip(),
  levelsView: () => producerSounds.actions.levelsView(),
  measureLevels: scope => producerSounds.actions.measureLevels(scope),
};

export { producerControls };
