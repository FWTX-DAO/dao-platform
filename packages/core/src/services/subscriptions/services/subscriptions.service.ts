import type Stripe from "stripe";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db, members, membershipTiers, subscriptions } from "@core/database";
import { getStripe, idOf } from "./stripe";
import { OPEN_STATUSES, syncStripeCustomer } from "./stripe-sync";

// Each of these carries the customer whose memberships may have changed.
const SYNC_EVENTS = new Set<string>([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_succeeded",
  "invoice.payment_failed",
]);

export class SubscriptionsService {
  getStripe(): Stripe {
    return getStripe();
  }

  async getActiveTiers() {
    return db
      .select()
      .from(membershipTiers)
      .where(eq(membershipTiers.isActive, true))
      .orderBy(membershipTiers.sortOrder);
  }

  /** The newest subscription Stripe still bills, including past_due and unpaid. */
  async getCurrentSubscription(memberId: string) {
    const [current] = await db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.memberId, memberId),
          inArray(subscriptions.status, OPEN_STATUSES),
        ),
      )
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);
    return current ?? null;
  }

  /** Every handled event re-syncs its customer from Stripe, so order and retries do not matter. */
  async updateFromWebhook(event: Stripe.Event) {
    if (!SYNC_EVENTS.has(event.type)) return;
    const object = event.data.object as {
      id: string;
      object: string;
      customer?: string | { id: string } | null;
    };
    const customerId = idOf(object.customer);
    if (!customerId) return;
    await syncStripeCustomer(
      this.getStripe(),
      customerId,
      object.object === "invoice"
        ? { id: object.id, failed: event.type === "invoice.payment_failed" }
        : undefined,
    );
  }

  async syncCustomer(customerId: string) {
    await syncStripeCustomer(this.getStripe(), customerId);
  }

  /** Repair anything a lost or exhausted webhook delivery left behind. */
  async reconcile() {
    const open = db
      .selectDistinct({ customerId: subscriptions.stripeCustomerId })
      .from(subscriptions)
      .where(inArray(subscriptions.status, OPEN_STATUSES));
    const paid = db
      .selectDistinct({ customerId: members.stripeCustomerId })
      .from(members)
      .where(
        and(
          isNotNull(members.currentTierId),
          isNotNull(members.stripeCustomerId),
        ),
      );
    const customers = new Set(
      [...(await open), ...(await paid)].map((row) => row.customerId!),
    );
    let failed = 0;
    for (const customerId of customers) {
      try {
        await this.syncCustomer(customerId);
      } catch (err) {
        failed++;
        console.error("[billing] Reconcile failed for", customerId, err);
      }
    }
    console.log(
      `[billing] Reconciled ${customers.size - failed}/${customers.size} customers`,
    );
  }
}

export const subscriptionsService = new SubscriptionsService();
