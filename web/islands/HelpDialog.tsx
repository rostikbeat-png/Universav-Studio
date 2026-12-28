import { Fragment } from 'react';
import { bridge, useStudioSelector } from '../bridge';

const tips = [
  ["Таймлайн","Виберіть кліп або номер такту. Мишею можна пересунути цілу секцію партії по доріжці. З Ctrl створюється копія. Щоб зациклити секцію, виберіть «Секція» на панелі аранжування. Потягніть розділювач між доріжками й редактором, щоб змінити їх висоту."],
  ["Піано-рол","Клацніть порожнє місце для нової ноти. Перетягуйте ноту або її правий край. Shift дозволяє вибрати кілька нот. Тягніть стовпчик унизу для зміни сили. На телефоні торкніться ноти й натисніть її назву біля олівця для точного редагування."],
  ["Доріжки","M вимикає доріжку, S залишає її соло. Замок забороняє редагування. Подвійний клік по назві відкриває параметри доріжки. На сенсорному екрані натисніть три крапки вгорі редактора."],
] as const;

export function HelpDialog() {
  const hosted = useStudioSelector(snapshot => snapshot.hosted, snapshot => snapshot.hosted);
  const storage = bridge.tr(hosted ? "Локальний сервер · SQLite" : "Автономно · сховище браузера");
  const footer = bridge.tr("Версія 0.18 ·") + " " + storage +
    bridge.tr(". Для перенесення на інший пристрій експортуйте JSON.");
  const shortcuts = [
    [bridge.tr("Пробіл"), bridge.tr("Грати / пауза")],
    ["L", bridge.tr("Цикл")],
    ["C", bridge.tr("Розрізати кліп за тактом")],
    ["Shift M", bridge.tr("Вимкнути або увімкнути кліп")],
    ["M", bridge.tr("Метроном")],
    ["Ctrl Z / Ctrl Shift Z", bridge.tr("Скасувати / повторити")],
    ["Ctrl S", bridge.tr("Зберегти JSON на диск")],
    ["Delete", bridge.tr("Видалити вибрані ноти")],
    ["Ctrl D", bridge.tr("Подвоїти ноти")],
    ["← → ↑ ↓", bridge.tr("Час та висота вибраних нот")],
    ["Esc", bridge.tr("Вийти з великої панелі")],
  ];
  return (
    <div className="v tips">
      {tips.map(([title, description]) => (
        <Fragment key={title}>
          <b>{bridge.tr(title)}</b>
          <p>{bridge.tr(description)}</p>
        </Fragment>
      ))}
      <div className="shortcuts">
        {shortcuts.map(([key, label]) => (
          <Fragment key={key}>
            <span>{label}</span>
            <kbd>{key}</kbd>
          </Fragment>
        ))}
      </div>
      <p className="mutedText">{footer}</p>
    </div>
  );
}
