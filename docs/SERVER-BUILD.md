# Компіляція сервера Universal Studio 0.18

Для серверного TypeScript обрано попередню компіляцію через tsc у JavaScript ESM. Один режим для CI та майбутнього розгортання. Запуск вихідних .ts через Node у production не передбачено.

## Перевірка з чистої копії

Використовуйте Node 24 з .nvmrc і npm.

```sh
npm ci
npm run build
npm run typecheck
npm run test:compiled
npm test
```

Команда typecheck використовує strict і noEmit зі спільного tsconfig.json. Вона перевіряє файли TypeScript і типи, виведені для їхніх імпортів. Перевірка тіл наявних .mjs через checkJs залишається вимкненою. Без встановлених devDependencies локальний verify пропускає typecheck. CI запускає typecheck явно після npm ci.

Команда test:compiled виконує build:server і запускає скомпільований server/checks/runtime.js на випадковому порту 127.0.0.1. Вона перевіряє імпорти, safeBrief, створення SQLite у пам’яті, health і видачу серверної сторінки. Тест не використовує робочу базу або зовнішніх провайдерів.

## Формат збірки

tsconfig.server.json задає NodeNext і noEmitOnError. Відносні імпорти .ts переписуються в .js, чинні .mjs зберігають розширення. Скрипт stage-server.mjs додає до .server-build/ локальний package.json з type=module, готовий dist/Studio.html і server/render_vst.py. Шлях до src/mix-plan.mjs зберігається. Зміни браузерного коду потребують npm run build перед збіркою сервера.

## До першого перенесення серверного модуля

Нині npm start і Docker запускають server/main.mjs з вихідного дерева. TypeScript використовується в перевірці зібраного сервера. Каталог .server-build/ є тестовим артефактом. Запуск його main.mjs без явного STUDIO_DB_PATH може створити іншу базу.

Перед випуском першого перенесеного модуля перевести точки запуску й серверні тести на зібране дерево в одному кроці. Для Docker копіювати лише runtime-файли з чистої збірки, зберегти /data/studio-local.sqlite. Для локального запуску зберегти старий абсолютний шлях до БД та доступ до .vst-env. Перевірити VST3 на Windows, запуск Docker, автентифікацію і повторне відкриття тестового проєкту після перезапуску. Випускати лише з чистого робочого каталогу CI, оскільки tsc не прибирає застарілі файли.
