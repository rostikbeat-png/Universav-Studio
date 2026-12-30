# Universal Studio 0.18 · межі модулів

## Стан після етапу 4.12

Збірка починається в `src/main.js`. Студія та React отримують залежності через імпорти. Стрілки нижче показують основні напрямки залежностей. Під час запуску `src/main.js` передає аудіорушію бібліотеку звуків, стан транспорту й функції для зв’язку з інтерфейсом.

```mermaid
flowchart LR
  Main["src/main.js"] --> Components["web/main.tsx і компоненти"]
  Main --> IO["src/io.js"]
  Main --> Account["src/account.js"]
  Components --> API["web/studio.ts"]
  API --> Studio["src/studio.js"]
  Studio --> Actions["src/actions/"]
  Studio --> View["src/view-store.js"]
  Actions --> IO
  Actions --> Workspace["src/workspace.js"]
  IO --> Workspace
  IO --> State["src/state.js"]
  View --> State
  Workspace --> State
  IO --> Audio["src/audio.js"]
  Main --> Audio
  Main --> State
  Main --> Display["src/core/playback-display.ts"]
  Audio --> Core["src/offline-core.ts"]
  State --> Core
```

Аудіорушій імпортує тільки `src/offline-core.ts`. Таймер перевіряє позицію за годинником AudioContext і планує звук. Окремий модуль зберігає найвищі рівні лівого й правого каналів до наступного кадру. Під час зупинки він скасовує запланований кадр та одразу оновлює панель.

Функція `refreshProject()` оновлює відкритий проєкт. Коли змінюється вибір або масштаб, `refreshSelection()` і `refreshViewport()` зберігають каркас сторінки. Тест `tests/studio-modules.mjs` звіряє назви доступних дій з інтерфейсом React і перевіряє, чи різні групи дій не перекривають одна одну.

## Історична основа

Розділи 1–5 нижче фіксують стан коміту `b2ad7d1` та початкові пропозиції. Актуальні джерела — [план міграції](migration-plan.md) і [опис архітектури](architecture.md).

## 1. Карта залежностей

У браузері стрілка означає конкретний виклик або читання стану. Це вибрані зв’язки, важливі для перенесення. Пошук за словом може збігатися з локальною змінною, рядком перекладу або HTML-обробником. Перевіряти місце виклику можна командою `node .agents/skills/edit-legacy-ui/scripts/where.mjs --module audio`.

```mermaid
flowchart LR
  Editor["editor / roll"] -->|commit| IO["io"]
  AI["coproducer"] -->|commit| IO
  AI -->|validateMix / applyMix| Plan["mix-plan"]
  AI -->|localDesk.api| Account["account"]
  Account -->|projectData| IO
  IO -->|localDesk.schedule| Account
  IO -->|stop| Audio["audio"]
  IO -->|render| Desktop["desktop"]
  IO -->|postMessage| Worker["project-worker"]
  Desktop -->|play| Audio
  Audio -->|transportUI / resumeRange| Desktop
  Audio -->|measure| Mixer["mixing"]
  Mixer -->|p.tracks| IO
  Audio -->|stopSound| Desk["desk"]
  Audio -->|validMasterProcessing| Plan
  Audio -->|unit / bars| Music["music"]
```

| Група файлів у src | Межа, яку треба зберегти |
|---|---|
| icons, english, i18n, ui | Іконки й словник є ресурсами. Переклад, повідомлення, клавіатура та DOM залишаються в UI. |
| session, account, desktop, panels, desk, online | Відкриття сесії, авторизація, бібліотека та діалоги. Відокремити мережеві запити від HTML. Зберегти останню позицію account у збірці. |
| editor, roll, mixing | Вибір, жести й попереднє прослуховування тимчасові. Зміни нот та параметрів мають проходити через історію. |
| music, io | Розділити музичні обчислення, стан документа, сесію редактора, MIDI/JSON, запис і сховища. |
| audio, analysis, audio-tools, mastering, separate | Відокремити обчислення над PCM від Web Audio, діалогів, запитів та завантаження файлів. |
| producer, producer-actions, coproducer | Пропозиція, перевірка, підтвердження й застосування мають різні моменти виконання. Зовнішня відповідь завжди потребує перевірки. |
| mix-plan.mjs, project-worker.js | Перший файл спільний для Node та браузера. Другий виконується окремо. Клієнт поки не використовує його відповідь. |

Прямі локальні імпорти серверних модулів, без стандартної бібліотеки Node

| Хто імпортує | Звідки |
|---|---|
| main | vst, library, projects, oauth, ai, sounds |
| ai | projects, provider, free-providers, brief, action-protocol, src/mix-plan |
| provider | action-protocol, free-providers, src/mix-plan |
| projects, brief, free-providers | кожен імпортує src/mix-plan |
| library, vst, sounds, oidc | кожен імпортує projects |
| oauth | projects, oidc |
| action-protocol, src/mix-plan | немає локальних імпортів |

Серверний граф ациклічний. Перенесення лише каталогу server у контейнер порушить імпорти. Окремо від імпортів існують запуск Python для VST і читання зібраного HTML. У браузері порядок вставки файлів у vite.offline.config.mjs не показує напрямку викликів.

## 2. Хто змінює стан

| Стан | Власник сьогодні | Життєвий цикл |
|---|---|---|
| p, history, future, rev | io.js, функції commit, recall, switchTo | Звичайна правка змінює p на місці, Undo та відкриття можуть замінити об’єкт. Порівняння посилань пропускає частину змін. |
| editorSession, sel, tab, pane, bar, focused, proposal | io.js разом із session, account і панелями | switchTo скидає вибір та пропозицію, зупиняє відтворення. Закриття сесії може замінити p поза commit. |
| ac, live, cursor, clock, token, decoded, processed | audio.js | Контекст і кеші переживають окремий запуск. token відсікає старі виклики планувальника. Ці дані не входять в Undo. |
| offlineWrites, offlineFailures, projects | io.js | save копіює документ і до 12 записів історії. Завершення транзакції IndexedDB визначає успіх запису. У пам’яті commit тримає до 18 записів. |
| pending, writing, links | account.js, schedule → flush → drain | Черга за локальним id чекає 550 мс. links пов’язує його із серверними id та version. Після помилки зберігається найсвіжіша очікувана зміна. |
| Версія запису та власник | server/projects.ts | Сервер перевіряє власника й очікувану version. Конфлікт дає HTTP 409. |

Чотири незалежні значення мають різну семантику. **0.18** позначає випуск застосунку. **v: 2** визначає формат документа. **rev** змінюється локально навіть при Undo. **version** видає сервер. Збереження не повинно підміняти жодне з них іншим.

Ризик у commit (io.js). Один try охоплює зміну документа, історію, save та render. Якщо render кине виняток після запуску save, catch відновить p, але запис уже міг початися, а rev та історія вже змінилися. Перед розділенням функції потрібен тест із навмисною помилкою відображення.

## 3. Запропоновані рішення

1. **Один застосунок, логічні модулі.** Залишити npm, збірку Vite, один файл Offline і сервер SQLite. Поки модуль можна перевірити через явні аргументи, окремий пакет для нього не потрібен.
2. **Один власник документа.** Редактор і підтверджена дія AI передають намір диспетчеру. Він перевіряє актуальність і блокування, готує наступний стан та запис Undo, публікує їх разом. Запис і відображення виконуються після цього. Помилка запису залишає документ доступним для повтору та експорту. Помилка UI не скасовує опубліковану правку.
3. **Аудіо отримує дані через адаптер.** Спочатку винести вибір діапазону й stopSound у контролер транспорту. Далі передавати вимірювання через підписку. Перенести measure до аудіомодуля після перевірки його викликів. Планування залежить від часу AudioContext, а частоту малювання обирає UI. Зберегти спільні graph і schedule для play та bounce.
4. **Два адаптери збереження.** Offline зберігає сумісні записи UAStudio2, music та audio. Серверний адаптер зберігає зв’язок локального id з отриманим UUID. При 409 не перезаписувати чужу версію. Пізнє підтвердження старої ревізії не має позначати нову як збережену.
5. **React підключати по одному компоненту.** Перший компонент — helpPanel. Тимчасовий bridge читає стан і делегує правки у чинний commit. Не заводити паралельний проєкт у React. Вибір остаточного сховища відкласти до перевірки компонентів.

```mermaid
flowchart TD
  UI["Редактор / React"] --> Commands["Диспетчер команд"]
  AI["Підтверджена дія AI"] --> Commands
  Commands --> Core["Модель + правила + історія"]
  Commands -->|після прийняття| Save["Черга збереження"]
  Save --> IDB["IndexedDB"]
  Save --> API["HTTP / SQLite"]
  Commands -->|зміни для відтворення| Transport["Контролер транспорту"]
  UI -->|play / stop| Transport
  Transport --> Engine["Web Audio / DSP"]
  Engine -.->|позиція, рівні| View["Адаптер відображення"]
```

Стрілки показують потік даних. Модель не імпортує DOM, React, Web Audio, сховища або AI. Аудіорушій не імпортує UI. Залежності передає код запуску. У циклі планувальника не копіювати весь документ.

## 4. Ескіз контрактів TypeScript

Перший вертикальний зріз — застосування міксу. Ці типи описують внутрішню межу й не додають полів до JSON або HTTP. P означає валідований знімок конкретного споживача. Для сховища та аудіо це різні типи.

```ts
type Stamp = Readonly<{ localId: string; rev: number }>
type MixEdit =
  | { index: number; action: "gain" | "pan"; value: number }
  | { index: number; action: "mute"; value: boolean }
type MixCommand = {
  kind: "applyMix"
  expected: Stamp
  plan: { edits: readonly MixEdit[] }
}
type DispatchResult =
  | { ok: true; current: Stamp }
  | { ok: false; reason: "stale" | "invalid" | "locked" }
type Dispatch = (command: MixCommand) => DispatchResult

type Remote = Readonly<{ id: string; version: number }>
type SaveRequest<P> = {
  stamp: Stamp
  snapshot: P
  target: { mode: "offline" } | { mode: "server"; previous: Remote | null }
}
type SaveResult =
  | { status: "saved"; stamp: Stamp; remote: Remote | null }
  | { status: "conflict" | "failed"; stamp: Stamp }
type Save<P> = (request: SaveRequest<P>) => Promise<SaveResult>

type Range16 = { from: number; to: number; cycle: number | null }
type MeterFrame = { cursor16: number; left: number; right: number }
interface Playback<P> {
  play(score: P, range: Range16): Promise<void>
  stop(): void
  subscribe(listener: (frame: MeterFrame) => void): () => void
}
```

Дані AI надходять як unknown. Перевірити через validateMix до показу та перед застосуванням. Індекс починається з 1, gain у межах 0…100, pan у межах −100…100, обидва цілі. Допустимо 1…16 правок, одна на пару індекс/дія. Перетворення в частки залишити в applyMix. Stamp доповнює наявні перевірки сесії, користувача, незмінності стану й серверного підтвердження. Сам по собі він не дає дозволу застосувати план.

## 5. Послідовність і критерії приймання

| Крок | Що перевірити до переходу далі |
|---|---|
| 0. Зіставити фактичний стан із планом | Від b2ad7d1 є .gitignore, Node 24, окремі завдання CI, спільний пошук Chrome та версія 0.18. Підтвердити запуск CI на Linux. Рішення щодо worker і приватних матеріалів залишаються за власником. |
| 1. Закрити прогалини Docker | Перевірити доступ лише через loopback за замовчуванням, health, збереження тестового проєкту після перезапуску. Не переносити робочу БД без окремого рішення. |
| 2. Підготувати TypeScript | Зафіксувати єдиний режим виконання сервера для Node, CI та Docker до першого перенесення. Перевірити typecheck, імпорти mix-plan і запуск у контейнері. Почати з brief за планом. |
| 3. Винести чисті функції | Спочатку separateSignal. Чотири стереошари мають відтворити обидва входи із похибкою менш ніж 1e-6, як у tests/session.mjs. Далі MIDI/JSON, музична логіка, WAV та вимірювання. |
| 4. Перевірити міст UI | Help у двох мовах, повторне відкриття після render, один обробник на дію. Після цього переносити компоненти за планом. |
| Під час перенесення мікшера та CoProducer | Одна підтверджена група правок дає один Undo. Відхилення, зміна проєкту під час запиту й блокування доріжки залишають документ та історію незмінними. |
| Під час перенесення транспорту | Порівняти перелік запланованих нот, їхні час і довжину для play та bounce. Окремі випадки — старт усередині ноти, swing, межа циклу, stop під час warm, повторна підписка UI. |
| Перед вилученням глобального стану | Перевірити дві швидкі правки й пізню відповідь на першу, HTTP 409, зміну проєкту під час запису, відмову IndexedDB та помилку render. Зберегти імпорт старого JSON і роботу без мережі. |

Кожна зміна має окрему перевірку до і після через `node .agents/skills/verify/scripts/verify.mjs`. Для інтеграційних змін додатково запускати `npm run test:full`. Нові сценарії в таблиці є вимогами до майбутніх тестів. Якщо поведінка розходиться, повернути виклик на старий адаптер до наступного перенесення. Не запускати два записи чи два аудіографи одночасно для порівняння.
