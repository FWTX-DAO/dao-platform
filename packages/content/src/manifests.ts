import { z } from "zod";
import { courseTier, quizQuestion, slug } from "../../contract/src/learning";

const text = z.string().trim().min(1);
const repository = z
  .string()
  .regex(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/);
export const revision = z
  .string()
  .regex(/^[a-f0-9]{40}$/, "Use a full Git commit SHA");

const source = z.discriminatedUnion("kind", [
  z.strictObject({
    id: z.literal("fwtx-dao"),
    kind: z.literal("original"),
    repository: z.literal("https://github.com/FWTX-DAO/dao-platform"),
    attribution: text,
    license: z.literal("MIT"),
  }),
  z.strictObject({
    id: slug,
    kind: z.literal("upstream"),
    repository,
    attribution: text,
    revision,
    license: text,
  }),
]);

export function unique<T>(values: T[], label: string) {
  if (new Set(values).size !== values.length)
    throw new Error(`Duplicate ${label}`);
}

export const sourcesFile = z.strictObject({ sources: z.array(source).min(1) });
export type Source = z.infer<typeof source>;

// Paths are relative to their declared content root and also become components of public URLs.
export const sourcePath = z
  .string()
  .regex(/^(?:[\w-][\w. -]*\/)*[\w-][\w. -]*$/);
const lesson = z.strictObject({
  slug,
  title: text,
  kind: z.enum(["reading", "lab", "quiz", "external"]),
  file: sourcePath.optional(),
  quizFile: sourcePath.optional(),
  reviewRequired: z.boolean().optional(),
  url: z.url({ protocol: /^https$/ }).optional(),
});

export const courseFile = z.strictObject({
  slug,
  title: text,
  summary: text,
  tier: courseTier.default("free"),
  status: z.enum(["published", "draft"]).default("draft"),
  points: z.number().int().nonnegative().default(0),
  skills: z.array(slug).default([]),
  source: slug,
  lessons: z.array(lesson).min(1),
});

const quiz = z.strictObject({
  passPercent: z.number().int().min(1).max(100),
  questions: z
    .array(quizQuestion.extend({ correctChoiceId: slug, explanation: text }))
    .min(1),
});

export function parseQuiz(raw: unknown) {
  const value = quiz.parse(raw);
  unique(
    value.questions.map((q) => q.id),
    "quiz question",
  );
  for (const q of value.questions) {
    const ids = q.choices.map((c) => c.id);
    unique(ids, "choice in " + q.id);
    if (!ids.includes(q.correctChoiceId))
      throw new Error("Missing correct choice in " + q.id);
  }
  return value;
}
export type Quiz = ReturnType<typeof parseQuiz>;
export type Lesson = {
  slug: string;
  title: string;
  kind: z.infer<typeof lesson>["kind"];
  body: string;
  externalUrl: string | null;
  reviewRequired: boolean;
  quiz: Quiz | null;
};
export type Course = Omit<z.infer<typeof courseFile>, "lessons" | "source"> & {
  lessons: Lesson[];
  sourceId: string;
  sourceUrl: string;
  sourceRevision: string;
  license: string;
  attribution: string;
};
