import { sql } from "drizzle-orm";
import type { Database } from "@core/database";
import { awardPoints } from "@core/database/points";
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@core/errors";
import type { PlatformAccess } from "@core/access";
import { generateId } from "@utils/id-generator";
import { getVerifiedEmail } from "@utils/verified-email";
import { status, review } from "../../../contract/src/connections";
import type { z } from "zod";
import type { confirm, mapping } from "../../../contract/src/connections";

type Actor = Pick<PlatformAccess, "memberId" | "active" | "admin">;
type Proof = {
  emails: string[];
  github: { subject: string; username: string }[];
};
export function providerProof(
  expectedDid: string,
  user: {
    id: string;
    linked_accounts: readonly {
      type: string;
      email?: string | null;
      address?: string;
      verified_at?: number;
      subject?: string;
      username?: string | null;
    }[];
  },
): Proof {
  if (user.id !== expectedDid) throw new ForbiddenError();
  return {
    emails: [
      ...new Set(
        user.linked_accounts.flatMap(
          (account) => getVerifiedEmail([account]) ?? [],
        ),
      ),
    ],
    github: user.linked_accounts.flatMap((a) =>
      a.type === "github_oauth" &&
      a.verified_at &&
      a.verified_at > 0 &&
      a.subject
        ? [{ subject: a.subject, username: a.username ?? a.subject }]
        : [],
    ),
  };
}
export async function connectionStatus(
  db: Database,
  actor: Actor,
  proof: Proof,
) {
  if (!actor.active) throw new ForbiddenError();
  const links = (
    await db.execute<{ provider: string; subject: string }>(
      sql`SELECT provider,subject FROM public.member_identities WHERE member_id=${actor.memberId}`,
    )
  ).rows;
  const talentMatches = proof.emails.length
    ? (
        await db.execute(sql`SELECT id,full_name AS name,email FROM talent.profiles WHERE status='verified'
    AND lower(email) IN (${sql.join(
      proof.emails.map((email) => sql`${email}`),
      sql`,`,
    )}) ORDER BY created_at,id`)
      ).rows
    : [];
  return status.parse({
    talent: links.find((l) => l.provider === "talent")?.subject ?? null,
    github: links.find((l) => l.provider === "github")?.subject ?? null,
    talentMatches,
    githubMatches: proof.github,
  });
}
export async function confirmConnection(
  db: Database,
  actor: Actor,
  proof: Proof,
  input: z.infer<typeof confirm>,
) {
  if (!actor.active) throw new ForbiddenError();
  return db.transaction(async (tx) => {
    let subject: string;
    if (input.provider === "github") {
      if (!proof.github.some((g) => g.subject === input.subject))
        throw new ForbiddenError("Verify this GitHub account in Privy first");
      subject = input.subject;
    } else {
      const match =
        proof.emails.length &&
        (
          await tx.execute<{
            id: string;
          }>(sql`SELECT id FROM talent.profiles WHERE id=${input.profileId}::uuid AND status='verified'
       AND lower(email) IN (${sql.join(
         proof.emails.map((email) => sql`${email}`),
         sql`,`,
       )})`)
        ).rows[0];
      if (!match)
        throw new ForbiddenError("A matching verified email is required");
      subject = match.id;
    }
    const inserted =
      await tx.execute(sql`INSERT INTO public.member_identities(id,member_id,provider,subject)
     VALUES(${generateId()},${actor.memberId},${input.provider},${subject}) ON CONFLICT DO NOTHING RETURNING id`);
    if (!inserted.rows.length)
      throw new AppError(409, "This provider is already connected");
    return { connected: true };
  });
}

export async function reviewProfile(
  db: Database,
  actor: Actor,
  profileId: string,
) {
  if (!actor.active || !actor.admin) throw new ForbiddenError();
  const row = (
    await db.execute<{
      id: string;
      member_id: string | null;
      skills: string[];
      active: boolean;
      github: boolean;
    }>(sql`SELECT p.id,t.member_id,p.skills,p.status='verified' AS active,
   EXISTS(SELECT 1 FROM public.member_identities g WHERE g.member_id=t.member_id AND g.provider='github') AS github
   FROM talent.profiles p LEFT JOIN public.member_identities t ON t.provider='talent' AND t.subject=p.id::text WHERE p.id=${profileId}::uuid`)
  ).rows[0];
  if (!row) throw new NotFoundError("Talent profile");
  const available = (
    await db.execute(
      sql`SELECT slug,name FROM public.skills ORDER BY name,slug`,
    )
  ).rows;
  const imported = (
    await db.execute<{ skill_slug: string }>(
      sql`SELECT skill_slug FROM public.member_skills WHERE member_id=${row.member_id} AND source_key=${"talent:" + profileId} ORDER BY skill_slug`,
    )
  ).rows.map((s) => s.skill_slug);
  return review.parse({
    memberId: row.member_id,
    githubLinked: row.github,
    active: row.active,
    skills: row.skills,
    available,
    imported,
  });
}
export async function importSkill(
  db: Database,
  actor: Actor,
  input: z.infer<typeof mapping>,
) {
  if (!actor.active || !actor.admin) throw new ForbiddenError();
  return db.transaction(async (tx) => {
    const profile = (
      await tx.execute<{
        member_id: string;
        skills: string[];
      }>(sql`SELECT i.member_id,p.skills FROM talent.profiles p
     JOIN public.member_identities i ON i.provider='talent' AND i.subject=p.id::text
     JOIN public.members m ON m.id=i.member_id AND m.status='active' AND (m.expires_at IS NULL OR m.expires_at>now())
     WHERE p.id=${input.profileId}::uuid AND p.status='verified' FOR SHARE OF i`)
    ).rows[0];
    if (!profile)
      throw new ValidationError(
        "An active member must confirm the Talent profile first",
      );
    if (!profile.skills.includes(input.rawSkill))
      throw new ValidationError("Select a skill from the Talent submission");
    await tx.execute(
      sql`INSERT INTO public.skills(slug,name) VALUES(${input.skillSlug},${input.name}) ON CONFLICT(slug) DO NOTHING`,
    );
    const sourceKey = "talent:" + input.profileId;
    const inserted =
      await tx.execute(sql`INSERT INTO public.member_skills(member_id,skill_slug,source_key)
     VALUES(${profile.member_id},${input.skillSlug},${sourceKey}) ON CONFLICT DO NOTHING RETURNING skill_slug`);
    if (inserted.rows.length)
      await awardPoints(tx, {
        memberId: profile.member_id,
        kind: "talent_skill_imported",
        points: 0,
        sourceKey: sourceKey + ":skill:" + input.skillSlug,
        resourceType: "talent",
        resourceId: input.profileId,
        metadata: {
          reviewerMemberId: actor.memberId,
          rawSkill: input.rawSkill,
          skillSlug: input.skillSlug,
        },
      });
    return { imported: inserted.rows.length === 1 };
  });
}
