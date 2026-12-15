"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@components/ui/button";
import { usePlatformClient } from "@shared/hooks/usePlatformClient";
import type { LessonDetail } from "@dao/contract/learning";

export function Assessment({
  course,
  lesson,
}: {
  course: string;
  lesson: LessonDetail;
}) {
  const client = usePlatformClient(),
    router = useRouter(),
    cache = useQueryClient();
  const busy = useRef(false);
  const [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [evidence, setEvidence] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Awaited<
    ReturnType<typeof client.learn.submitQuiz>
  > | null>(null);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    const input = { course, lesson: lesson.slug };
    try {
      if (lesson.kind === "quiz")
        setResult(await client.learn.submitQuiz({ ...input, answers }));
      else if (lesson.kind === "lab") {
        await client.learn.submitLab({ ...input, evidence });
        setEvidence("");
      } else await client.learn.completeReading(input);
      await cache.invalidateQueries({ queryKey: ["learning"] });
      router.refresh();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not save lesson progress",
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-5 border-t pt-5">
      {lesson.kind === "quiz" ? (
        <>
          <h2 className="font-display text-xl">Quiz</h2>
          <p className="text-sm text-gray-700">
            Passing score {lesson.passPercent}%.{" "}
            {lesson.bestScore !== null
              ? `Your best score is ${lesson.bestScore}%.`
              : ""}
          </p>
          {lesson.questions.map((q, i) => (
            <fieldset key={q.id} disabled={pending} className="space-y-2">
              <legend className="mb-2 font-medium">
                {i + 1}. {q.prompt}
              </legend>
              {q.choices.map((choice) => (
                <label
                  key={choice.id}
                  className="flex items-start gap-2 rounded-md border bg-white p-3 text-sm"
                >
                  <input
                    type="radio"
                    name={q.id}
                    required
                    value={choice.id}
                    checked={answers[q.id] === choice.id}
                    onChange={() => {
                      setAnswers({ ...answers, [q.id]: choice.id });
                      setResult(null);
                    }}
                    className="mt-0.5"
                  />
                  {choice.text}
                </label>
              ))}
            </fieldset>
          ))}
          <Button disabled={pending}>
            {pending ? "Grading…" : "Grade answers"}
          </Button>
          {result && (
            <section aria-live="polite" className="rounded-lg bg-gray-100 p-4">
              <h3 className="font-semibold">
                {result.score}% · {result.passed ? "Passed" : "Try again"}
              </h3>
              <ul className="mt-2 space-y-2 text-sm">
                {result.feedback.map((f, i) => (
                  <li key={f.id}>
                    Question {i + 1} · {f.correct ? "Correct" : "Incorrect"}.{" "}
                    {f.explanation}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : lesson.kind === "lab" ? (
        <>
          <h2 className="font-display text-xl">Lab evidence</h2>
          {lesson.labStatus && (
            <p role="status">
              {
                {
                  pending: "Awaiting staff review",
                  approved: "Approved",
                  submitted: "Submitted",
                  changes_requested: "Changes requested",
                }[lesson.labStatus]
              }
            </p>
          )}
          {lesson.feedback && (
            <p className="rounded-lg bg-gray-100 p-3 text-sm">
              {lesson.feedback}
            </p>
          )}
          {!lesson.completed && lesson.labStatus !== "pending" && (
            <>
              <label htmlFor="evidence" className="block text-sm font-medium">
                Commands, results and review evidence
              </label>
              <textarea
                id="evidence"
                required
                maxLength={20000}
                rows={7}
                className="w-full rounded-md border p-3"
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
              />
              <Button disabled={pending || !evidence.trim()}>
                {pending ? "Submitting…" : "Submit evidence"}
              </Button>
            </>
          )}
        </>
      ) : lesson.completed ? (
        <p role="status" className="font-medium text-green-800">
          Lesson completed
        </p>
      ) : (
        <Button disabled={pending}>
          {pending ? "Saving…" : "Mark lesson complete"}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}
