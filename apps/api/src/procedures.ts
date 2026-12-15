/// <reference path="../bindings.d.ts" />
/// <reference path="../runtime.d.ts" />
import { os, ORPCError } from "@orpc/server";
import type { Actor } from "@dao/contract/identity";
import { eq } from "drizzle-orm";
import { users, type Database } from "@core/database";
import { AppError } from "@core/errors";
import { getPlatformAccess } from "@core/access";
import { createTokenVerifier } from "@core/auth/token-verifier";

export type Bindings = Omit<PlatformWorkerEnv, "HYPERDRIVE"> & {
  API_KEY_PEPPER?: string;
  HYPERDRIVE: Pick<PlatformWorkerEnv["HYPERDRIVE"], "connectionString">;
};

export interface RequestContext {
  request: Request;
  env: Bindings;
  db: Database;
  verify: ReturnType<typeof createTokenVerifier>;
}

const errorsByStatus: Record<number, string> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  429: "TOO_MANY_REQUESTS",
};

export const publicProcedure = os
  .$context<RequestContext>()
  .use(async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      if (error instanceof AppError && errorsByStatus[error.statusCode])
        throw new ORPCError(errorsByStatus[error.statusCode]!, {
          status: error.statusCode,
          message: error.message,
        });
      throw error;
    }
  });

export const authenticatedProcedure = publicProcedure.use(
  async ({ context, next }) => {
    const token = /^Bearer ([^\s,]+)$/i.exec(
      context.request.headers.get("authorization") ?? "",
    )?.[1];
    if (!token) throw new ORPCError("UNAUTHORIZED");
    const claims = await context.verify(token).catch(() => {
      throw new ORPCError("UNAUTHORIZED");
    });
    if (!claims.user_id.startsWith("did:privy:"))
      throw new ORPCError("UNAUTHORIZED");
    return next({ context: { claims } });
  },
);

export const activeMemberProcedure = authenticatedProcedure.use(
  async ({ context, next }) => {
    const did = context.claims.user_id;
    const [user] = await context.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.privyDid, did))
      .limit(1);
    const access = user && (await getPlatformAccess(user.id, context.db));
    if (!access?.active) throw new ORPCError("FORBIDDEN");
    const actor: Actor = { ...access, privyDid: did };
    return next({ context: { actor } });
  },
);

export const memberAreaProcedure = activeMemberProcedure.use(
  ({ context, next }) => {
    if (!context.actor.memberArea) throw new ORPCError("FORBIDDEN");
    return next();
  },
);

export const adminProcedure = activeMemberProcedure.use(({ context, next }) => {
  if (!context.actor.admin) throw new ORPCError("FORBIDDEN");
  return next();
});

export const learningReviewerProcedure = activeMemberProcedure.use(
  ({ context, next }) => {
    if (!context.actor.reviewLearning) throw new ORPCError("FORBIDDEN");
    return next();
  },
);
