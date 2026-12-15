import { cookies } from "next/headers";
import { createPlatformClient } from "./platform-client";
import { apiOrigin } from "./api-origin";

export async function getPlatformClient() {
  const token = (await cookies()).get("privy-token")?.value ?? null;
  return createPlatformClient(`${apiOrigin()}/rpc`, async () => token);
}
