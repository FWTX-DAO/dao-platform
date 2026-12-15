# DAO scheduled jobs

Cloudflare invokes the jobs Worker every minute. Its cache-disabled Hyperdrive binding connects with a login in the `dao_platform_jobs` group. The public `GET /health` verifies database access. Administration uses the authenticated API and `/admin/jobs`.

Run `bun run --cwd apps/jobs dry-run` to bundle the Worker. The build validates committed course sources and packages a private catalog with the original source revisions. Deploy from a clean course checkout with `DAO_JOBS_HYPERDRIVE_ID` set and `bun run --cwd apps/jobs deploy`. Set the Worker variable `LEARN_DAILY_SYNC=true` to enable nightly course sync. Agent notifications use the same `API_KEY_PEPPER` secret as the API.

The outbox and originating change commit together. The scheduler runs the latest due nightly cycle at 03:00 UTC, deduplicates source keys and checks expired leases in five-minute intervals. Each job claim carries a time-limited token. A restarted worker can reclaim an expired job. Domain writes and completion commit in the same fenced transaction. Six unsuccessful attempts leave a failed job for staff to retry. Talent intake creates a pending staff follow-up.

Operational events, usage, finished leases, deliveries and terminal jobs are retained for 90 days. Member erasure removes operational records associated with the member. Course completions, awards, assignments and reviews remain available for transcripts and audits. Signed notification recipients should validate the HMAC and timestamp and deduplicate the event ID across delivery retries.
