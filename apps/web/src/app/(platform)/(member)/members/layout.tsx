import { PaidMembersOnly } from "../_components/paid-members-only";

export default function MembersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PaidMembersOnly feature="The member directory">{children}</PaidMembersOnly>
  );
}
