# DAO application improvements

December 14, 2026. Start with reliable bounty submissions, consistent membership controls and the duplicate font downloads. Use signed-in measurements to choose the dashboard and directory optimizations. The final capability milestone is a member completing a course, doing eligible work and seeing the correct awards in their Passport.

## Starting point

The implementation review used local `main` at `31f99d5`. GitHub `main` was `7f9add5` when checked. The public measurements below came from the earlier audit of dao.fwtx.city. Its deployed commit and signed-in performance were unverified.

| Already present in the reviewed source | Remaining work |
|---|---|
| The Worker resolves member access, the platform layout passes capability flags to the shell, and server actions guard member operations. Observers land on Learn. | The client entitlement hook still infers access from tier and role names. Prove that forms, deep links, actions and Worker responses agree for each role. |
| The landing page verifies the session before redirecting to `/home`. Middleware no longer redirects from the landing page solely because a cookie exists. | Test expiry and recovery. Distinguish invalid credentials from temporary verifier or database failures across SSR and the Worker. |
| Bounty submission and review actions, mutation hooks, and the points ledger exist. | Preserve rejected drafts, make related writes atomic, and give authorized reviewers working controls. |
| Dashboard and member reads now go through Worker account procedures. The dashboard already prefetches and hydrates two queries. | Measure the browser → web → Worker → database path. Fix duplicate project rows and unblock independently useful content. |
| Local history contains the course, learning UI, board/list/detail views, work transitions and course-gated awards. | Exercise one integrated journey on the same preview build. Record any missing integration against its existing roadmap owner. |

Use the [Kanban and LMS roadmap](./IMPLEMENT_LMS_KANBAND.md) for platform migration and production cutover. This plan supplies the improvements and acceptance cases for M1–M3 and R2. At pickup, follow each named function through its active web adapter to the implementation in core or the Worker. Where an owner has already migrated or fixed it, run the acceptance case and close the task with that evidence.

## Dispatch

The owners below are proposed roles. Each row can be assigned as one work item. A dependency means the named behavior or evidence is available. Independent rows can proceed in separate worktrees.

| ID | Priority | Owner | Deliverable | Depends on |
|---|---|---|---|---|
| T01 | First | Performance / QA | Reproducible public and signed-in baseline | Ready |
| T02 | First | Membership | One capability decision in the UI and server | Ready |
| T03 | High | Identity | Predictable session recovery | Ready |
| T04 | First | Bounties UI | Preserve rejected drafts and show the cause | Ready |
| T05 | First | Bounties data + migration owner | Atomic submission, count and award | Ready |
| T06 | High | Bounties workflow | Authorized review and persisted decisions | T04, T05 |
| T07 | Quick win | Public web | Remove duplicate font transfers and reveal hero content immediately | T01 public sample |
| T08 | Experiment | Public web | Measure on-demand login SDK loading | T03, T07 |
| T09 | High | Member directory | Bounded search, skills matching and detail on demand | T01 directory sample |
| T10 | High | Dashboard | Correct distinct projects and stream slow cards | T01 dashboard sample |
| T11 | Quick win | Dashboard / forums | Working creation and discussion links | Ready |
| T12 | Capability | Product QA + Work/Learn owners | Preview proof from course through reviewed task to awards | T02, preview with course, board, review UI and awards |

With three implementers and one QA lead, start the lead on **T01**, membership on **T02**, web on **T04**, and data on **T05**. Web can pick up **T07** as soon as the public sample exists. Schedule **T06** immediately after its two dependencies. T09 and T10 can proceed independently once their route samples exist. T12 can run as soon as its own prerequisites are available.

**Shared files.** T04 owns mutation hooks, draft state and the presentation of expected errors. T05 owns the submission implementation, integration tests and schema change. Agree on success, duplicate and closed outcomes before either branch changes their common action. The migration owner allocates the next available migration and edits the shared runner. T11 owns dashboard link changes. Land those small hunks before T10 splits the dashboard client. Coordinate Worker router and contract edits with the current M2/M3 owner so the same operation is implemented once.

**Handoff per task.** Return the task ID, candidate commit, files or procedures changed, tests run and their results, preview observations, and any remaining dependency. For performance work, include the baseline and candidate SHAs, raw samples, median and the tested device/network profile. For permission or write-path work, include the denied, failed or retried case alongside the happy path.

## Task details

### T01 · Establish the comparison

1. Record the build, browser version, preview region, fixture size and user role. The public reference was three cold Chromium visits, 390 × 844 viewport, 4× CPU slowdown, 10 Mbps downstream, 2 Mbps upstream and 80 ms configured latency. Median TTFB was 0.59 s and LCP was 1.38 s. First-party transfers were about 1.80 MB, including 0.98 MB across 43 JavaScript responses. Both WOFF fallbacks together cost about 180 KB.
2. Run at least five matched cold and warm visits per candidate on the routes being changed. Use separate signed-out, observer and active-member sessions. Capture landing-to-login-dialog, dashboard direct entry and client navigation, directory search-to-results, and bounty detail-to-usable-form. Distinguish an empty card or skeleton from useful content.
3. For signed-in requests, count browser calls, downstream Worker calls and SQL statements. Time identity resolution, database execution and pool wait where observable. Record response bytes and identify the slowest dependency. Use temporary preview instrumentation or existing traces, with route names and aggregate timings only.
4. Publish the comparison sheet with one row per route, state and device. Record gaps as unmeasured. Measure desktop and mobile field p75 separately when sufficient traffic exists. Proposed field targets are LCP ≤2.5 s, INP ≤200 ms and CLS ≤0.1. [Core Web Vitals guidance](https://web.dev/articles/vitals)

### T02 · Retire duplicate entitlement rules

1. Use the existing session access result in the web shell. Pass the necessary booleans to current consumers of `useEntitlements` and derive their button visibility from the same policy used by the relevant operation. Keep `paidTier` available for billing displays and `memberArea` for participation. The full profile can remain a separate query for views that show profile data.
2. Remove role-name and tier-name lists from the participation hook after checking every caller. Render the first authorized view directly from SSR where possible. If access is refreshing after login, upgrade or role change, show a pending state until the new decision arrives. Preserve server checks on each mutation and read.
3. Exercise the following matrix through direct entry, client navigation and a representative server operation. Verify that logout and switching accounts clear the previous member's cached data. [Shared access policy](../packages/core/src/access.ts) · [Existing client hook](../apps/web/src/shared/hooks/useEntitlements.ts)

| Fixture | Expected outcome |
|---|---|
| Signed out or onboarding incomplete | Sign-in or onboarding as appropriate. After completion, resume the intended supported destination. |
| Active observer | Home opens Learn. Free courses, Passport, Billing and Settings work. Member-only routes and writes enforce member access. |
| Active paid member or member with a qualifying role | Home opens Dashboard. Allowed creation forms render on first paint without an upgrade flash. |
| Screener or council member with a valid grant | Admin navigation and existing authorized review operations agree with the server. |
| Staff with only `learn:review` | Learning review follows the roadmap's scoped staff route. General administration and bounty decisions retain their own checks. |
| Expired grant or suspended membership | Recompute using remaining valid grants and paid tier. A suspended account reaches account status and cannot perform member writes. |

### T03 · Handle stale sessions and outages

1. Trace cookie → web session loader → Worker verifier → session resolution. Cover the no-cookie path first. At the reviewed commit, the Worker action adapter maps every verifier rejection to an absent session. Classify known invalid or expired credentials there and propagate transient provider, transport or database failures as retryable errors. Keep route redirects and logout cleanup intact. [Worker action adapter](../apps/api/src/platform/action.ts) · [Session resolution](../packages/core/src/platform/session.ts)
2. Exercise an expired fixture from the landing page and a protected deep link. Both must settle at a usable sign-in screen with a finite redirect chain. Restore a valid session and check `/home`, onboarding, and the roundtable check-in return path. Simulate a temporary dependency failure in preview. Retry must recover with the existing valid session.
3. Return browser redirect traces and Worker status assertions. The previous audit's cookie-only redirect has already been removed. A new recovery endpoint is justified only if these fixtures expose a remaining loop.

### T04 · Preserve a bounty proposal when submission fails

1. Follow `useSubmitProposal` to the proposal form. Adopt the profile mutation's existing pattern of unwrapping `ActionResult` at the hook. Expected errors must reach the form's failure handler. Preserve Next.js redirect propagation at the server action boundary. Return a safe, specific reason for closed and duplicate submissions.
2. Keep title, description, approach, timeline and budget in the open form on failure. Focus or announce the error, re-enable submission when retry is possible, and clear the draft only after confirmed success. Refresh the affected bounty detail and relevant list counts after commit.
3. Test success, a bounty closing while the form is open, a duplicate, and a lost response. All failed attempts preserve the text. A reload after confirmed success shows one proposal. Use the same result handling for the review controls in T06. [Bounty mutations](../apps/web/src/shared/hooks/useBounties.ts) · [Profile mutation precedent](../apps/web/src/shared/hooks/useProfile.ts)

### T05 · Keep proposal, count and points consistent

1. Against a disposable snapshot, report duplicate `(bounty_id, proposer_id)` groups, stored count mismatches and existing activity awards. Check the active migration journal and guarded runner with the migration owner. Prepare an additive composite uniqueness migration and a count-reconciliation plan. If duplicate historical proposals have distinct reviews or evidence, present the affected records for disposition before applying the constraint. Preserve their history.
2. Make submission one core operation using the request database. Lock or conditionally update the parent so closure and submission serialize. Insert the proposal, update its parent count, and record the activity/award in the same transaction. Reuse the existing ledger's source-key convention and proposal ID. Thread the transaction into the existing activity logic instead of opening a separate transaction.
3. Define replay behavior for T04. After an ambiguous network result, read back the member's existing proposal and identify its persisted state. A different payload for the same bounty/member must preserve the existing submission and explain the conflict. Product edits after a revision request update that proposal under T06.
4. Integration proof on disposable PostgreSQL: simultaneous submissions by one member yield one row, one count increment and one award. Two distinct members can both submit. Concurrent closure gives one consistent outcome. Inject a failure between writes and verify full rollback, then replay. Run points verification on that same disposable target. [Database schema](../packages/db/src/schema.ts) · [Activity award logic](../packages/core/src/services/activities/services/activities.service.ts) · [Guarded migration runner](../packages/db/src/referral-migration.ts) · [PostgreSQL uniqueness](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-UNIQUE-CONSTRAINTS)

### T06 · Finish the proposal review workflow

1. Wire the existing review mutation to the proposals tab. Show authorized reviewers Accept, Reject and Request changes. Show the proposer the persisted decision and feedback intended for them. Define the audience for review notes in the response projection before displaying them. Keep internal notes within the approved reviewer audience.
2. Support one coherent revision cycle. Proposed default: the author can amend the same proposal after requested changes and send it back for review. Preserve its ID, count, award and decision history. For acceptance, the proposed rule is one assigned proposal per bounty, matching the existing transition to `assigned`. Have the bounty owner confirm that rule against existing multi-award use cases before encoding a winner constraint.
3. Commit the review, reviewer identity and parent transition atomically. Handle stale reviews explicitly. Verify authorized acceptance, rejection, requested changes and resubmission, stale or concurrent decisions, denied non-reviewer action, and reload from both reviewer and proposer accounts. An acceptance replay must leave the same assignment and count. [Bounty action entry point](../apps/web/src/app/_actions/bounties.ts) · [Proposal UI](<../apps/web/src/app/(platform)/(member)/bounties/[id]/page.tsx>)

### T07 · Remove measurable landing-page waste

1. Remove the two WOFF fallback preloads and keep the existing CSS fallback declarations. In a separate change, render the headline, introductory copy and primary entry control visible in the initial HTML. Keep decorative motion compatible with reduced-motion preferences.
2. Compare the T01 profile before and after. Modern Chromium should request zero fallback WOFF files, retain both required WOFF2 faces and save approximately 180 KB under that profile. Check font appearance, initial HTML with delayed JavaScript, keyboard entry and both login buttons after hydration. Record LCP and CLS alongside actual byte savings. [Root layout](../apps/web/src/app/layout.tsx) · [Font declarations](../apps/web/src/app/globals.css) · [Hero](<../apps/web/src/app/(public)/_components/hero-section.tsx>)

### T08 · Decide whether deferring the login SDK pays off

1. Attribute initial chunks to the auth SDK, wallet connectors and other dependencies. Prototype a landing-only login entry that warms the required code on intent and supports an immediate first tap. Keep the existing authenticated provider, logout cache clearing, verified-session redirect, embedded wallet configuration and check-in flow working.
2. Compare transferred and executed JS, slow first tap, repeat tap, and time to a usable modal on the same mobile profile. Test keyboard, touch, email login, Ethereum and Solana paths. Report each result and the run-to-run spread. Adopt the split if the load improvement is repeatable and first-tap login stays within the baseline's observed variation. Otherwise retain T07 and close the experiment with the traces. [Provider](../apps/web/src/app/_providers/privy-provider.tsx)

### T09 · Make directory search bounded and complete

1. Extend the existing filtered repository operation and typed account procedure. Apply case-insensitive matching to the current name, username, job title, employer, city and industry fields. Include skills and the roles advertised by the UI. Preserve active-member visibility and standing filters. Define displayed standing using the existing directory rules and test it separately from a viewer's access permissions.
2. Return card fields, visible skill previews and role badges in one bounded page. Use a proposed default of 25 and server cap of 50, with an explicit next-page signal and a stable sort by points and member ID. Load extra approved fields only when the detail sheet opens. Preserve the total member count separately if the UI displays it. Scope role lookups to rows on the page.
3. Wire search and filters into the query key, reset pagination on change, and preserve keyboard focus and the previous page while the next loads. Preserve existing callers of `listMembers` until migrated. With at least three pages of fixtures, test a skill-only match, a role-only match, mixed case, employer, ties, empty and final pages, a rapid filter change, and opening the correct member after sorting. Compare first-page response size and number of rows with T01. [Current directory page](<../apps/web/src/app/(platform)/(member)/members/page.tsx>) · [Repository](../packages/core/src/services/members/services/members.repository.ts) · [Account procedures](../apps/api/src/platform/account.ts)

### T10 · Deliver useful dashboard content sooner

1. Use T01 to separate authentication, Worker round trips, SQL time and browser rendering. The starting implementation issues eight dashboard statements and five member-summary statements before ancillary lookups. Match each selected field to what the card renders. Inspect representative query plans before proposing an index.
2. Select distinct eligible projects before ordering and limiting. A creator with several collaborators should occupy one result slot per project. Use deterministic ordering for equal update times, preserve the member's role, and check the displayed collaborator count against the stored creator membership. Include both legacy and current project fixtures.
3. Move the roundtable and independently useful content outside the page-wide wait. Keep SSR hydration, scoped cache keys and per-section loading, retry and error UI. If measurements show repeated Worker session resolution dominates, group only the reads needed together under one authenticated request. Check the browser for an immediate duplicate fetch after hydration.
4. Delay one secondary query in preview. Record first usable card, full data readiness, statements, Worker requests and transferred bytes against T01. Verify two member accounts see their respective project lists and a failing secondary card leaves the rest usable. [Dashboard page](<../apps/web/src/app/(platform)/(member)/dashboard/page.tsx>) · [Dashboard reads](../packages/core/src/platform/actions/dashboard.ts) · [Member reads](../packages/core/src/platform/actions/members.ts) · [Next.js streaming](https://nextjs.org/docs/app/getting-started/fetching-data)

### T11 · Make dashboard links deliver their promised destination

Point **New Project** at the existing creation route. Make **Start Discussion** open the composer. Resolve the discussion ID in `/forums?post=…` on direct entry and expand that thread even when it falls outside the first page. Reuse the forum read and its member guard. Show a useful missing-thread state for deleted posts. Check keyboard activation, browser Back, refresh, and an older thread with replies. [Dashboard links](<../apps/web/src/app/(platform)/(member)/dashboard/_components/dashboard-client.tsx>) · [Forum entry](<../apps/web/src/app/(platform)/(member)/forums/page.tsx>)

### T12 · Prove Learn → Work → Passport in one preview

1. Prepare an active observer, an independent authorized reviewer, a published first course with its reviewed lab, and an open task gated by that course. Record fixture IDs and initial award balances. Use the existing learning and work suites for setup and invariants.
2. As the observer, resume after refresh, pass the quiz and submit lab evidence. Have the reviewer approve it. Verify the course completion, one stamp, skills and one course award in the transcript and Passport. Check that another learner sees only their records.
3. Upgrade the same fixture through the preview's supported entitlement path. Create/edit a task from Board and List and confirm both views show the same ID. Claim the course-gated task, submit evidence, and complete an independent review. Verify the final owner, status, history and exactly one owner and reviewer award. Retry completion and approval, repeat on mobile, and verify a revoked course credential prevents a fresh gated start.
4. Return the preview URL, web and Worker SHAs, desktop/mobile evidence, persisted award deltas, and any failed step with its roadmap owner. Exercise the existing R2 acceptance path as soon as its routes work together. [Learning integration suite](../__tests__/learning.integration.test.ts) · [Work integration suite](../__tests__/work.integration.test.ts) · [Release roadmap](./IMPLEMENT_LMS_KANBAND.md)

## Verification and rollout

- **Each candidate.** Use Bun 1.4.4. Run the targeted suite, then workspace lint, tests and build for the integrated candidate. Give database suites their supported disposable `DAO_TEST_DATABASE_URL` and record whether integration tests actually executed. For Worker changes run `bun run --cwd apps/api dry-run`. The dry-run and a hosted preview provide different evidence. [Test database helper](../__tests__/helpers/platform-db.ts) · [Worker instructions](../apps/api/README.md)
- **Release units.** The font change, link repairs, and draft preservation can be verified independently. For bounty integrity, rehearse the additive schema, existing-row checks and old/new writer compatibility before switching the writer. Introduce reviewer controls after the transaction and authorization paths pass. Align deployment timing with the existing release owner's cutover.
- **Rollback.** The prior frontend can be restored independently for presentation changes. For a write-path regression, pause affected submissions or decisions, compare persisted proposals, counts and ledger entries, and use the last compatible writer. Retain additive schema and genuine member records. Resolve discrepancies through an identified reconciliation operation with a dry-run. Check the same failed path again after recovery.
- **Closeout.** Report local verification, CI, preview acceptance, deployment and production readback separately. Use normal read-only production observations for route availability and transfer sizes. Use preview fixtures for deliberate rejection, replay and failure cases. Return T08's measurements even if the simpler provider wins.
