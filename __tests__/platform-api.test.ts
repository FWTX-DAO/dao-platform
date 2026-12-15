import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import api from "../apps/api/src";
import { createPlatformClient } from "@/app/_lib/platform-client";
import {
  db,
  users,
  members,
  referralCodes,
  withRequestDatabase,
} from "@core/database";
import { generateId } from "@utils/id-generator";

const appId = "c000000000000000000000000";
const did = `did:privy:fixture-${generateId()}`;
const testUrl = process.env.DAO_TEST_DATABASE_URL;
const env = {
  HYPERDRIVE: {
    connectionString: testUrl ?? "postgres://postgres@localhost/unused",
  },
  NEXT_PUBLIC_PRIVY_APP_ID: appId,
  PRIVY_APP_SECRET: "fixture-secret",
};
const call = (path: string, headers?: HeadersInit) =>
  api.request(path, { headers }, env);

test("OpenAPI advertises the same authenticated identity procedure", async () => {
  const response = await call("/v1/openapi.json");
  expect(response.status).toBe(200);
  const spec = await response.json();
  expect(spec.paths["/me"].get).toBeDefined();
  expect(spec.components.securitySchemes.bearerAuth.scheme).toBe("bearer");
});

test("identity headers and cookies cannot replace a verified bearer token", async () => {
  const cases: HeadersInit[] = [
    { "x-user-id": "spoof", "x-member-id": "spoof" },
    { cookie: "privy-token=spoof" },
    { authorization: "Basic spoof" },
    { authorization: "Bearer invalid" },
  ];
  for (const headers of cases) {
    expect((await call("/v1/me", headers)).status).toBe(401);
  }
});

describe.skipIf(!testUrl)("Worker identity on disposable PostgreSQL", () => {
  const userId = generateId();
  const memberId = generateId();
  let key: Awaited<ReturnType<typeof generateKeyPair>>;
  const originalFetch = globalThis.fetch;

  beforeAll(async () => {
    const url = new URL(testUrl!);
    if (
      url.hostname !== "127.0.0.1" ||
      url.port !== "55433" ||
      url.pathname !== "/dao_referral_test"
    )
      throw new Error("Expected the dedicated DAO test database");
    key = await generateKeyPair("ES256");
    const jwk = {
      ...(await exportJWK(key.publicKey)),
      kid: "fixture",
      alg: "ES256",
      use: "sig",
    };
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(
        input instanceof Request ? input.url : input.toString(),
      );
      if (
        url.hostname === "api.privy.io" &&
        url.pathname === `/v1/users/${did}`
      )
        return Response.json({
          id: did,
          created_at: 1,
          linked_accounts: [
            { type: "email", address: "member@example.test", verified_at: 1 },
          ],
        });
      if (
        url.hostname !== "api.privy.io" ||
        url.pathname !== `/v1/apps/${appId}/jwks.json`
      )
        throw new Error("Unexpected external request in Privy verification");
      return Response.json({ keys: [jwk] });
    }) as typeof fetch;
    await withRequestDatabase(testUrl!, async (database) => {
      await database.transaction(async (tx) => {
        await tx.insert(users).values({ id: userId, privyDid: did });
        await tx.insert(members).values({ id: memberId, userId });
      });
    });
  });

  afterAll(async () => {
    globalThis.fetch = originalFetch;
    await withRequestDatabase(testUrl!, async (database) => {
      await database.delete(members).where(eq(members.id, memberId));
      await database
        .delete(referralCodes)
        .where(eq(referralCodes.userId, userId));
      await database.delete(users).where(eq(users.id, userId));
    });
  });

  async function token(subject = did, audience = appId) {
    return new SignJWT({ sid: "fixture" })
      .setProtectedHeader({ typ: "JWT", alg: "ES256", kid: "fixture" })
      .setIssuer("privy.io")
      .setAudience(audience)
      .setSubject(subject)
      .setIssuedAt()
      .setExpirationTime("3m")
      .sign(key.privateKey);
  }
  test("REST and typed RPC resolve the verified DID to its distinct user and member IDs", async () => {
    const bearer = await token();
    const headers = {
      authorization: `Bearer ${bearer}`,
      "x-member-id": "foreign",
      "x-user-id": "foreign",
    };
    const response = await call("/v1/me", headers);
    expect(response.status).toBe(200);
    const actor = await response.json();
    expect(actor).toMatchObject({
      privyDid: did,
      userId,
      memberId,
      active: true,
      memberArea: false,
      paidTier: false,
    });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect((await call("/v1/me?memberId=foreign", headers)).status).toBe(400);
    const client = createPlatformClient(
      "https://dao.test/rpc",
      async () => bearer,
      ((request: Request) => api.fetch(request, env)) as typeof fetch,
    );
    expect(await client.identity.me({})).toEqual(actor);
  });

  test("account SSR resolves the verified provider email and typed profile, and enforces member access", async () => {
    const bearer = await token();
    const client = createPlatformClient(
      "https://dao.test/rpc",
      async () => bearer,
      ((request: Request) => api.fetch(request, env)) as typeof fetch,
    );
    const session = await client.account.session({});
    expect(session?.verifiedEmail).toBe("member@example.test");
    expect(session?.member?.id).toBe(memberId);
    const profile = await client.account.users.getUserProfile({});
    expect(profile.value.id).toBe(userId);
    expect(profile.value.createdAt).toBeInstanceOf(Date);
    await expect(
      client.account.dashboard.getDashboardStats({}),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      data: { redirect: "/learn" },
    });
  });

  test("a foreign audience, unknown identity and suspended member cannot obtain a session", async () => {
    expect(
      (
        await call("/v1/me", {
          authorization: `Bearer ${await token(did, "other-app")}`,
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await call("/v1/me", {
          authorization: `Bearer ${await token("did:privy:unknown")}`,
        })
      ).status,
    ).toBe(403);
    await withRequestDatabase(testUrl!, async (database) => {
      await database
        .update(members)
        .set({ status: "suspended" })
        .where(eq(members.id, memberId));
    });
    expect(
      (await call("/v1/me", { authorization: `Bearer ${await token()}` }))
        .status,
    ).toBe(403);
  });

  test("concurrent legacy service calls use different request pools and close both", async () => {
    const clients = await Promise.all(
      [1, 2].map(() =>
        withRequestDatabase(testUrl!, async (database) => {
          await db.execute(sql`select pg_sleep(0.01)`);
          expect(db.$client).toBe(database.$client);
          return db.$client;
        }),
      ),
    );
    expect(clients[0]).not.toBe(clients[1]);
    for (const pool of clients)
      await expect(pool.query("select 1")).rejects.toThrow(/end/);
  });
});
