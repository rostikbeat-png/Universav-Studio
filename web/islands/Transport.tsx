import { studio } from '../studio';
import { nativeChange, show } from '../nativeChange';
import { IconButton, StudioIcon } from '../StudioIcon';
import { ProjectIdentity } from './ProjectIdentity';
import { CountIn } from './LivePlay';
import { PlaybackButtons } from './PlaybackButtons';

const { actions, tr } = studio;

export function Transport() {
  const { bpm, tone, tones, producerVisible, snap, mode, inStudio } = actions.transportView();
  return <div className="transport">
    <div className="barLeft">
      <IconButton name="ellipsis" label={tr("Меню")} extra="menuToggle" onClick={actions.toggleMenu} />
      <button className="square ghost backHome" data-nav={inStudio ? 'home' : 'studio'} type="button"
        title={inStudio ? tr("Мої проєкти") : tr("Назад до студії")} aria-label={inStudio ? tr("Мої проєкти") : tr("Назад до студії")}
        onClick={() => actions.navigate(inStudio ? 'projects' : 'studio')}><StudioIcon name="left" /></button>
      <ProjectIdentity />
    </div>
    <div className="transportCore">
      <div className="barGroup addGroup">
        <IconButton name="upload" label={tr("Імпорт аудіо, MIDI або проєкту")} extra="importBtn" onClick={actions.importFiles} />
        <button type="button" className="square ghost" title={tr("Новий MIDI-кліп на вибраній доріжці")} aria-label={tr("Новий MIDI-кліп на вибраній доріжці")}
          id="emptyMidi" onClick={actions.emptyRegion}><StudioIcon name="file-music" /></button>
      </div>
      <div className="readout">
        <label className="tempo" title={tr("Темп")}>
          <input id="bpm" type="number" min={40} max={240} defaultValue={bpm} aria-label={tr("Темп")}
            ref={nativeChange(actions.changeTempo, bpm)} />
          <small>BPM</small>
        </label>
        <span className="meter" title={tr("Розмір такту")}>4/4</span>
        <select className="tonal" title={tr("Тональність")} aria-label={tr("Тональність")} defaultValue={tone} ref={select => show(select, tone)}
          onChange={e => actions.changeTone(e.currentTarget.value)}>
          {Object.entries(tones).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </div>
      <PlaybackButtons />
      {/* transportUI updates time directly, without scheduling React renders. */}
      <div className="chron"><time id="position">01.01.01</time><small className="mono" id="elapsed" /></div>
      <div className="barGroup toolGroup">
        <label className="snapField" title={tr("Крок сітки")}><StudioIcon name="magnet" size={15}/>
          <select aria-label={tr("Крок сітки")} defaultValue={snap} ref={nativeChange(value => actions.setGrid(+value), snap)}>
            {[4, 2, 1, .5].map(step => <option key={step} value={step}>1/{16 / step}</option>)}
          </select></label>
        <IconButton id="metro" name="metro" label={tr("Метроном · M")} onClick={actions.toggleMetronome} /><CountIn/>
        {(['cut', 'mute'] as const).map(kind => {
          const label = kind === 'cut' ? tr("Розрізати за тактом · C") : tr("Вимкнути кліп · Shift M");
          return <button key={kind} type="button" className={'square clipMode ' + (mode === kind ? 'on' : 'ghost')} aria-pressed={mode === kind}
            title={label} aria-label={label} onClick={() => actions.clipMode(kind)}>
            <StudioIcon name={kind === 'cut' ? 'scissors' : 'volume-x'} /></button>;
        })}
      </div>
    </div>
    <div className="barRight">
      <button id="masterBtn" title={tr("Відкрити мікшер")} onClick={actions.showMixer}>
        <span id="peak">−∞ dB</span>
        <span className="masterMeter"><i id="level" /><u /></span>
        <span className="masterMeter"><i id="levelR" /><u /></span>
      </button>
      <button className="shareBtn" title={tr("Поділитися")} aria-label={tr("Поділитися")} onClick={actions.shareProject}><StudioIcon name="arrow-up-right" size={16} /><span>{tr("Поділитися")}</span></button>
      <button className="primary exportBtn" title={tr("Експорт")} aria-label={tr("Експорт")} onClick={actions.openExport}>
        <StudioIcon name="export" size={16} /><span>{tr("Експорт")}</span></button>
      <button className={producerVisible ? 'square producerToggle on' : 'square producerToggle ghost'} title={tr("Панель продюсера")}
        aria-label={tr("Панель продюсера")} aria-pressed={producerVisible} onClick={actions.toggleProducer}>
        <StudioIcon name="sparkles" /></button>
    </div>
  </div>;
}
