import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { Pool, type PoolClient } from "pg";
import { generateId } from "@utils/id-generator";
import { databaseConnectionOptions } from "../../db/src/connection-options";
import { loadCatalog } from "./catalog";
import type { Course } from "./manifests";

async function writeCourse(client: PoolClient, course: Course) {
  for (const skill of course.skills) {
    await client.query(
      "INSERT INTO public.skills (slug,name) VALUES ($1,$2) ON CONFLICT (slug) DO NOTHING",
      [skill, skill.replaceAll("-", " ")],
    );
  }
  // Staff decisions about publication and retirement survive future imports.
  const result = await client.query<{ id: string }>(
    `
    INSERT INTO learn.courses AS c
      (id,slug,title,summary,tier,status,points,skill_slugs,source_id,source_revision,license,attribution,source_url)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
    ON CONFLICT (slug) DO UPDATE SET
      title=EXCLUDED.title, summary=EXCLUDED.summary, tier=EXCLUDED.tier, points=EXCLUDED.points,
      skill_slugs=EXCLUDED.skill_slugs, source_revision=EXCLUDED.source_revision,
      license=EXCLUDED.license, attribution=EXCLUDED.attribution, source_url=EXCLUDED.source_url, updated_at=now()
    WHERE c.source_id=EXCLUDED.source_id AND
      (c.title,c.summary,c.tier,c.points,c.skill_slugs,c.source_revision,c.license,c.attribution,c.source_url)
      IS DISTINCT FROM (EXCLUDED.title,EXCLUDED.summary,EXCLUDED.tier,EXCLUDED.points,EXCLUDED.skill_slugs,
        EXCLUDED.source_revision,EXCLUDED.license,EXCLUDED.attribution,EXCLUDED.source_url)
    RETURNING id`,
    [
      generateId(),
      course.slug,
      course.title,
      course.summary,
      course.tier,
      course.status,
      course.points,
      course.skills,
      course.sourceId,
      course.sourceRevision,
      course.license,
      course.attribution,
      course.sourceUrl,
    ],
  );
  const courseId =
    result.rows[0]?.id ??
    (
      await client.query<{ id: string }>(
        "SELECT id FROM learn.courses WHERE slug=$1 AND source_id=$2",
        [course.slug, course.sourceId],
      )
    ).rows[0]?.id;
  if (!courseId)
    throw new Error(
      "Course slug already belongs to a different source: " + course.slug,
    );
  for (const [position, lesson] of course.lessons.entries()) {
    await client.query(
      `
      INSERT INTO learn.lessons AS l (id,course_id,slug,title,kind,position,body,external_url,quiz,review_required)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (course_id,slug) DO UPDATE SET
        title=EXCLUDED.title,kind=EXCLUDED.kind,position=EXCLUDED.position,body=EXCLUDED.body,
        external_url=EXCLUDED.external_url,quiz=EXCLUDED.quiz,review_required=EXCLUDED.review_required,retired_at=NULL
      WHERE l.retired_at IS NOT NULL OR (l.title,l.kind,l.position,l.body,l.external_url,l.quiz,l.review_required)
        IS DISTINCT FROM (EXCLUDED.title,EXCLUDED.kind,EXCLUDED.position,EXCLUDED.body,EXCLUDED.external_url,EXCLUDED.quiz,EXCLUDED.review_required)`,
      [
        generateId(),
        courseId,
        lesson.slug,
        lesson.title,
        lesson.kind,
        position,
        lesson.body,
        lesson.externalUrl,
        lesson.quiz ? JSON.stringify(lesson.quiz) : null,
        lesson.reviewRequired,
      ],
    );
  }
  await client.query(
    "UPDATE learn.lessons SET retired_at=now() WHERE course_id=$1 AND retired_at IS NULL AND NOT (slug=ANY($2::text[]))",
    [courseId, course.lessons.map((l) => l.slug)],
  );
}

export async function syncCourses(
  pool: Pool,
  courses: Course[],
  apply: boolean,
) {
  const client = await pool.connect();
  try {
    await client.query(
      apply ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
    );
    // Serialize overlapping scheduled and manual syncs, including the first insert.
    if (apply)
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtext('fwtx-dao.learn.sync'))",
      );
    const report = [];
    for (const course of courses) {
      const existing = await client.query<{
        source_id: string;
        status: string;
      }>("SELECT source_id,status FROM learn.courses WHERE slug=$1", [
        course.slug,
      ]);
      if (existing.rows[0] && existing.rows[0].source_id !== course.sourceId)
        throw new Error(
          "Course slug already belongs to a different source: " + course.slug,
        );
      const active = await client.query<{ slug: string }>(
        "SELECT l.slug FROM learn.lessons l JOIN learn.courses c ON c.id=l.course_id WHERE c.slug=$1 AND l.retired_at IS NULL ORDER BY l.slug",
        [course.slug],
      );
      const missing = active.rows
        .filter((row) => !course.lessons.some((l) => l.slug === row.slug))
        .map((row) => row.slug);
      report.push({
        slug: course.slug,
        status: existing.rows[0]?.status ?? course.status,
        revision: course.sourceRevision,
        lessons: course.lessons.length,
        retire: missing,
      });
      if (apply) await writeCourse(client, course);
    }
    await client.query("COMMIT");
    return report;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      only: { type: "string" },
      apply: { type: "boolean", default: false },
    },
  });
  const root = resolve(import.meta.dir, "../../..");
  const courses = await loadCatalog(root, {
    only: values.only,
    apply: values.apply,
  });
  const url = process.env.DATABASE_URL;
  if (!url && values.apply)
    throw new Error("DATABASE_URL is required to apply the course sync");
  if (!url) {
    console.log(
      JSON.stringify(
        {
          mode: "content-preview",
          courses: courses.map((c) => ({
            slug: c.slug,
            status: c.status,
            revision: c.sourceRevision,
            lessons: c.lessons.length,
          })),
        },
        null,
        2,
      ),
    );
  } else {
    const pool = new Pool(databaseConnectionOptions(url));
    try {
      console.log(
        JSON.stringify(
          {
            mode: values.apply ? "applied" : "dry-run",
            courses: await syncCourses(pool, courses, values.apply),
          },
          null,
          2,
        ),
      );
    } finally {
      await pool.end();
    }
  }
}
