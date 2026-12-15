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

Billing uses `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and the price IDs in the active tier rows or `STRIPE_PRICE_MONTHLY` and `STRIPE_PRICE_ANNUAL`. One Stripe destination at the Worker's `/api/webhooks/stripe` subscribes to `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid` and `invoice.payment_failed`. Each handled webhook re-reads its customer's subscriptions from Stripe under a per-customer database lock, so duplicate and out-of-order deliveries converge on Stripe's current state. Only `active` and `trialing` subscriptions carry paid standing. A member whose subscription is `past_due`, `unpaid`, `paused` or `canceled` becomes an observer and returns to member standing when Stripe reports the subscription active again. Plan changes and failed payments are handled in the Stripe billing portal; checkout refuses a second subscription. The Worker's daily cron (06:41 UTC) reconciles every customer with an open subscription or a paid tier. Uploads and private download links use `PINATA_JWT` and `PINATA_GATEWAY`. A protected gateway can also use `PINATA_GATEWAY_KEY`. Set `NEXT_PUBLIC_APP_URL` to the canonical web origin for Stripe return URLs. The existing wallet session signer and newsletter export support `SESSION_SIGNER_SECRET` and `MEMBER_EMAIL_EXPORT_TOKEN` respectively.

See [platform parity checks](../../docs/PLATFORM_PARITY.md) for the covered URL and action contracts.

## Member agents

Configure the same random `API_KEY_PEPPER` secret on the API and jobs Workers. Members can issue and revoke keys in `/settings/agents`. Each key belongs to one member. The issuance response displays the bearer token and webhook verification secret once. Removing the API binding disables the settings page and MCP endpoint. Rotating the pepper invalidates existing keys and changes notification signatures.

Connect a stateless Streamable HTTP MCP client to `https://dao.fwtx.city/mcp` with an `Authorization: Bearer <token>` header. The endpoint negotiates MCP versions 2025-11-25, 2025-06-18 and 2025-03-26 and returns JSON. List the tools after initialization to see the key's scopes and input schemas.

Each tool call needs a UUID `requestId`. Reuse it when retrying the same arguments. Each new authorized call costs one unit, including an attempt rejected by a work rule. Retries of the same request have no additional charge. A repeated read whose data changed requires a fresh request ID. The daily budget resets at 00:00 UTC and the rate limit uses a moving one-minute window.

Agents can read agent-eligible tasks their member owns and open Ready tasks their member can claim. Event replay uses the same visibility check. Claiming checks board access and course requirements and starts a lease for that key, valid for two hours or until key expiry. The agent can renew its lease using `heartbeat`, release work, add comments, manage subtasks and submit evidence according to its scopes. An independent human steward reviews submissions. Expired or revoked leases return to Ready during the five-minute recovery run.

To receive task updates, configure a public HTTPS endpoint when creating the key. Verify `X-DAO-Signature` against `v1=` followed by the hex HMAC-SHA256 of `<timestamp>.<event ID>.<raw JSON body>`, using the displayed verification secret as UTF-8 text. Read the timestamp and event ID from `X-DAO-Timestamp` and `X-DAO-Event-ID`. Reject stale timestamps, compare signatures in constant time and deduplicate the event ID. A delivery attempt rechecks key validity, membership, ownership, task eligibility and board access.
