import { apiOrigin } from "./api-origin";

export async function proxyApi(request: Request) {
  const incoming = new URL(request.url);
  const path = incoming.pathname.slice("/api".length);
  if (!/^\/(rpc|v1)(\/|$)/.test(path))
    return new Response(null, { status: 404 });
  const headers = new Headers();
  for (const name of [
    "authorization",
    "content-type",
    "accept",
    "last-event-id",
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  try {
    const init: RequestInit & { duplex: "half" } = {
      headers,
      method: request.method,
      body: request.body,
      duplex: "half",
      cache: "no-store",
      redirect: "error",
      signal: request.signal,
    };
    const upstream = await fetch(
      `${apiOrigin()}${path}${incoming.search}`,
      init,
    );
    const responseHeaders = new Headers({
      "cache-control": "private, no-store",
    });
    for (const name of ["content-type", "retry-after", "www-authenticate"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return Response.json(
      { error: "Platform API unavailable" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
