import Stripe from "stripe";
import { PrivyClient } from "@privy-io/node";
import { membersService } from "@services/members";
import { getOrCreateUser } from "@core/database/queries/users";
import { db, membershipTiers, members } from "@core/database";
import { eq } from "drizzle-orm";
import { getVerifiedEmail } from "@utils/verified-email";
import { hasCompletedOnboarding } from "@utils/onboarding";

let _stripe: Stripe | null = null;
function getStripe() {
  if (!_stripe)
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
      apiVersion: "2026-09-30.endive",
      httpClient: Stripe.createFetchHttpClient(),
    });
  return _stripe;
}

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
    const tier = await db
      .select()
      .from(membershipTiers)
      .where(eq(membershipTiers.id, tierId))
      .limit(1);

    // Env vars take priority so the same DB works across test/live Stripe modes
    const tierName = tier[0]?.name;
    const envPrice =
      tierName === "monthly" || tierName === "pro"
        ? process.env.STRIPE_PRICE_MONTHLY
        : tierName === "annual"
          ? process.env.STRIPE_PRICE_ANNUAL
          : null;
    const priceId = envPrice || tier[0]?.stripePriceId;
    if (!tier[0] || !priceId) {
      return Response.json(
        {
          error: `Invalid tier or missing Stripe price. Tier: ${tier[0]?.name ?? "not found"}, priceId: ${priceId ?? "null"}`,
        },
        { status: 400 },
      );
    }

    // Step 7: Resolve or create Stripe customer
    // If the stored customer ID belongs to a different Stripe mode (test vs live),
    // Stripe will reject it. In that case, create a fresh customer in the current mode.
    const stripe = getStripe();
    let stripeCustomerId = member.stripeCustomerId;

    const ensureStripeCustomer = async (): Promise<string> => {
      if (stripeCustomerId) {
        try {
          // Validate the stored customer still exists in the current Stripe mode
          await stripe.customers.retrieve(stripeCustomerId);
          return stripeCustomerId;
        } catch {
          console.warn(
            "[checkout] Stored customer invalid, creating new one. Old:",
            stripeCustomerId,
          );
        }
      }

      const customer = await stripe.customers.create({
        email: verifiedEmail!,
        metadata: { userId: user.id, memberId: member.id },
      });
      console.log("[checkout] Stripe customer created:", customer.id);

      await db
        .update(members)
        .set({ stripeCustomerId: customer.id, updatedAt: new Date() })
        .where(eq(members.id, member.id));

      return customer.id;
    };

    stripeCustomerId = await ensureStripeCustomer();

    // Step 8: Create checkout session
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
