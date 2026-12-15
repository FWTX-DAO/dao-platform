import type { CompleteOnboardingInput } from "@services/members/types";

export type OnboardingInput = CompleteOnboardingInput & {
  username: string;
  referralCode?: string;
  walletAddress?: string;
};
