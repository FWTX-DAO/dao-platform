export { BoardRoom } from "./boards/room";
import { mountMcp } from "./agents/mcp";
import { mountBoardSocket } from "./boards/routes";
import contentHttp from "./platform/content-http";
import accountHttp from "./platform/account-http";
import { Hono } from "hono";
import { RPCHandler } from "@orpc/server/fetch";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { OpenAPIGenerator } from "@orpc/openapi";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { withRequestDatabase } from "@core/database";
import { subscriptionsService } from "@services/subscriptions";
import { createTokenVerifier } from "@core/auth/token-verifier";
import { router } from "./router";
import type { Bindings, RequestContext } from "./procedures";

// The SDK caches rotating signing keys. No request or database handle enters this cache.
const verifiers = new WeakMap<
  Bindings,
  ReturnType<typeof createTokenVerifier>
>();
function verifier(env: Bindings) {
  let verify = verifiers.get(env);
  if (!verify) {
    verify = createTokenVerifier(
      env.NEXT_PUBLIC_PRIVY_APP_ID,
      env.PRIVY_APP_SECRET,
    );
    verifiers.set(env, verify);
  }
  return verify;
}

const rpc = new RPCHandler(router);
const rest = new OpenAPIHandler(router);
const generator = new OpenAPIGenerator({
  schemaConverters: [new ZodToJsonSchemaConverter()],
});
const api = new Hono<{ Bindings: Bindings }>();

mountMcp(api);
mountBoardSocket(api);
api.route("/api", accountHttp);
api.route("/api", contentHttp);
api.get("/health", (c) => c.json({ status: "ok" }));
api.get("/v1/openapi.json", async (c) =>
  c.json(
    await generator.generate(router, {
      info: { title: "Fort Worth DAO API", version: "1.0.0" },
      servers: [{ url: "." }],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "Privy JWT",
          },
        },
      },
      security: [{ bearerAuth: [] }],
    }),
  ),
);

for (const [prefix, handler] of [
  ["/rpc", rpc],
  ["/v1", rest],
] as const) {
  api.all(`${prefix}/*`, async (c) => {
    const connection = c.env.HYPERDRIVE?.connectionString;
    if (
      !connection ||
      !c.env.NEXT_PUBLIC_PRIVY_APP_ID ||
      !c.env.PRIVY_APP_SECRET
    )
      return c.json({ error: "API configuration unavailable" }, 503);
    return withRequestDatabase(connection, async (db) => {
      const context: RequestContext = {
        db,
        env: c.env,
        request: c.req.raw,
        verify: verifier(c.env),
      };
      const result = await handler.handle(c.req.raw, { prefix, context });
      if (!result.matched) return c.notFound();
      result.response.headers.set("cache-control", "private, no-store");
      return result.response;
    });
  });
}

// Webhooks keep billing current. This daily pass repairs any delivery Stripe gave up on.
export default Object.assign(api, {
  async scheduled(_controller: unknown, env: Bindings) {
    const connection = env.HYPERDRIVE?.connectionString;
    if (!connection || !process.env.STRIPE_SECRET_KEY) return;
    await withRequestDatabase(connection, () =>
      subscriptionsService.reconcile(),
    );
  },
});
