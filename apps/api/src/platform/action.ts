import { PrivyClient } from "@privy-io/node";
import { ORPCError, type InferSchemaOutput } from "@orpc/server";
import { z } from "zod";
import {
  createActionContext,
  resolveSession,
  AccessRedirect,
  type ActionContext,
} from "@core/platform/session";
import { publicProcedure, type RequestContext } from "../procedures";

export function requestActions(ctx: RequestContext) {
  return createActionContext(async () => {
    const token = /^Bearer ([^\s,]+)$/i.exec(
      ctx.request.headers.get("authorization") ?? "",
    )?.[1];
    if (!token) return null;
    const claims = await ctx.verify(token).catch(() => null);
    if (!claims || !claims.user_id.startsWith("did:privy:")) return null;
    return resolveSession(
      claims,
      new PrivyClient({
        appId: ctx.env.NEXT_PUBLIC_PRIVY_APP_ID,
        appSecret: ctx.env.PRIVY_APP_SECRET,
      }),
    );
  });
}

export function platformAction<S extends z.ZodType, R>(
  schema: S,
  run: (ctx: ActionContext, input: InferSchemaOutput<S>) => Promise<R>,
) {
  return publicProcedure.input(schema).handler(async ({ context, input }) => {
    const ctx = requestActions(context);
    try {
      const value = await run(ctx, input);
      return { value, paths: [...ctx.paths], clearReferral: ctx.clearReferral };
    } catch (error) {
      if (error instanceof AccessRedirect)
        throw new ORPCError(
          error.statusCode === 401 ? "UNAUTHORIZED" : "FORBIDDEN",
          { data: { redirect: error.path } },
        );
      throw error;
    }
  });
}
