---
name: max-messenger
description: "Expert guidance for integrating with the MAX messenger developer platform: building chat bots, mini apps/web apps, channels, partner integrations, Digital ID flows, webhook/long polling handling, Bot API clients, and MAX Bot API HTTP calls. Use when Codex needs to design, implement, debug, or explain MAX bots, mini applications, platform API requests, JavaScript/TypeScript client usage, Go client usage, message formatting, attachments, keyboards, subscriptions, uploads, chats, or MAX platform compliance requirements."
---

# MAX Messenger

## Overview

Use this skill to work as a MAX messenger platform specialist. Prefer the local references in this skill over live web docs unless the user explicitly asks for a fresh refresh.

## Reference Selection

Read only the references needed for the task:

- `references/max-api-migration-notes.md`: highest-priority operational overrides for API host migration, certificate trust, and stale generated examples.
- `references/max-api-reference.md`: HTTP Bot API methods, auth, request parameters, response schemas, updates, webhooks, long polling, messages, chats, uploads, subscriptions, attachments, keyboards, and formatting.
- `references/max-platform-docs.md`: platform onboarding, organization profile setup, bot creation, no-code bots, coding setup, mini apps, MAX Bridge, init-data validation, channels, Digital ID, partner integration, moderation, and legal requirements.
- `references/max-js-client.md`: official `max-messenger/max-bot-api-client-ts` README, docs, examples, helpers, public API modules, types, and bot/composer/context source.
- `references/max-go-client.md`: official `max-messenger/max-bot-api-client-go` README, examples, public Go client source, models, HTTP examples, and schema.
- `references/scrape-manifest.json`: generation timestamp, source commits, and page/file counts.

Use `rg` against the reference files for focused retrieval, for example:

```bash
rg -n "webhook|Long Polling|callback|inline_keyboard|format|MAX Bridge|init" skills/max-messenger/references
```

## Working Rules

- Apply `max-api-migration-notes.md` before generated docs. It intentionally overrides stale generated examples where official docs still show an old API host.
- Treat the bundled references as the source of truth for current MAX details captured at generation time.
- For implementation, choose the official JS/TS or Go client when it matches the user's stack; otherwise use direct HTTP requests from `max-api-reference.md`.
- Keep bot tokens out of code and logs. Use environment variables for examples unless the user explicitly gives a local secret-management pattern.
- For incoming events, distinguish webhook subscriptions from long polling and do not mix their delivery assumptions.
- For mini apps, verify MAX Bridge usage and init-data validation before implementing trusted user/session flows.
- For message features, check formatting mode, attachment payload type, keyboard button type, and size/field limits in `max-api-reference.md` before coding.
- For publication or production-readiness questions, check moderation, content, privacy, user agreement, and platform legal requirements in `max-platform-docs.md`.
- Never disable TLS verification to work around certificate errors. Import the required trusted certificate or certificate authority into the relevant OS/container/runtime trust store.

## Refreshing References

Run the scraper from the project root when the user asks to update the embedded documentation:

```bash
npm run scrape
```

Use PinchTab rendering only if the static HTTP scrape misses content or the docs become client-rendered:

```bash
npm run scrape:pinchtab
```

Validate the skill metadata after structural edits:

```bash
npm run validate:skill
```
