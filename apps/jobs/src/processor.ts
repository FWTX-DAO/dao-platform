import { drizzle } from "drizzle-orm/node-postgres";
import { queueTaskNotice } from "@core/agents/updates";
import { memberAreaPredicate } from "@core/work/member-eligibility";
import type { Pool, PoolClient } from "pg";
import { generateId } from "@utils/id-generator";
import { jobInput, type JobInput } from "@core/jobs/outbox";
import { syncInTransaction } from "../../../packages/content/src/write-courses";
import type { Course } from "../../../packages/content/src/manifests";
import { deliverNotification, type Send } from "./deliver";

type Dependencies = { courses: Course[]; pepper?: string; send?: Send };
type ScheduledKind =
  "ledger.verify" | "learn.sync" | "leases.recover" | "operations.retain";
export async function schedule(
  pool: Pool,
  timestamp: number,
  dailySync: boolean,
) {
  const recovery = Math.floor(timestamp / 300_000);
  // On restart, run the most recent nightly cycle. Each UTC date has one source key.
  const date = new Date(timestamp - 3 * 3_600_000).toISOString().slice(0, 10);
  const jobs: [ScheduledKind, string][] = [
    ["ledger.verify", date],
    ["operations.retain", date],
    ["leases.recover", String(recovery)],
  ];
  if (dailySync) jobs.push(["learn.sync", date]);
  for (const [kind, slot] of jobs)
    await pool.query(
      `INSERT INTO analytics.job_outbox(id,source_key,kind,payload)
   VALUES ($1,$2,$3,'{}'::jsonb) ON CONFLICT DO NOTHING`,
      [generateId(), "cron:" + kind + ":" + slot, kind],
    );
}
export async function claim(pool: Pool) {
  const token = generateId();
  const { rows } = await pool.query<{ id: string; token: string }>(
    `
  WITH next AS (SELECT id FROM analytics.job_outbox WHERE kind<>'talent.followup' AND
     ((state='pending' AND available_at<=now()) OR (state='running' AND lease_until<=now()))
     ORDER BY available_at,id FOR UPDATE SKIP LOCKED LIMIT 1)
  UPDATE analytics.job_outbox j SET state='running',attempts=attempts+1,lease_token=$1,lease_until=now()+interval '5 minutes'
  FROM next WHERE j.id=next.id RETURNING j.id,j.lease_token as token`,
    [token],
  );
  return rows[0];
}

async function recoverLeases(client: PoolClient) {
  const candidates = await client.query<{
    id: string;
    board_id: string;
    task_id: string;
    member_id: string;
  }>(`
  SELECT l.id,t.board_id,t.id as task_id,k.member_id FROM agents.task_leases l
  JOIN work.tasks t ON t.id=l.task_id JOIN agents.api_keys k ON k.id=l.key_id
  WHERE l.released_at IS NULL AND (l.expires_at<=now() OR k.expires_at<=now() OR k.revoked_at IS NOT NULL)
  ORDER BY t.board_id,t.id LIMIT 200`);
  // The supplied client already has an open, fenced outbox transaction.
  const tx = drizzle(client);
  for (const lease of candidates.rows) {
    await client.query("SELECT 1 FROM work.boards WHERE id=$1 FOR UPDATE", [
      lease.board_id,
    ]);
    const closed = await client.query(
      `UPDATE agents.task_leases l SET released_at=now() FROM agents.api_keys k WHERE
     k.id=l.key_id AND l.id=$1 AND l.released_at IS NULL AND (l.expires_at<=now() OR k.revoked_at IS NOT NULL OR k.expires_at<=now())`,
      [lease.id],
    );
    if (!closed.rowCount) continue;
    const released = await client.query(
      `UPDATE work.tasks SET status='ready',open_for_claim=true,version=version+1,updated_at=now(),
      position=(SELECT coalesce(max(position),0)+1024 FROM work.tasks WHERE board_id=$2 AND status='ready')
      WHERE id=$1 AND owner_member_id=$3 AND status='in_progress' RETURNING version`,
      [lease.task_id, lease.board_id, lease.member_id],
    );
    if (!released.rowCount) continue;
    await client.query(
      `WITH bump AS(UPDATE work.boards SET event_sequence=event_sequence+1 WHERE id=$1 RETURNING event_sequence)
     INSERT INTO work.board_events(board_id,sequence,task_id,kind,payload)
     SELECT $1,event_sequence,$2,'task.lease_expired',jsonb_build_object('version',$3::int,'from','in_progress','to','ready') FROM bump`,
      [lease.board_id, lease.task_id, released.rows[0].version],
    );
    await queueTaskNotice(tx, lease.board_id, lease.task_id);
  }
  return candidates.rowCount ?? 0;
}

async function runJob(client: PoolClient, job: JobInput, deps: Dependencies) {
  switch (job.kind) {
    case "ledger.verify": {
      const drift = (
        await client.query(
          "SELECT count(*)::int AS total FROM analytics.ledger_drift",
        )
      ).rows[0].total;
      if (drift)
        throw new Error("Point ledger drift affects " + drift + " members");
      break;
    }
    case "learn.sync":
      await syncInTransaction(client, deps.courses, true);
      break;
    case "leases.recover": {
      const processed = await recoverLeases(client);
      if (processed === 200)
        await client.query(
          `INSERT INTO analytics.job_outbox(id,source_key,kind,payload)
       VALUES($1,$2,'leases.recover','{}')`,
          [generateId(), "leases:continue:" + generateId()],
        );
      break;
    }
    case "operations.retain":
      await client.query(
        "delete from agents.usage_events where created_at<now()-interval '90 days'",
      );
      await client.query(
        "delete from agents.notifications where created_at<now()-interval '90 days'",
      );
      await client.query(
        "delete from agents.task_leases where released_at<now()-interval '90 days'",
      );
      // Assignment and review history live separately from the replay stream.
      await client.query(
        "delete from work.board_events where created_at<now()-interval '90 days'",
      );
      await client.query(
        "delete from analytics.job_outbox where state in ('completed','cancelled','failed') and coalesce(completed_at,created_at)<now()-interval '90 days'",
      );
      break;
    case "operations.erase": {
      const id = job.payload.memberId;
      await client.query(
        "delete from agents.usage_events e using agents.api_keys k where e.key_id=k.id and k.member_id=$1",
        [id],
      );
      await client.query(
        "delete from agents.notifications n using agents.api_keys k where n.key_id=k.id and k.member_id=$1",
        [id],
      );
      await client.query(
        "delete from agents.task_leases l using agents.api_keys k where l.key_id=k.id and k.member_id=$1 and l.released_at is not null",
        [id],
      );
      await client.query(
        "delete from work.board_events where actor_member_id=$1",
        [id],
      );
      await client.query(
        `delete from analytics.job_outbox where kind='agents.notify' and payload->>'keyId' in (select id from agents.api_keys where member_id=$1)`,
        [id],
      );
      break;
    }
    case "agents.notify": {
      const notice = (
        await client.query(
          `SELECT n.id,n.event_key,n.payload,n.delivered_at,k.notification_url,k.expires_at<=now() OR k.revoked_at IS NOT NULL as disabled
       FROM agents.notifications n
       JOIN agents.api_keys k ON n.key_id=k.id
       JOIN public.members m ON m.id=k.member_id
       JOIN work.tasks t ON t.id=n.payload->>'taskId' AND t.owner_member_id=m.id AND t.agent_eligible
       JOIN work.boards b ON b.id=t.board_id AND b.id=n.payload->>'boardId'
       LEFT JOIN work.board_members bm ON bm.board_id=b.id AND bm.member_id=m.id
       WHERE n.id=$1 AND k.id=$2 AND coalesce(bm.role,b.default_role) IS NOT NULL AND ${memberAreaPredicate}
       FOR UPDATE OF n`,
          [job.payload.notificationId, job.payload.keyId],
        )
      ).rows[0];
      if (
        !notice ||
        notice.delivered_at ||
        notice.disabled ||
        !notice.notification_url
      )
        break;
      await deliverNotification(
        {
          url: notice.notification_url,
          pepper: deps.pepper ?? "",
          keyId: job.payload.keyId,
          eventKey: notice.event_key,
          payload: notice.payload,
        },
        deps.send,
      );
      await client.query(
        "UPDATE agents.notifications SET delivered_at=now() WHERE id=$1",
        [notice.id],
      );
      break;
    }
    case "talent.followup":
      throw new Error("Staff acknowledgment required");
  }
}

export async function executeClaim(
  pool: Pool,
  lease: { id: string; token: string },
  deps: Dependencies,
) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("SET LOCAL statement_timeout='30s'");
    const { rows } = await client.query(
      `SELECT kind,payload FROM analytics.job_outbox
     WHERE id=$1 AND state='running' AND lease_token=$2 AND lease_until>now() FOR UPDATE`,
      [lease.id, lease.token],
    );
    if (rows.length) {
      await runJob(client, jobInput.parse(rows[0]), deps);
      await client.query(
        "UPDATE analytics.job_outbox SET state='completed',completed_at=now(),lease_token=NULL,lease_until=NULL,last_error=NULL WHERE id=$1",
        [lease.id],
      );
    }
    await client.query("COMMIT");
    return rows.length > 0;
  } catch (error) {
    await client.query("ROLLBACK");
    // Do not copy URLs, authentication material or remote response bodies to the job log.
    const message =
      error instanceof Error &&
      /^(Point ledger drift affects \d+ members|Notification destination returned HTTP \d+)$/.test(
        error.message,
      )
        ? error.message
        : "Job execution failed";
    await client.query(
      `UPDATE analytics.job_outbox SET state=CASE WHEN attempts>=6 THEN 'failed' ELSE 'pending' END,
     last_error=$3,lease_token=NULL,lease_until=NULL,available_at=now()+least(attempts*attempts,60)*interval '1 minute',
     completed_at=CASE WHEN attempts>=6 THEN now() END WHERE id=$1 AND lease_token=$2 AND state='running'`,
      [lease.id, lease.token, message],
    );
    return false;
  } finally {
    client.release();
  }
}
