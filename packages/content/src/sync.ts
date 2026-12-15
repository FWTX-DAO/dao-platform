import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { Pool } from "pg";
import { syncInTransaction } from "./write-courses";
import { databaseConnectionOptions } from "../../db/src/connection-options";
import { loadCatalog } from "./catalog";
import type { Course } from "./manifests";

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
    const report = await syncInTransaction(client, courses, apply);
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
