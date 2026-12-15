import { ORPCError } from "@orpc/client";
import { redirect, unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { REFERRAL_COOKIE } from "@utils/referrals";
import { getPlatformClient } from "./platform-server";

type PlatformClient = Awaited<ReturnType<typeof getPlatformClient>>;
type ActionCall<T> = (client: PlatformClient) => Promise<{
  value: T;
  paths: string[];
  clearReferral: boolean;
}>;
export async function runPlatformAction<T>(call: ActionCall<T>): Promise<T> {
  try {
    const result = await call(await getPlatformClient());
    for (const path of result.paths) revalidatePath(path);
    if (result.clearReferral) (await cookies()).delete(REFERRAL_COOKIE);
    return result.value;
  } catch (error) {
    if (error instanceof ORPCError) {
      const destination = error.data?.redirect;
      if (["/", "/home", "/learn", "/account-status"].includes(destination))
        redirect(destination);
    }
    throw error;
  }
}

export async function runPlatformMutation<T>(call: ActionCall<T>) {
  try {
    return await runPlatformAction(call);
  } catch (error) {
    unstable_rethrow(error);
    const message =
      error instanceof ORPCError && error.code === "BAD_REQUEST"
        ? "Check the submitted details and try again."
        : "An unexpected error occurred";
    return { success: false as const, error: message };
  }
}
