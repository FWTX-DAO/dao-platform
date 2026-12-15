import { expect, test } from "bun:test";
import { Client } from "pg";
import { sql } from "drizzle-orm";
import { generateId } from "@utils/id-generator";
import { withRequestDatabase } from "@core/database";
import {
  confirmConnection,
  connectionStatus,
  importSkill,
  providerProof,
  reviewProfile,
} from "@core/connections/service";
import { insertSubmission } from "../apps/talent/lib/intake";
import type { TalentSubmission } from "../apps/talent/lib/talent";

const supplied = process.env.DAO_TEST_DATABASE_URL;
test.skipIf(!supplied)(
  "Talent intake has insert-only privileges and queues one follow-up; member links and skill imports require independent verified identities",
  async () => {
    const target = new URL(supplied!);
    if (
      target.hostname !== "127.0.0.1" ||
      target.port !== "55433" ||
      !["/dao_referral_test", "/dao_learn_test"].includes(target.pathname)
    )
      throw new Error("Use a disposable local DAO database");
    const id = generateId(),
      otherId = generateId(),
      staffId = generateId(),
      email = id + "@example.test";
    const input: TalentSubmission = {
      fullName: "Talent fixture",
      email,
      location: "Fort Worth",
      currentWork: "QA",
      skills: "Local SQL, Testing",
      opportunityInterests: ["collaboration"],
      workPreferences: ["remote"],
      githubUrl: "https://github.com/unverified-form-value",
      whatDoYouWantToBuild: "Better reports",
      vision25Years: "An accessible city",
      consent: true,
      turnstileToken: "fixture",
    };
    const member = { memberId: id, active: true, admin: false },
      other = { ...member, memberId: otherId },
      admin = { ...member, memberId: staffId, admin: true };
    const did = "did:privy:" + id;
    const proof = providerProof(did, {
      id: did,
      linked_accounts: [
        { type: "email", address: email.toUpperCase(), verified_at: 1 },
        {
          type: "github_oauth",
          subject: "1234-" + id,
          username: "verified-login",
          verified_at: 1,
        },
      ],
    });
    const clients = await Promise.all(
      [0, 1].map(async () => {
        const c = new Client({ connectionString: supplied });
        await c.connect();
        return c;
      }),
    );
    try {
      await withRequestDatabase(supplied!, async (db) => {
        const ids = sql.join(
          [id, otherId, staffId].map((x) => sql`${x}`),
          sql`,`,
        );
        let profileId = "";
        try {
          for (const x of [id, otherId, staffId]) {
            await db.execute(
              sql`INSERT INTO public.users(id,privy_did) VALUES(${x},${"did:privy:" + x})`,
            );
            await db.execute(
              sql`INSERT INTO public.members(id,user_id) VALUES(${x},${x})`,
            );
          }
          const c = clients[0]!;
          await c.query("BEGIN");
          await c.query("SET LOCAL ROLE dao_talent_intake");
          await expect(
            c.query("SELECT id FROM talent.profiles LIMIT 1"),
          ).rejects.toThrow("permission denied");
          await c.query("ROLLBACK");
          // Simulate an unavailable queue on the real database and check that intake rolls back.
          await clients[1]!.query("BEGIN");
          try {
            await clients[1]!.query(
              "LOCK TABLE analytics.job_outbox IN SHARE MODE",
            );
            await c.query("SET lock_timeout='50ms'");
            await expect(insertSubmission(c, input)).rejects.toThrow(
              "lock timeout",
            );
            expect(
              (
                await db.execute(
                  sql`SELECT id FROM talent.profiles WHERE lower(email)=${email}`,
                )
              ).rows,
            ).toHaveLength(0);
          } finally {
            await clients[1]!.query("ROLLBACK");
            await c.query("RESET lock_timeout");
          }
          await Promise.all(clients.map((c) => insertSubmission(c, input)));
          const read = async () =>
            (
              await db.execute<{
                id: string;
                full_name: string;
                status: string;
              }>(
                sql`SELECT id,full_name,status FROM talent.profiles WHERE lower(email)=${email}`,
              )
            ).rows;
          const profiles = await read();
          expect(profiles).toHaveLength(1);
          profileId = profiles[0]!.id;
          const queued = () =>
            db.execute(
              sql`SELECT kind,payload FROM analytics.job_outbox WHERE source_key=${"talent:" + profileId + ":followup"}`,
            );
          expect((await queued()).rows).toEqual([
            { kind: "talent.followup", payload: { profileId } },
          ]);
          await insertSubmission(c, {
            ...input,
            email: email.toUpperCase(),
            fullName: "Replacement",
          });
          expect((await read())[0]?.full_name).toBe(input.fullName);
          expect(() =>
            providerProof(did, { id: "did:privy:other", linked_accounts: [] }),
          ).toThrow("Forbidden");
          const unverified = providerProof(did, {
            id: did,
            linked_accounts: [
              { type: "email", address: email },
              { type: "github_oauth", subject: "fake" },
            ],
          });
          expect(
            (await connectionStatus(db, member, unverified)).talentMatches,
          ).toHaveLength(0);
          await expect(
            confirmConnection(db, member, unverified, {
              provider: "talent",
              profileId,
            }),
          ).rejects.toThrow("verified email");
          await expect(
            confirmConnection(db, member, proof, {
              provider: "github",
              subject: "unverified-form-value",
            }),
          ).rejects.toThrow("Verify");
          expect(
            (await connectionStatus(db, member, proof)).talentMatches[0]?.id,
          ).toBe(profileId);
          const results = await Promise.allSettled([
            confirmConnection(db, member, proof, {
              provider: "talent",
              profileId,
            }),
            confirmConnection(db, member, proof, {
              provider: "talent",
              profileId,
            }),
          ]);
          expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(
            1,
          );
          await expect(
            confirmConnection(db, other, proof, {
              provider: "talent",
              profileId,
            }),
          ).rejects.toThrow("already connected");
          await confirmConnection(db, member, proof, {
            provider: "github",
            subject: proof.github[0]!.subject,
          });
          await expect(
            confirmConnection(db, other, proof, {
              provider: "github",
              subject: proof.github[0]!.subject,
            }),
          ).rejects.toThrow("already connected");
          const map = {
            profileId,
            rawSkill: "Local SQL",
            name: "Local SQL",
            skillSlug: "local-sql-" + id,
          };
          await expect(reviewProfile(db, member, profileId)).rejects.toThrow(
            "Forbidden",
          );
          expect((await reviewProfile(db, admin, profileId)).githubLinked).toBe(
            true,
          );
          await expect(importSkill(db, member, map)).rejects.toThrow(
            "Forbidden",
          );
          await expect(
            importSkill(db, admin, { ...map, rawSkill: "Made up" }),
          ).rejects.toThrow("Select a skill");
          expect((await importSkill(db, admin, map)).imported).toBe(true);
          expect((await importSkill(db, admin, map)).imported).toBe(false);
          expect((await reviewProfile(db, admin, profileId)).imported).toEqual([
            map.skillSlug,
          ]);
          expect(
            (
              await db.execute(
                sql`SELECT metadata->>'reviewerMemberId' AS reviewer FROM public.member_activities WHERE member_id=${id}`,
              )
            ).rows,
          ).toEqual([{ reviewer: staffId }]);
          await db.execute(
            sql`UPDATE talent.profiles SET status='archived' WHERE id=${profileId}::uuid`,
          );
          await insertSubmission(c, { ...input, fullName: "Try to reopen" });
          expect((await read())[0]).toMatchObject({
            status: "archived",
            full_name: input.fullName,
          });
          expect((await queued()).rows).toHaveLength(1);
          await expect(
            confirmConnection(db, other, proof, {
              provider: "talent",
              profileId,
            }),
          ).rejects.toThrow("verified email");
          await expect(importSkill(db, admin, map)).rejects.toThrow(
            "active member",
          );
        } finally {
          await db.transaction(async (tx) => {
            await tx.execute(
              sql`DELETE FROM analytics.job_outbox WHERE payload->>'profileId' IN (SELECT id::text FROM talent.profiles WHERE lower(email)=${email})`,
            );
            await tx.execute(
              sql`DELETE FROM talent.profiles WHERE lower(email)=${email}`,
            );
            for (const table of [
              "member_identities",
              "member_skills",
              "member_activities",
              "point_awards",
            ])
              await tx.execute(
                sql`DELETE FROM public.${sql.raw(table)} WHERE member_id IN (${ids})`,
              );
            await tx.execute(
              sql`DELETE FROM public.skills WHERE slug=${"local-sql-" + id}`,
            );
            await tx.execute(
              sql`DELETE FROM public.members WHERE id IN (${ids})`,
            );
            await tx.execute(
              sql`DELETE FROM public.users WHERE id IN (${ids})`,
            );
          });
        }
      });
    } finally {
      await Promise.all(clients.map((c) => c.end()));
    }
  },
  20000,
);
