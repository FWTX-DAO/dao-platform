import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import type Stripe from "stripe";
import { rbacService } from "@services/rbac";
import { subscriptionsService } from "@services/subscriptions";

// Every database effect is mocked; nothing here may reach a real database.
const service = subscriptionsService as unknown as {
  repository: Record<string, (...args: unknown[]) => Promise<unknown>>;
  _stripe: unknown;
};
let remoteStatus = "active";
let otherActive: object | null = null;
const spies: Array<{ mockRestore(): void }> = [];
let revoked: string[] = [];
let assigned: string[] = [];
let cleared: string[] = [];

beforeEach(() => {
  revoked = [];
  assigned = [];
  cleared = [];
  otherActive = null;
  service._stripe = {
    subscriptions: {
      retrieve: async (id: string) => ({
        id,
        status: remoteStatus,
        items: { data: [] },
      }),
    },
  };
  const repo = service.repository;
  spies.push(
    spyOn(repo, "findByStripeSubscriptionId").mockImplementation(async () => ({
      id: "sub_row",
      memberId: "member_1",
    })),
    spyOn(repo, "update").mockImplementation(async () => undefined),
    spyOn(repo, "findActiveByMember").mockImplementation(
      async () => otherActive,
    ),
    spyOn(repo, "clearMemberTier").mockImplementation(async (id) => {
      cleared.push(id as string);
    }),
    spyOn(rbacService, "revokeRole").mockImplementation(async (id, role) => {
      revoked.push(`${id}:${role}`);
    }),
    spyOn(rbacService, "assignRole").mockImplementation(async (id, role) => {
      assigned.push(`${id}:${role}`);
      return undefined as never;
    }),
  );
});

afterEach(() => {
  for (const spy of spies.splice(0)) spy.mockRestore();
  service._stripe = null;
});

const updated = (id = "sub_stripe") =>
  ({
    type: "customer.subscription.updated",
    data: { object: { id } },
  }) as unknown as Stripe.Event;

test("an unpaid subscription returns the member to guest standing", async () => {
  remoteStatus = "unpaid";
  await subscriptionsService.updateFromWebhook(updated());
  expect(revoked).toEqual(["member_1:member"]);
  expect(assigned).toEqual(["member_1:guest"]);
  expect(cleared).toEqual(["member_1"]);
});

test("past_due keeps paid standing while Stripe retries", async () => {
  remoteStatus = "past_due";
  await subscriptionsService.updateFromWebhook(updated());
  expect(revoked).toEqual([]);
  expect(cleared).toEqual([]);
});

test("another active subscription keeps paid standing", async () => {
  remoteStatus = "canceled";
  otherActive = { id: "sub_other" };
  await subscriptionsService.updateFromWebhook(updated());
  expect(revoked).toEqual([]);
  expect(cleared).toEqual([]);
});

test("a deleted subscription ends paid standing", async () => {
  await subscriptionsService.updateFromWebhook({
    type: "customer.subscription.deleted",
    data: { object: { id: "sub_stripe" } },
  } as unknown as Stripe.Event);
  expect(revoked).toEqual(["member_1:member"]);
  expect(cleared).toEqual(["member_1"]);
});
