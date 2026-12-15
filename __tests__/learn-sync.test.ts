import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadCatalog } from "../packages/content/src/catalog";
import { parseQuiz, sourcesFile } from "../packages/content/src/manifests";
import { loadUpstream } from "../packages/content/src/upstream";

const root = resolve(import.meta.dir, "..");
const source = {
  kind: "upstream" as const,
  id: "repair-handbook",
  attribution: "Depot volunteers",
  repository: "https://github.com/example/handbook",
  license: "MIT",
  revision: "a".repeat(40),
};

function remote(
  spdx: string,
  wrongCommit = false,
  body = "Replace the broken slat.",
) {
  const files = new Map(
    Object.entries({
      LICENSE: "Example license notice",
      NOTICE: "Keep this attribution",
      "readme.md": body,
    }),
  );
  const digest = (s: string) =>
    createHash("sha1")
      .update("blob " + Buffer.byteLength(s) + "\0" + s)
      .digest("hex");
  const tree = [...files].map(([path, text]) => ({
    path,
    sha: digest(text),
    mode: "100644",
    size: Buffer.byteLength(text),
  }));
  const lookedUp: string[] = [];
  async function fetcher(url: string) {
    const path = url.replace(
      "https://api.github.com/repos/example/handbook",
      "",
    );
    lookedUp.push(path);
    if (path === "/git/commits/" + source.revision)
      return Response.json({
        sha: wrongCommit ? "c".repeat(40) : source.revision,
        tree: { sha: "b".repeat(40) },
      });
    if (path === "/git/trees/" + "b".repeat(40) + "?recursive=1")
      return Response.json({ truncated: false, tree });
    if (path === "/license?ref=" + source.revision)
      return Response.json({
        path: "LICENSE",
        sha: tree[0]!.sha,
        license: { spdx_id: spdx },
      });
    const entry = tree.find((f) => path === "/git/blobs/" + f.sha);
    if (!entry) return new Response(null, { status: 404 });
    return Response.json({
      content: Buffer.from(files.get(entry.path)!).toString("base64"),
      encoding: "base64",
    });
  }
  return { fetcher, lookedUp, sha: tree[2]!.sha };
}

describe("course manifest and source verification", () => {
  test("C1 resolves to its committed source and a six-question reviewed course", async () => {
    const [course] = await loadCatalog(root, {
      only: "ai-agents-terminal",
      apply: true,
    });
    expect(course?.status).toBe("published");
    expect(course?.sourceRevision).toMatch(/^[0-9a-f]{40}$/);
    const quiz = course!.lessons.find((l) => l.kind === "quiz")!.quiz!;
    expect(quiz.questions).toHaveLength(6);
    expect(quiz.passPercent).toBe(80);
    expect(
      course!.lessons.some((l) => l.kind === "lab" && l.reviewRequired),
    ).toBe(true);
    await expect(loadCatalog(root, { only: "missing" })).rejects.toThrow(
      "Unknown course",
    );
  });
  test("rejects duplicate choices, invalid keys and abbreviated commits", () => {
    const q = {
      id: "a",
      prompt: "Inspect what?",
      choices: [
        { id: "a", text: "Diff" },
        { id: "b", text: "Title" },
      ],
      correctChoiceId: "c",
      explanation: "Inspect the diff.",
    };
    expect(() => parseQuiz({ passPercent: 80, questions: [q] })).toThrow(
      "Missing correct choice",
    );
    expect(() =>
      parseQuiz({
        passPercent: 80,
        questions: [{ ...q, choices: [q.choices[0], q.choices[0]] }],
      }),
    ).toThrow("Duplicate choice");
    expect(() =>
      sourcesFile.parse({ sources: [{ ...source, revision: "abcd" }] }),
    ).toThrow("full Git commit");
  });
  test("checks the upstream commit and its license before fetching any lesson", async () => {
    await expect(
      loadUpstream(source, remote("MIT", true).fetcher),
    ).rejects.toThrow("SHA mismatch");
    const mismatch = remote("GPL-3.0");
    await expect(loadUpstream(source, mismatch.fetcher)).rejects.toThrow(
      "License mismatch",
    );
    expect(
      mismatch.lookedUp.some((path) => path.startsWith("/git/blobs")),
    ).toBe(false);
  });
  test("mirrors pinned text with the upstream notice and attribution", async () => {
    const server = remote("MIT");
    const read = await loadUpstream(source, server.fetcher);
    const result = await read("readme.md", true);
    expect(result.mirrored).toBe(true);
    expect(result.url).toContain(source.revision);
    for (const part of [
      "Replace the broken slat.",
      "Example license notice",
      "Keep this attribution",
      source.attribution,
    ])
      expect(result.body).toContain(part);
  });
  test("keeps non-mirrored works as links and respects per-file licensing", async () => {
    const server = remote("NOASSERTION");
    const read = await loadUpstream(
      { ...source, license: "NOASSERTION" },
      server.fetcher,
    );
    const linked = await read("readme.md", true);
    expect(linked.mirrored).toBe(false);
    expect(linked.body).not.toContain("Replace the broken slat.");
    expect(server.lookedUp).not.toContain("/git/blobs/" + server.sha);
    const override = await loadUpstream(
      source,
      remote("MIT", false, "SPDX-License-Identifier: CC-BY-NC-4.0\n\nLesson")
        .fetcher,
    );
    expect((await override("readme.md", true)).mirrored).toBe(false);
  });
});

test("new imported courses default to draft and turn unlicensed readings into external lessons", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "learn-sync-source-"));
  try {
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: fixture });
    git("init", "-q");
    const content = join(fixture, "packages/content/learn");
    const folder = join(content, "repair-handbook");
    await mkdir(folder, { recursive: true });
    const course = {
      slug: "repair-handbook",
      title: "Repair handbook",
      summary: "Repair cases",
      source: source.id,
      lessons: [
        {
          slug: "local-repairs",
          title: "Local repairs",
          kind: "reading",
          file: "readme.md",
        },
      ],
    };
    await writeFile(
      join(content, "sources.yaml"),
      JSON.stringify({ sources: [{ ...source, license: "NOASSERTION" }] }),
    );
    await writeFile(join(folder, "course.yaml"), JSON.stringify(course));
    git("add", "packages/content/learn");
    git(
      "-c",
      "user.name=Course fixture",
      "-c",
      "user.email=course@example.invalid",
      "commit",
      "-qm",
      "Course import fixture",
    );
    const [imported] = await loadCatalog(fixture, {
      apply: true,
      fetcher: remote("NOASSERTION").fetcher,
    });
    expect(imported?.status).toBe("draft");
    expect(imported?.lessons[0]?.kind).toBe("external");
    expect(imported?.lessons[0]?.body).not.toContain(
      "Replace the broken slat.",
    );
    expect(imported?.lessons[0]?.externalUrl).toContain(source.revision);
    await writeFile(
      join(folder, "course.yaml"),
      JSON.stringify({ ...course, title: "Uncommitted change" }),
    );
    await expect(loadCatalog(fixture, { apply: true })).rejects.toThrow(
      "Commit content",
    );
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});
