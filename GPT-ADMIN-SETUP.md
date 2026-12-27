# Universal Studio 0.11: GPT for multiple accounts (administrator guide)

The installed app remains private/local. It uses the same DAW, Google sign-in and project isolation as 0.10. GPT is disabled unless the administrator intentionally provisions a dedicated OpenAI API integration. A ChatGPT Plus subscription, Dot conversation, or personal OpenCode session is not an API backend.

## Configuration (server environment)
- `STUDIO_AI_PROVIDER=openai` — dedicated API provider.
- `STUDIO_OPENAI_PAID=1` — explicit operator opt-in to paid API usage.
- `STUDIO_OPENAI_API_KEY` — a dedicated server-side key supplied by the administrator's secret store/environment, never in source, web UI, logs, project exports, chat or the ZIP.
- `STUDIO_OPENAI_MODELS` — comma-separated supported model IDs from the existing allowlist. Only enable models actually entitled for this API project.
- `STUDIO_OPENAI_ACCESS=owner` — default. Existing verified Google owner controlled by `STUDIO_AI_OWNER_EMAIL`.
- `STUDIO_OPENAI_ACCESS=allowlist` — pilot access for verified Google accounts matching the comma-separated `STUDIO_OPENAI_ALLOWED_EMAILS`. Do not distribute this list.
- `STUDIO_OPENAI_ACCESS=verified-google` — all verified Google sessions whose email matches their Studio account. Password-only accounts or Apple sessions do not qualify for paid GPT under this policy.
- `STUDIO_OPENAI_GLOBAL_DAILY_LIMIT` — REQUIRED in multi-user mode, integer 1–1000. Select a conservative limit; owner mode defaults to 16. This is a dispatch count, not a financial guarantee.
- `STUDIO_OPENAI_DISABLED=1` — shut off paid GPT; use this or `STUDIO_AI_PROVIDER=disabled` to stop new calls. Restart the backend for environment changes. Local tools remain available.

The personal daily credit ceiling remains at most 8, per account, UTC reset (displayed in users' local time). The shared daily cap is durable in SQLite and enforced atomically with per-user reservation. A failed/timed-out provider request can refund a person's Studio credit but is still counted against the shared dispatch cap because the provider may bill it. Actual OpenAI prices and charges depend on the enabled model, tokens, and API account. Configure an independent provider-side spend alert/limit where available. Do not equate any Studio credit to a fixed currency amount.

Every GPT request requires the user's explicit consent in the UI. Only prompt + numeric structural metadata are sent; no raw notes, audio, project titles, or track names. The model returns a validated plan; actual DAW changes happen locally only after a separate approval. This is not a blank permission for unrestricted or tool-enabled third-party API actions.

## Public rollout remains a separate task
Do not expose port 8767 or the local user database to the internet. Prefer a new production database, isolated server, dedicated HTTPS domain, TLS reverse proxy, real OAuth redirect and approved production Google consent configuration. Confirm chosen DNS, hosting cost, secret-storage/billing setup and authorization before enabling paid multi-user mode. For an initial beta choose allowlist, low daily cap, one application/database instance, and test two distinct invited Google accounts. Include storage/user/global disk quotas, request concurrency and per-IP rate limits, privacy notice and account deletion/export procedures, operational backups, and monitoring before public signup. Apple remains dependent on its own domain/credential configuration and not eligible for paid GPT under the current Google verification policy.

No real paid request, public deployment, new OAuth credentials, subscription or billing action was performed in this release.

## 0.11 verification and beta safeguards
The public HTTPS branch now disables unverified password signup and uses a host-only __Host-us05 secure session cookie with Path=/, HttpOnly, SameSite=Strict, rejecting duplicate cookie values. Loopback password registration remains unchanged. Existing account collision is not automatically merged. Public production still needs the rollout prerequisites described above.

All 12 final suites passed in isolated fixtures: multiuser-ai (actual HTTP, two SQLite connections, global race, UTC rollover, persistent restart, failed/timeouts count, owner/allowlist/all-Google/kill switch), oauth (local/public cookie and provider flow), local, openai, actions-api, ai, provider, ollama, producer-actions, wav-depth, online-library, browser (real headless Chrome with verified non-owner Google account, model selection, independent and shared quota UI, mocked GPT preview/approve/undo, all existing editor/audio tests). Node/Python build parity verified. No paid calls, no real music generated, no public deployment. No real data included in package.
