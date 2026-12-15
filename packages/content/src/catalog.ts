import { execFileSync } from "node:child_process";
import { readFile, readdir, realpath } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import {
  courseFile,
  parseQuiz,
  revision,
  sourcesFile,
  unique,
  type Course,
  type Lesson,
} from "./manifests";
import { loadUpstream } from "./upstream";

async function readContent(root: string, path: string) {
  const absolute = await realpath(resolve(root, path));
  if (!absolute.startsWith(root + sep))
    throw new Error("File outside content root: " + path);
  const text = await readFile(absolute, "utf8");
  if (!text.trim()) throw new Error("Empty content: " + path);
  return text;
}

export async function loadCatalog(
  repoRoot: string,
  options: {
    only?: string;
    apply?: boolean;
    fetcher?: Parameters<typeof loadUpstream>[1];
  } = {},
) {
  const repo = await realpath(repoRoot);
  const root = join(repo, "packages/content/learn");
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
  // Applying reads from one immutable revision, including when another process edits a working file mid-run.
  const head = revision.parse(git("rev-parse", "HEAD"));
  async function read(rootDir: string, file: string) {
    if (!options.apply) return readContent(rootDir, file);
    const path = relative(repo, join(rootDir, file));
    const entry = git("ls-tree", head, "--", path);
    if (!/^100(?:644|755) blob /.test(entry))
      throw new Error("Content must be a committed regular file: " + path);
    return execFileSync("git", ["show", head + ":" + path], {
      cwd: repo,
      encoding: "utf8",
      maxBuffer: 2_000_000,
    });
  }
  const sources = sourcesFile.parse(
    Bun.YAML.parse(await read(root, "sources.yaml")),
  ).sources;
  unique(
    sources.map((s) => s.id),
    "source ID",
  );
  const folders = (await readdir(root, { withFileTypes: true }))
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  if (options.only && !folders.includes(options.only))
    throw new Error("Unknown course: " + options.only);
  const results: Course[] = [];
  const remoteReaders = new Map<
    string,
    Awaited<ReturnType<typeof loadUpstream>>
  >();
  for (const folder of folders.filter(
    (f) => !options.only || f === options.only,
  )) {
    const courseRoot = join(root, folder);
    const paths = [
      "LICENSE",
      "packages/content/learn/sources.yaml",
      "packages/content/learn/" + folder,
    ];
    if (
      options.apply &&
      git("status", "--porcelain", "--untracked-files=all", "--", ...paths)
    )
      throw new Error(
        "Commit content and source changes before applying " + folder,
      );
    const course = courseFile.parse(
      Bun.YAML.parse(await read(courseRoot, "course.yaml")),
    );
    if (course.slug !== folder)
      throw new Error("Course slug must match its folder: " + folder);
    unique(
      course.lessons.map((l) => l.slug),
      "lesson slug in " + folder,
    );
    unique(course.skills, "skill slug in " + folder);
    const source = sources.find((s) => s.id === course.source);
    if (!source) throw new Error("Unknown source " + course.source);
    const isC1 =
      course.slug === "ai-agents-terminal" && source.kind === "original";
    if (course.status === "published" && !isC1)
      throw new Error(
        "Only the authored first course can publish during initial sync",
      );
    let sourceRevision: string;
    if (source.kind === "original") {
      const license = await read(repo, "LICENSE");
      if (
        !/^MIT License\s/.test(license) ||
        !license.includes("Fort Worth DAO")
      )
        throw new Error(
          "Original course license does not match repository LICENSE",
        );
      sourceRevision = revision.parse(
        git("log", "-1", "--format=%H", head, "--", ...paths),
      );
    } else {
      sourceRevision = source.revision;
      if (!remoteReaders.has(source.id))
        remoteReaders.set(
          source.id,
          await loadUpstream(source, options.fetcher),
        );
    }
    const lessons: Lesson[] = [];
    for (const item of course.lessons) {
      const lesson: Lesson = {
        slug: item.slug,
        title: item.title,
        kind: item.kind,
        body: "",
        externalUrl: null,
        reviewRequired: item.reviewRequired ?? false,
        quiz: null,
      };
      if (
        (item.kind !== "quiz" && item.quizFile) ||
        (item.kind !== "lab" && item.reviewRequired !== undefined)
      )
        throw new Error("Unexpected assessment configuration for " + item.slug);
      if (source.kind === "upstream") {
        if (
          !item.file ||
          item.url ||
          !["reading", "external"].includes(item.kind)
        )
          throw new Error("Imported lesson must reference an upstream file");
        if (item.kind === "reading" && !/\.(md|markdown|txt)$/i.test(item.file))
          throw new Error("Only Markdown and plain text can be mirrored");
        const content = await remoteReaders.get(source.id)!(
          item.file,
          item.kind === "reading",
        );
        lesson.body = content.body;
        lesson.externalUrl = content.url;
        lesson.kind = content.mirrored ? "reading" : "external";
      } else if (item.kind === "external") {
        if (!item.url || item.file)
          throw new Error("External lesson requires an HTTPS URL");
        lesson.externalUrl = item.url;
      } else {
        if (!item.file?.endsWith(".md") || item.url)
          throw new Error("Local lesson requires a Markdown file");
        lesson.body = await read(courseRoot, item.file);
        if (item.kind === "quiz") {
          if (!item.quizFile?.endsWith(".yaml"))
            throw new Error("Quiz requires a YAML key file");
          lesson.quiz = parseQuiz(
            Bun.YAML.parse(await read(courseRoot, item.quizFile)),
          );
        }
      }
      lessons.push(lesson);
    }
    results.push({
      ...course,
      lessons,
      sourceId: source.id,
      license: source.license,
      attribution: source.attribution,
      sourceRevision,
      sourceUrl:
        source.repository +
        "/tree/" +
        sourceRevision +
        (source.kind === "original" ? "/packages/content/learn/" + folder : ""),
    });
  }
  if (!results.length) throw new Error("No course directories found");
  return results;
}
