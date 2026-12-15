# Repository guide

## Project

This repository contains the public FWTX Talent Network questionnaire. The Next.js app is built with vinext and deployed as a Cloudflare Worker. Submissions are validated in `app/api/talent/route.ts` and stored in PostgreSQL through Hyperdrive.

## Setup

```bash
bun install --frozen-lockfile
cp .env.example .env.local
npm run dev
```

Set both PostgreSQL variables from `.env.example`; Cloudflare local development requires `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` to emulate the binding. Apply `db/migrations/001_create_talent_profiles.sql` before testing a real submission. Never commit `.env.local`, `.dev.vars`, database credentials, or Turnstile secrets.

## Validation

Run these before committing:

```bash
bun run check
bun --bun wrangler deploy --dry-run
```

## Guardrails

- Keep `HYPERDRIVE` and `ASSETS` bindings in `wrangler.jsonc`.
- Keep the Turnstile action identical in the client widget and server verifier.
- Use a least-privilege database role and do not add a public read endpoint for talent profiles.
- Do not run production migrations or deploy the Worker unless the user explicitly requests it.
- Preserve focused user changes and stage an explicit file list for commits.
