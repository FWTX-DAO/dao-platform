import { Hono } from "hono";
import { serveLegacy } from "./http";
import type { Bindings } from "../procedures";
import { POST as ethereum_personal_sign } from "@core/platform/http/ethereum/personal-sign";
import { POST as solana_sign_message } from "@core/platform/http/solana/sign-message";
import { POST as verify } from "@core/platform/http/verify";
import { POST as subscriptions_checkout } from "@core/platform/http/subscriptions/checkout";
import { POST as subscriptions_portal } from "@core/platform/http/subscriptions/portal";
import { POST as webhooks_stripe } from "@core/platform/http/webhooks/stripe";

const api = new Hono<{ Bindings: Bindings }>();
api.post("/ethereum/personal-sign", (ctx) =>
  serveLegacy(ctx, ethereum_personal_sign),
);
api.post("/solana/sign-message", (ctx) =>
  serveLegacy(ctx, solana_sign_message),
);
api.post("/verify", (ctx) => serveLegacy(ctx, verify));
api.post("/subscriptions/checkout", (ctx) =>
  serveLegacy(ctx, subscriptions_checkout),
);
api.post("/subscriptions/portal", (ctx) =>
  serveLegacy(ctx, subscriptions_portal),
);
api.post("/webhooks/stripe", (ctx) => serveLegacy(ctx, webhooks_stripe));
export default api;
