# Fort Worth DAO platform

Fort Worth Civic Innovation DAO members coordinate projects, forums and bounties, earn skills through courses and track work on shared boards. The member site runs on Netlify. Cloudflare hosts the Hono API, live board rooms, scheduled jobs and the public Talent intake. PostgreSQL stores the authoritative member, learning, task and points records.

## Local development

Use Bun 1.4.4. The supported Netlify build toolchain uses Node.js 24.22.1. Run these commands from the repository root.

```sh
bun install --frozen-lockfile
cp .env.example apps/web/.env.local
cp apps/api/.dev.vars.example apps/api/.dev.vars
```

Configure the same development Privy app ID on the web and API. Fill the Worker bindings for the features you are testing. Point the local Hyperdrive simulator at your disposable database using `DAO_TEST_DATABASE_URL`. Run the Worker in one terminal and Next.js in another.

```sh
bun run --cwd apps/api dev
bun dev
```

The local Worker serves port 8787 and the web serves port 3000. One repository lockfile covers all Bun workspaces. The x402 and Coinbase CDP patches under `patches/` preserve compatibility with Zod 4. The TypeScript compiler and ESLint use the pinned TypeScript 7 and TypeScript 6 API packages.

## Workspace

| Location | Responsibility |
| --- | --- |
| `apps/web` | App Router pages, forms, React Query hooks and typed browser/SSR clients |
| `apps/api` | oRPC + Zod contracts over Hono, REST/OpenAPI, provider integrations and Durable Object board rooms |
| `apps/jobs` | Scheduled PostgreSQL outbox processing, recovery, ledger checks and retention |
| `apps/talent` | Public Talent questionnaire with Turnstile and insert-only intake |
| `packages/contract`, `packages/shared` | Typed API schemas, fixtures, shared DTOs and utilities |
| `packages/core`, `packages/db` | Domain services, Drizzle schemas, transactions, migrations and PostgreSQL role grants |
| `packages/content`, `learn` | Course manifests, source verification and course sync |

Privy verifies the member's DID. The Worker resolves the platform user ID, member ID, active status and permissions before authorizing a request. A web action calls the same typed API used by the browser. Streaming uploads, signed Stripe bodies, wallet routes and CSV exports retain their original URLs. [Platform parity inventory](docs/PLATFORM_PARITY.md)

## Verification and operations

```sh
bun run lint
bun test
bun run build
bun run --cwd apps/api dry-run
bun run --cwd apps/jobs dry-run
bun run --cwd apps/talent check
bun audit
```

Run the database integration suite with `DAO_TEST_DATABASE_URL` pointing to the dedicated local `dao_referral_test` database on port 55433. It truncates fixture tables and the migration tests create temporary databases. Without the variable, Bun skips the database suites.

Content sync previews changes by default. Use `bun run learn:sync --only ai-agents-terminal` to preview C1. `bun run seed:work` creates the initial boards and curriculum tasks for the active member identified by `BOARD_STEWARD_EMAIL`. [Course authoring and sync](packages/content/README.md)

Production uses a reviewed target-bound feature migration, dedicated Hyperdrive roles, an outbox Worker and a pinned Netlify deploy. Follow the release playbook for preview, migration, Stripe overlap, publish and rollback. [Production release playbook](docs/PLATFORM_RELEASE.md)
