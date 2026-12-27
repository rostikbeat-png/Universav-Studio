# Компіляція сервера Universal Studio 0.18

Для серверного TypeScript обрано попередню компіляцію через tsc у JavaScript ESM. Один режим для CI та майбутнього розгортання. Запуск вихідних .ts через Node у production не передбачено.

## Перевірка з чистої копії

Використовуйте Node 24 з .nvmrc і npm.

```sh
npm ci
npm run build
npm run typecheck
npm run test:compiled
npm run test:server
npm test
```

Команда typecheck використовує strict і noEmit зі спільного tsconfig.json. Вона перевіряє файли TypeScript і типи, виведені для їхніх імпортів. Перевірка тіл наявних .mjs через checkJs залишається вимкненою. Без встановлених devDependencies локальний verify пропускає typecheck. CI запускає typecheck явно після npm ci.

Команда test:compiled виконує build:server і запускає скомпільований server/checks/runtime.js на випадковому порту 127.0.0.1. Вона перевіряє імпорти, safeBrief, створення SQLite у пам’яті, health і видачу серверної сторінки. Тест не використовує робочу базу або зовнішніх провайдерів.

## Формат збірки

tsconfig.server.json задає NodeNext і noEmitOnError. Відносні імпорти .ts переписуються в .js, чинні .mjs зберігають розширення. Скрипт stage-server.mjs додає до .server-build/ локальний package.json з type=module, готовий dist/Studio.html і server/render_vst.py. Шлях до src/mix-plan.mjs зберігається. Зміни браузерного коду потребують npm run build перед збіркою сервера.

## Запуск після перенесення brief.ts

Локально npm start спочатку компілює сервер, потім запускає .server-build/server/main.mjs. Модуль data-root.mjs зберігає розташування локальної БД і .vst-env у корені проєкту. Явний STUDIO_DB_PATH має пріоритет. Запуск із вихідного дерева через node server/main.mjs залишається режимом розробки на Node 24 з підтримкою TypeScript.

Команда npm run test:server запускає серверні тести з .server-build із вимкненою підтримкою TypeScript у Node. Базова перевірка verify додатково тестує вихідні модулі.

Docker збирає сервер через npm ci та tsc в окремому етапі на Node 24. Фінальний образ запускає JavaScript від користувача node. У Compose база розташована в /data/studio-local.sqlite. Образ не містить компілятора, тестів і вихідних .ts. Для наступних модулів перевіряйте імпорти, повторне відкриття тестового проєкту та відповідність шляхів. Збирайте реліз із чистої копії, оскільки tsc не прибирає застарілі файли.
