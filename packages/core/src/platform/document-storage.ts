import { pinataHelpers } from "@shared/utils/api-helpers";
import { portalProviderOrigin } from "./provider-origin";
import {
  fileDigest,
  signStorageGrant,
  type StorageGrant,
} from "@shared/utils/portal-storage";

async function requestStorage(grant: StorageGrant, file?: File) {
  const origin = portalProviderOrigin();
  const key = process.env.STORAGE_GRANT_PRIVATE_KEY;
  if (!origin || !key) throw new Error("Document storage is unavailable");
  const response = await fetch(new URL("/api/providers/storage", origin), {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    headers: {
      authorization: "Bearer " + (await signStorageGrant(grant, key)),
    },
    body: file,
  });
  if (!response.ok) throw new Error("Document storage request failed");
  return response.json();
}

export async function uploadDocument(
  file: File,
): Promise<{ id: string; cid: string }> {
  if (!process.env.PORTAL_PROVIDER_ORIGIN)
    return pinataHelpers.uploadFile(file, {
      name: file.name,
      network: "private",
    });
  const result = await requestStorage(
    {
      operation: "upload",
      name: file.name,
      mime: file.type,
      digest: await fileDigest(file),
    },
    file,
  );
  if (typeof result.id !== "string" || typeof result.cid !== "string")
    throw new Error("Invalid upload response");
  return result;
}

export async function documentDownloadUrl(cid: string): Promise<string> {
  if (!process.env.PORTAL_PROVIDER_ORIGIN)
    return pinataHelpers.createDownloadLink(cid, { expires: 3600 });
  const result = await requestStorage({ operation: "download", cid });
  if (typeof result.url !== "string" || !result.url.startsWith("https://"))
    throw new Error("Invalid download response");
  return result.url;
}
