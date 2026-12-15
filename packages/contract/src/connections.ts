import { z } from "zod";
import { slug } from "./learning";
export const provider = z.enum(["talent", "github"]);
export const confirm = z.discriminatedUnion("provider", [
  z.strictObject({ provider: z.literal("talent"), profileId: z.uuid() }),
  z.strictObject({
    provider: z.literal("github"),
    subject: z.string().min(1).max(255),
  }),
]);
export const status = z.object({
  talent: z.string().nullable(),
  github: z.string().nullable(),
  talentMatches: z.array(
    z.object({ id: z.uuid(), name: z.string(), email: z.string() }),
  ),
  githubMatches: z.array(
    z.object({ subject: z.string(), username: z.string() }),
  ),
});
export const profileInput = z.strictObject({ profileId: z.uuid() });
export const mapping = profileInput.extend({
  rawSkill: z.string().trim().min(1).max(2000),
  skillSlug: slug,
  name: z.string().trim().min(1).max(200),
});
export const review = z.object({
  memberId: z.string().nullable(),
  githubLinked: z.boolean(),
  active: z.boolean(),
  skills: z.array(z.string()),
  imported: z.array(slug),
  available: z.array(z.object({ slug, name: z.string() })),
});
export type ConnectionState = z.infer<typeof status>;
