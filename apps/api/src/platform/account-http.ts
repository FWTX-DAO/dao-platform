import { Hono } from "hono";
import { serveLegacy } from "./http";
import type { Bindings } from "../procedures";
import { POST as signEthereumMessage } from "@core/platform/http/ethereum/personal-sign";
import { POST as signSolanaMessage } from "@core/platform/http/solana/sign-message";
import { POST as verify } from "@core/platform/http/verify";
import { POST as createCheckout } from "@core/platform/http/subscriptions/checkout";
import { POST as createPortal } from "@core/platform/http/subscriptions/portal";
import { POST as receiveStripeEvent } from "@core/platform/http/webhooks/stripe";

const api = new Hono<{ Bindings: Bindings }>();
api.post("/ethereum/personal-sign", (ctx) =>
  serveLegacy(ctx, signEthereumMessage),
);
api.post("/solana/sign-message", (ctx) => serveLegacy(ctx, signSolanaMessage));
api.post("/verify", (ctx) => serveLegacy(ctx, verify));
api.post("/subscriptions/checkout", (ctx) => serveLegacy(ctx, createCheckout));
api.post("/subscriptions/portal", (ctx) => serveLegacy(ctx, createPortal));
api.post("/webhooks/stripe", (ctx) => serveLegacy(ctx, receiveStripeEvent));
export default api;
