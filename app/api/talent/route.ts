import { NextResponse } from "next/server";
import { withDatabase } from "@/lib/database";
import { splitSkills, talentSubmissionSchema } from "@/lib/talent";
import { verifyTurnstile } from "@/lib/turnstile";

export const runtime = "edge";

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ message: "Please submit a valid questionnaire." }, { status: 400 }); }

  const parsed = talentSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = typeof issue?.path[0] === "string" ? issue.path[0] : undefined;
    return NextResponse.json(
      { message: issue?.message ?? "Please review your answers and try again.", field },
      { status: 400 },
    );
  }
  if (parsed.data.website) return NextResponse.json({ ok: true });

  const humanCheck = await verifyTurnstile({
    token: parsed.data.turnstileToken,
    remoteIp: request.headers.get("CF-Connecting-IP"),
  });
  if (!humanCheck.ok) {
    console.warn("Turnstile verification failed", humanCheck.reason);
    return NextResponse.json(
      { message: humanCheck.status === 503 ? "Human verification is temporarily unavailable. Please try again shortly." : "Please complete the human verification and try again." },
      { status: humanCheck.status },
    );
  }

  try {
    await withDatabase(async (client) => {
      await client.query(`
      INSERT INTO talent.profiles (
        full_name, email, phone, location, current_work, skills,
        opportunity_interests, work_preferences, linkedin_url, github_url,
        x_url, instagram_url, portfolio_url, other_social_urls,
        what_do_you_want_to_build, where_do_you_see_yourself_in_25_years,
        anything_else, consented_at, status
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10,
        $11, $12, $13, $14,
        $15, $16,
        $17, now(), 'verified'
      )
      ON CONFLICT ((lower(email))) DO UPDATE SET
        updated_at = now(), full_name = EXCLUDED.full_name, phone = EXCLUDED.phone,
        location = EXCLUDED.location, current_work = EXCLUDED.current_work,
        skills = EXCLUDED.skills, opportunity_interests = EXCLUDED.opportunity_interests,
        work_preferences = EXCLUDED.work_preferences, linkedin_url = EXCLUDED.linkedin_url,
        github_url = EXCLUDED.github_url, x_url = EXCLUDED.x_url,
        instagram_url = EXCLUDED.instagram_url, portfolio_url = EXCLUDED.portfolio_url,
        other_social_urls = EXCLUDED.other_social_urls,
        what_do_you_want_to_build = EXCLUDED.what_do_you_want_to_build,
        where_do_you_see_yourself_in_25_years = EXCLUDED.where_do_you_see_yourself_in_25_years,
        anything_else = EXCLUDED.anything_else, consented_at = EXCLUDED.consented_at,
        status = 'verified'
      RETURNING id
      `, [
        parsed.data.fullName,
        parsed.data.email,
        parsed.data.phone ?? null,
        parsed.data.location,
        parsed.data.currentWork,
        splitSkills(parsed.data.skills),
        parsed.data.opportunityInterests,
        parsed.data.workPreferences,
        parsed.data.linkedinUrl ?? null,
        parsed.data.githubUrl,
        parsed.data.xUrl ?? null,
        parsed.data.instagramUrl ?? null,
        parsed.data.portfolioUrl ?? null,
        [],
        parsed.data.whatDoYouWantToBuild,
        parsed.data.vision25Years,
        parsed.data.anythingElse ?? null,
      ]);
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Talent submission failed", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ message: "We couldn’t save your profile right now. Please try again shortly." }, { status: 503 });
  }
}
