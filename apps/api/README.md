# DAO platform API

The Hono Worker serves the same typed procedures at `/rpc` and `/v1`. Get the OpenAPI document at `/v1/openapi.json`. The Netlify web app proxies both transports under `/api` using its server-side `API_ORIGIN`. Procedure handlers receive a request-scoped Drizzle database and an actor resolved from a verified Privy access token.

Run commands from the workspace root with Bun 1.4.4.

```sh
bun install --frozen-lockfile
bun run --cwd apps/api types
bun run --cwd apps/api dry-run
bun run --cwd apps/api dev
```

Local development reads `NEXT_PUBLIC_PRIVY_APP_ID` and `PRIVY_APP_SECRET` from `apps/api/.dev.vars`. Set `DAO_TEST_DATABASE_URL` for Miniflare. Its default targets the disposable PostgreSQL instance on loopback port 55433. Set `API_ORIGIN=http://127.0.0.1:8787` for the local web app.

For deployment, set `DAO_HYPERDRIVE_ID` to the provisioned binding for the API database role. Configure the two Privy values through Wrangler secrets and set Netlify's `API_ORIGIN` to the deployed Worker's HTTPS origin. The release command is `bun run --cwd apps/api deploy`. The wrapper generates the Wrangler configuration for the selected target and removes it when the command exits.

Browser code obtains a typed client from `usePlatformClient()`. Server components and actions use `await getPlatformClient()` to send the Privy cookie as a bearer token. Register new procedure groups in `src/router.ts` so both transports and the OpenAPI document stay in sync.
