# Контекст для ШІ

Ця директорія призначена для окремого контексту ШІ: інструкцій, handoff-файлів, описів архітектури та інших матеріалів, які агентам та асистентам потрібно завантажувати в робочу сесію.

Зберігайте тут конкретні факти й робочі вказівки, а загальну документацію для читання людьми — у [`docs/`](../docs/).

## З чого почати агенту

Інструкції для агентів лежать у [`AGENTS.md`](../AGENTS.md) в корені. Покрокові скіли лежать у [`.agents/skills/`](../.agents/skills/). Скрипт перевірки: `node .agents/skills/verify/scripts/verify.mjs`.

## Основні контекстні файли

- [migration-plan.md](migration-plan.md) — рішення, порядок кроків міграції та умови готовності. Стан роботи відмічається тут.
- [architecture.md](architecture.md) — як влаштований поточний код: збірка, глобальний стан, формат проєкту, сховища.
- [technology-stack.md](technology-stack.md) — цільовий стек, міграція та врахування Docker для offline/server режимів.
- [AI-0.6.md](AI-0.6.md) — контекст CoProducer та налаштувань ШІ.
- [REPORT-0.16-HANDOFF.md](REPORT-0.16-HANDOFF.md) — handoff-звіт 0.16.
- [legacy-executables.md](legacy-executables.md) — інвентар legacy launch/config scripts.
