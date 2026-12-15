import type { Context } from "hono";
import { withRequestDatabase } from "@core/database";
import { AccessRedirect } from "@core/platform/session";
import { createTokenVerifier } from "@core/auth/token-verifier";
import type { Bindings, RequestContext } from "../procedures";

export async function serveLegacy(
  ctx: Context<{ Bindings: Bindings }>,
  handler: (request: Request, context: RequestContext) => Promise<Response>,
) {
  if (!ctx.env.HYPERDRIVE?.connectionString)
    return ctx.json({ error: "Database unavailable" }, 503);
  return withRequestDatabase(
    ctx.env.HYPERDRIVE.connectionString,
    async (db) => {
      try {
        const response = await handler(ctx.req.raw, {
          env: ctx.env,
          request: ctx.req.raw,
          db,
          verify: createTokenVerifier(
            ctx.env.NEXT_PUBLIC_PRIVY_APP_ID,
            ctx.env.PRIVY_APP_SECRET,
          ),
        });
        response.headers.set("cache-control", "no-store");
        return response;
      } catch (e) {
        if (e instanceof AccessRedirect)
          return Response.json({ error: e.message }, { status: e.statusCode });
        throw e;
      }
    },
  );
}
