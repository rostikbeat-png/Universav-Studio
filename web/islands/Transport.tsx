import { bridge } from '../bridge';
import { StudioIcon } from '../StudioIcon';
import { ProjectIdentity } from './ProjectIdentity';
import { PlaybackButtons } from './PlaybackButtons';

const { actions, tr } = bridge;

// Commit once on the native change event, after the user finishes entering BPM.
function tempoInput(input: HTMLInputElement | null) {
  if (!input) return;
  const change = () => actions.changeTempo(input.value);
  input.addEventListener('change', change);
  return () => input.removeEventListener('change', change);
}

export function Transport() {
  const { bpm, tone, tones, producerVisible } = actions.transportView();
  return <div className="transport">
    <ProjectIdentity />
    <div className="transportCore">
      <PlaybackButtons />
      <div className="readout">
        {/* transportUI updates time directly, without scheduling React renders. */}
        <div className="chron"><time id="position">01.01.01</time><small className="mono" id="elapsed" /></div>
        <label className="tempo">
          <input id="bpm" type="number" min={40} max={240} defaultValue={bpm} ref={tempoInput} aria-label={tr("Темп")} />
          <small>BPM</small>
        </label>
        <div className="tonal">
          <select aria-label={tr("Тональність")} defaultValue={tone} onChange={e => actions.changeTone(e.currentTarget.value)}>
            {Object.entries(tones).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <small>4/4</small>
        </div>
      </div>
    </div>
    <div className="flex masterBlock">
      <button id="masterBtn" title={tr("Відкрити мікшер")} onClick={actions.showMixer}>
        <div className="flex spread"><small>{tr("Майстер")}</small><span id="peak">−∞ dB</span></div>
        <div className="masterMeter"><i id="level" /></div>
        <div className="masterMeter"><i id="levelR" /></div>
      </button>
      <button className={producerVisible ? 'producerToggle on' : 'producerToggle'}
        aria-label={tr("Панель продюсера")} aria-pressed={producerVisible} onClick={actions.toggleProducer}>
        <StudioIcon name="spark" size={16} /><span>{tr("Продюсер")}</span>
      </button>
    </div>
  </div>;
}
