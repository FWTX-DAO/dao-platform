import Link from "next/link";
import { Lock } from "lucide-react";
import { requireAuth } from "@/app/_lib/auth";

/** Shows its children to paid members and admins; others see an upgrade prompt. */
export async function PaidMembersOnly({
  children,
  feature,
}: {
  children: React.ReactNode;
  feature: string;
}) {
  const auth = await requireAuth();
  if (auth.access?.paidTier || auth.access?.admin) return children;
  return (
    <section className="mx-auto max-w-md py-16 text-center text-dao-charcoal">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-dao-warm">
        <Lock aria-hidden className="size-5 text-dao-gold-muted" />
      </span>
      <h1 className="mt-5 font-display text-4xl">Members only</h1>
      <p className="mt-3 text-pretty text-gray-600">
        {feature} is open to paid members. Upgrade your membership to browse and
        connect with other DAO members.
      </p>
      <Link
        href="/billing"
        className="mt-6 inline-flex rounded-md bg-dao-dark px-4 py-2 text-sm font-semibold text-white hover:bg-dao-surface"
      >
        See membership plans
      </Link>
    </section>
  );
}
