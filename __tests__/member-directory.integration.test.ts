import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { generateId } from "@utils/id-generator";
import { withRequestDatabase } from "@core/database";
import {
  createActionContext,
  type AccountSession,
} from "@core/platform/session";
import {
  listMemberDirectory,
  listMembers,
  searchMembers,
} from "@core/platform/actions/members";
import {
  getMemberActivities,
  getPlatformFeed,
} from "@core/platform/actions/activities";
import { getMemberStamps } from "@core/platform/actions/stamps";
import { memberDirectoryInput } from "@dao/contract/members";
import { createPlatformTestDb } from "./helpers/platform-db";

const baseUrl = process.env.DAO_TEST_DATABASE_URL;
describe.skipIf(!baseUrl)("Member directory", () => {
  let fixture: Awaited<ReturnType<typeof createPlatformTestDb>>;
  const paid = generateId(),
    free = generateId();
  const people = {
    alice: generateId(),
    bob: generateId(),
    expired: generateId(),
    suspended: generateId(),
  };
  beforeAll(async () => {
    fixture = await createPlatformTestDb(baseUrl!);
    await fixture.pool.query(
      "insert into membership_tiers(id,name,display_name,price_cents) values ($1,'monthly','Monthly',500),($2,'free','Free',0)",
      [paid, free],
    );
    const rows: [string, string | null, string, string, string, string][] = [
      [people.alice, paid, "Alice", "Zed", "Acme Robotics", "active"],
      [people.bob, free, "Bob", "Young", "Civic Labs", "active"],
      [people.expired, paid, "Erin", "Old", "Acme Robotics", "active"],
      [people.suspended, paid, "Sam", "Stop", "Acme Robotics", "suspended"],
    ];
    for (const [id, tier, first, last, employer, status] of rows) {
      await fixture.pool.query(
        "insert into users(id,privy_did,username) values ($1,$2,$3)",
        [id, "did:privy:" + id, first.toLowerCase() + id.slice(-6)],
      );
      await fixture.pool.query(
        "insert into members(id,user_id,current_tier_id,email,first_name,last_name,employer,status,expires_at) values ($1,$1,$2,$3,$4,$5,$6,$7,$8)",
        [
          id,
          tier,
          id + "@example.test",
          first,
          last,
          employer,
          status,
          id === people.expired ? new Date(Date.now() - 86400000) : null,
        ],
      );
    }
  });
  afterAll(async () => {
    await fixture?.dispose();
  });

  // memberArea is true for every caller here, as for an unpaid account that
  // holds a level-10 role; only paidTier or admin may see other members.
  const as = (access: { paidTier: boolean; admin: boolean }) =>
    createActionContext(
      async () =>
        ({
          user: { id: people.bob },
          access: {
            memberId: people.bob,
            active: true,
            memberArea: true,
            reviewLearning: false,
            permissions: [],
            ...access,
          },
        }) as unknown as AccountSession,
    );
  const page = (access: { paidTier: boolean; admin: boolean }, input = {}) =>
    withRequestDatabase(fixture.url, () =>
      listMemberDirectory(as(access), memberDirectoryInput.parse(input)),
    );
  const names = (r: Awaited<ReturnType<typeof page>>) =>
    r.rows.map((m) => m.firstName);

  test("observers cannot browse members; paid members and admins can", async () => {
    await expect(page({ paidTier: false, admin: false })).rejects.toThrow(
      "Access denied",
    );
    expect((await page({ paidTier: true, admin: false })).total).toBe(2);
    expect((await page({ paidTier: false, admin: true })).total).toBe(2);
  });

  test("lists only current members, filters by standing and search, and pages in the database", async () => {
    const member = { paidTier: true, admin: false };
    const all = await page(member);
    expect(all.counts).toEqual({ all: 2, member: 1, observer: 1 });
    expect(all.rows.find((m) => m.firstName === "Alice")).toMatchObject({
      standing: "member",
      tierDisplayName: "Monthly",
    });
    expect(names(await page(member, { standing: "member" }))).toEqual([
      "Alice",
    ]);
    expect(names(await page(member, { standing: "observer" }))).toEqual([
      "Bob",
    ]);
    const search = await page(member, { query: "acme" });
    expect(names(search)).toEqual(["Alice"]);
    expect(search.counts).toEqual({ all: 1, member: 1, observer: 0 });
    expect((await page(member, { query: "%" })).total).toBe(0);
    expect(
      names(await page(member, { sort: "name", descending: false })),
    ).toEqual(["Alice", "Bob"]);
    const second = await page(member, { page: 2, pageSize: 10 });
    expect(second.rows).toHaveLength(0);
    expect(second.total).toBe(2);
  });
  test("other member data needs a paid membership, while members keep their own", async () => {
    const run = <T>(
      access: { paidTier: boolean; admin: boolean },
      fn: (ctx: ReturnType<typeof as>) => Promise<T>,
    ) => withRequestDatabase(fixture.url, () => fn(as(access)));
    const unpaid = { paidTier: false, admin: false },
      paidMember = { paidTier: true, admin: false };
    const others: ((ctx: ReturnType<typeof as>) => Promise<unknown>)[] = [
      (ctx: ReturnType<typeof as>) => listMembers(ctx),
      (ctx: ReturnType<typeof as>) => searchMembers(ctx, { search: "Ali" }),
      (ctx: ReturnType<typeof as>) => getPlatformFeed(ctx, 5),
      (ctx: ReturnType<typeof as>) => getMemberActivities(ctx, people.alice),
      (ctx: ReturnType<typeof as>) => getMemberStamps(ctx, people.alice),
    ];
    for (const fn of others) {
      await expect(run(unpaid, fn)).rejects.toThrow("Access denied");
      await run(paidMember, fn);
    }
    expect(
      (await run(paidMember, (ctx) => listMembers(ctx))).map(
        (m) => m.firstName,
      ),
    ).toContain("Alice");
    await run(unpaid, (ctx) => getMemberActivities(ctx, people.bob));
    await run(unpaid, (ctx) => getMemberStamps(ctx, people.bob));
  });
});
