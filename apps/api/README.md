# DAO platform API

The Hono Worker serves the same typed procedures at `/rpc` and `/v1`. Get the OpenAPI document at `/v1/openapi.json`. The Netlify web app proxies both transports under `/api` using its server-side `API_ORIGIN`. Procedure handlers receive a request-scoped Drizzle database and an actor resolved from a verified Privy access token.

Run commands from the workspace root with Bun 1.4.4.

```sh
bun install --frozen-lockfile
bun run --cwd apps/api types
bun run --cwd apps/api dry-run
bun run --cwd apps/api dev
```

Local development reads Privy, board-ticket and provider settings from `apps/api/.dev.vars`. Set `DAO_TEST_DATABASE_URL` for Miniflare. Its default targets the disposable PostgreSQL instance on loopback port 55433. Set `API_ORIGIN=http://127.0.0.1:8787` for the local web app.

For deployment, set `DAO_HYPERDRIVE_ID` to the provisioned binding for the API database role. Configure the Worker secrets listed in [.dev.vars.example](.dev.vars.example) and set Netlify's `API_ORIGIN` to the deployed Worker's HTTPS origin. The release command is `bun run --cwd apps/api deploy`. The wrapper generates the Wrangler configuration for the selected target and removes it when the command exits.

Browser code obtains a typed client from `usePlatformClient()`. Server components and actions use `await getPlatformClient()` to send the Privy cookie as a bearer token. Register new procedure groups in `src/router.ts` so both transports and the OpenAPI document stay in sync.

## Existing web routes

The `account` and `content` procedure groups implement the 82 web actions. The ten original HTTP routes use the same Hono Worker. The web app forwards their request bodies as streams and preserves Stripe signatures, multipart boundaries, response status and CSV attachment headers.

Billing uses `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and the price IDs in the active tier rows or `STRIPE_PRICE_MONTHLY` and `STRIPE_PRICE_ANNUAL`. Keep the existing endpoint signing secret in `STRIPE_LEGACY_WEBHOOK_SECRET` while both Stripe registrations deliver. Uploads and private download links use `PINATA_JWT` and `PINATA_GATEWAY`. A protected gateway can also use `PINATA_GATEWAY_KEY`. Set `NEXT_PUBLIC_APP_URL` to the canonical web origin for Stripe return URLs. The existing wallet session signer and newsletter export support `SESSION_SIGNER_SECRET` and `MEMBER_EMAIL_EXPORT_TOKEN` respectively.

See [platform parity checks](../../docs/PLATFORM_PARITY.md) for the covered URL and action contracts.
