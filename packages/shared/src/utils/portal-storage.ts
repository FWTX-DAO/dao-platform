import { importPKCS8, importSPKI, jwtVerify, SignJWT } from "jose";
import { createHash } from "node:crypto";

const issuer = "fwtx-dao-platform-api";
const audience = "fwtx-dao-document-storage";

export type StorageGrant =
  | { operation: "upload"; name: string; mime: string; digest: string }
  | { operation: "download"; cid: string };

export async function fileDigest(file: Blob) {
  return createHash("sha256")
    .update(new Uint8Array(await file.arrayBuffer()))
    .digest("hex");
}

export async function signStorageGrant(
  grant: StorageGrant,
  privateKey: string,
) {
  const key = await importPKCS8(privateKey, "EdDSA");
  return new SignJWT(grant)
    .setProtectedHeader({ alg: "EdDSA" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime("60s")
    .sign(key);
}

export async function verifyStorageGrant(
  token: string,
  publicKey: string,
): Promise<StorageGrant> {
  const key = await importSPKI(publicKey, "EdDSA");
  const { payload } = await jwtVerify(token, key, {
    issuer,
    audience,
    algorithms: ["EdDSA"],
    requiredClaims: ["exp", "iat"],
    maxTokenAge: "60s",
  });
  if (
    payload.operation === "download" &&
    typeof payload.cid === "string" &&
    /^[A-Za-z0-9]+$/.test(payload.cid)
  )
    return { operation: "download", cid: payload.cid };
  if (
    payload.operation === "upload" &&
    typeof payload.name === "string" &&
    typeof payload.mime === "string" &&
    typeof payload.digest === "string" &&
    /^[0-9a-f]{64}$/.test(payload.digest)
  )
    return {
      operation: "upload",
      name: payload.name,
      mime: payload.mime,
      digest: payload.digest,
    };
  throw new Error("Invalid storage permission");
}
