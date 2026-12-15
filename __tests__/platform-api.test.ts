import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import api from "../apps/api/src";
import { createPlatformClient } from "@/app/_lib/platform-client";
import {
  db,
  users,
  members,
  documents,
  documentAuditTrail,
  membershipTiers,
  roles,
  memberRoles,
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
  const tierId = generateId();
  const adminRoleId = generateId();
  const fileBytes = Uint8Array.from([0, 255, 128, 13, 10, 196]);
  const downloadUrl =
    "https://fixture-gateway.test/files/fixture-cid?signature=fixture";
  const prevEnv = new Map<string, string | undefined>();
  function fixtureEnv(name: string, value: string) {
    prevEnv.set(name, process.env[name]);
    process.env[name] = value;
  }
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
    fixtureEnv("NEXT_PUBLIC_PRIVY_APP_ID", appId);
    fixtureEnv("PRIVY_APP_SECRET", env.PRIVY_APP_SECRET);
    fixtureEnv("PINATA_JWT", "fixture-pinata");
    fixtureEnv("STRIPE_SECRET_KEY", "sk_test_bill_fixture");
    fixtureEnv("NEXT_PUBLIC_APP_URL", "https://dao.example.test");
    fixtureEnv("PINATA_GATEWAY", "fixture-gateway.test");
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = new URL(
        input instanceof Request ? input.url : input.toString(),
      );
      if (url.hostname === "api.stripe.com") {
        const request = new Request(input, init);
        expect(request.headers.get("authorization")).toBe(
          "Bearer sk_test_bill_fixture",
        );
        if (
          request.method === "GET" &&
          url.pathname === "/v1/customers/cus_fixture"
        )
          return Response.json({ id: "cus_fixture", object: "customer" });
        if (request.method === "GET" && url.pathname === "/v1/subscriptions") {
          expect(url.searchParams.get("customer")).toBe("cus_fixture");
          return Response.json({
            object: "list",
            url: "/v1/subscriptions",
            data: [],
            has_more: false,
          });
        }
        const body = new URLSearchParams(await request.text());
        if (url.pathname === "/v1/customers") {
          expect(body.get("metadata[memberId]")).toBe(memberId);
          expect(body.get("metadata[userId]")).toBe(userId);
          expect(body.get("email")).toBe("member@example.test");
          return Response.json({ id: "cus_fixture", object: "customer" });
        }
        if (url.pathname === "/v1/checkout/sessions") {
          expect(body.get("line_items[0][price]")).toBe(
            "price_fixture_checkout",
          );
          expect(body.get("success_url")).toBe(
            "https://dao.example.test/passport?success=true",
          );
          expect(body.get("subscription_data[metadata][memberId]")).toBe(
            memberId,
          );
          return Response.json({
            id: "cs_fixture",
            object: "checkout.session",
            url: "https://checkout.example.test/cs_fixture",
          });
        }
        if (url.pathname === "/v1/billing_portal/sessions") {
          expect(body.get("customer")).toBe("cus_fixture");
          expect(body.get("return_url")).toBe(
            "https://dao.example.test/billing",
          );
          return Response.json({
            id: "bps_fixture",
            object: "billing_portal.session",
            url: "https://billing.example.test/bps_fixture",
          });
        }
        throw Error("Unexpected Stripe fixture endpoint");
      }
      if (url.href === "https://uploads.pinata.cloud/v3/files") {
        const request = new Request(input, init);
        expect(request.headers.get("authorization")).toBe(
          "Bearer fixture-pinata",
        );
        const form = await request.formData();
        const file = form.get("file") as File;
        expect(form.get("network")).toBe("private");
        expect(file.name).toBe("report.bin");
        expect(new Uint8Array(await file.arrayBuffer())).toEqual(fileBytes);
        return Response.json({
          data: { id: "fixture-file", cid: "fixture-cid" },
        });
      }
      if (
        url.href === "https://api.pinata.cloud/v3/files/private/download_link"
      ) {
        const request = new Request(input, init);
        expect(await request.json()).toMatchObject({
          url: "https://fixture-gateway.test/files/fixture-cid",
          expires: 3600,
          method: "GET",
        });
        return Response.json({ data: downloadUrl });
      }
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
        await tx
          .insert(users)
          .values({ id: userId, privyDid: did, username: "member-" + userId });
        await tx.insert(members).values({ id: memberId, userId });
      });
    });
  });

  afterAll(async () => {
    globalThis.fetch = originalFetch;
    for (const [name, value] of prevEnv) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await withRequestDatabase(testUrl!, async (database) => {
      await database
        .delete(documentAuditTrail)
        .where(eq(documentAuditTrail.userId, userId));
      await database.delete(documents).where(eq(documents.uploaderId, userId));
      await database
        .delete(memberRoles)
        .where(eq(memberRoles.memberId, memberId));
      await database.delete(members).where(eq(members.id, memberId));
      await database
        .delete(membershipTiers)
        .where(eq(membershipTiers.id, tierId));
      await database.delete(roles).where(eq(roles.id, adminRoleId));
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

  test("a paid member uploads private binary content, updates it, obtains a signed URL and deletes it", async () => {
    const bearer = await token();
    const headers = { authorization: "Bearer " + bearer };
    const client = createPlatformClient(
      "https://dao.test/rpc",
      async () => bearer,
      ((request: Request) => api.fetch(request, env)) as typeof fetch,
    );
    const form = new FormData();
    form.append(
      "file",
      new File([fileBytes], "report.bin", { type: "application/octet-stream" }),
    );
    const upload = () =>
      api.request(
        "/api/documents/server-upload",
        { method: "POST", headers, body: form },
        env,
      );
    expect((await upload()).status).toBe(403);
    expect((await call("/api/admin/census", headers)).status).toBe(403);
    await withRequestDatabase(testUrl!, async (db) => {
      await db.insert(membershipTiers).values({
        id: tierId,
        name: tierId,
        displayName: "Fixture",
        priceCents: 100,
      });
      await db
        .update(members)
        .set({ currentTierId: tierId })
        .where(eq(members.id, memberId));
    });
    const result = await upload();
    expect(result.status).toBe(200);
    const uploaded = await result.json();
    expect(uploaded).toMatchObject({
      name: "report.bin",
      size: fileBytes.length,
      cid: "fixture-cid",
      mimeType: "application/octet-stream",
    });
    const id = uploaded.id;
    expect(
      (await client.content.documents.getDocumentById({ id })).value,
    ).toMatchObject({ id, uploaderId: userId, isPublic: false });
    expect(
      await client.content.documents.updateDocument({
        id,
        data: { name: "updated.bin" },
      }),
    ).toMatchObject({
      value: { success: true },
      paths: ["/documents", "/documents/" + id],
    });
    expect(
      (await client.content.documents.getDocumentById({ id })).value?.name,
    ).toBe("updated.bin");
    expect(
      (await client.content.documents.getDownloadUrl({ documentId: id })).value,
    ).toEqual({ success: true, data: { url: downloadUrl } });
    const trail = (
      await client.content.documents.getDocumentAuditTrail({ documentId: id })
    ).value;
    expect(trail.map((entry) => entry.action)).toContain("downloaded");
    expect(
      (await client.content.documents.deleteDocument({ id })).value.success,
    ).toBe(true);
    expect(
      (await client.content.documents.getDocumentById({ id })).value,
    ).toBeNull();
  });

  test("billing requires completed onboarding, issues checkout and portal URLs and persists the verified customer", async () => {
    const bearer = await token();
    const headers = {
      authorization: "Bearer " + bearer,
      "content-type": "application/json",
    };
    const checkout = () =>
      api.request(
        "/api/subscriptions/checkout",
        { method: "POST", headers, body: JSON.stringify({ tierId }) },
        env,
      );
    expect((await checkout()).status).toBe(403);
    await withRequestDatabase(testUrl!, async (db) => {
      await db
        .update(members)
        .set({ email: "member@example.test", onboardingStatus: "completed" })
        .where(eq(members.id, memberId));
      await db
        .update(membershipTiers)
        .set({ stripePriceId: "price_fixture_checkout" })
        .where(eq(membershipTiers.id, tierId));
    });
    const result = await checkout();
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({
      url: "https://checkout.example.test/cs_fixture",
    });
    const portal = await api.request(
      "/api/subscriptions/portal",
      { method: "POST", headers },
      env,
    );
    expect(portal.status).toBe(200);
    expect(await portal.json()).toEqual({
      url: "https://billing.example.test/bps_fixture",
    });
    await withRequestDatabase(testUrl!, async (db) => {
      const [row] = await db
        .select()
        .from(members)
        .where(eq(members.id, memberId));
      expect(row?.stripeCustomerId).toBe("cus_fixture");
    });
  });

  test("a signed admin session can read the role list and download census, newsletter and talent CSVs", async () => {
    const bearer = await token();
    const headers = { authorization: "Bearer " + bearer };
    const client = createPlatformClient(
      "https://dao.test/rpc",
      async () => bearer,
      ((request: Request) => api.fetch(request, env)) as typeof fetch,
    );
    await expect(client.content.admin.getRoles({})).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await withRequestDatabase(testUrl!, async (db) => {
      await db
        .insert(roles)
        .values({
          id: adminRoleId,
          name: "admin",
          displayName: "Admin",
          level: 100,
        })
        .onConflictDoNothing({ target: roles.name });
      const [admin] = await db
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.name, "admin"));
      await db
        .insert(memberRoles)
        .values({ id: generateId(), memberId, roleId: admin!.id });
    });
    expect(
      (await client.content.admin.getRoles({})).value.some(
        (role) => role.name === "admin",
      ),
    ).toBe(true);
    for (const path of [
      "/admin/census?format=csv",
      "/admin/member-emails?format=csv",
      "/admin/talent/export",
    ]) {
      const response = await call("/api" + path, headers);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/csv");
      expect(response.headers.get("content-disposition")).toContain(".csv");
      expect(response.headers.get("cache-control")).toContain("no-store");
    }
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
