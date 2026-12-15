import { sql } from "drizzle-orm";
import type { Transaction } from "@core/database";
import { agentNotifications } from "@core/database/schema";
import { enqueueJob } from "@core/jobs/outbox";
import { generateId } from "@utils/id-generator";

// Notify the most recent lease holder only while its member still owns the
// eligible task. This includes the human decision following agent submission.
export async function queueTaskNotice(
  tx: Pick<Transaction, "execute" | "insert">,
  boardId: string,
  taskId: string,
) {
  const { rows } = await tx.execute<{
    id: string;
    sequence: string;
    kind: string;
    status: string;
    version: number;
  }>(sql`
 SELECT k.id,b.event_sequence::text as sequence,e.kind,t.status,t.version
 FROM work.boards b JOIN work.tasks t ON t.board_id=b.id
 JOIN work.board_events e ON e.board_id=b.id AND e.sequence=b.event_sequence AND e.task_id=t.id
 JOIN LATERAL (SELECT key_id,released_at FROM agents.task_leases l WHERE l.task_id=t.id ORDER BY (l.released_at IS NULL) DESC,l.created_at DESC,l.id DESC LIMIT 1) recent ON true
 JOIN agents.api_keys k ON k.id=recent.key_id AND k.member_id=t.owner_member_id
 WHERE b.id=${boardId} AND t.id=${taskId} AND t.agent_eligible AND (e.kind NOT IN ('task.claim','task.start') OR recent.released_at IS NULL) AND k.notification_url is not null AND k.revoked_at is null AND k.expires_at>now()`);
  const key = rows[0];
  if (!key) return;
  const eventKey = `board:${boardId}:${key.sequence}`;
  const [notice] = await tx
    .insert(agentNotifications)
    .values({
      id: generateId(),
      keyId: key.id,
      eventKey,
      payload: {
        boardId,
        taskId,
        kind: key.kind,
        status: key.status,
        version: key.version,
      },
    })
    .onConflictDoNothing()
    .returning({ id: agentNotifications.id });
  if (notice)
    await enqueueJob(tx, {
      kind: "agents.notify",
      sourceKey: "agent-notification:" + notice.id,
      payload: { keyId: key.id, notificationId: notice.id },
    });
}
