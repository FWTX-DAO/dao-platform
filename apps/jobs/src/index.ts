import { Pool } from "pg";
import catalog from "../generated/catalog.json";
import type { Course } from "../../../packages/content/src/manifests";
import { claim, executeClaim, schedule } from "./processor";

interface Bindings {
  HYPERDRIVE: { connectionString: string };
  API_KEY_PEPPER?: string;
  LEARN_DAILY_SYNC?: string;
}
function connection(env: Bindings) {
  return new Pool({
    connectionString: env.HYPERDRIVE.connectionString,
    max: 1,
    connectionTimeoutMillis: 5000,
  });
}
const worker = {
  async scheduled(event: { scheduledTime: number }, env: Bindings) {
    const pool = connection(env),
      deadline = Date.now() + 45000;
    try {
      await schedule(
        pool,
        event.scheduledTime,
        env.LEARN_DAILY_SYNC === "true",
      );
      for (let count = 0; count < 30 && Date.now() < deadline; count++) {
        const lease = await claim(pool);
        if (!lease) break;
        await executeClaim(pool, lease, {
          courses: catalog as Course[],
          pepper: env.API_KEY_PEPPER,
        });
      }
    } finally {
      await pool.end();
    }
  },
  async fetch(request: Request, env: Bindings) {
    if (request.method !== "GET" || new URL(request.url).pathname !== "/health")
      return new Response(null, { status: 404 });
    const pool = connection(env);
    try {
      const { rows } = await pool.query(
        `select has_table_privilege('analytics.job_outbox','UPDATE') as ready`,
      );
      return Response.json(
        { service: "dao-jobs", ready: rows[0].ready },
        {
          status: rows[0].ready ? 200 : 503,
          headers: { "Cache-Control": "no-store" },
        },
      );
    } catch {
      return Response.json(
        { service: "dao-jobs", ready: false },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    } finally {
      await pool.end();
    }
  },
};

export default worker;
