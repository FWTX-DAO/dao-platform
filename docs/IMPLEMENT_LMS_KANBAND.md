# DAO Kanban and LMS

On **dao.fwtx.city**, members create and edit the same tasks in **Board** and **List**, track ownership in **My tasks** and submit work for review. Courses on that DAO account unlock tasks and earn passport stamps.

## Dispatch

Start **F1** and **C1** together. Assign one subagent per ready checkbox in separate worktrees. Parentheses list dependencies that must merge first. Return a commit, test results and blockers per task. The lead owns shared registries, config, `bun.lock` and this checklist. F3 owns migrations. Integrate verified commits directly on `origin/main` as requested by the release owner. Keep the previous production deploy pinned through cutover.

Baseline `180583e` · Bun **1.4.4** · Follow `AGENTS.md` during the move from actions to typed procedures. Keep services and repositories separate. Use `generateId()`, `useAuthReady()` and optimistic rollback.

## Shared foundation

- [x] **F1 · Workspace** (start) Move Next to `apps/web`, database, services and utilities to `packages/{db,core,shared}`. Scaffold `apps/{api,jobs,talent}` and `packages/{contract,content}`. Preserve patches and tests. Verify Netlify preview, Cloudflare bindings and PlanetScale capabilities.
- [x] **F2 · Contracts** (F1) Define oRPC/Zod permissions, types and UI fixtures. Serve `/rpc` and `/v1` with OpenAPI on a Hono Worker via Hyperdrive. Proxy `/api/*` from Netlify. Verify Privy bearer tokens including SSR. Resolve DID → `users.id` → `public.members.id` server-side for ownership, learning and points. Reject spoofed identities.
- [x] **F3 · Database** (F2) Add Drizzle schemas `work`, `learn`, `agents`, `analytics`, plus public identities, skills, awards, unique `passport_stamps.source_key`, RBAC and per-runtime grants. Verify `talent.profiles`. Extend `referral-migration.ts` for additive `0005_platform.sql` against snapshot 0004. Test read-only planning and rejection of wrong target/hash, partial state and reapplication.
- [x] **F4 · Points** (F3) Backfill nonzero balances once. Move all writers including referrals, invoices, check-ins, projects, activities and stamps to `awardPoints(tx)`. Insert by unique source key, increment balance and log activity atomically. Test retries, reversals and `points:verify`. Preserve voting power.

## Work

- [x] **W1 · Board API** (F3) Implement `packages/core/src/work` and `work.*`. Seed DAO Ops, Platform, Curriculum and Research. Default DAO members to contributors on DAO Ops. Stewards manage boards, assignments and rewards. Contributors create and edit. Viewers read only. Store creator and exactly one active member owner, defaulting to creator. Enforce with transactions and a unique active-owner index. Record assignment history and ordered board events. Reject cross-board access.
- [x] **W2 · Board and List** (F2) Build `/work` with boards and My tasks. On `/work/[board]`, toggle between Kanban columns (`?view=board`) and sortable rows (`?view=list`). Share one query, owner/status/label filters and **New task** form. Require board and title. Default to Backlog. Include eligible member picker, description, acceptance criteria, priority, labels, due date, required course and agent eligibility. Prevent duplicate saves. Create from either view, switch, edit and reload with identical ID, owner and filters.
- [x] **W3 · Workflow** (W1, L2) Enforce `backlog ↔ ready → in_progress → review → done`. Check course completion on start or claim. Only open Ready tasks transfer ownership on claim. Support release to Ready, changes requested back to In progress and steward cancellation. Use versions and fractional ordering. Concurrent claims yield one winner. Block self-review. Independent human approval grants owner points, reviewer points and skills once.
- [x] **W4 · Task detail** (W2, W3) Build `/work/tasks/[id]` with assignment, claim, comments, mentions, links, subtasks, evidence, review and history. Apply identical rules to drag, keyboard and list controls. Stale moves return 409 and restore both views.
- [x] **W5 · Live updates** (W2, W3) Stream committed events and presence via one BoardRoom Durable Object per board. Sign 60-second tickets with `BOARD_TICKET_SECRET`. Replay gaps, refetch beyond 500 events and poll every 5s if sockets fail. Test two browsers across views after reconnect.

## Learn

- [x] **C1 · First course** (start) Write **AI Agents in the Terminal** (`ai-agents-terminal`, free) in `packages/content/learn` using `course.yaml` and Markdown. Cover the agent loop, safe setup, prompting, project instructions, a reviewed repo change, local SQL, MCP and a six-question quiz. Include lab evidence and an 80% pass threshold.
- [x] **L1 · Sync** (F3, C1) Add `bun run learn:sync` with dry-run default, `--only` and `--apply`. Validate `sources.yaml`, quizzes, commit SHAs and licenses. Mirror permitted content with attribution, link the rest. Upsert stable slugs and retire missing lessons. Publish C1, default imports to draft. Test repeat sync, progress preservation and license mismatch.
- [x] **L2 · Learning API** (F4) Implement `learn.*` for catalog, enrollment, resume, progress, quiz attempts and labs. Enforce publication and tier on reads and writes. Grade server-side, retain best scores, hide answer keys and require approval for reviewed labs. Completing all active lessons atomically grants skills, `course:{courseId}:{memberId}:done` points and one zero-point stamp. Test concurrent retries and two learners completing the same course.
- [x] **L3 · Learner UI** (F2) Build `/learn`, `/learn/[course]`, `/learn/[course]/[lesson]` and `/learn/transcript`. Include locked cards, safe Markdown, external links, quizzes, feedback and progress. Add credentials and skills to `/passport`. Test resume after refresh and transcript privacy.
- [x] **L4 · Staff reporting** (W3, M1) Allow `learn:review` staff into `/admin/learn` without opening other admin areas. Add lab decisions, printable report cards, scores, work history, notes and course analytics. Reserve publishing, retirement, audited stamp reversal and CSV/JSON exports for admins. Test concurrent approval and staff-note privacy.
- [x] **C2 · Curriculum backlog** (W1) Seed one task per topic on Curriculum under a designated steward. Cover networking, Linux, ports and protocols, manufacturing, construction, defense, aerospace, expository writing, analogical reasoning, operational SOPs, skill obsolescence, workforce strategy, AI displacement and labor markets, helping industry veterans turn institutional knowledge into agents, graduate placement readiness and AI governance including regulations and Claude Enterprise controls. Verify repeat runs create no duplicates.

## Platform integration

- [x] **M1 · Access** (F2) Route `/home` to Dashboard for active members with paid tier or highest valid role ≥10. Observers land on Learn and retain free courses, Passport, Billing and Settings. Gate Work, Forums and other member areas in layouts and API. Test direct URLs, client navigation, suspended members and expired roles.
- [x] **M2 · Account migration** (F4, M1) Port auth, onboarding, profiles, subscriptions, billing, referrals, activities, dashboard, stamps and wallet signing. Preserve Stripe signature, invoice replay and referral tests.
- [x] **M3 · Content migration** (F4, M1) Port forums, bounties, projects, documents, meetings, check-in, admin and exports. Verify public entry points, Pinata uploads, URLs and admin permissions.
- [x] **P1 · Jobs and analytics** (F3) Run a scheduled Cloudflare Worker in `apps/jobs` against a transactional PostgreSQL outbox. Add admin controls, reporting views, nightly ledger checks, optional daily sync, five-minute lease recovery, retention and erasure. Retain operational events and agent usage for 90 days. Preserve member transcripts, awards and review records. Test rollback and restart without duplicate effects.
- [x] **P2 · Identity and Talent** (P1) Import `FWTX-DAO/talent` with history. Use insert-only intake with uniform responses and queued follow-up. Never reopen archived profiles. In `/settings/connections`, confirm Talent by verified email and GitHub via Privy. Add admin badges and skill import. Reject spoofed or duplicate links.
- [x] **P3 · Member agents** (W4, W5, P1) Gate `/settings/agents` and `/mcp` on `API_KEY_PEPPER`. Show scoped expiring keys once. Limit tools and replay to eligible tasks within owner permissions. Support claims, heartbeat, release, comments, subtasks, submission and signed notifications. Test revocation, budgets, rate limits, two-hour lease expiry, duplicate usage and denied approvals.

## Release

- [x] **R1 · Integrate** (C2, L1, L3, L4, M2, M3, P2, P3) Verify parity for 82 actions, 10 data routes and direct reads before removing web DB access. Wire sidebar, My tasks, Continue learning and monthly points. Update repo guidance and env examples. Run `bun run lint`, `bun test` with disposable `DAO_TEST_DATABASE_URL`, `bun run build`, Worker dry-run and Netlify preview.
- [x] **R2 · Acceptance** (R1) Test desktop and mobile. An observer finishes C1 and sees a stamp. After upgrade the same member creates from both views, claims gated work, submits and receives one award after independent review. Confirm the approved retention and rewards (course 25, task 0–500, independent review 3). Rehearse migration on production-equivalent Postgres.
- [ ] **R3 · Ship** (R2) Release owner pauses auto-publish. Review `bun run db:feature-migration --feature=platform`, apply with matching `--apply --sha256=… --target=…`. Verify the outbox grants and job schedule. Never use `db:push` or `db:migrate` while the journal is unreconciled. Deploy jobs → API → new Stripe webhook → Talent → web. Sync courses, seed boards and verify both views, LMS, Stripe, access and zero ledger drift. Retire the old webhook and Netlify DB secret after checks pass. Resume publishing. On failure restore prior builds, webhook and secrets, retain additive schema and reconcile points.

### Production handoff · December 14, 2026

The guarded migration `0005_platform.sql` was applied to PlanetScale `dao-prod/main` after restoring the pre-release backup to a temporary branch and rehearsing the same SQL there. Its SHA-256 is `ef1bcfc502e1bbbd831d398aa9b43f692e6fb1c3348c9d343bc6d85b413be7dd`. The recovery branch was removed after verification. The legacy points bridge is active. Resume with the Worker deployment steps in the [release playbook](PLATFORM_RELEASE.md).

Production readback found 62 reconciled member balances, four boards, 16 steward-owned Curriculum tasks and eight active lessons for **AI Agents in the Terminal**. The production web release is pinned pending authorization to the Cloudflare account that owns Talent. The live Privy app also requires GitHub OAuth activation for verified GitHub links. Worker deployment, the Stripe endpoint transition, public signed-in checks and Netlify cutover remain open.

Release acceptance passed 199 platform tests and 19 Talent tests. Desktop and mobile Chromium used signed fixture identities to exercise course completion, transcript privacy, gated work, a concurrent move returning 409, reconnect, independent approval, scoped agent keys and revocation. The member and reviewer each received their award once. The immutable Netlify candidate served the landing page and redirected unauthenticated Learn and Work requests.

**Later** — GitHub issue/PR sync, mentor pairing, placements with consent and Wallet passes. Exclude HackFW, hackathon apps and `dfw-build`.
