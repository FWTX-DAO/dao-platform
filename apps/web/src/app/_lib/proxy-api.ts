import { apiOrigin } from "./api-origin";

// The compatibility endpoints use binary uploads, signed webhook payloads and
// CSV responses. Forward streams byte-for-byte across the web/Worker boundary.
export async function proxyApi(request: Request) {
  const url = new URL(request.url);
  if (url.pathname !== "/mcp" && !url.pathname.startsWith("/api/"))
    return new Response(null, { status: 404 });
  const path = /^\/api\/(rpc|v1)(\/|$)/.test(url.pathname)
    ? url.pathname.slice(4)
    : url.pathname;
  const headers = new Headers();
  for (const key of [
    "authorization",
    "content-type",
    "accept",
    "stripe-signature",
    "last-event-id",
    ...(url.pathname === "/mcp" ? ["origin", "mcp-protocol-version"] : []),
  ]) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }
  if (
    !headers.has("authorization") &&
    (url.pathname.startsWith("/api/admin/") || url.pathname === "/api/verify")
  ) {
    const token = /(?:^|;\s*)privy-token=([^;\s]+)/.exec(
      request.headers.get("cookie") ?? "",
    )?.[1];
    if (token) headers.set("authorization", `Bearer ${token}`);
  }
  const init: RequestInit & { duplex: "half" } = {
    headers,
    method: request.method,
    body: request.body,
    signal: request.signal,
    duplex: "half",
    cache: "no-store",
    redirect: "error",
  };
  try {
    const response = await fetch(`${apiOrigin()}${path}${url.search}`, init);
    const downstream = new Headers({
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    });
    for (const key of [
      "content-type",
      "content-disposition",
      "retry-after",
      "www-authenticate",
    ]) {
      const value = response.headers.get(key);
      if (value) downstream.set(key, value);
    }
    return new Response(response.body, {
      status: response.status,
      headers: downstream,
    });
  } catch {
    return Response.json(
      { error: "Platform API unavailable" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
