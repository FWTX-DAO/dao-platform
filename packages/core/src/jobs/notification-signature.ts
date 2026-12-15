const encoder = new TextEncoder();
async function hmac(secret: string, message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(message)),
  );
}
export async function notificationSecret(pepper: string, keyId: string) {
  if (!pepper) throw new Error("Agent notifications require API_KEY_PEPPER");
  const bytes = await hmac(pepper, "dao.agent.notifications.v1:" + keyId);
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}
export async function notificationSignature(
  secret: string,
  timestamp: string,
  eventKey: string,
  body: string,
) {
  const bytes = await hmac(secret, `${timestamp}.${eventKey}.${body}`);
  return (
    "v1=" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  );
}
