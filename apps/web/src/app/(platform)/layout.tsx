import { redirect } from "next/navigation";
import { accessForUser, getAuthUser } from "@/app/_lib/auth";
import { hasCompletedOnboarding } from "@utils/onboarding";
import { PlatformShell } from "./_components/platform-shell";

export default async function PlatformLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await getAuthUser();

  if (!auth) {
    redirect("/");
  }

  const access = await accessForUser(auth.user.id);
  if (access && !access.active) redirect("/account-status");

  const member = auth.member;

  if (!hasCompletedOnboarding(auth.user.username, member, auth.verifiedEmail)) {
    redirect("/onboarding");
  }

  return (
    <PlatformShell
      memberArea={access?.memberArea ?? false}
      paidMember={!!(access?.paidTier || access?.admin)}
      admin={access?.admin ?? false}
      reviewLearning={access?.reviewLearning ?? false}
    >
      {children}
    </PlatformShell>
  );
}
