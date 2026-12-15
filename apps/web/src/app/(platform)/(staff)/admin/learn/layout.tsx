import { redirect } from "next/navigation";
import { getPlatformClient } from "@/app/_lib/platform-server";

export default async function LearnStaffLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await (await getPlatformClient()).identity.me({});
  if (!actor.reviewLearning) redirect("/home");
  return children;
}
