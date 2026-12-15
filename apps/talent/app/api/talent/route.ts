import { NextResponse } from "next/server";
import { withDatabase } from "@/lib/database";
import { insertSubmission } from "@/lib/intake";
import { talentSubmissionSchema } from "@/lib/talent";
import { verifyTurnstile } from "@/lib/turnstile";

export const runtime = "edge";

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ message: "Please submit a valid questionnaire." }, { status: 400 }); }

  const parsed = talentSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = typeof issue?.path[0] === "string" ? issue.path[0] : undefined;
    return NextResponse.json(
      { message: issue?.message ?? "Please review your answers and try again.", field },
      { status: 400 },
    );
  }
  if (parsed.data.website) return NextResponse.json({ ok: true });

  const humanCheck = await verifyTurnstile({
    token: parsed.data.turnstileToken,
    remoteIp: request.headers.get("CF-Connecting-IP"),
  });
  if (!humanCheck.ok) {
    console.warn("Turnstile verification failed", humanCheck.reason);
    return NextResponse.json(
      { message: humanCheck.status === 503 ? "Human verification is temporarily unavailable. Please try again shortly." : "Please complete the human verification and try again." },
      { status: humanCheck.status },
    );
  }

  try {
    await withDatabase(client => insertSubmission(client, parsed.data));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Talent submission failed", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ message: "We couldn’t save your profile right now. Please try again shortly." }, { status: 503 });
  }
}
