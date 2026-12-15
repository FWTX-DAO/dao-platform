import { cookies } from "next/headers";
import { cache } from "react";
import { redirect } from "next/navigation";
import { PrivyClient } from "@privy-io/node";
import { getPreferredEthWalletFromAccounts } from "@utils/wallet";
import {
  getOrCreateUser,
  syncWalletAddress,
} from "@core/database/queries/users";
import { getPlatformAccess } from "@core/access";
import { getVerifiedEmail } from "@utils/verified-email";

const privy = new PrivyClient({
  appId: process.env.NEXT_PUBLIC_PRIVY_APP_ID!,
  appSecret: process.env.PRIVY_APP_SECRET!,
});

export const getAuthUser = cache(async () => {
  const token = (await cookies()).get("privy-token")?.value;
  if (!token) return null;
  try {
    const claims = await privy.utils().auth().verifyAccessToken(token);
    const privyUser = await privy.users()._get(claims.user_id);
    const verifiedEmail = getVerifiedEmail(privyUser.linked_accounts);
    const user = await getOrCreateUser(claims.user_id);
    const wallet = getPreferredEthWalletFromAccounts(privyUser.linked_accounts);
    if (wallet?.address) {
      await syncWalletAddress(user.id, wallet.address).catch(() => {
        console.error("[auth] wallet sync failed");
      });
    }
    return { claims, user, verifiedEmail, walletAddress: wallet?.address };
  } catch (err) {
    // Log non-token errors (token expiry is expected, DB errors are not)
    const isTokenError =
      err instanceof Error &&
      (err.message.includes("jwt") ||
        err.message.includes("token") ||
        err.message.includes("expired"));
    if (!isTokenError) {
      console.error("[auth] getAuthUser failed:", err);
    }
    return null;
  }
});

export const accessForUser = cache(getPlatformAccess);

export async function requireAuth() {
  const auth = await getAuthUser();
  if (!auth) redirect("/");
  const access = await accessForUser(auth.user.id);
  if (access && !access.active) redirect("/account-status");
  return auth;
}

export async function requireMemberArea() {
  const auth = await requireAuth();
  if (!(await accessForUser(auth.user.id))?.memberArea) redirect("/learn");
  return auth;
}

export async function isUserAdmin(userId: string) {
  return (await accessForUser(userId))?.admin ?? false;
}

export async function requireAdmin() {
  const auth = await requireAuth();
  if (!(await isUserAdmin(auth.user.id))) redirect("/home");
  return { ...auth, isAdmin: true as const };
}

export async function checkAdmin() {
  const auth = await requireAuth();
  return { ...auth, isAdmin: await isUserAdmin(auth.user.id) };
}

export async function hasActiveMembership(userId: string) {
  return (await accessForUser(userId))?.memberArea ?? false;
}
