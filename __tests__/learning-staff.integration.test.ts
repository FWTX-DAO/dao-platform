import { expect, test } from "bun:test";
import { call } from "@orpc/server";
import { staffRouter } from "../apps/api/src/routers/learn-staff";
import type { RequestContext } from "../apps/api/src/procedures";
import { sql } from "drizzle-orm";
import { generateId } from "@utils/id-generator";
import { withRequestDatabase } from "@core/database";
import * as staff from "@core/learn/staff";
import * as learner from "@core/learn/service";
import { learnerTranscript } from "@core/learn/repository";
import { syncCourses } from "../packages/content/src/sync";
import type { Course } from "../packages/content/src/manifests";

const target = process.env.DAO_TEST_DATABASE_URL;
test.skipIf(!target)(
  "learning staff can report and review while admin-only exports, lifecycle and audited reversals stay restricted",
  async () => {
    const url = new URL(target!);
    if (
      url.hostname !== "127.0.0.1" ||
      url.port !== "55433" ||
      !["/dao_referral_test", "/dao_learn_test"].includes(url.pathname)
    )
      throw new Error("Use a disposable local learning database");
    await withRequestDatabase(target!, async (db) => {
      const memberId = generateId(),
        staffId = generateId(),
        adminId = generateId();
      const member = {
          memberId,
          active: true,
          paidTier: false,
          reviewLearning: false,
          admin: false,
        },
        reviewer = { ...member, memberId: staffId, reviewLearning: true },
        admin = { ...reviewer, memberId: adminId, admin: true };
      const course: Course = {
        slug: "report-" + memberId,
        title: "Report fixture",
        summary: "One source",
        points: 25,
        tier: "free",
        status: "draft",
        skills: ["report-fixture"],
        sourceUrl: "https://example.org/source",
        sourceId: "staff-test",
        sourceRevision: "a".repeat(40),
        attribution: "Fixture",
        license: "MIT",
        lessons: [
          {
            slug: "one",
            title: "First lesson",
            kind: "reading",
            body: "Read me",
            reviewRequired: false,
            externalUrl: null,
            quiz: null,
          },
        ],
      };
      const ids = sql.join(
        [memberId, staffId, adminId].map((id) => sql`${id}`),
        sql`,`,
      );
      try {
        for (const id of [memberId, staffId, adminId]) {
          await db.execute(
            sql`INSERT INTO public.users (id,privy_did) VALUES (${id},${"did:privy:" + id})`,
          );
          await db.execute(
            sql`INSERT INTO public.members(id,user_id) VALUES(${id},${id})`,
          );
        }
        await db.execute(
          sql`INSERT INTO public.roles(id,name,display_name,level) VALUES(${staffId},${"reviewer-" + staffId},'LMS reviewer',0)`,
        );
        await db.execute(
          sql`INSERT INTO public.permissions(id,resource,action) VALUES(${staffId},'learn','review')`,
        );
        await db.execute(
          sql`INSERT INTO public.role_permissions(role_id,permission_id) VALUES(${staffId},${staffId})`,
        );
        await db.execute(
          sql`INSERT INTO public.member_roles(id,member_id,role_id) VALUES(${generateId()},${staffId},${staffId})`,
        );
        const context: RequestContext = {
          db,
          env: {
            HYPERDRIVE: { connectionString: target! },
            NEXT_PUBLIC_PRIVY_APP_ID: "fixture",
            PRIVY_APP_SECRET: "fixture",
            BOARD_TICKET_SECRET: "fixture",
            get BOARD_ROOM(): never {
              throw new Error("Learning reports do not access board rooms");
            },
          },
          request: new Request("https://dao.test/rpc", {
            headers: { authorization: "Bearer fixture" },
          }),
          verify: async () => ({
            app_id: "fixture",
            issuer: "privy.io",
            issued_at: 1,
            expiration: 2,
            session_id: "fixture",
            user_id: "did:privy:" + staffId,
          }),
        };
        await syncCourses(db.$client, [course], true);
        expect(
          (await call(staffRouter.overview, { query: memberId }, { context }))
            .learners[0]?.id,
        ).toBe(memberId);
        await expect(
          call(
            staffRouter.publication,
            { course: course.slug, status: "published" },
            { context },
          ),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(
          call(staffRouter.export, { memberId, format: "json" }, { context }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(
          staff.staffOverview(db, member, { query: "", page: 1 }),
        ).rejects.toThrow("Forbidden");
        await expect(
          staff.publish(db, reviewer, course.slug, "published"),
        ).rejects.toThrow("Forbidden");
        await staff.publish(db, admin, course.slug, "published");
        await learner.enroll(db, member, course.slug);
        await learner.completeReading(db, member, {
          course: course.slug,
          lesson: "one",
        });
        await staff.addNote(
          db,
          reviewer,
          memberId,
          "Private mentor observation",
        );
        const summary = await staff.staffOverview(db, reviewer, {
          query: memberId,
          page: 1,
        });
        expect(summary.learners).toHaveLength(1);
        expect(
          summary.courses.find((c) => c.slug === course.slug)?.completed,
        ).toBe(1);
        const report = await staff.staffReport(db, reviewer, memberId);
        expect(report.notes[0]?.body).toBe("Private mentor observation");
        expect(report.courses[0]?.completedAt).toBeTruthy();
        expect(report.scores[0]?.completedAt).toBeTruthy();
        await expect(staff.staffReport(db, member, memberId)).rejects.toThrow(
          "Forbidden",
        );
        expect(
          JSON.stringify(await learnerTranscript(db, member)),
        ).not.toContain("Private mentor observation");
        await expect(
          staff.exportReport(db, reviewer, memberId, "csv"),
        ).rejects.toThrow("Forbidden");
        expect(
          (await staff.exportReport(db, admin, memberId, "csv")).content,
        ).toContain("Private mentor observation");
        expect(
          JSON.parse(
            (await staff.exportReport(db, admin, memberId, "json")).content,
          ).member.id,
        ).toBe(memberId);
        const stamp = report.stamps[0]!.id;
        await expect(
          staff.reverseStamp(db, reviewer, stamp, "requested"),
        ).rejects.toThrow("Forbidden");
        await db.execute(
          sql`INSERT INTO public.member_skills(member_id,skill_slug,source_key) VALUES(${memberId},'report-fixture','other-source')`,
        );
        const outcomes = await Promise.allSettled([
          staff.reverseStamp(db, admin, stamp, "Credential revoked"),
          staff.reverseStamp(db, admin, stamp, "Credential revoked"),
        ]);
        expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(
          1,
        );
        const t = await learnerTranscript(db, member);
        expect(t.credentials).toHaveLength(0);
        expect(t.skills).toHaveLength(1);
        expect(t.courses[0]?.completed).toBe(true);
        const courseAward = (
          await db.execute(
            sql`SELECT contribution_points AS total,voting_power FROM public.members WHERE id=${memberId}`,
          )
        ).rows[0];
        expect(courseAward).toEqual({ total: 0, voting_power: 1 });
        expect(
          (
            await db.execute(
              sql`SELECT count(*)::int AS n FROM public.member_skills WHERE member_id=${memberId} AND source_key<>'other-source'`,
            )
          ).rows[0]?.n,
        ).toBe(0);
        expect(
          (await staff.staffReport(db, reviewer, memberId)).stamps[0]?.reason,
        ).toBe("Credential revoked");
        const legacy = generateId();
        await db.execute(
          sql`UPDATE public.members SET contribution_points=15 WHERE id=${memberId}`,
        );
        await db.execute(
          sql`INSERT INTO public.passport_stamps(id,member_id,event_name,event_type,points_awarded) VALUES(${legacy},${memberId},'Legacy event','event',5)`,
        );
        await staff.reverseStamp(db, admin, legacy, "Incorrect attendance");
        expect(
          (
            await db.execute(
              sql`SELECT contribution_points FROM public.members WHERE id=${memberId}`,
            )
          ).rows[0]?.contribution_points,
        ).toBe(10);
        await staff.publish(db, admin, course.slug, "retired");
        await expect(learner.enroll(db, member, course.slug)).rejects.toThrow(
          "not found",
        );
      } finally {
        await db.transaction(async (tx) => {
          await tx.execute(
            sql`DELETE FROM public.stamp_reversals WHERE reviewer_member_id IN (${ids})`,
          );
          for (const table of [
            "learn.staff_notes",
            "learn.lesson_progress",
            "learn.enrollments",
            "public.passport_stamps",
            "public.member_skills",
            "public.member_activities",
          ])
            await tx.execute(
              sql`DELETE FROM ${sql.raw(table)} WHERE member_id IN (${ids})`,
            );
          await tx.execute(
            sql`DELETE FROM public.point_awards WHERE member_id IN (${ids}) AND reverses_id IS NOT NULL`,
          );
          await tx.execute(
            sql`DELETE FROM public.point_awards WHERE member_id IN (${ids})`,
          );
          await tx.execute(
            sql`DELETE FROM public.member_roles WHERE role_id=${staffId}`,
          );
          await tx.execute(
            sql`DELETE FROM public.role_permissions WHERE role_id=${staffId}`,
          );
          await tx.execute(
            sql`DELETE FROM public.permissions WHERE id=${staffId}`,
          );
          await tx.execute(sql`DELETE FROM public.roles WHERE id=${staffId}`);
          await tx.execute(
            sql`DELETE FROM public.members WHERE id IN (${ids})`,
          );
          await tx.execute(sql`DELETE FROM public.users WHERE id IN (${ids})`);
          await tx.execute(
            sql`DELETE FROM learn.lessons WHERE course_id IN (SELECT id FROM learn.courses WHERE slug=${course.slug})`,
          );
          await tx.execute(
            sql`DELETE FROM learn.courses WHERE slug=${course.slug}`,
          );
        });
      }
    });
  },
);
