import { sql } from "drizzle-orm";
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@core/errors";
import type { Database } from "@core/database";
import { awardPoints, reversePoints } from "@core/database/points";
import { generateId } from "@utils/id-generator";
import { toCsv } from "@utils/csv";
import { overview, reportCard } from "../../../contract/src/learning-staff";
import type { PlatformAccess } from "../access";

type Staff = Pick<
  PlatformAccess,
  "memberId" | "active" | "admin" | "reviewLearning"
>;
function allow(actor: Staff, admin = false) {
  if (!actor.active || !(admin ? actor.admin : actor.reviewLearning))
    throw new ForbiddenError();
}
const name = sql`coalesce(nullif(trim(concat_ws(' ',m.first_name,m.last_name)),''),u.username,m.id)`;
const pageSize = 25;
export async function staffOverview(
  db: Database,
  actor: Staff,
  input: { query: string; page: number },
) {
  allow(actor);
  const pattern =
    "%" +
    input.query
      .replaceAll("\\", "\\\\")
      .replaceAll("%", "\\%")
      .replaceAll("_", "\\_") +
    "%";
  const offset = (input.page - 1) * pageSize;
  return db.transaction(
    async (tx) => {
      const courses = await tx.execute(sql`
      SELECT c.slug,c.title,c.status,o.enrolled::int,o.completed::int,
        (SELECT count(*)::int FROM learn.lab_submissions s JOIN learn.lessons l ON l.id=s.lesson_id
          WHERE l.course_id=c.id AND l.retired_at IS NULL AND l.review_required AND s.status='pending') AS "pendingLabs",
        (SELECT round(avg(p.best_score),1)::float8 FROM learn.lesson_progress p WHERE p.course_id=c.id) AS "meanScore"
      FROM learn.courses c JOIN analytics.course_outcomes o ON o.course_id=c.id ORDER BY c.title,c.id`);
      const learners = await tx.execute(sql`
      SELECT m.id,${name} AS name,count(e.course_id)::int AS enrolled,count(e.completed_at)::int AS completed
      FROM public.members m JOIN public.users u ON u.id=m.user_id LEFT JOIN learn.enrollments e ON e.member_id=m.id
      WHERE ${name} ILIKE ${pattern} OR u.username ILIKE ${pattern} OR m.id=${input.query}
      GROUP BY m.id,u.username ORDER BY name,m.id LIMIT ${pageSize + 1} OFFSET ${offset}`);
      const pending = await tx.execute(sql`
      SELECT s.id,m.id AS "memberId",${name} AS name,c.title AS course,l.title AS lesson,s.evidence,s.created_at::text AS "submittedAt"
      FROM learn.lab_submissions s JOIN learn.lessons l ON l.id=s.lesson_id JOIN learn.courses c ON c.id=l.course_id
      JOIN public.members m ON m.id=s.member_id JOIN public.users u ON u.id=m.user_id
      WHERE s.status='pending' AND l.review_required AND l.retired_at IS NULL AND c.status='published'
        AND (${name} ILIKE ${pattern} OR u.username ILIKE ${pattern} OR m.id=${input.query})
      ORDER BY s.created_at,s.id LIMIT ${pageSize + 1} OFFSET ${offset}`);
      return overview.parse({
        courses: courses.rows,
        learners: learners.rows.slice(0, pageSize),
        pending: pending.rows.slice(0, pageSize),
        moreLearners: learners.rows.length > pageSize,
        morePending: pending.rows.length > pageSize,
      });
    },
    { accessMode: "read only", isolationLevel: "repeatable read" },
  );
}

export async function staffReport(db: Database, actor: Staff, id: string) {
  allow(actor);
  return db.transaction(
    async (tx) => {
      const member = (
        await tx.execute(
          sql`SELECT m.id,${name} AS name FROM public.members m JOIN public.users u ON u.id=m.user_id WHERE m.id=${id}`,
        )
      ).rows[0];
      if (!member) throw new NotFoundError("Learner");
      const courses =
        await tx.execute(sql`SELECT c.slug,c.title,e.started_at::text AS "startedAt",e.completed_at::text AS "completedAt"
      FROM learn.enrollments e JOIN learn.courses c ON c.id=e.course_id WHERE e.member_id=${id} ORDER BY e.started_at DESC,c.id`);
      const scores =
        await tx.execute(sql`SELECT c.title AS course,l.title AS lesson,l.kind,p.best_score AS "bestScore",p.completed_at::text AS "completedAt",
      (l.retired_at IS NOT NULL) AS retired FROM learn.enrollments e JOIN learn.courses c ON c.id=e.course_id JOIN learn.lessons l ON l.course_id=c.id
      LEFT JOIN learn.lesson_progress p ON p.lesson_id=l.id AND p.member_id=e.member_id WHERE e.member_id=${id}
      AND (l.retired_at IS NULL OR p.lesson_id IS NOT NULL) ORDER BY c.title,l.position,l.id`);
      const work =
        await tx.execute(sql`SELECT t.id,t.title,b.name AS board,t.status,t.updated_at::text AS "updatedAt",
      concat_ws(', ',CASE WHEN t.owner_member_id=${id} THEN 'owner' END,CASE WHEN t.creator_member_id=${id} THEN 'creator' END,
        CASE WHEN t.owner_member_id<>${id} AND h.assigned THEN 'former owner' END,CASE WHEN h.reviewed THEN 'reviewer' END) AS relationship
      FROM work.tasks t JOIN work.boards b ON b.id=t.board_id CROSS JOIN LATERAL (SELECT
        EXISTS(SELECT 1 FROM work.task_assignments a WHERE a.task_id=t.id AND a.member_id=${id}) AS assigned,
        EXISTS(SELECT 1 FROM work.task_reviews r WHERE r.task_id=t.id AND r.reviewer_member_id=${id}) AS reviewed) h
      WHERE t.owner_member_id=${id} OR t.creator_member_id=${id} OR h.assigned OR h.reviewed ORDER BY t.updated_at DESC,t.id`);
      const notes =
        await tx.execute(sql`SELECT n.id,${name} AS author,n.body,n.created_at::text AS "createdAt" FROM learn.staff_notes n
      JOIN public.members m ON m.id=n.author_member_id JOIN public.users u ON u.id=m.user_id WHERE n.member_id=${id} ORDER BY n.created_at DESC,n.id`);
      const stamps =
        await tx.execute(sql`SELECT s.id,s.event_name AS title,s.points_awarded AS awarded,s.created_at::text AS "createdAt",r.created_at::text AS "reversedAt",r.reason
      FROM public.passport_stamps s LEFT JOIN public.stamp_reversals r ON r.stamp_id=s.id WHERE s.member_id=${id} ORDER BY s.created_at DESC,s.id`);
      return reportCard.parse({
        member,
        courses: courses.rows,
        scores: scores.rows,
        work: work.rows,
        notes: notes.rows,
        stamps: stamps.rows,
      });
    },
    { accessMode: "read only", isolationLevel: "repeatable read" },
  );
}
export async function addNote(
  db: Database,
  actor: Staff,
  memberId: string,
  body: string,
) {
  allow(actor);
  const { rows } =
    await db.execute(sql`INSERT INTO learn.staff_notes(id,author_member_id,member_id,body)
    SELECT ${generateId()},${actor.memberId},m.id,${body} FROM public.members m WHERE m.id=${memberId} RETURNING id`);
  if (!rows.length) throw new NotFoundError("Learner");
  return { saved: true };
}
export async function publish(
  db: Database,
  actor: Staff,
  slug: string,
  status: "published" | "retired",
) {
  allow(actor, true);
  return db.transaction(async (tx) => {
    const course = (
      await tx.execute<{ id: string }>(
        sql`SELECT id FROM learn.courses WHERE slug=${slug} FOR UPDATE`,
      )
    ).rows[0];
    if (!course) throw new NotFoundError("Course");
    if (
      status === "published" &&
      !(
        await tx.execute(
          sql`SELECT id FROM learn.lessons WHERE course_id=${course.id} AND retired_at IS NULL LIMIT 1`,
        )
      ).rows.length
    )
      throw new ValidationError("Add an active lesson before publishing");
    await tx.execute(
      sql`UPDATE learn.courses SET status=${status},updated_at=now() WHERE id=${course.id}`,
    );
    return { status };
  });
}

export async function reverseStamp(
  db: Database,
  actor: Staff,
  stampId: string,
  reason: string,
) {
  allow(actor, true);
  if (!reason.trim())
    throw new ValidationError("A reversal reason is required");
  return db.transaction(async (tx) => {
    const stamp = (
      await tx.execute<{
        member_id: string;
        points_awarded: number;
        source_key: string | null;
      }>(sql`
      SELECT member_id,points_awarded,source_key FROM public.passport_stamps WHERE id=${stampId} FOR UPDATE`)
    ).rows[0];
    if (!stamp) throw new NotFoundError("Stamp");
    const { rows } =
      await tx.execute(sql`INSERT INTO public.stamp_reversals(stamp_id,reviewer_member_id,reason)
      VALUES(${stampId},${actor.memberId},${reason}) ON CONFLICT DO NOTHING RETURNING stamp_id`);
    if (!rows.length) throw new AppError(409, "Stamp already reversed");
    if (stamp.source_key) {
      const original = (
        await tx.execute(
          sql`SELECT id FROM public.point_awards WHERE source_key=${stamp.source_key} AND member_id=${stamp.member_id}`,
        )
      ).rows[0];
      if (original)
        await reversePoints(tx, stamp.source_key, reason, actor.memberId);
      else if (stamp.points_awarded !== 0)
        throw new AppError(409, "Stamp award could not be reconciled");
      await tx.execute(
        sql`DELETE FROM public.member_skills WHERE member_id=${stamp.member_id} AND source_key=${stamp.source_key}`,
      );
    } else if (stamp.points_awarded !== 0) {
      // Pre-ledger stamps contributed to the opening balance. Compensate this stamp only.
      await awardPoints(tx, {
        memberId: stamp.member_id,
        sourceKey: "stamp-reversal:" + stampId,
        kind: "stamp_reversed",
        points: -stamp.points_awarded,
        resourceType: "stamp",
        resourceId: stampId,
        metadata: { reason, reviewerMemberId: actor.memberId },
      });
    }
    return { reversed: true };
  });
}

export async function exportReport(
  db: Database,
  actor: Staff,
  memberId: string,
  format: "csv" | "json",
) {
  allow(actor, true);
  const report = await staffReport(db, actor, memberId);
  const content =
    format === "json" ? JSON.stringify(report, null, 2) : reportCsv(report);
  await addNote(
    db,
    actor,
    memberId,
    "Exported learner report as " + format.toUpperCase(),
  );
  return { format, content };
}

function reportCsv(report: Awaited<ReturnType<typeof staffReport>>) {
  const rows = (
    [
      ["courses", report.courses],
      ["lessons", report.scores],
      ["tasks", report.work],
      ["stamps", report.stamps],
      ["staff notes", report.notes],
    ] as const
  ).flatMap(([section, items]) =>
    items.flatMap((item, index) =>
      Object.entries(item).map(([field, value]) => ({
        section,
        record: index + 1,
        field,
        value: String(value ?? ""),
      })),
    ),
  );
  return toCsv(
    [
      { header: "Member ID", value: () => report.member.id },
      { header: "Learner", value: () => report.member.name },
      { header: "Section", value: (r) => r.section },
      { header: "Record", value: (r) => r.record },
      { header: "Field", value: (r) => r.field },
      { header: "Value", value: (r) => r.value },
    ],
    rows,
  );
}
