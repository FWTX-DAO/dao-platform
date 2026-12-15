import { sql } from "drizzle-orm";
import { db } from "./index";
import type { Database } from "./index";

export async function verifyPoints(database: Database = db) {
  const result = await database.execute<{ members: number; drift: number }>(sql`
 WITH balances AS (SELECT member_id, sum(points) AS points FROM public.point_awards GROUP BY member_id)
 SELECT count(*)::int AS members, count(*) FILTER (WHERE m.contribution_points <> coalesce(b.points,0))::int AS drift
 FROM public.members m LEFT JOIN balances b ON b.member_id=m.id`);
  return result.rows[0]!;
}
if (import.meta.main) {
  try {
    const result = await verifyPoints();
    console.log(JSON.stringify(result));
    if (result.drift) process.exitCode = 1;
  } finally {
    await db.$client.end();
  }
}
