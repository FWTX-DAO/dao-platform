import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "./schema";
import { databaseConnectionOptions } from "./connection-options";

function connect(options: PoolConfig) {
  return drizzle(new Pool(options), { schema });
}
export type Database = ReturnType<typeof connect>;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const requestDatabase = new AsyncLocalStorage<Database>();
let processDatabase: Database | undefined;

function currentDatabase(): Database {
  const scoped = requestDatabase.getStore();
  if (scoped) return scoped;
  if (!processDatabase) {
    if (!process.env.DATABASE_URL)
      throw new Error("DATABASE_URL environment variable is not set");
    processDatabase = connect(
      databaseConnectionOptions(process.env.DATABASE_URL),
    );
  }
  return processDatabase;
}

// Existing repositories import this handle once. Resolve it on use so concurrent
// Worker requests can never share a pg socket or an in-progress transaction.
export const db = new Proxy({} as Database, {
  get(_target, key: keyof Database) {
    const database = currentDatabase();
    const value = Reflect.get(database, key, database);
    return typeof value === "function" ? value.bind(database) : value;
  },
});

export async function withRequestDatabase<T>(
  connectionString: string,
  run: (database: Database) => Promise<T>,
): Promise<T> {
  const database = connect({
    connectionString,
    max: 3,
    connectionTimeoutMillis: 8000,
  });
  try {
    return await requestDatabase.run(database, run, database);
  } finally {
    await database.$client.end();
  }
}

export * from "./schema";
export * from "./talent-schema";
