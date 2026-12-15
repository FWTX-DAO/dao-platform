import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getPlatformClient } from "./platform-server";

export const getAuthUser = cache(async () => {
  if (!(await cookies()).get("privy-token")) return null;
  return (await getPlatformClient()).account.session({});
});
export const accessForUser = cache(async (userId: string) => {
  const auth = await getAuthUser();
  return auth?.user.id === userId ? auth.access : null;
});
export async function requireAuth() {
  const auth = await getAuthUser();
  if (!auth) redirect("/");
  if (auth.access && !auth.access.active) redirect("/account-status");
  return auth;
}
export async function requireMemberArea() {
  const auth = await requireAuth();
  if (!auth.access?.memberArea) redirect("/learn");
  return auth;
}
export async function isUserAdmin(userId: string) {
  return (await accessForUser(userId))?.admin ?? false;
}
export async function requireAdmin() {
  const auth = await requireAuth();
  if (!auth.access?.admin) redirect("/home");
  return { ...auth, isAdmin: true as const };
}
export async function checkAdmin() {
  const auth = await requireAuth();
  return { ...auth, isAdmin: !!auth.access?.admin };
}
export async function hasActiveMembership(userId: string) {
  return (await accessForUser(userId))?.memberArea ?? false;
}
