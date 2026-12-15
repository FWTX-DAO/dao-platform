# Platform migration parity

The original Next.js actions still expose the same named exports in `apps/web/src/app/_actions`. Each calls a typed Worker procedure. The web adapter translates the returned cache paths, referral-cookie changes and authentication redirects into Next.js effects.

| Worker group | Original actions |
| --- | ---: |
| account.activities | 3 |
| account.auth | 2 |
| account.members | 10 |
| account.users | 2 |
| account.referrals | 1 |
| account.stamps | 3 |
| account.subscriptions | 2 |
| account.dashboard | 1 |
| content.admin | 6 |
| content.bounties | 15 |
| content.checkIn | 2 |
| content.documents | 10 |
| content.forum | 8 |
| content.meetingNotes | 5 |
| content.projects | 11 |
| content.talent | 1 |

[The action and route inventory](../__tests__/platform-parity.test.ts) names all 82 actions, supplies valid legacy inputs and exercises each through the Hono RPC endpoint. It also checks the public behavior of all 10 original HTTP URLs.

| Raw HTTP contract | Preserved behavior |
| --- | --- |
| POST /api/verify | Cookie or bearer verification |
| POST /api/ethereum/personal-sign and /api/solana/sign-message | Provider wallet ownership, signature and encoding |
| POST /api/subscriptions/checkout and /api/subscriptions/portal | Bearer identity, Stripe session URL and billing return URL |
| POST /api/webhooks/stripe | Original bytes and signing header, non-success response on processing failure |
| POST /api/documents/server-upload | Private multipart upload, original file bytes, CID, size and MIME type |
| GET /api/admin/census and /api/admin/member-emails | Admin-gated JSON or CSV with dated attachment name. The newsletter export also accepts its configured operations token. |
| GET /api/admin/talent/export | Admin-gated, filtered CSV |

The auth layout, platform layout and onboarding page read the verified member and provider email from `account.session`. The public `/r/[code]` handler uses `account.referralExists` and sets the same HTTP-only referral cookie on the canonical redirect. The server passes the caller's Privy bearer and resolves user ID, member ID and effective access in the Worker.

[Authenticated integration tests](../__tests__/platform-api.test.ts) use an ES256-signed Privy fixture, the SDK's verification path and disposable PostgreSQL. They check member versus admin access, all three CSV exports, checkout and portal URLs with verified Stripe customer metadata, a byte-checked private Pinata upload and signed download, document edits and deletion, and audit persistence. [Payment integration tests](../__tests__/onboarding-referrals.integration.test.ts) send unsigned, invalid and valid Stripe deliveries to Hono and verify that a redelivered invoice persists one payment and one set of awards, and that a delivery signed with another secret is refused. The remote providers use fixture responses in these tests.

Run the tests from the workspace root with Bun 1.4.4 and the disposable `DAO_TEST_DATABASE_URL`. The repository's database suites truncate fixture data. To verify the transport locally, start Wrangler and the built Next.js server with its `API_ORIGIN` pointing to Wrangler. Check discovery at `/api/v1/openapi.json`, a public tier read at `/api/rpc/account/subscriptions/getSubscriptionTiers`, a valid and missing referral, and an unsigned and fixture-signed Stripe delivery through the web origin. The web needs only its public Privy app ID and Worker origin for this check.
