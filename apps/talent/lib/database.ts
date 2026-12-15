import { Client } from "pg";

async function connectionString() {
  let hyperdriveConnectionString: string | undefined;

  try {
    const { env } = await import("cloudflare:workers");
    hyperdriveConnectionString = (env as { HYPERDRIVE?: { connectionString: string } })
      .HYPERDRIVE?.connectionString;
  } catch {
    // Node-based builds and tests do not provide the Workers runtime module.
  }

  const value = hyperdriveConnectionString ?? process.env.DATABASE_URL;
  if (!value) throw new Error("Database connection is not configured");
  return value;
}

export async function withDatabase<T>(run: (client: Client) => Promise<T>) {
  const client = new Client({
    connectionString: await connectionString(),
    connectionTimeoutMillis: 10_000,
  });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}
