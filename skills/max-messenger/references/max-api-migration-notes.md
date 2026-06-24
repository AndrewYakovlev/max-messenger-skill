# MAX API Migration Notes

Added: 2026-06-24

Priority: read this file before generated API docs when implementing or reviewing production MAX bot or mini app integrations.

## API Host Migration

Use `https://platform-api2.max.ru` as the Bot API base URL for new code and examples.

The generated documentation files may still contain `https://platform-api.max.ru` in prose and curl examples because the public `dev.max.ru/docs-api` page still showed the old host when the references were generated on 2026-06-24. Treat those occurrences as stale unless the user is explicitly diagnosing a legacy integration.

When writing direct HTTP/curl examples, rewrite:

```text
https://platform-api.max.ru/<path>
```

to:

```text
https://platform-api2.max.ru/<path>
```

Keep the same endpoint paths, query parameters, request bodies, response handling, and `Authorization: <token>` header rules from `max-api-reference.md`.

## Migration Deadline

A user-provided MAX business notification screenshot says:

- For correct operation of chat bots and mini apps, migrate from `platform-api.max.ru` to `platform-api2.max.ru`.
- Complete the migration by July 19. In this project context the current date is 2026-06-24, so treat the deadline as 2026-07-19 unless the user provides a different year.
- Add the Ministry of Digital Development certificate ("сертификат Минцифры") as trusted.
- Additional questions should go to `https://max.ru/business_support_bot`.

Because this notice came from a screenshot rather than the generated public docs, mention the source when the exact deadline or certificate requirement matters in user-facing advice.

## Client Library Evidence

The official JavaScript/TypeScript client snapshot embedded in `max-js-client.md` sets:

```ts
baseUrl: 'https://platform-api2.max.ru'
```

and comments the old host as deprecated.

The official Go client snapshot embedded in `max-go-client.md` declares:

```go
// Deprecated: not allowed
DefaultHost = "platform-api.max.ru"

DefaultHostV2 = "platform-api2.max.ru"
```

Prefer the official clients' v2 defaults when using those libraries. If a user has pinned an older library version, explicitly check whether it still defaults to `platform-api.max.ru` and override its base URL or upgrade.

## Certificate Handling

Add the required Ministry of Digital Development certificate to the trusted certificate store used by the integration runtime:

- OS trust store for regular server processes.
- Container image trust store for Docker/Kubernetes workloads.
- Language/runtime trust store when the HTTP client uses its own CA bundle.
- CI/CD runner trust store for integration tests or deployment checks.

Do not bypass this by setting insecure TLS flags such as `rejectUnauthorized: false`, `InsecureSkipVerify: true`, `curl -k`, or equivalent production workarounds.

For webhook endpoints, still follow the public docs requirement that the webhook URL must use HTTPS with a trusted certificate chain and that self-signed certificates are not supported.
