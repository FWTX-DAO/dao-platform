import { expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import {
  fileDigest,
  signStorageGrant,
  verifyStorageGrant,
} from "@shared/utils/portal-storage";
import { POST } from "../apps/web/src/app/api/providers/storage/route";

function releaseKeys() {
  return generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
}

test("storage permissions verify only for the issuing API and the authorized document", async () => {
  const keys = releaseKeys();
  const grant = { operation: "download" as const, cid: "bafytest" };
  const token = await signStorageGrant(grant, keys.privateKey);
  expect(await verifyStorageGrant(token, keys.publicKey)).toEqual(grant);
  await expect(
    verifyStorageGrant(token, releaseKeys().publicKey),
  ).rejects.toThrow();
});

test("storage refuses missing authorization and substituted upload bytes before contacting Pinata", async () => {
  const keys = releaseKeys(),
    old = process.env.STORAGE_GRANT_PUBLIC_KEY;
  try {
    process.env.STORAGE_GRANT_PUBLIC_KEY = keys.publicKey;
    const url = "https://dao.example/api/providers/storage";
    expect((await POST(new Request(url, { method: "POST" }))).status).toBe(401);
    const auth = await signStorageGrant(
      {
        operation: "upload",
        name: "evidence.txt",
        mime: "text/plain",
        digest: await fileDigest(new Blob(["original"])),
      },
      keys.privateKey,
    );
    const result = await POST(
      new Request(url, {
        method: "POST",
        headers: { authorization: "Bearer " + auth },
        body: "replacement",
      }),
    );
    expect(result.status).toBe(403);
  } finally {
    if (old === undefined) delete process.env.STORAGE_GRANT_PUBLIC_KEY;
    else process.env.STORAGE_GRANT_PUBLIC_KEY = old;
  }
});
