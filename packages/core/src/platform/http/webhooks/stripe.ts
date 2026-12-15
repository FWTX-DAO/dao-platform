import Stripe from "stripe";
import { subscriptionsService } from "@services/subscriptions";

let _stripe: Stripe | null = null;
function getStripe() {
  if (!_stripe)
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
      apiVersion: "2026-09-30.endive",
    });
  return _stripe;
}

export async function POST(request: Request) {
  // Stripe grants each registered endpoint its own signing secret during cutover.
  const secrets = [
    process.env.STRIPE_WEBHOOK_SECRET,
    process.env.STRIPE_LEGACY_WEBHOOK_SECRET,
  ].filter((secret): secret is string => !!secret);

  const sig = request.headers.get("stripe-signature");
  if (!sig) {
    return Response.json(
      { error: "Missing stripe-signature header" },
      { status: 400 },
    );
  }

  const stripe = getStripe();
  const rawBody = await request.text();
  let event: Stripe.Event | undefined;
  for (const secret of secrets) {
    try {
      event = await stripe.webhooks.constructEventAsync(rawBody, sig, secret);
      break;
    } catch {
      // An event can be delivered by either registered endpoint during rollout.
    }
  }
  if (!event)
    return Response.json(
      { error: "Webhook signature verification failed" },
      { status: 400 },
    );

  try {
    await subscriptionsService.updateFromWebhook(event);
  } catch (err) {
    console.error("Error processing Stripe webhook:", err);
    return Response.json(
      { error: "Webhook processing failed" },
      { status: 500 },
    );
  }

  return Response.json({ received: true });
}
