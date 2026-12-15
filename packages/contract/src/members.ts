import { z } from "zod";

export const memberStanding = z.enum(["member", "observer"]);
export type MemberStanding = z.infer<typeof memberStanding>;
export const memberDirectorySort = z.enum(["points", "name", "joined"]);

export const memberDirectoryInput = z.strictObject({
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.number().int().min(10).max(100).default(25),
  query: z.string().trim().max(120).default(""),
  standing: z.enum(["all", "member", "observer"]).default("all"),
  sort: memberDirectorySort.default("points"),
  descending: z.boolean().default(true),
});
export type MemberDirectoryInput = z.input<typeof memberDirectoryInput>;

export const memberDirectoryRow = z.object({
  id: z.string(),
  username: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  jobTitle: z.string().nullable(),
  employer: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  industry: z.string().nullable(),
  bio: z.string().nullable(),
  skills: z.unknown(),
  civicInterests: z.unknown(),
  availability: z.string().nullable(),
  linkedinUrl: z.string().nullable(),
  twitterUrl: z.string().nullable(),
  githubUrl: z.string().nullable(),
  websiteUrl: z.string().nullable(),
  walletAddress: z.string().nullable(),
  contributionPoints: z.number(),
  votingPower: z.number(),
  joinedAt: z.string(),
  standing: memberStanding,
  tierDisplayName: z.string().nullable(),
  highestRole: z.string(),
  roleNames: z.array(z.string()),
});
export type MemberDirectoryRow = z.infer<typeof memberDirectoryRow>;

export const memberDirectoryPage = z.object({
  rows: z.array(memberDirectoryRow),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  counts: z.object({
    all: z.number().int(),
    member: z.number().int(),
    observer: z.number().int(),
  }),
});
export type MemberDirectoryPage = z.infer<typeof memberDirectoryPage>;
