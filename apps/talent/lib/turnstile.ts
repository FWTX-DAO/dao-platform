const TURNSTILE_ACTION = "turnstile-spin-v1";

type SiteverifyResponse = {
  success?: boolean;
  action?: string;
  hostname?: string;
  "error-codes"?: string[];
};

type Verification =
  | { ok: true }
  | { ok: false; status: 403 | 503; reason: string };

export async function verifyTurnstile({ token, remoteIp }: { token: string; remoteIp: string | null }): Promise<Verification> {
  const secret = process.env.TURNSTILE_SECRET;
  const hostnames = new Set(
    (process.env.TURNSTILE_HOSTNAMES ?? "")
      .split(",")
      .map((hostname) => hostname.trim())
      .filter(Boolean),
  );

  if (!secret || hostnames.size === 0) {
    return { ok: false, status: 503, reason: "configuration" };
  }

  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        secret,
        response: token,
        remoteip: remoteIp ?? "",
      }),
    });
    if (!response.ok) return { ok: false, status: 403, reason: `siteverify-${response.status}` };

    const result = (await response.json()) as SiteverifyResponse;
    if (!result.success) {
      return { ok: false, status: 403, reason: result["error-codes"]?.join(",") || "rejected" };
    }
    if (result.action !== TURNSTILE_ACTION) return { ok: false, status: 403, reason: "action-mismatch" };
    if (!result.hostname || !hostnames.has(result.hostname)) return { ok: false, status: 403, reason: "hostname-mismatch" };

    return { ok: true };
  } catch {
    return { ok: false, status: 403, reason: "siteverify-unavailable" };
  }
}
