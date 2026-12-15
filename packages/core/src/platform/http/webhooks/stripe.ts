import type Stripe from "stripe";
import { getStripe, subscriptionsService } from "@services/subscriptions";

export async function POST(request: Request) {
  const sig = request.headers.get("stripe-signature");
  if (!sig) {
    return Response.json(
      { error: "Missing stripe-signature header" },
      { status: 400 },
    );
  }

  let event: Stripe.Event;
  try {
    event = await getStripe().webhooks.constructEventAsync(
      await request.text(),
      sig,
      process.env.STRIPE_WEBHOOK_SECRET!,
    );
  } catch {
    return Response.json(
      { error: "Webhook signature verification failed" },
      { status: 400 },
    );
  }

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
