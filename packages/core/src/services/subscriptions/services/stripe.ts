import Stripe from "stripe";

let client: Stripe | null = null;

/** One Stripe client per isolate for checkout, portal, webhooks and reconciliation. */
export function getStripe(): Stripe {
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY!, {
    apiVersion: "2026-09-30.endive",
    httpClient: Stripe.createFetchHttpClient(),
  });
  return client;
}

export const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : value?.id;
