import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { Pool } from "pg";
import { generateId } from "@utils/id-generator";
import { loadCatalog } from "../packages/content/src/catalog";
import { syncCourses } from "../packages/content/src/sync";
import { databaseConnectionOptions } from "../packages/db/src/connection-options";

const database = process.env.DAO_TEST_DATABASE_URL;

test.skipIf(!database)(
  "course sync preserves progress, IDs, staff publication and transaction atomicity",
  async () => {
    const url = new URL(database!);
    if (
      url.hostname !== "127.0.0.1" ||
      url.port !== "55433" ||
      !["/dao_referral_test", "/dao_learn_sync_test"].includes(url.pathname)
    )
      throw new Error("Use the disposable local DAO test database");
    const pool = new Pool(databaseConnectionOptions(database!));
    const [first] = await loadCatalog(resolve(import.meta.dir, ".."), {
      only: "ai-agents-terminal",
    });
    const id = generateId();
    const course = {
      ...first!,
      slug: "sync-test-" + id,
      skills: [],
      status: "draft" as const,
    };
    async function snapshot() {
      return (
        await pool.query<{
          id: string;
          status: string;
          updated_at: Date;
          lesson_id: string;
          retired_at: Date | null;
        }>(
          `
      SELECT c.id,c.status,c.updated_at,l.id AS lesson_id,l.retired_at FROM learn.courses c
      JOIN learn.lessons l ON c.id=l.course_id WHERE c.slug=$1 ORDER BY l.position`,
          [course.slug],
        )
      ).rows;
    }
    try {
      await syncCourses(pool, [course], false);
      expect(await snapshot()).toHaveLength(0);
      await Promise.all([
        syncCourses(pool, [course], true),
        syncCourses(pool, [course], true),
      ]);
      const original = await snapshot();
      expect(original).toHaveLength(course.lessons.length);
      const row = original[0]!;
      await pool.query(
        "INSERT INTO public.users (id,privy_did) VALUES ($1,$2)",
        [id, "did:privy:" + id],
      );
      await pool.query(
        "INSERT INTO public.members (id,user_id) VALUES ($1,$1)",
        [id],
      );
      await pool.query(
        "INSERT INTO learn.enrollments (course_id,member_id) VALUES ($1,$2)",
        [row.id, id],
      );
      await pool.query(
        "INSERT INTO learn.lesson_progress (course_id,member_id,lesson_id,completed_at) VALUES ($1,$2,$3,now())",
        [row.id, id, row.lesson_id],
      );
      await pool.query(
        "UPDATE learn.courses SET status='published' WHERE id=$1",
        [row.id],
      );
      await syncCourses(pool, [course], true);
      const same = await snapshot();
      expect(same.map((r) => r.lesson_id)).toEqual(
        original.map((r) => r.lesson_id),
      );
      expect(same[0]?.status).toBe("published");
      expect(same[0]?.updated_at).toEqual(row.updated_at);
      const changed = { ...course, lessons: course.lessons.slice(1) };
      const preview = await syncCourses(pool, [changed], false);
      expect(preview[0]?.retire).toEqual([course.lessons[0]!.slug]);
      expect((await snapshot()).every((r) => !r.retired_at)).toBe(true);
      await expect(
        syncCourses(
          pool,
          [changed, { ...course, sourceId: "wrong-source" }],
          true,
        ),
      ).rejects.toThrow("different source");
      expect((await snapshot()).every((r) => !r.retired_at)).toBe(true);
      await syncCourses(pool, [changed], true);
      expect(
        (await snapshot()).find((r) => r.lesson_id === row.lesson_id)
          ?.retired_at,
      ).toBeInstanceOf(Date);
      await syncCourses(pool, [course], true);
      expect((await snapshot())[0]?.lesson_id).toBe(row.lesson_id);
      expect((await snapshot())[0]?.retired_at).toBeNull();
      expect(
        (
          await pool.query(
            "SELECT completed_at FROM learn.lesson_progress WHERE member_id=$1 AND lesson_id=$2",
            [id, row.lesson_id],
          )
        ).rows[0].completed_at,
      ).toBeInstanceOf(Date);
    } finally {
      try {
        await pool.query(
          "DELETE FROM learn.lesson_progress WHERE member_id=$1",
          [id],
        );
        await pool.query("DELETE FROM learn.enrollments WHERE member_id=$1", [
          id,
        ]);
        await pool.query("DELETE FROM public.members WHERE id=$1", [id]);
        await pool.query("DELETE FROM public.users WHERE id=$1", [id]);
        await pool.query(
          "DELETE FROM learn.lessons WHERE course_id IN (SELECT id FROM learn.courses WHERE slug=$1)",
          [course.slug],
        );
        await pool.query("DELETE FROM learn.courses WHERE slug=$1", [
          course.slug,
        ]);
      } finally {
        await pool.end();
      }
    }
  },
);
