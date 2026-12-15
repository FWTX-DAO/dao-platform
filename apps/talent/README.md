# FWTX Talent Network

A public talent questionnaire for Fort Worth builders, creatives, and civic innovators. The production site is [talent.fwtx.city](https://talent.fwtx.city).

Built with Next.js, vinext, Cloudflare Workers, Turnstile, and PostgreSQL through Cloudflare Hyperdrive.

## Local setup

Requirements: Bun 1.4.4, Node.js 24.22.1, and a PostgreSQL database.

```bash
bun install --frozen-lockfile
cp .env.example .env.local
bun run dev
```

Fill in `.env.local`, using the same local PostgreSQL connection string for `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` and `DATABASE_URL`. Apply [`db/migrations/001_create_talent_profiles.sql`](db/migrations/001_create_talent_profiles.sql) and the platform's guarded 0005 migration before testing intake. Configure Hyperdrive with a dedicated login granted only the dao_talent_intake runtime role. Each new profile queues one follow-up in the same transaction. Duplicate and archived emails receive the same response.

Create a [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) widget and add its site key, secret, and allowed local hostnames to `.env.local`. The site key is public; keep `TURNSTILE_SECRET` private.

## Commands

```bash
bun run dev       # Start the local development server
bun run check     # Run lint, type checking, build, and tests
bun run deploy    # Build and deploy with Wrangler
```

## Cloudflare deployment

Update the account, route, hostname, and Hyperdrive values in `wrangler.jsonc` for your Cloudflare account. Store the Turnstile secret with Wrangler, then deploy from this directory:

```bash
bun --bun wrangler secret put TURNSTILE_SECRET
bun run deploy
```

Submissions are validated on the server, protected by Turnstile, and stored in the private `talent.profiles` table. The Worker exposes no public read endpoint.
