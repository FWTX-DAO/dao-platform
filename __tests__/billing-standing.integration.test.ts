import { beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { and, eq, sql } from "drizzle-orm";
import type Stripe from "stripe";
import { generateId } from "@utils/id-generator";

const testUrl = process.env.DAO_TEST_DATABASE_URL;
const MONTH = "price_month_fixture";

describe.skipIf(!testUrl)("Stripe billing standing", () => {
  let store: typeof import("@core/database");
  let billing: typeof import("@services/subscriptions");
  let access: typeof import("../packages/core/src/access");
  let checkout: typeof import("@core/platform/http/subscriptions/checkout");
  let onboarding: typeof import("@services/members/services/onboarding.service");
  let queries: typeof import("@core/database/queries/users");
  let monthlyTierId: string;

  beforeAll(async () => {
    const url = new URL(testUrl!);
    if (
      url.hostname !== "127.0.0.1" ||
      url.port !== "55433" ||
      url.pathname !== "/dao_referral_test"
    )
      throw new Error(
        "Refusing to run destructive fixtures outside the dedicated localhost test database",
      );
    process.env.DATABASE_URL = testUrl;
    process.env.STRIPE_PRICE_MONTHLY = MONTH;
    process.env.STRIPE_PRICE_ANNUAL = "price_year_fixture";
    store = await import("@core/database");
    billing = await import("@services/subscriptions");
    access = await import("../packages/core/src/access");
    checkout = await import("@core/platform/http/subscriptions/checkout");
    onboarding = await import("@services/members/services/onboarding.service");
    queries = await import("@core/database/queries/users");
  });

  // Each test gets its own pool: other suites close the process-wide one.
  const scoped = (run: () => Promise<void>) => () =>
    store.withRequestDatabase(testUrl!, run);

  beforeEach(
    scoped(async () => {
      await store.db.execute(
        sql`TRUNCATE TABLE users, membership_tiers, roles CASCADE`,
      );
      await store.db.insert(store.roles).values([
        { id: generateId(), name: "guest", displayName: "Observer", level: 0 },
        { id: generateId(), name: "member", displayName: "Member", level: 10 },
      ]);
      monthlyTierId = generateId();
      await store.db.insert(store.membershipTiers).values({
        id: monthlyTierId,
        name: "monthly",
        displayName: "Monthly",
        priceCents: 500,
        billingInterval: "month",
        stripePriceId: MONTH,
      });
    }),
  );

  async function newMember(name = "member") {
    const user = await queries.getOrCreateUser(
      `did:privy:fixture-${generateId()}`,
    );
    const email = `${name}-${generateId()}@example.test`;
    const { memberId } = await onboarding.completeMemberOnboarding(
      user.id,
      {
        username: `${name}${generateId().slice(0, 6)}`.toLowerCase(),
        email,
        firstName: "Test",
        lastName: "Member",
        termsAccepted: true,
      },
      email,
    );
    return { userId: user.id, memberId };
  }

  /** An in-memory Stripe account. Lists capture state when called, like a real read. */
  function fakeStripe() {
    const subs = new Map<string, Record<string, unknown>>();
    const invoices = new Map<string, Record<string, unknown>>();
    let gate: Promise<void> | null = null;
    const client = {
      subscriptions: {
        list: ({ customer }: { customer: string }) => ({
          autoPagingToArray: async () => {
            const snapshot = [...subs.values()]
              .filter((sub) => sub.customer === customer)
              .map((sub) => structuredClone(sub));
            const wait = gate;
            gate = null;
            if (wait) await wait;
            return snapshot;
          },
        }),
      },
      invoices: { retrieve: async (id: string) => invoices.get(id) },
      checkout: { sessions: { list: async () => ({ data: [] }) } },
    } as unknown as Stripe;
    return {
      client,
      /** Hold the next list call after it has read Stripe. */
      holdNextRead() {
        let release!: () => void;
        gate = new Promise<void>((resolve) => (release = resolve));
        return release;
      },
      subscribe(
        id: string,
        customer: string,
        memberId: string | undefined,
        status = "active",
        price = MONTH,
      ) {
        subs.set(id, {
          id,
          customer,
          status,
          metadata: memberId ? { memberId } : {},
          canceled_at: null,
          cancellation_details: null,
          trial_end: null,
          items: {
            data: [
              {
                current_period_start: 1_700_000_000,
                current_period_end: 1_700_086_400,
                price: { id: price },
              },
            ],
          },
        });
      },
      setStatus(id: string, status: string) {
        subs.get(id)!.status = status;
      },
      invoice(id: string, subscription: string, status: "paid" | "open") {
        invoices.set(id, {
          id,
          status,
          currency: "usd",
          amount_due: 500,
          amount_paid: status === "paid" ? 500 : 0,
          total: 500,
          total_excluding_tax: 500,
          total_taxes: [],
          billing_reason: "subscription_cycle",
          created: 1_700_000_000,
          status_transitions: {
            paid_at: status === "paid" ? 1_700_000_000 : null,
          },
          hosted_invoice_url: null,
          parent: { subscription_details: { subscription } },
          lines: { has_more: false, data: [] },
        });
      },
    };
  }

  async function standing(member: { userId: string; memberId: string }) {
    const result = await access.getPlatformAccess(member.userId);
    const roles = await store.db
      .select({ name: store.roles.name })
      .from(store.memberRoles)
      .innerJoin(store.roles, eq(store.roles.id, store.memberRoles.roleId))
      .where(
        and(
          eq(store.memberRoles.memberId, member.memberId),
          eq(store.memberRoles.isActive, true),
        ),
      );
    return {
      paid: result!.paidTier,
      memberArea: result!.memberArea,
      roles: roles.map((role) => role.name).sort(),
    };
  }
  const PAID = { paid: true, memberArea: true, roles: ["guest", "member"] };
  const OBSERVER = { paid: false, memberArea: false, roles: ["guest"] };

  test(
    "past_due and unpaid make the member an observer, and paying restores membership",
    scoped(async () => {
      const member = await newMember();
      const stripe = fakeStripe();
      stripe.subscribe("sub_1", "cus_1", member.memberId);
      await billing.syncStripeCustomer(stripe.client, "cus_1");
      expect(await standing(member)).toEqual(PAID);

      stripe.setStatus("sub_1", "past_due");
      stripe.invoice("in_renewal", "sub_1", "open");
      await billing.syncStripeCustomer(stripe.client, "cus_1", {
        id: "in_renewal",
        failed: true,
      });
      expect(await standing(member)).toEqual(OBSERVER);
      const current = await billing.subscriptionsService.getCurrentSubscription(
        member.memberId,
      );
      expect(current?.status).toBe("past_due");
      const [failed] = await store.db.select().from(store.paymentHistory);
      expect(failed?.status).toBe("failed");

      stripe.setStatus("sub_1", "unpaid");
      await billing.syncStripeCustomer(stripe.client, "cus_1");
      expect(await standing(member)).toEqual(OBSERVER);

      stripe.setStatus("sub_1", "active");
      stripe.invoice("in_renewal", "sub_1", "paid");
      await billing.syncStripeCustomer(stripe.client, "cus_1", {
        id: "in_renewal",
        failed: false,
      });
      expect(await standing(member)).toEqual(PAID);
      const payments = await store.db.select().from(store.paymentHistory);
      expect(payments.map((p) => p.status)).toEqual(["succeeded"]);
    }),
  );

  test(
    "a delivery that read Stripe before a cancellation cannot overwrite it",
    scoped(async () => {
      const member = await newMember();
      const stripe = fakeStripe();
      stripe.subscribe("sub_1", "cus_1", member.memberId);
      await billing.syncStripeCustomer(stripe.client, "cus_1");

      const release = stripe.holdNextRead();
      const stale = billing.syncStripeCustomer(stripe.client, "cus_1");
      await Bun.sleep(50); // The first delivery has read "active" and holds the lock.
      stripe.setStatus("sub_1", "canceled");
      const fresh = billing.syncStripeCustomer(stripe.client, "cus_1");
      await Bun.sleep(50);
      release();
      await Promise.all([stale, fresh]);

      const [row] = await store.db.select().from(store.subscriptions);
      expect(row?.status).toBe("canceled");
      expect(await standing(member)).toEqual(OBSERVER);
    }),
  );

  test(
    "canceling one subscription keeps a member who already resubscribed",
    scoped(async () => {
      const member = await newMember();
      const stripe = fakeStripe();
      stripe.subscribe("sub_old", "cus_old", member.memberId);
      await billing.syncStripeCustomer(stripe.client, "cus_old");
      stripe.subscribe("sub_new", "cus_new", member.memberId);
      await billing.syncStripeCustomer(stripe.client, "cus_new");
      stripe.setStatus("sub_old", "canceled");
      await Promise.all([
        billing.syncStripeCustomer(stripe.client, "cus_old"),
        billing.syncStripeCustomer(stripe.client, "cus_new"),
      ]);
      expect(await standing(member)).toEqual(PAID);
      const [row] = await store.db
        .select({ customer: store.members.stripeCustomerId })
        .from(store.members)
        .where(eq(store.members.id, member.memberId));
      expect(row?.customer).toBe("cus_new");
    }),
  );

  test(
    "the daily reconcile repairs a cancellation whose webhook was lost",
    scoped(async () => {
      const member = await newMember();
      const stripe = fakeStripe();
      stripe.subscribe("sub_1", "cus_1", member.memberId);
      await billing.syncStripeCustomer(stripe.client, "cus_1");
      stripe.setStatus("sub_1", "canceled");
      const client = spyOn(
        billing.subscriptionsService,
        "getStripe",
      ).mockReturnValue(stripe.client);
      try {
        await billing.subscriptionsService.reconcile();
      } finally {
        client.mockRestore();
      }
      expect(await standing(member)).toEqual(OBSERVER);
    }),
  );

  test(
    "members who never subscribed and other products are left alone",
    scoped(async () => {
      const member = await newMember();
      const [memberRole] = await store.db
        .select()
        .from(store.roles)
        .where(eq(store.roles.name, "member"));
      await store.db.insert(store.memberRoles).values({
        id: generateId(),
        memberId: member.memberId,
        roleId: memberRole!.id,
      });
      await store.db
        .update(store.members)
        .set({ stripeCustomerId: "cus_1" })
        .where(eq(store.members.id, member.memberId));
      const stripe = fakeStripe();
      stripe.subscribe(
        "sub_other",
        "cus_1",
        undefined,
        "canceled",
        "price_other",
      );
      stripe.subscribe("sub_orphan", "cus_2", undefined);
      await billing.syncStripeCustomer(stripe.client, "cus_1");
      await billing.syncStripeCustomer(stripe.client, "cus_2");
      expect(await store.db.select().from(store.subscriptions)).toHaveLength(0);
      expect((await standing(member)).roles).toEqual(["guest", "member"]);
    }),
  );

  test(
    "concurrent checkouts share one Stripe customer and errors never replace it",
    scoped(async () => {
      const { memberId } = await newMember();
      let created = 0;
      const stripe = {
        customers: {
          create: async () => ({ id: `cus_created_${++created}` }),
          retrieve: async (id: string) => {
            if (id === "cus_flaky")
              throw Object.assign(new Error("timeout"), { code: undefined });
            if (id === "cus_gone")
              throw Object.assign(new Error("missing"), {
                code: "resource_missing",
              });
            return { id };
          },
        },
      } as unknown as Stripe;
      const details = { email: "member@example.test" };
      const ids = await Promise.all(
        Array.from({ length: 4 }, () =>
          checkout.billingCustomer(stripe, memberId, null, details),
        ),
      );
      const [row] = await store.db
        .select({ customer: store.members.stripeCustomerId })
        .from(store.members)
        .where(eq(store.members.id, memberId));
      expect(new Set(ids)).toEqual(new Set([row!.customer!]));

      await expect(
        checkout.billingCustomer(stripe, memberId, "cus_flaky", details),
      ).rejects.toThrow("timeout");
      await store.db
        .update(store.members)
        .set({ stripeCustomerId: "cus_gone" })
        .where(eq(store.members.id, memberId));
      const replaced = await checkout.billingCustomer(
        stripe,
        memberId,
        "cus_gone",
        details,
      );
      expect(replaced).toBe(`cus_created_${created}`);
    }),
  );
});
