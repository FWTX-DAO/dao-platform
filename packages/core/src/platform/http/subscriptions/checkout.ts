import type Stripe from "stripe";
import { PrivyClient } from "@privy-io/node";
import { membersService } from "@services/members";
import { getOrCreateUser } from "@core/database/queries/users";
import { db, membershipTiers, members } from "@core/database";
import { and, eq, isNull } from "drizzle-orm";
import { subscriptionsService, tierPriceId } from "@services/subscriptions";
import { getVerifiedEmail } from "@utils/verified-email";
import { hasCompletedOnboarding } from "@utils/onboarding";

let _privy: PrivyClient | null = null;
function getPrivy() {
  if (!_privy)
    _privy = new PrivyClient({
      appId: process.env.NEXT_PUBLIC_PRIVY_APP_ID!,
      appSecret: process.env.PRIVY_APP_SECRET!,
    });
  return _privy;
}

export async function POST(request: Request) {
  try {
    // Step 2: Auth
    const authHeader = request.headers.get("authorization");
    if (!authHeader) {
      return Response.json({ error: "Missing auth token" }, { status: 401 });
    }

    const privy = getPrivy();
    const authToken = authHeader.replace(/^Bearer /, "");
    let claims;
    try {
      claims = await privy.utils().auth().verifyAccessToken(authToken);
    } catch (authErr: any) {
      console.error("[checkout] Privy auth failed:", authErr.message);
      return Response.json({ error: "Invalid auth token" }, { status: 401 });
    }

    // Step 3: User resolution
    const privyUser = await privy.users()._get(claims.user_id);
    const verifiedEmail = getVerifiedEmail(privyUser.linked_accounts);
    const user = await getOrCreateUser(claims.user_id);
    if (!user) {
      return Response.json({ error: "User not found" }, { status: 404 });
    }

    // Step 4: Member resolution
    const member = await membersService.getOrCreateMember(user.id);
    if (member && member.status !== "active")
      return Response.json({ error: "Membership suspended" }, { status: 403 });
    if (!member) {
      return Response.json(
        { error: "Could not create member" },
        { status: 500 },
      );
    }
    if (!hasCompletedOnboarding(user.username, member, verifiedEmail)) {
      return Response.json(
        {
          error:
            "Complete your profile and verify your email before subscribing.",
        },
        { status: 403 },
      );
    }

    // Step 5: Parse body
    const body = await request.json();
    const { tierId } = body;

    if (!tierId) {
      return Response.json({ error: "tierId is required" }, { status: 400 });
    }

    // Step 6: Tier lookup
    const [tier] = await db
      .select()
      .from(membershipTiers)
      .where(eq(membershipTiers.id, tierId))
      .limit(1);
    const priceId = tier && tierPriceId(tier);
    if (!tier || !priceId) {
      return Response.json(
        {
          error: `Invalid tier or missing Stripe price. Tier: ${tier?.name ?? "not found"}, priceId: ${priceId ?? "null"}`,
        },
        { status: 400 },
      );
    }

    // Step 7: Resolve the member's one Stripe customer
    const stripe = subscriptionsService.getStripe();
    const stripeCustomerId = await billingCustomer(
      stripe,
      member.id,
      member.stripeCustomerId,
      {
        email: verifiedEmail!,
        metadata: { userId: user.id, memberId: member.id },
      },
    );

    // Step 8: One membership per member. Past-due, unpaid and plan changes are
    // settled in the billing portal so a second subscription is never created.
    await subscriptionsService.syncCustomer(stripeCustomerId);
    if (await subscriptionsService.getCurrentSubscription(member.id))
      return Response.json(
        {
          error:
            "You already have a membership. Manage it from the billing page.",
        },
        { status: 409 },
      );

    // Step 9: Create checkout session
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://dao.fwtx.city";
    const session = await stripe.checkout.sessions.create({
      customer: stripeCustomerId,
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${appUrl}/passport?success=true`,
      cancel_url: `${appUrl}/billing?canceled=true`,
      metadata: { memberId: member.id, tierId },
      subscription_data: { metadata: { memberId: member.id, tierId } },
    });

    return Response.json({ url: session.url });
  } catch (err: any) {
    console.error("[checkout] FAILED at step - error:", err.message);
    return Response.json(
      { error: "Failed to create checkout session" },
      { status: 500 },
    );
  }
}

/**
 * Reuse the member's Stripe customer. A new one replaces it only when Stripe no
 * longer has it (for example a test-mode ID in live mode). Concurrent checkouts
 * keep whichever customer was stored first, so payments never split across two.
 */
export async function billingCustomer(
  stripe: Stripe,
  memberId: string,
  stored: string | null,
  details: Stripe.CustomerCreateParams,
): Promise<string> {
  if (stored) {
    try {
      const customer = await stripe.customers.retrieve(stored);
      if (!customer.deleted) return stored;
    } catch (err) {
      if ((err as { code?: string }).code !== "resource_missing") throw err;
    }
    console.warn("[checkout] Replacing missing Stripe customer:", stored);
  }
  const created = await stripe.customers.create(details);
  const [claimed] = await db
    .update(members)
    .set({ stripeCustomerId: created.id, updatedAt: new Date() })
    .where(
      and(
        eq(members.id, memberId),
        stored
          ? eq(members.stripeCustomerId, stored)
          : isNull(members.stripeCustomerId),
      ),
    )
    .returning({ id: members.stripeCustomerId });
  if (claimed) return created.id;
  const [current] = await db
    .select({ id: members.stripeCustomerId })
    .from(members)
    .where(eq(members.id, memberId));
  if (!current?.id) throw new Error("Stripe customer could not be stored");
  return current.id;
}
