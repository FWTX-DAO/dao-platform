import type { Client } from "pg";
import { generateId } from "@dao/shared/src/utils/id-generator";
import { splitSkills, type TalentSubmission } from "./talent";

export async function insertSubmission(client: Client, form: TalentSubmission) {
  const profileId = generateId();
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL ROLE dao_talent_intake");
    // No SELECT privilege (including RETURNING). Row count distinguishes a new intake inside this transaction.
    const inserted = await client.query(
      `
      INSERT INTO talent.profiles(id,full_name,email,phone,location,current_work,skills,opportunity_interests,
        work_preferences,linkedin_url,github_url,x_url,instagram_url,portfolio_url,what_do_you_want_to_build,
        where_do_you_see_yourself_in_25_years,anything_else,consented_at,status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,now(),'verified')
      ON CONFLICT DO NOTHING`,
      [
        profileId,
        form.fullName,
        form.email,
        form.phone ?? null,
        form.location,
        form.currentWork,
        splitSkills(form.skills),
        form.opportunityInterests,
        form.workPreferences,
        form.linkedinUrl ?? null,
        form.githubUrl,
        form.xUrl ?? null,
        form.instagramUrl ?? null,
        form.portfolioUrl ?? null,
        form.whatDoYouWantToBuild,
        form.vision25Years,
        form.anythingElse ?? null,
      ],
    );
    if (inserted.rowCount === 1)
      await client.query(
        `
      INSERT INTO analytics.job_outbox(id,source_key,kind,payload) VALUES($1,$2,'talent.followup',$3::jsonb)`,
        [
          generateId(),
          `talent:${profileId}:followup`,
          JSON.stringify({ profileId }),
        ],
      );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
}
