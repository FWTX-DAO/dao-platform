import { PrivyClient, type VerifyAccessTokenResponse } from "@privy-io/node";
import { eq } from "drizzle-orm";
import { db, members } from "@core/database";
import {
  getOrCreateUser,
  syncWalletAddress,
} from "@core/database/queries/users";
import { getPlatformAccess } from "@core/access";
import { getVerifiedEmail } from "@utils/verified-email";
import { getPreferredEthWalletFromAccounts } from "@utils/wallet";
import { AppError } from "@core/errors";

export class AccessRedirect extends AppError {
  constructor(
    public readonly path: "/" | "/account-status" | "/learn" | "/home",
  ) {
    super(
      path === "/" ? 401 : 403,
      path === "/" ? "Authentication required" : "Access denied",
    );
    Object.setPrototypeOf(this, AccessRedirect.prototype);
  }
}

export async function resolveSession(
  claims: VerifyAccessTokenResponse,
  privy: PrivyClient,
) {
  const providerUser = await privy.users()._get(claims.user_id);
  const verifiedEmail = getVerifiedEmail(providerUser.linked_accounts);
  const user = await getOrCreateUser(claims.user_id);
  const walletAddress = getPreferredEthWalletFromAccounts(
    providerUser.linked_accounts,
  )?.address;
  if (walletAddress)
    await syncWalletAddress(user.id, walletAddress).catch(() =>
      console.error("[auth] wallet sync failed"),
    );
  const [access, [member]] = await Promise.all([
    getPlatformAccess(user.id),
    db.select().from(members).where(eq(members.userId, user.id)).limit(1),
  ]);
  return { claims, user, verifiedEmail, walletAddress, access, member };
}
export type AccountSession = Awaited<ReturnType<typeof resolveSession>>;

export function createActionContext(
  session: () => Promise<AccountSession | null>,
) {
  let pending: Promise<AccountSession | null> | undefined;
  const paths = new Set<string>();
  const getAuthUser = () => (pending ??= session());
  async function requireAuth() {
    const auth = await getAuthUser();
    if (!auth) throw new AccessRedirect("/");
    if (auth.access && !auth.access.active)
      throw new AccessRedirect("/account-status");
    return auth;
  }
  return {
    getAuthUser,
    requireAuth,
    async requireAdmin() {
      const auth = await requireAuth();
      if (!auth.access?.admin) throw new AccessRedirect("/home");
      return { ...auth, isAdmin: true };
    },
    async requireMemberArea() {
      const auth = await requireAuth();
      if (!auth.access?.memberArea) throw new AccessRedirect("/learn");
      return auth;
    },
    /** Paid, active members and admins may see other members. */
    async requirePaidMember() {
      const auth = await requireAuth();
      if (!auth.access?.paidTier && !auth.access?.admin)
        throw new AccessRedirect("/home");
      return auth;
    },
    async isUserAdmin(userId: string) {
      const auth = await getAuthUser();
      return auth?.user.id === userId && !!auth.access?.admin;
    },
    revalidatePath(path: string) {
      paths.add(path);
    },
    paths,
    clearReferral: false,
  };
}
export type ActionContext = ReturnType<typeof createActionContext>;
