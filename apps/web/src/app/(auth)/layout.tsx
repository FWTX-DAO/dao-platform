import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthUser } from "@/app/_lib/auth";
import { hasCompletedOnboarding } from "@utils/onboarding";

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await getAuthUser();

  if (!auth) {
    redirect("/");
  }

  // Members who finished onboarding don't need it again. The action that finishes
  // it also re-renders this layout; redirecting then would close the form before
  // it can show the passport, return to check-in, or open checkout.
  const finishing = (await headers()).has("next-action");
  if (
    !finishing &&
    hasCompletedOnboarding(auth.user.username, auth.member, auth.verifiedEmail)
  ) {
    redirect("/home");
  }

  return <>{children}</>;
}
