import { mastering } from '../mastering.js';
import { mixMaster } from '../mix-master.js';
import { fail } from '../ui.js';

const mixControls = {
  openMixMaster: step => mixMaster.open(step),
  mixView: () => mixMaster.view(),
  mixStep: step => mixMaster.setStep(step),
  mixRole: (index, role) => mixMaster.setRole(index, role),
  mixGenre: genre => mixMaster.setGenre(genre),
  mixSpace: space => mixMaster.setSpace(space),
  hearPart: index => mixMaster.hearPart(index),
  runMix: () => mixMaster.run().catch(fail),
  cancelMix: () => mixMaster.cancel(),
  auditionMix: after => mixMaster.audition(after),
  applyMix: () => mixMaster.apply(),
  masterMatch: match => mastering.setMatch(match),
  masterAmount: amount => mastering.setAmount(amount),
  masterReference: file => mastering.setReference(file).catch(fail),
};

export { mixControls };
