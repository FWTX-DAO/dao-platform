import type { Client } from "pg";
import { getTableConfig } from "drizzle-orm/pg-core";
import { talentProfiles } from "./talent-schema";

type SnapshotTable = {
  schema: string;
  name: string;
  columns: Record<string, { name: string; type: string; notNull: boolean }>;
  checkConstraints: Record<string, { name: string }>;
  uniqueConstraints: Record<string, { name: string }>;
  foreignKeys: Record<string, { name: string }>;
};

async function snapshot(version: "0004" | "0005") {
  const file = new URL(
    `./migrations/meta/${version}_snapshot.json`,
    import.meta.url,
  );
  return (await Bun.file(file).json()).tables as Record<string, SnapshotTable>;
}

async function verifySnapshot(client: Client, version: "0004" | "0005") {
  const tables = await snapshot(version);
  const expected = Object.values(tables);
  const schemas = [...new Set(expected.map((t) => t.schema || "public"))];
  const { rows } = await client.query<{
    key: string;
    type: string;
    required: boolean;
  }>(
    `
    SELECT n.nspname||'.'||c.relname||'.'||a.attname as key,
           pg_catalog.format_type(a.atttypid,a.atttypmod) as type,a.attnotnull as required
    FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid=a.attrelid
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname = ANY($1) AND c.relkind in ('r','p') AND a.attnum>0 AND NOT a.attisdropped`,
    [schemas],
  );
  const columns = new Map(rows.map((row) => [row.key, row]));
  const constraints = await client.query<{ key: string }>(
    `
    SELECT n.nspname||'.'||c.relname||'.'||k.conname as key FROM pg_catalog.pg_constraint k
    JOIN pg_catalog.pg_class c ON c.oid=k.conrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname=ANY($1) AND k.convalidated`,
    [schemas],
  );
  const actualConstraints = new Set(constraints.rows.map((row) => row.key));
  let count = 0;
  for (const table of expected) {
    const key = `${table.schema || "public"}.${table.name}`;
    for (const column of Object.values(table.columns)) {
      const actual = columns.get(`${key}.${column.name}`);
      if (
        !actual ||
        actual.type !== column.type ||
        actual.required !== column.notNull
      )
        throw new Error(
          `Snapshot ${version} column mismatch at ${key}.${column.name}`,
        );
      count++;
    }
    for (const constraint of [
      ...Object.values(table.checkConstraints),
      ...Object.values(table.uniqueConstraints),
      ...Object.values(table.foreignKeys),
    ]) {
      // PostgreSQL truncates identifiers to NAMEDATALEN-1 bytes.
      if (!actualConstraints.has(`${key}.${constraint.name.slice(0, 63)}`))
        throw new Error(
          `Snapshot ${version} constraint missing at ${key}.${constraint.name}`,
        );
    }
  }
  return count;
}

export async function verifyPlatformBaseline(client: Client) {
  const count = await verifySnapshot(client, "0004");
  const existing = await client.query(
    `
    SELECT nspname AS object FROM pg_namespace WHERE nspname=ANY($1)
    UNION ALL SELECT relname FROM pg_class WHERE relnamespace='public'::regnamespace AND relname=ANY($2)
    UNION ALL SELECT attname FROM pg_attribute WHERE attrelid='public.passport_stamps'::regclass
      AND attname='source_key' AND NOT attisdropped`,
    [
      ["work", "learn", "analytics", "agents"],
      [
        "member_identities",
        "skills",
        "member_skills",
        "point_awards",
        "stamp_reversals",
      ],
    ],
  );
  if (existing.rowCount)
    throw new Error(
      "Platform objects already exist; reconcile applied or partial migration before proceeding",
    );

  const { rows } = await client.query<{ name: string; type: string }>(`
    SELECT a.attname as name,pg_catalog.format_type(a.atttypid,a.atttypmod) as type
    FROM pg_attribute a WHERE a.attrelid=to_regclass('talent.profiles') AND a.attnum>0 AND NOT a.attisdropped`);
  const types = new Map(rows.map((row) => [row.name, row.type]));
  for (const column of getTableConfig(talentProfiles).columns) {
    if (types.get(column.name) !== column.getSQLType())
      throw new Error(`Missing or incompatible talent.profiles.${column.name}`);
  }
  const result = await client.query(`
    SELECT EXISTS(SELECT 1 FROM pg_index i WHERE i.indrelid='talent.profiles'::regclass AND i.indisunique AND i.indisvalid
      AND i.indpred IS NULL AND i.indnkeyatts=1 AND pg_get_indexdef(i.indexrelid,1,true)='lower(email)') AS unique_email,
      to_regprocedure('pg_catalog.uuidv7()') IS NOT NULL AS uuid_v7`);
  if (!result.rows[0]?.unique_email)
    throw new Error("Missing Talent unique email index");
  if (!result.rows[0]?.uuid_v7)
    throw new Error("Platform migration requires PostgreSQL UUIDv7 support");
  return count;
}

export async function verifyAppliedPlatform(client: Client) {
  await verifySnapshot(client, "0005");
  const { rows } = await client.query(`
    SELECT has_table_privilege('dao_talent_intake','talent.profiles','INSERT') as intake_insert,
      has_table_privilege('dao_talent_intake','talent.profiles','UPDATE') as intake_update,
      has_table_privilege('dao_talent_intake','talent.profiles','SELECT') as intake_select,
      has_table_privilege('dao_talent_intake','talent.profiles','DELETE') as intake_delete,
      has_table_privilege('dao_platform_api','public.point_awards','INSERT') as award_insert,
      has_table_privilege('dao_platform_jobs','analytics.job_outbox','UPDATE') as job_update,
      (SELECT bool_and(has_column_privilege('dao_platform_jobs',rel,col,'SELECT'))
       FROM (VALUES ('public.membership_tiers','id'),('public.membership_tiers','is_active'),('public.membership_tiers','price_cents'),
         ('public.roles','id'),('public.roles','level'),('public.member_roles','member_id'),('public.member_roles','role_id'),
         ('public.member_roles','is_active'),('public.member_roles','granted_at'),('public.member_roles','expires_at')) p(rel,col)) as job_entitlements`);
  const grants = rows[0];
  if (
    !grants.intake_insert ||
    grants.intake_update ||
    grants.intake_select ||
    grants.intake_delete ||
    !grants.award_insert ||
    !grants.job_update ||
    !grants.job_entitlements
  )
    throw new Error("Platform runtime privileges failed verification");
}

export async function verifyPointCutover(client: Client) {
  await verifyAppliedPlatform(client);
  const result =
    await client.query(`SELECT EXISTS(SELECT FROM analytics.ledger_drift) AS drift,
    EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.members'::regclass
    AND tgname='bridge_legacy_points' AND tgenabled='O') AS bridge`);
  if (result.rows[0].drift)
    throw new Error("Cannot retire legacy points bridge with ledger drift");
  if (!result.rows[0].bridge)
    throw new Error("Legacy points bridge is absent or disabled");
}
