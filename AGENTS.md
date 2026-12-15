# Repository guidance

Use Bun 1.4.4 for installs, scripts and tests. Commit `bun.lock` with manifest and patch changes. Netlify builds with Node.js 24.22.1. See the [workspace setup](README.md) and [release playbook](docs/PLATFORM_RELEASE.md).

## Application boundaries

- Build the UI and typed clients in `apps/web`. Server components read `getAuthUser()` or `getPlatformClient()` from `apps/web/src/app/_lib`. Existing actions in `_actions` are compatibility adapters to the API.
- Put new domain procedures in `apps/api`, validate inputs with Zod and register them in the oRPC router. Provide domain and permission checks at the procedure or service. Add REST metadata for the OpenAPI contract when needed.
- Put business rules in `packages/core`, schema and transactions in `packages/db`, shared transport types in `packages/contract` or `packages/shared`. Use established aliases such as `@core/database`, `@services/forum` and `@utils/id-generator` inside the appropriate server packages. Keep DB connectors and provider secrets on their owning runtime.
- Process queued work using the scheduled Worker and PostgreSQL outbox. Insert a job in the originating transaction and use a stable source key. Acquire a lease before processing and fence completion by its token. See the [jobs implementation](apps/jobs/README.md).
- Talent owns its public intake form and profile schema. Its database role inserts accepted questionnaire and follow-up rows together. Member review and linking use the authenticated API.

## Identity and data

- Verify Privy tokens on the Worker. Treat the provider DID, database user ID and member ID as distinct. Derive ownership and effective access from the verified caller. Check suspension, tier and scope on protected operations.
- Use `getAuthUser()` and explicit redirects in web layouts. Existing adapters preserve auth redirects, cache revalidation and the `ActionResult<T>` mutation shape through `runPlatformAction` and `runPlatformMutation`. Keep Next.js calls at the web boundary.
- Require admin access for administrative operations. Learning review staff may access their assigned review scope. Keep published/retired course management, exports and audited credential reversal admin-only.
- Generate new record IDs with `generateId()`. Call services through the request-scoped database so concurrent requests release their own connections. Await all database effects before returning.
- Use the shared points writer with a durable source key in the transaction that commits the event. Independent retries must produce one award. Maintain ledger drift at zero.
- Preserve the named web action exports and original HTTP contracts when migrating existing behavior. Test SSR, valid/invalid authentication, binary, CSV and signature behavior as appropriate. [Parity checks](docs/PLATFORM_PARITY.md)

## React Query

Use `useAuthReady()` in authenticated `useQuery` hooks. Combine it with local readiness conditions such as `enabled: authReady && !!projectId`. Mutations triggered by a member can run after the initiating interaction. Invalidate the affected query keys on success and roll back optimistic updates on failure.

## Development and release checks

```sh
bun install --frozen-lockfile
bun run lint
bun test
bun run build
bun run --cwd apps/api dry-run
bun run --cwd apps/jobs dry-run
```

Use the dedicated disposable `DAO_TEST_DATABASE_URL` for the integration suites. Keep a private operator file for migration planning. The production plan checks the actual baseline and emits an artifact digest and target fingerprint. While the migration journal is unreconciled, production schema changes must use the feature runner and its reviewed values. Schema generation, Studio and local seeding are available through the root package scripts.

Run the integrated release from the requested `main` commit. Record the reviewed Git SHA, database target and deployed versions separately. The runbook covers locking the published Netlify deploy, staged provider changes and restoring the previous release. [Release playbook](docs/PLATFORM_RELEASE.md)
