import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
const schema = z.strictObject({
  board: z.string().min(1),
  member: z.string().min(1),
  iat: z.number().int(),
  exp: z.number().int(),
  nonce: z.uuid(),
});
function sign(body: string, secret: string) {
  if (!secret) throw new Error("Board signing is unavailable");
  return createHmac("sha256", secret)
    .update("board-room/v1." + body)
    .digest();
}
export function issueBoardTicket(
  board: string,
  member: string,
  secret: string,
  now = Math.floor(Date.now() / 1000),
) {
  const body = Buffer.from(
    JSON.stringify({
      board,
      member,
      iat: now,
      exp: now + 60,
      nonce: randomUUID(),
    }),
  ).toString("base64url");
  return body + "." + sign(body, secret).toString("base64url");
}
export function verifyBoardTicket(
  ticket: string,
  board: string,
  secret: string,
  now = Math.floor(Date.now() / 1000),
) {
  if (!secret || ticket.length > 3000) return null;
  const parts = ticket.split(".");
  if (parts.length !== 2) return null;
  try {
    const [body, signature] = parts as [string, string];
    const mac = Buffer.from(signature, "base64url"),
      expected = sign(body, secret);
    if (mac.length !== expected.length || !timingSafeEqual(mac, expected))
      return null;
    const value = schema.parse(
      JSON.parse(Buffer.from(body, "base64url").toString("utf8")),
    );
    if (
      value.board !== board ||
      value.iat > now ||
      value.exp <= now ||
      value.exp - value.iat !== 60
    )
      return null;
    return value;
  } catch {
    return null;
  }
}
