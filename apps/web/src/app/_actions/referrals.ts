"use server";

import { requireMemberArea } from "@/app/_lib/auth";
import { referralsRepository } from "@services/referrals";

export async function getReferralSummary() {
  const { user } = await requireMemberArea();
  return referralsRepository.getSummary(user.id);
}
