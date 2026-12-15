import Stripe from "stripe";
import { PrivyClient } from "@privy-io/node";
import { membersService } from "@services/members";
import { getOrCreateUser } from "@core/database/queries/users";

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
  const authHeader = request.headers.get("authorization");
  if (!authHeader) {
    return Response.json({ error: "Missing auth token" }, { status: 401 });
  }

  const privy = getPrivy();
  const authToken = authHeader.replace(/^Bearer /, "");
  let claims;
  try {
    claims = await privy.utils().auth().verifyAccessToken(authToken);
  } catch {
    return Response.json({ error: "Invalid auth token" }, { status: 401 });
  }

  const user = await getOrCreateUser(claims.user_id);
  if (!user) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }

  const member = await membersService.getOrCreateMember(user.id);
  if (member && member.status !== "active")
    return Response.json({ error: "Membership suspended" }, { status: 403 });
  if (!member) {
    return Response.json({ error: "Could not create member" }, { status: 500 });
  }

  if (!member.stripeCustomerId) {
    return Response.json(
      { error: "No Stripe customer found. Subscribe to a plan first." },
      { status: 400 },
    );
  }

  const stripe = getStripe();
  // Validate the stored customer exists in the current Stripe mode
  try {
    await stripe.customers.retrieve(member.stripeCustomerId);
  } catch {
    console.warn(
      "[portal] Stored customer invalid (mode mismatch?):",
      member.stripeCustomerId,
    );
    return Response.json(
      {
        error:
          "Your Stripe customer record is invalid. Please subscribe again to refresh it.",
      },
      { status: 400 },
    );
  }

  const session = await stripe.billingPortal.sessions.create({
    customer: member.stripeCustomerId,
    return_url: `${process.env.NEXT_PUBLIC_APP_URL || "https://dao.fwtx.city"}/billing`,
  });

  return Response.json({ url: session.url });
}
