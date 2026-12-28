# Рекомендований технологічний стек і Docker

Цей документ описує цільовий напрям розвитку поточного проєкту. Він не є обов'язковим планом повного перепису.

> Якщо цей документ розходиться з [migration-plan.md](migration-plan.md), діє план. У ньому вже вибрано React + TypeScript, npm, Node 24 та Docker для серверного режиму. Офлайн-версія й далі працює без Docker.

## Поточний стек

- Frontend: React + TypeScript у `web/`, типізована логіка в `src/core/`, legacy JavaScript/CSS у `src/`, bundle у `dist/Studio.html`.
- Build: Vite через `vite.offline.config.mjs` (`npm run build`). `build.py` запускає ту саму збірку.
- Server: TypeScript у `server/`, скомпільований у Node.js ES modules.
- Database: SQLite.
- Offline: статичний HTML, browser storage, IndexedDB.
- Audio: Web Audio API та власні DSP-модулі.
- AI: серверна абстракція провайдерів, локальні та optional remote engines.
- Tests: власні Node-сценарії в `tests/`.
- Auxiliary runtime: Python для локального сервера й VST/VST3 render.
- Windows: legacy CMD/PowerShell launchers.

## Рекомендований цільовий стек

1. **Node.js LTS**
   - Закріпити підтримувану Node.js LTS-версію через `.nvmrc` або `.node-version`.
   - Не прив'язувати документацію і CI до рідкої конкретної версії без потреби.

2. **TypeScript**
   - Поступово перевести `server/*.mjs` до `.ts`.
   - Нові модулі сервера, provider adapters і JSON contracts писати на TypeScript.
   - Для development можна використовувати `tsx`; production build має давати перевірюваний Node.js output.

3. **Один офіційний build pipeline**
   - Зберегти Node як офіційний збирач для поточного offline bundle.
   - Python-збирач тимчасово залишити як compatibility check або thin wrapper над тим самим алгоритмом.
   - Для modern development розглянути Vite або кастомний plugin, якщо він не порушує автономну збірку `Studio.html`.

4. **Package manifests і scripts**
   - Додати package manifest і lock-файл.
   - Стандартизувати `dev`, `build`, `test`, `lint`, `typecheck` scripts.
   - Для однієї репозиторії вибрати npm або pnpm і не змішувати менеджери.

5. **Frontend modernization**
   - На початку — Vanilla TypeScript або ES modules без зміни UI-парадигми.
   - Для складної reactive UI-поведінки розглянути Svelte або React.
   - Для цього DAW-проєкту першим кроком краще не робити повний UI-перепис.

6. **Data**
   - Залишити SQLite серверною базою.
   - Додати formal migrations і typed schema/query layer.
   - Зберегти IndexedDB для offline project/session snapshots.
   - Формально версіонувати project JSON schema та backward compatibility.

7. **Server/API**
   - Для поточної локальної архітектури може залишитися Node HTTP server.
   - Для routing або plugin-зростання розглянути Fastify або Hono.
   - Додати JSON Schema/OpenAPI contracts для action API, OAuth/AI endpoints і server-side validation.

8. **Audio**
   - Залишити Web Audio API для browser runtime.
   - Використовувати Web Workers для важких DSP/background tasks.
   - Native/VST3 pipeline можна зберегти в Python/native addon або довгостроково перенести в Rust/C++.

9. **AI**
   - Зберігати провайдерну абстракцію та typed provider/action contracts.
   - Валідовувати JSON-відповіді схемою; обмежувати числові параметри.
   - Не включати secrets у bundle/контекст.
   - Підтримувати explicit consent, quota, audit/refund policy і bounded metadata.

10. **Testing і quality**
   - Додати Vitest або Node test runner для unit/integration.
   - Використовувати Playwright для browser workflows.
   - Для Python/VST: pytest.
   - Додати ESLint, Prettier, build parity і Windows smoke checks.

11. **CI/CD**
   - GitHub Actions для build, tests, Python/Node syntax, browser smoke, secret scan і Windows packaging.
   - Релізний pipeline перевіряє офлайн bundle і не включає credentials/database.

## Використання Docker

Docker може бути корисним для reproducible CI, сервера й Python-аудіо/VST інструментів, але не повинен замінити або вимагати native/offline desktop runtime.

### Рекомендовані контейнери

- `studio-server`: Node.js server і SQLite на loopback/private network.
- `studio-build`: Node/Python reproducible build і parity checks.
- `studio-tests`: Node API/unit та Playwright browser tests.
- `studio-vst`: optional Python + native dependencies для Pedalboard/NumPy/VST3.
- Не створювати окремий production container для browser/offline bundle, якщо він розповсюджується як статичний `dist/Studio.html`.

### Deployment modes

- **Primary desktop/offline:** Windows процеси запускають Node або відкривають bundled HTML; Docker не є обов'язковим.
- **Local development:** Compose запускає server, optional VST worker і test database.
- **CI:** disposable containers для build/parity/test; не копіювати реальні user DB/credentials.
- **Optional hosted/server mode:** окремий server container behind loopback/reverse proxy; SQLite volume або backed-up external storage.
- Не використовувати Docker Desktop як обов'язкову залежність для offline desktop користувача.

### Storage and security

- Не вбудовувати SQLite, OAuth secrets, API keys або device-specific DPAPI state в image.
- Використовувати named volumes або bind mounts для локальної development database; production backup окремо.
- Передавати secrets через environment/secret manager; для local Docker Windows secrets не зберігати в Dockerfile або git.
- Server bind до `127.0.0.1` або private Docker network для local-only deployment.
- Не розширювати доступи контейнера до Windows user data/VST paths без явної потреби.
- За вимоги плагінів перевіряти UID/GID, permissions і volume behavior для Windows/macOS/Linux.

### Docker guardrails

- Pin base images і lock dependency/tool versions.
- Multi-stage build для build/test/release images.
- Мінімізувати image: не включати `src/` як production runtime, якщо не потрібне джерело/tests.
- Не запускати server as root всередині Linux image.
- Health check і bounded restart policy.
- CI ephemeral containers; не використовувати їх для canonical user database.
- Зберігати compatibility matrix для Docker Desktop/WSL2/Windows containers.

## Рекомендована послідовність міграції

1. Додати package manifest, lock-файл і scripts.
2. Закріпити Node/Python versions.
3. Створити reproducible Docker build/test environment.
4. Зробити Node збирач офіційним або зберегти Python як formal parity check.
5. Додати Vitest/Playwright і Playwright Docker job поверх поточних тестів.
6. Перевести `server/*.mjs` до TypeScript частинами.
7. Винести project/action/database schemas.
8. Додати SQLite migrations і backup/restore tests.
9. Ввести typed AI provider adapters.
10. Тільки потім розглядати повну frontend framework migration.

## Що не рекомендується одразу

- Повністю переписувати frontend.
- Видаляти offline bundle.
- Робити Docker обов'язковою вимогою desktop runtime.
- Переносити весь Python/VST pipeline у JavaScript.
- Довгостроково підтримувати два незв'язні build pipelines.
