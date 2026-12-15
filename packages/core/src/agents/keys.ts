import { and, desc, eq, isNull } from "drizzle-orm";
import type { Database, Transaction } from "@core/database";
import { agentKeys } from "@core/database/schema";
import {
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@core/errors";
import { generateId } from "@utils/id-generator";
import { notificationSecret } from "@core/jobs/notification-signature";
import { keySummary, type AgentKeyInput } from "@dao/contract/agents";
import { WorkRepository } from "@core/work/repository";

const keyPattern = /^dao_([0-9a-f-]{36})\.([a-zA-Z0-9_-]{43})$/;
function secretBytes() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}
async function digest(pepper: string, token: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pepper),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token)),
  );
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
type Key = typeof agentKeys.$inferSelect;
function summary(k: Key) {
  return keySummary.parse({
    ...k,
    revokedAt: k.revokedAt?.toISOString() ?? null,
    expiresAt: k.expiresAt.toISOString(),
    createdAt: k.createdAt.toISOString(),
  });
}
export function requirePepper(pepper: string | undefined) {
  if (!pepper) throw new NotFoundError("Member agents");
  return pepper;
}

export async function issueKey(
  db: Database,
  memberId: string,
  pepper: string,
  input: AgentKeyInput,
) {
  requirePepper(pepper);
  if (input.notificationUrl) {
    const u = new URL(input.notificationUrl);
    if (
      u.username ||
      u.password ||
      u.hash ||
      !/^https:$/.test(u.protocol) ||
      !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i.test(u.hostname) ||
      /(?:^|\.)(localhost|local|internal|test|invalid|example|onion)$/.test(
        u.hostname,
      )
    )
      throw new ValidationError("Choose a public HTTPS notification endpoint");
  }
  const id = generateId(),
    token = "dao_" + id + "." + secretBytes();
  const [row] = await db
    .insert(agentKeys)
    .values({
      id,
      memberId,
      keyHash: await digest(pepper, token),
      name: input.name,
      scopes: input.scopes,
      expiresAt: new Date(Date.now() + input.expiresInDays * 86400000),
      dailyBudget: input.dailyBudget,
      perMinuteLimit: input.perMinuteLimit,
      notificationUrl: input.notificationUrl,
    })
    .returning();
  return {
    key: summary(row!),
    token,
    verificationSecret: await notificationSecret(pepper, id),
  };
}
export async function listKeys(db: Database, memberId: string) {
  return (
    await db
      .select()
      .from(agentKeys)
      .where(eq(agentKeys.memberId, memberId))
      .orderBy(desc(agentKeys.createdAt))
  ).map(summary);
}
export async function revokeKey(db: Database, memberId: string, id: string) {
  const [row] = await db
    .update(agentKeys)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(agentKeys.id, id),
        eq(agentKeys.memberId, memberId),
        isNull(agentKeys.revokedAt),
      ),
    )
    .returning({ id: agentKeys.id });
  if (!row) throw new NotFoundError("Active agent key");
  return { ok: true };
}
export async function authenticateKey(
  tx: Transaction,
  pepper: string,
  token: string,
) {
  requirePepper(pepper);
  const id = keyPattern.exec(token)?.[1];
  if (!id) throw new UnauthorizedError("Invalid agent key");
  const [key] = await tx
    .select()
    .from(agentKeys)
    .where(
      and(
        eq(agentKeys.id, id),
        eq(agentKeys.keyHash, await digest(pepper, token)),
      ),
    )
    .for("update");
  if (!key || key.revokedAt || key.expiresAt <= new Date())
    throw new UnauthorizedError("Invalid agent key");
  if (!(await new WorkRepository(tx).memberEligible(key.memberId)))
    throw new ForbiddenError("Active DAO membership is required");
  return key;
}
