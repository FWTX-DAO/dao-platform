import type { ActionContext } from "../session";

export async function verifySession(ctx: ActionContext) {
  const auth = await ctx.getAuthUser();
  if (!auth) return { authenticated: false, user: null };
  return { authenticated: true, user: auth.user };
}

export async function getCurrentUser(ctx: ActionContext) {
  const auth = await ctx.getAuthUser();
  return auth?.user ?? null;
}
