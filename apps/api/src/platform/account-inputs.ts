import { z } from "zod";
import {
  UpdateProfileSchema,
  CompleteOnboardingSchema,
} from "@services/members/types";
export const memberProfileInput = UpdateProfileSchema.extend({
  username: z.string().optional(),
  bio: z.string().optional(),
  avatarUrl: z.string().optional(),
}).strict();
export const onboardingInput = CompleteOnboardingSchema.extend({
  username: z.string(),
  referralCode: z.string().optional(),
  walletAddress: z.string().optional(),
}).strict();
