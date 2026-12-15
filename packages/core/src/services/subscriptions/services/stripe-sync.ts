import type Stripe from "stripe";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { awardPoints } from "@core/database/points";
import {
  db,
  members,
  membershipTiers,
  memberRoles,
  paymentHistory,
  roles,
  subscriptions,
  type Transaction,
} from "@core/database";
import { generateId } from "@utils/id-generator";
import { referralsService } from "@services/referrals";
import { ACTIVITY_POINTS } from "@shared/constants";
import { referralInvoiceAmount } from "./referral-invoice";
import { idOf } from "./stripe";

/** Only these Stripe statuses carry paid standing. Every other status is observer standing. */
export const PAID_STATUSES = ["active", "trialing"];
/** Stripe still bills these. Members settle or change them in the billing portal. */
export const OPEN_STATUSES = [...PAID_STATUSES, "past_due", "unpaid", "paused"];

type Tier = typeof membershipTiers.$inferSelect;
type Row = typeof subscriptions.$inferSelect;

/** Env vars take priority so one database can serve test and live Stripe modes. */
export function tierPriceId(tier: Tier) {
  const fromEnv =
    tier.name === "monthly" || tier.name === "pro"
      ? process.env.STRIPE_PRICE_MONTHLY
      : tier.name === "annual"
        ? process.env.STRIPE_PRICE_ANNUAL
        : undefined;
  return fromEnv || tier.stripePriceId;
}

/**
 * Make one Stripe customer's memberships, the member's standing and (optionally) one
 * invoice match Stripe. Every webhook, checkout and the daily reconcile call this, so
 * duplicate, reordered and lost deliveries all converge on Stripe's current state.
 */
export async function syncStripeCustomer(
  stripe: Stripe,
  customerId: string,
  invoice?: { id: string; failed: boolean },
) {
  await db.transaction(async (tx) => {
    // Serialize all work for this customer, then read Stripe while holding the lock:
    // whichever delivery commits last wrote the newest state.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`stripe-customer:${customerId}`}))`,
    );
    const remote = await stripe.subscriptions
      .list({ customer: customerId, status: "all", limit: 100 })
      .autoPagingToArray({ limit: 1000 });
    const tiers = await tx.select().from(membershipTiers);
    const known = remote.length
      ? await tx
          .select()
          .from(subscriptions)
          .where(
            inArray(
              subscriptions.stripeSubscriptionId,
              remote.map((sub) => sub.id),
            ),
          )
      : [];
    const [owner] = await tx
      .select({ id: members.id })
      .from(members)
      .where(eq(members.stripeCustomerId, customerId))
      .limit(1);

    const synced = new Map<string, Row>();
    for (const sub of remote) {
      const price = sub.items.data[0]?.price.id;
      const tier =
        tiers.find((t) => !!tierPriceId(t) && tierPriceId(t) === price) ??
        tiers.find((t) => t.id === sub.metadata?.tierId);
      if (!tier) continue; // Another product sold from the same Stripe account.
      const memberId =
        known.find((row) => row.stripeSubscriptionId === sub.id)?.memberId ??
        sub.metadata?.memberId ??
        owner?.id ??
        (await legacyCheckoutMember(stripe, sub.id));
      if (!memberId) {
        console.error("[billing] No member for Stripe subscription", sub.id);
        continue;
      }
      const item = sub.items.data[0];
      const at = (seconds: number | null | undefined) =>
        seconds ? new Date(seconds * 1000) : null;
      const values = {
        memberId,
        tierId: tier.id,
        stripeSubscriptionId: sub.id,
        stripeCustomerId: customerId,
        status: sub.status,
        currentPeriodStart: at(item?.current_period_start),
        currentPeriodEnd: at(item?.current_period_end),
        canceledAt: at(sub.canceled_at),
        cancelReason: sub.cancellation_details?.reason ?? null,
        trialEnd: at(sub.trial_end),
        updatedAt: new Date(),
      };
      const [row] = await tx
        .insert(subscriptions)
        .values({ id: generateId(), ...values })
        .onConflictDoUpdate({
          target: subscriptions.stripeSubscriptionId,
          set: values,
        })
        .returning();
      synced.set(sub.id, row!);
    }

    const affected = new Set([...synced.values()].map((row) => row.memberId));
    if (owner) affected.add(owner.id);
    // A stable order keeps concurrent syncs from locking members in opposite order.
    for (const memberId of [...affected].sort())
      await applyStanding(tx, memberId);

    if (invoice) await recordInvoice(tx, stripe, invoice, synced, tiers);
  });
}

/** Subscriptions created before checkout copied member metadata onto them. */
async function legacyCheckoutMember(stripe: Stripe, subscriptionId: string) {
  const sessions = await stripe.checkout.sessions.list({
    subscription: subscriptionId,
    limit: 2,
  });
  return sessions.data.find((s) => s.metadata?.memberId && s.metadata?.tierId)
    ?.metadata?.memberId;
}

/**
 * Derive tier, billing customer and roles from the member's subscriptions.
 * Paid standing needs an active or trialing subscription. Anything else,
 * including past_due, unpaid and canceled, returns the member to observer.
 */
async function applyStanding(tx: Transaction, memberId: string) {
  const [member] = await tx
    .select({
      tierId: members.currentTierId,
      customerId: members.stripeCustomerId,
    })
    .from(members)
    .where(eq(members.id, memberId))
    .for("update");
  if (!member) return;
  const history = await tx
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.memberId, memberId))
    .orderBy(desc(subscriptions.createdAt));
  // Standing of members who never subscribed is not Stripe's to manage.
  if (!history.length) return;
  const open = history.filter((row) => OPEN_STATUSES.includes(row.status));
  const paid = open.find((row) => PAID_STATUSES.includes(row.status));
  const tierId = paid?.tierId ?? null;
  // The portal opens for the customer that holds the subscription Stripe still bills.
  const customerId = (paid ?? open[0])?.stripeCustomerId ?? member.customerId;
  if (tierId !== member.tierId || customerId !== member.customerId)
    await tx
      .update(members)
      .set({
        currentTierId: tierId,
        stripeCustomerId: customerId,
        updatedAt: new Date(),
      })
      .where(eq(members.id, memberId));
  await setRole(tx, memberId, "member", !!paid);
  if (!paid) await setRole(tx, memberId, "guest", true);
}

async function setRole(
  tx: Transaction,
  memberId: string,
  name: string,
  active: boolean,
) {
  const [role] = await tx
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.name, name));
  if (!role) throw new Error(`Role "${name}" is not configured`);
  const scope = and(
    eq(memberRoles.memberId, memberId),
    eq(memberRoles.roleId, role.id),
  );
  if (!active) {
    await tx
      .update(memberRoles)
      .set({ isActive: false })
      .where(and(scope, eq(memberRoles.isActive, true)));
    return;
  }
  const [current] = await tx
    .select({ id: memberRoles.id, isActive: memberRoles.isActive })
    .from(memberRoles)
    .where(scope)
    .orderBy(desc(memberRoles.isActive))
    .limit(1);
  if (current?.isActive) return;
  if (current)
    await tx
      .update(memberRoles)
      .set({ isActive: true })
      .where(eq(memberRoles.id, current.id));
  else
    await tx
      .insert(memberRoles)
      .values({ id: generateId(), memberId, roleId: role.id });
}

/** Payment history, the first-payment bonus and referral rewards, once per invoice. */
async function recordInvoice(
  tx: Transaction,
  stripe: Stripe,
  { id, failed }: { id: string; failed: boolean },
  synced: Map<string, Row>,
  tiers: Tier[],
) {
  const invoice = await stripe.invoices.retrieve(id);
  const subscriptionId = idOf(
    invoice.parent?.subscription_details?.subscription,
  );
  const row = subscriptionId ? synced.get(subscriptionId) : undefined;
  if (!row) return;

  if (invoice.status !== "paid") {
    if (failed)
      await tx
        .insert(paymentHistory)
        .values({
          id: generateId(),
          subscriptionId: row.id,
          stripeInvoiceId: invoice.id,
          amountCents: invoice.amount_due,
          currency: invoice.currency,
          status: "failed",
          failureReason: "Payment failed",
        })
        .onConflictDoNothing({ target: paymentHistory.stripeInvoiceId });
    return;
  }

  if (invoice.lines.has_more) {
    const lines = await stripe.invoices
      .listLineItems(invoice.id, { limit: 100 })
      .autoPagingToArray({ limit: 10000 });
    invoice.lines = { ...invoice.lines, data: lines, has_more: false };
  }
  const paidAt = new Date(
    (invoice.status_transitions.paid_at ?? invoice.created) * 1000,
  );
  const payment = {
    subscriptionId: row.id,
    stripeInvoiceId: invoice.id,
    amountCents: invoice.amount_paid,
    currency: invoice.currency,
    status: "succeeded",
    paidAt,
    failureReason: null,
    receiptUrl: invoice.hosted_invoice_url ?? null,
  };
  await tx
    .insert(paymentHistory)
    .values({ id: generateId(), ...payment })
    .onConflictDoUpdate({
      target: paymentHistory.stripeInvoiceId,
      set: payment,
    });

  if (invoice.billing_reason === "subscription_create")
    await awardPoints(tx, {
      memberId: row.memberId,
      sourceKey: `subscription:${row.stripeSubscriptionId}:created`,
      kind: "subscription_created",
      resourceType: "subscription",
      resourceId: row.id,
      points: ACTIVITY_POINTS.subscription_created,
    });

  const price = idOf(
    invoice.lines.data.find((line) => line.amount > 0)?.pricing?.price_details
      ?.price,
  );
  const tier = tiers.find((t) => !!tierPriceId(t) && tierPriceId(t) === price);
  if (tier && price)
    await referralsService.awardMembership(
      tx,
      row.memberId,
      invoice.id,
      referralInvoiceAmount(invoice, price, tier.priceCents),
      paidAt,
      tier.priceCents,
      tier.billingInterval,
    );
}
