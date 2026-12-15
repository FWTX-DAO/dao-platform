import { PaidMembersOnly } from "../_components/paid-members-only";

export default function ActivityLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PaidMembersOnly feature="Community activity">{children}</PaidMembersOnly>
  );
}
