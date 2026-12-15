import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterClient } from "@orpc/server";
import type { PlatformRouter } from "../../../../api/src/router";

export function createPlatformClient(
  url: string | (() => string),
  getAccessToken: () => Promise<string | null>,
  transport?: typeof fetch,
): RouterClient<PlatformRouter> {
  const link = new RPCLink({
    url,
    async headers() {
      const token = await getAccessToken();
      return token ? { authorization: `Bearer ${token}` } : {};
    },
    fetch(request, init) {
      return (transport ?? fetch)(request, {
        ...init,
        cache: "no-store",
        redirect: "error",
        credentials: "omit",
      });
    },
  });
  return createORPCClient(link);
}
