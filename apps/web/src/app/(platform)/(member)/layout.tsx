import { requireMemberArea } from "@/app/_lib/auth";
export default async function MemberLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireMemberArea();
  return children;
}
