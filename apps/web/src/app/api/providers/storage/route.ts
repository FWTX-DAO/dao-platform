import { pinataHelpers } from "@shared/utils/api-helpers";
import { fileDigest, verifyStorageGrant } from "@shared/utils/portal-storage";

export async function POST(request: Request) {
  const key = process.env.STORAGE_GRANT_PUBLIC_KEY;
  if (!key) return new Response(null, { status: 503 });
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return new Response(null, { status: 401 });
  const grant = await verifyStorageGrant(auth.slice(7), key).catch(() => null);
  if (!grant) return new Response(null, { status: 403 });
  const headers = { "cache-control": "private, no-store" };
  try {
    if (grant.operation === "download") {
      const url = await pinataHelpers.createDownloadLink(grant.cid, {
        expires: 3600,
      });
      return Response.json({ url }, { headers });
    }
    const body = await request.blob();
    if ((await fileDigest(body)) !== grant.digest)
      return new Response(null, { status: 403 });
    const file = new File([body], grant.name, { type: grant.mime });
    const { id, cid } = await pinataHelpers.uploadFile(file, {
      name: file.name,
      network: "private",
    });
    return Response.json({ id, cid }, { headers });
  } catch {
    return Response.json(
      { error: "Storage provider unavailable" },
      { status: 502, headers },
    );
  }
}
