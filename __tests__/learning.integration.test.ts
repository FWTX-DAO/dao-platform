import { expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { resolve } from "node:path";
import { generateId } from "@utils/id-generator";
import { withRequestDatabase } from "@core/database";
import { loadCatalog } from "../packages/content/src/catalog";
import { syncCourses } from "../packages/content/src/sync";
import * as learn from "@core/learn/service";
import * as repo from "@core/learn/repository";

const url = process.env.DAO_TEST_DATABASE_URL;
test.skipIf(!url)(
  "two learners complete the same course once, with independent review and private transcripts",
  async () => {
    const target = new URL(url!);
    if (
      target.hostname !== "127.0.0.1" ||
      target.port !== "55433" ||
      !["/dao_referral_test", "/dao_learn_sync_test"].includes(target.pathname)
    )
      throw new Error("Use a disposable local learning database");
    await withRequestDatabase(url!, async (db) => {
      const ids = [generateId(), generateId(), generateId()];
      const actor = (memberId: string) => ({
        memberId,
        active: true,
        paidTier: false,
      });
      const one = actor(ids[0]!),
        two = actor(ids[1]!),
        staff = actor(ids[2]!);
      const reviewer = { ...staff, reviewLearning: true };
      const [first] = await loadCatalog(resolve(import.meta.dir, ".."), {
        only: "ai-agents-terminal",
      });
      const course = {
        ...first!,
        slug: "learning-test-" + ids[0],
        status: "published" as const,
      };
      const courseSlug = course.slug;
      const paid = {
        ...course,
        slug: courseSlug + "-paid",
        tier: "paid" as const,
      };
      const draft = {
        ...course,
        slug: courseSlug + "-draft",
        status: "draft" as const,
      };
      const base = { course: courseSlug, lesson: "quiz" };
      const questions = course.lessons.find((l) => l.kind === "quiz")!.quiz!
        .questions;
      const correct = Object.fromEntries(
        questions.map((q) => [q.id, q.correctChoiceId]),
      );
      const wrong = Object.fromEntries(
        questions.map((q) => [
          q.id,
          q.choices.find((c) => c.id !== q.correctChoiceId)!.id,
        ]),
      );
      try {
        for (const id of ids) {
          await db.execute(
            sql`INSERT INTO public.users(id,privy_did) VALUES(${id},${"did:privy:" + id})`,
          );
          await db.execute(
            sql`INSERT INTO public.members(id,user_id) VALUES(${id},${id})`,
          );
        }
        await syncCourses(db.$client, [course, paid, draft], true);
        expect(
          (await repo.catalog(db, one)).some((c) => c.slug === draft.slug),
        ).toBe(false);
        expect(
          (await repo.catalog(db, one)).find((c) => c.slug === paid.slug)
            ?.locked,
        ).toBe(true);
        await expect(repo.courseDetail(db, one, paid.slug)).rejects.toThrow(
          "paid membership",
        );
        await expect(learn.enroll(db, one, paid.slug)).rejects.toThrow(
          "paid membership",
        );
        await expect(learn.enroll(db, one, draft.slug)).rejects.toThrow(
          "not found",
        );
        expect(
          (await repo.lesson(db, { ...one, paidTier: true }, paid.slug, "quiz"))
            .questions.length,
        ).toBe(6);
        await expect(
          learn.completeReading(db, one, { ...base, lesson: "safe-setup" }),
        ).rejects.toThrow("Enroll");
        await expect(
          learn.enroll(db, { ...one, active: false }, courseSlug),
        ).rejects.toThrow();
        for (const actor of [one, two]) {
          await learn.enroll(db, actor, courseSlug);
          const response = await repo.lesson(db, actor, courseSlug, "quiz");
          expect(JSON.stringify(response)).not.toContain("correctChoiceId");
          expect(response.questions.every((q) => !("explanation" in q))).toBe(
            true,
          );
          await expect(learn.completeReading(db, actor, base)).rejects.toThrow(
            "assessment",
          );
          for (const l of course.lessons.filter((l) => l.kind === "reading"))
            await learn.completeReading(db, actor, { ...base, lesson: l.slug });
          expect(
            (await repo.courseDetail(db, actor, courseSlug)).resumeLesson,
          ).toBe("reviewed-change");
          await expect(
            learn.submitQuiz(db, actor, { ...base, answers: { wrong: "a" } }),
          ).rejects.toThrow("Select one");
          const result = await learn.submitQuiz(db, actor, {
            ...base,
            answers: correct,
          });
          expect(result.passed).toBe(true);
          expect(
            (await learn.submitQuiz(db, actor, { ...base, answers: wrong }))
              .passed,
          ).toBe(false);
          expect(
            (await repo.lesson(db, actor, courseSlug, "quiz")).bestScore,
          ).toBe(100);
        }
        const inputs = {
          ...base,
          lesson: "reviewed-change",
          evidence: "Checked the diff, both result sets, and the empty case.",
        };
        const [sub, retry] = await Promise.all([
          learn.submitLab(db, one, inputs),
          learn.submitLab(db, one, inputs),
        ]);
        expect(sub.id).toBe(retry.id);
        expect(
          (await repo.learnerTranscript(db, one)).credentials,
        ).toHaveLength(0);
        const decision = {
          submissionId: sub.id,
          approve: true,
          feedback: "All cases confirmed.",
        };
        await expect(
          learn.decideLab(db, { ...one, reviewLearning: true }, decision),
        ).rejects.toThrow("Another reviewer");
        const outcomes = await Promise.allSettled([
          learn.decideLab(db, reviewer, decision),
          learn.decideLab(db, reviewer, decision),
        ]);
        expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(
          1,
        );
        expect(
          (await repo.learnerTranscript(db, two)).credentials,
        ).toHaveLength(0);
        const sub2 = await learn.submitLab(db, two, inputs);
        await learn.decideLab(db, reviewer, {
          ...decision,
          submissionId: sub2.id,
          approve: false,
          feedback: "Show the empty result.",
        });
        expect(
          (await repo.lesson(db, two, courseSlug, inputs.lesson)).feedback,
        ).toBe("Show the empty result.");
        const fixed = await learn.submitLab(db, two, {
          ...inputs,
          evidence: "Empty case was confirmed.",
        });
        await learn.decideLab(db, reviewer, {
          ...decision,
          submissionId: fixed.id,
        });
        for (const actor of [one, two]) {
          await Promise.all([
            learn.submitQuiz(db, actor, { ...base, answers: correct }),
            learn.completeReading(db, actor, { ...base, lesson: "safe-setup" }),
          ]);
          const t = await repo.learnerTranscript(db, actor);
          expect(t.credentials).toHaveLength(1);
          expect(t.skills.map((s) => s.slug).sort()).toEqual(
            [...course.skills].sort(),
          );
          const {
            rows: [result],
          } = await db.execute(sql`SELECT
          (SELECT count(*)::int FROM public.point_awards WHERE member_id=${actor.memberId}) AS awards,
          (SELECT sum(points_awarded)::int FROM public.passport_stamps WHERE member_id=${actor.memberId}) AS stamp_points,
          contribution_points,voting_power FROM public.members WHERE id=${actor.memberId}`);
          expect(result).toEqual({
            awards: 1,
            stamp_points: 0,
            contribution_points: 25,
            voting_power: 1,
          });
        }
      } finally {
        await db.transaction(async (tx) => {
          const memberList = sql.join(
            ids.map((id) => sql`${id}`),
            sql`,`,
          );
          for (const table of [
            "learn.lab_submissions",
            "learn.quiz_attempts",
            "learn.lesson_progress",
            "learn.enrollments",
            "public.passport_stamps",
            "public.member_skills",
            "public.point_awards",
            "public.member_activities",
          ])
            await tx.execute(
              sql`DELETE FROM ${sql.raw(table)} WHERE member_id IN (${memberList})`,
            );
          await tx.execute(
            sql`DELETE FROM public.members WHERE id IN (${memberList})`,
          );
          await tx.execute(
            sql`DELETE FROM public.users WHERE id IN (${memberList})`,
          );
          const courses = sql`SELECT id FROM learn.courses WHERE slug IN (${courseSlug},${paid.slug},${draft.slug})`;
          await tx.execute(
            sql`DELETE FROM learn.lessons WHERE course_id IN (${courses})`,
          );
          await tx.execute(
            sql`DELETE FROM learn.courses WHERE id IN (${courses})`,
          );
        });
      }
    });
  },
  20000,
);
