# Platform release and rollback

One release SHA identifies the Netlify web application, Cloudflare API and board rooms, scheduled jobs Worker, Talent intake and course catalog. PostgreSQL holds the outbox and source records. A Cloudflare cron invokes the jobs Worker every minute.

## Pin the current release

1. Record the published Netlify deploy ID and SHA for `dao.fwtx.city`, active Worker version IDs and traffic percentages, current cron schedule, Talent custom domain, Hyperdrive bindings and Stripe endpoint IDs. Keep credentials in the provider secret stores or private operations vault. Check that the previous web environment and webhook signing secret can be restored.
2. Lock the currently published Netlify deploy using **Deploys → Lock to stop auto publishing**. Read back its published deploy ID and locked state. New builds can then finish at their own deploy permalinks while the current member site remains live. [Netlify deploy management](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/)
3. Record a successful provider backup or recovery point for the target database and verify recovery into a separate branch or disposable instance. Retain the backup ID, timestamp and recovery test result in the private release record.
4. Build and test the requested `main` commit, record its full SHA and verify that the remote ref resolves to it after pushing. Pin every subsequent checkout and Netlify candidate comparison to this SHA. A Git push by itself establishes source state.
5. Run the frozen install, lint, complete disposable-database suite, web build, API/jobs dry-runs and Talent checks. Exercise the candidate on desktop and mobile. Cover an Observer completing C1, their stamp and 25 points, a membership upgrade, Board and List editing the same task, gated claim, submission and an independent review awarding agreed task points and 3 reviewer points once. Record retry and reconnect results. [Original web compatibility checks](PLATFORM_PARITY.md)

## Review and apply the database change

Start with the deployed schema through `0004` and the Talent application's existing `talent.profiles` contract. Rehearse `0005_platform.sql` on a production-equivalent restored database. Exercise both old and new writers with the compatibility bridge present, role restrictions, outbox retries and zero ledger drift. Use the production operator login only for the actual production plan and apply.

Set `DAO_OPS_ENV` to the path of a private env file containing the intended operator `DATABASE_URL`. Set `DAO_RELEASE_DIR` to a private directory outside the repository. Each command uses the same exact release checkout.

```sh
umask 077
bun run db:feature-migration --feature=platform --env="$DAO_OPS_ENV" > "$DAO_RELEASE_DIR/platform-plan.json"
jq '{feature, target, sha256, artifact, baselineColumnsVerified, migrationJournalChanged}' "$DAO_RELEASE_DIR/platform-plan.json"
```

Review the generated SQL artifact, preflight results, target fingerprint and migration SHA-256. The target is derived from the database hostname, port, database and login. The digest covers the migration input SQL. Retain both values with the approval and backup reference. A staging plan has its own target fingerprint. Supply the reviewed *production* values during the apply.

```sh
bun run db:feature-migration --feature=platform --env="$DAO_OPS_ENV" --apply \
  --sha256="$DAO_REVIEWED_SQL_SHA256" --target="$DAO_REVIEWED_TARGET"
```

The runner applies the feature in a transaction under an advisory lock, verifies baseline and postconditions and leaves the Drizzle migration journal intact. Use the feature runner while the journal is unreconciled. On a timeout or lost response, inspect the committed schema, role grants and ledger drift before choosing the next operation.

## Configure each target

The three Workers belong to the Cloudflare account in `apps/talent/wrangler.jsonc`. Verify the active profile has access to that account before provisioning Hyperdrive. For verified GitHub connections, enable GitHub on the Privy app used by the public site and confirm a member can link an account. [Privy OAuth configuration](https://docs.privy.io/authentication/user-authentication/login-methods/oauth)

| Target | Runtime settings and access |
| --- | --- |
| Netlify web | Set `NEXT_PUBLIC_PRIVY_APP_ID`, `NEXT_PUBLIC_APP_URL` and `API_ORIGIN` in the production build/function environment. The web build uses the API origin to allow the board WebSocket connection. Retain the configured public session signer ID and CSP mode. Set `ROUNDTABLE_MEET_URL`, `ROUNDTABLE_PHONE`, `ROUNDTABLE_PIN` and `ROUNDTABLE_PHONES_URL` for the paid-member roundtable card; redeploy after changing them. |
| API and board rooms | Bind cache-disabled Hyperdrive to a login inheriting `dao_platform_api` and set its ID as `DAO_HYPERDRIVE_ID` for deployment. Configure Privy app ID and secret, `BOARD_TICKET_SECRET`, Stripe credentials and price mappings, Pinata credentials and the canonical web origin. Wallet signing and newsletter operations use their configured secrets. `BOARD_ROOM` and its Durable Object migration are declared in the checked-in Worker config. |
| Jobs | Bind a distinct cache-disabled Hyperdrive backed by `dao_platform_jobs`. Use `DAO_JOBS_HYPERDRIVE_ID` at deployment. Configure `LEARN_DAILY_SYNC` for the chosen schedule and the same `API_KEY_PEPPER` as the API when member-agent tools and signed notifications are enabled. |
| Talent | Bind the intake Worker to a login inheriting `dao_talent_intake`. Set its Turnstile site key, secret and allowed public hostnames. Preserve the existing `talent.fwtx.city` custom domain and binding. |
| Release operator | Use the operations environment for migration, content import and seeds. Set `BOARD_STEWARD_EMAIL` to one active, verified production member selected to steward the seeded boards. |

Verify each login through its deployed binding. The API may read Talent profiles and append point awards. The jobs login can claim and update the outbox. Talent may insert into `talent.profiles` and `analytics.job_outbox`, with profile update, delete and select denied. Inspect `current_user`, `pg_has_role` and `has_table_privilege` on the appropriate connection. The project SQL enumerates each grant. [Schema and grants](../packages/db/src/migrations/0005_platform.sql)

The existing DAO site can keep its Pinata and wallet credentials in Netlify. In this configuration set `PORTAL_PROVIDER_ORIGIN` on the API to the trusted HTTPS portal origin. Store a dedicated Ed25519 PKCS#8 PEM as `STORAGE_GRANT_PRIVATE_KEY` on the API and its SPKI PEM as `STORAGE_GRANT_PUBLIC_KEY` on Netlify functions. After checking the member's permissions, the API signs a one-minute grant for one document CID or one file digest. The portal performs that operation using its existing Pinata credential. Wallet requests use the original Privy verification and wallet ownership checks. The portal functions require no database login.

## Publish the components

1. Deploy jobs with `bun run --cwd apps/jobs deploy`. Read back the deployed version, 100% traffic target, minute cron and `GET /health` returning readiness. Check a scheduled run and its outbox processing. [Jobs operations](../apps/jobs/README.md)
2. Deploy the API with `bun run --cwd apps/api deploy`. Verify its Worker version, binding and `/health`. Exercise `/v1/openapi.json`, public tiers, an authenticated member read and an admin-only operation using the designated acceptance accounts. Use a real board ticket to check live updates and reconnect.
3. Register the replacement Stripe webhook at the direct Worker's `/api/webhooks/stripe`, initially disabled when provisioning permits. Match the existing endpoint API version and event selections. Configure `STRIPE_WEBHOOK_SECRET` for the new registration and `STRIPE_LEGACY_WEBHOOK_SECRET` for the old endpoint. Check that the expected signing secrets and live billing key belong to the same Stripe account/mode. Enable the new endpoint, verify a signed delivery and confirm the invoice, payment and awards exactly once after redelivery. An unsigned request must return 400. Keep the previous destination available through this transition. Event types handled by the Worker are listed in the [subscription service](../packages/core/src/services/subscriptions/services/subscriptions.service.ts).
4. Deploy the Talent Worker using `bun run --cwd apps/talent deploy`. Check the form, Turnstile validation, uniform response for repeated email, archival preservation and one queued staff follow-up using an authorized test identity. [Talent settings](../apps/talent/.env.example)
5. Preview the catalog with the operations database configured, then run `bun run learn:sync --apply`, `bun run seed:work` and `bun run points:verify`. Confirm the expected course revision, stable initial board and curriculum records, and `drift: 0`. Repeating a seed or a sync must preserve earned progress and awards.
6. Validate the successful Netlify build's immutable permalink and its exact `commit_ref`. Test web routes, learning, the two Work views, subscription and upload paths through the web origin. Use **Publish Deploy** on that exact build at the coordinated release point. If the project needs an unlock first, verify the latest eligible production deploy is that candidate before unlocking. Read back the public deploy ID and SHA and repeat the smoke checks at `dao.fwtx.city`.
7. After the old handler and database clients drain, verify both Stripe delivery histories, outbox status and zero ledger drift. Retire the previous webhook registration, remove its overlap secret and remove the obsolete Netlify database credential. Keep private rollback credentials available during the agreed recovery window. Restore auto-publishing after confirming the latest eligible release and the live deploy ID agree.
8. Retire the temporary legacy points bridge only after the last legacy writer and intended rollback window have ended. Use a new plan with `--feature=platform-points-cutover` and its own reviewed target and digest. Check drift again after applying it.

## Recovery

Keep Netlify pinned while diagnosing a failure. Publish the previous atomic deploy, restore its required runtime configuration, and verify the public deploy ID. Re-enable the previous Stripe registration and its matching signing secret before disabling the replacement. Preserve the valid retry history and reconcile invoice IDs, payment counts and ledger totals. Keep the old points bridge active for a restored legacy writer.

Restore the recorded jobs, API and Talent versions where compatible, or suspend the affected cron while work accumulates in the outbox. Inspect leases and retry through the supported job controls. Cloudflare may prevent a version rollback across a Durable Object lifecycle migration. In that case keep the namespace and migration and deploy a compatible forward fix. Verify each live version and route after the change. [Cloudflare Worker rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

Keep the additive schema and earned records. Reconcile drift, duplicated or missing effects and the authorized seed/acceptance records. If database recovery is required, restore the recorded backup into a separate database, verify its integrity and plan how to recover writes since its timestamp before changing the production binding.
