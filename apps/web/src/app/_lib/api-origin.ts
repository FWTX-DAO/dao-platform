// Read the deployment's configured origin. A forwarded Host header must never
// determine where we send a member's bearer token.
export function apiOrigin(): string {
  const raw = process.env.API_ORIGIN;
  if (!raw) throw new Error("API_ORIGIN is required");
  const url = new URL(raw);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("Invalid API_ORIGIN");
  return url.origin;
}
