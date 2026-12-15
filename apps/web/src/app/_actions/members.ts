"use server";

import {
  runPlatformAction,
  runPlatformMutation,
} from "@/app/_lib/platform-action";
import type { OnboardingInput } from "@services/members/services/onboarding.service";

export async function listMembers() {
  return runPlatformAction((client) => client.account.members.listMembers({}));
}

export async function getMemberProfile() {
  return runPlatformAction((client) =>
    client.account.members.getMemberProfile({}),
  );
}

export async function updateMemberProfile(data: Record<string, unknown>) {
  return runPlatformMutation((client) =>
    client.account.members.updateMemberProfile({ data }),
  );
}

export async function getMemberStats() {
  return runPlatformAction((client) =>
    client.account.members.getMemberStats({}),
  );
}

export async function completeOnboarding(data: OnboardingInput) {
  return runPlatformMutation((client) =>
    client.account.members.completeOnboarding({ data }),
  );
}

export async function searchMembers(filters: {
  city?: string;
  industry?: string;
  availability?: string;
  search?: string;
  limit?: number;
  offset?: number;
}) {
  return runPlatformAction((client) =>
    client.account.members.searchMembers({ filters }),
  );
}

export async function verifyWallet(data: {
  walletAddress: string;
  signature: string;
  message: string;
}) {
  return runPlatformMutation((client) =>
    client.account.members.verifyWallet({ data }),
  );
}

export async function disconnectWallet() {
  return runPlatformMutation((client) =>
    client.account.members.disconnectWallet({}),
  );
}

export async function getWalletVerifyMessage(walletAddress: string) {
  return runPlatformAction((client) =>
    client.account.members.getWalletVerifyMessage({ walletAddress }),
  );
}

export async function backfillWallets() {
  return runPlatformMutation((client) =>
    client.account.members.backfillWallets({}),
  );
}
