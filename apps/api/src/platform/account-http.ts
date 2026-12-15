import { Hono } from "hono";
import { serveLegacy } from "./http";
import type { Bindings } from "../procedures";
import { POST as signEthereumMessage } from "@core/platform/http/ethereum/personal-sign";
import { POST as signSolanaMessage } from "@core/platform/http/solana/sign-message";
import { POST as verify } from "@core/platform/http/verify";
import { POST as createCheckout } from "@core/platform/http/subscriptions/checkout";
import { POST as createPortal } from "@core/platform/http/subscriptions/portal";
import { POST as receiveStripeEvent } from "@core/platform/http/webhooks/stripe";
import { portalProviderOrigin } from "@core/platform/provider-origin";

const api = new Hono<{ Bindings: Bindings }>();
// An existing portal can keep its wallet signer in its original secret store.
// The destination uses the same Privy token and wallet ownership checks.
function walletHandler(
  path: string,
  local: (request: Request) => Promise<Response>,
) {
  return async (request: Request) => {
    const origin = portalProviderOrigin();
    if (!origin) return local(request);
    const authorization = request.headers.get("authorization");
    if (!authorization)
      return Response.json({ error: "Missing auth token." }, { status: 401 });
    const response = await fetch(new URL(path, origin), {
      method: "POST",
      redirect: "error",
      headers: { authorization, "content-type": "application/json" },
      body: await request.arrayBuffer(),
    });
    return new Response(response.body, {
      status: response.status,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
    });
  };
}
api.post("/ethereum/personal-sign", (ctx) =>
  serveLegacy(
    ctx,
    walletHandler("/api/providers/ethereum/personal-sign", signEthereumMessage),
  ),
);
api.post("/solana/sign-message", (ctx) =>
  serveLegacy(
    ctx,
    walletHandler("/api/providers/solana/sign-message", signSolanaMessage),
  ),
);
api.post("/verify", (ctx) => serveLegacy(ctx, verify));
api.post("/subscriptions/checkout", (ctx) => serveLegacy(ctx, createCheckout));
api.post("/subscriptions/portal", (ctx) => serveLegacy(ctx, createPortal));
api.post("/webhooks/stripe", (ctx) => serveLegacy(ctx, receiveStripeEvent));
export default api;
