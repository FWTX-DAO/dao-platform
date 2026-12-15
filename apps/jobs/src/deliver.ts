import { parse as parseIP } from "ipaddr.js";
import { z } from "zod";
import {
  notificationSecret,
  notificationSignature,
} from "@core/jobs/notification-signature";

export type Send = (url: URL, init: RequestInit) => Promise<Response>;
const response = z.object({
  Status: z.number(),
  Answer: z.array(z.object({ type: z.number(), data: z.string() })).optional(),
});
export async function publicDestination(value: string, send: Send = fetch) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.hash ||
    !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i.test(url.hostname) ||
    /(?:^|\.)(localhost|local|internal|test|invalid|example|onion)$/.test(
      url.hostname,
    )
  )
    throw new Error("A public HTTPS notification hostname is required");
  const answers = await Promise.all(
    ["A", "AAAA"].map(async (type) => {
      const endpoint = new URL("https://cloudflare-dns.com/dns-query");
      endpoint.searchParams.set("name", url.hostname);
      endpoint.searchParams.set("type", type);
      const result = await send(endpoint, {
        headers: { Accept: "application/dns-json" },
        redirect: "error",
        signal: AbortSignal.timeout(4000),
      });
      if (!result.ok) throw new Error("Notification DNS lookup failed");
      const dns = response.parse(await result.json());
      if (dns.Status !== 0) throw new Error("Notification DNS lookup failed");
      return (
        dns.Answer?.filter((a) => a.type === 1 || a.type === 28).map(
          (a) => a.data,
        ) ?? []
      );
    }),
  );
  const addresses = answers.flat();
  if (
    !addresses.length ||
    addresses.some((a) => parseIP(a).range() !== "unicast")
  )
    throw new Error("Notification hostname must resolve to public addresses");
  return url;
}

export async function deliverNotification(
  args: {
    url: string;
    pepper: string;
    keyId: string;
    eventKey: string;
    payload: unknown;
  },
  send: Send = fetch,
) {
  const url = await publicDestination(args.url, send);
  const body = JSON.stringify({
    id: args.eventKey,
    type: "agent.notification",
    data: args.payload,
  });
  if (new TextEncoder().encode(body).length > 65536)
    throw new Error("Notification exceeds 64 KiB");
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = await notificationSignature(
    await notificationSecret(args.pepper, args.keyId),
    timestamp,
    args.eventKey,
    body,
  );
  // The global_fetch_strictly_public binding enforces public-Internet routing
  // even if the endpoint's DNS changes after validation. No private gateway
  // or service binding participates in member-configured deliveries.
  const result = await send(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    body,
    headers: {
      "Content-Type": "application/json",
      "X-DAO-Event-ID": args.eventKey,
      "X-DAO-Timestamp": timestamp,
      "X-DAO-Signature": signature,
    },
  });
  await result.body?.cancel();
  if (!result.ok)
    throw new Error("Notification destination returned HTTP " + result.status);
}
