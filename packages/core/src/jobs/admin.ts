import { and, eq, sql } from "drizzle-orm";
import { AppError, NotFoundError } from "@core/errors";
import { jobOutbox, members } from "@core/database/schema";
import type { Database } from "@core/database";
import { enqueueJob } from "./outbox";
import {
  jobStatus,
  type jobPage,
  type controlJobInput,
  type runJobInput,
} from "@dao/contract/jobs";
import type { z } from "zod";

export class JobAdministration {
  constructor(readonly db: Database) {}
  async status(input: z.infer<typeof jobPage>) {
    return this.db.transaction(
      async (tx) => {
        const [counts] = (
          await tx.execute(sql`select (select count(*)::int from analytics.ledger_drift) as "driftCount",
       count(*) filter(where state='pending')::int as pending,count(*) filter(where state='running')::int as running,
       count(*) filter(where state='failed')::int as failed,count(*)::int as total from analytics.job_outbox`)
        ).rows;
        const { rows } =
          await tx.execute(sql`select id,kind,state,attempts,created_at::text as "createdAt",last_error as error,
       case when kind='talent.followup' then payload->>'profileId' end as "profileId", (select p.email from talent.profiles p
       where kind='talent.followup' and p.id::text=payload->>'profileId' and p.status='verified') as "contactEmail" from analytics.job_outbox
       order by created_at desc,id desc limit 50 offset ${input.offset}`);
        return jobStatus.parse({ ...counts, jobs: rows });
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  }
  async run(actorId: string, input: z.infer<typeof runJobInput>) {
    await this.db.transaction(async (tx) => {
      const sourceKey = `admin:${actorId}:${input.kind}:${input.requestId}`;
      if (input.kind === "operations.erase") {
        const [member] = await tx
          .select({ id: members.id })
          .from(members)
          .where(eq(members.id, input.memberId));
        if (!member) throw new NotFoundError("Member");
        await enqueueJob(tx, {
          kind: input.kind,
          payload: { memberId: member.id },
          sourceKey,
        });
      } else await enqueueJob(tx, { kind: input.kind, payload: {}, sourceKey });
    });
    return { ok: true };
  }
  async control(input: z.infer<typeof controlJobInput>) {
    const where = eq(jobOutbox.id, input.id);
    const updated =
      input.action === "retry"
        ? await this.db
            .update(jobOutbox)
            .set({
              state: "pending",
              availableAt: new Date(),
              completedAt: null,
              lastError: null,
              attempts: 0,
            })
            .where(and(where, eq(jobOutbox.state, "failed")))
            .returning({ id: jobOutbox.id })
        : await this.db
            .update(jobOutbox)
            .set({
              state: input.action === "cancel" ? "cancelled" : "completed",
              completedAt: new Date(),
            })
            .where(
              and(
                where,
                eq(jobOutbox.state, "pending"),
                input.action === "acknowledge"
                  ? eq(jobOutbox.kind, "talent.followup")
                  : undefined,
              ),
            )
            .returning({ id: jobOutbox.id });
    if (!updated.length)
      throw new AppError(409, "This job is no longer eligible for that action");
    return { ok: true };
  }
}
