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

  // If member already completed onboarding, send them to the dashboard
  const member = auth.member;

  if (hasCompletedOnboarding(auth.user.username, member, auth.verifiedEmail)) {
    redirect("/home");
  }

  return <>{children}</>;
}
