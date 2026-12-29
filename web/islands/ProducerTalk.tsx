import { useState } from 'react';
import { bridge } from '../bridge';
import type { TalkView } from '../producer';

const { actions, tr } = bridge;

function ShareHistory({ talk, pending }: { talk: TalkView; pending: boolean }) {
  const [share, setShare] = useState(false);
  const choice = talk.share;
  return <>
    {choice ? <label className="mixConsent">
      <input type="hidden" name="talkSeparate" value="1" />
      <input type="checkbox" id="talkShare" name="shareHistory" checked={share} disabled={pending}
        onChange={event => setShare(event.currentTarget.checked)} />
      {choice.label}
    </label> : <small>{tr("Вони надсилаються разом із новим запитом, щоб модель розуміла «ще трохи» або «те саме для баса». У проєкті вони не зберігаються.")}</small>}
    <details id="talkData"><summary>{tr("Показати, що надсилається")}</summary>
      <pre>{choice && share ? choice.preview : talk.text || choice?.empty}</pre>
    </details>
  </>;
}

// What goes along with a request to a model: the chosen place and the last requests, exactly as they are sent.
export function ProducerTalk({ talk, pending }: { talk: TalkView; pending: boolean }) {
  const { places, turns, note } = talk;
  return <>
    <input type="hidden" name="talkModel" value={talk.model} />
    <input type="hidden" name="talk" value={talk.sent} />
    {places.length > 0 && <>
      <label htmlFor="talkTarget">{tr("Що змінюємо")}</label>
      <select id="talkTarget" value={talk.place} disabled={pending} onChange={e => actions.talkPlace(e.currentTarget.value)}>
        {places.map(({ id, label, locked }) => <option key={id} value={id} disabled={locked}>{label}</option>)}
      </select>
    </>}
    {(turns.length > 0 || note) && <div className="producerTalk v" role="group" aria-label={tr("Останні запити")}>
      {turns.length > 0 && <>
        <b>{tr(talk.share ? "Останні запити" : "Модель пам’ятає останні запити")}</b>
        <ol id="talkTurns">{turns.map(({ asked, outcome }, i) => <li key={i}><span>{asked}</span><small>{outcome}</small></li>)}</ol>
        <ShareHistory key={JSON.stringify([talk.model, talk.sent, talk.share?.label, pending])} talk={talk} pending={pending} />
      </>}
      {note && <small>{note}</small>}
      <button type="button" id="talkForget" disabled={pending} onClick={actions.forgetTalk}>{tr("Почати спочатку")}</button>
    </div>}
  </>;
}
