import { createHash } from "node:crypto";
import { z } from "zod";
import { revision, type Source } from "./manifests";

type Upstream = Extract<Source, { kind: "upstream" }>;
type Fetch = (url: string, options?: RequestInit) => Promise<Response>;
const treeResponse = z.object({
  truncated: z.boolean(),
  tree: z.array(
    z.object({
      path: z.string(),
      mode: z.string(),
      sha: revision,
      size: z.number().optional(),
    }),
  ),
});
const mirrorLicenses = new Set([
  "MIT",
  "ISC",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "Apache-2.0",
  "CC0-1.0",
  "CC-BY-4.0",
]);
const legalFile = /^(?:licen[cs]es?|copying|notice|copyright)(?:[.-].*)?$/i;
const maxBytes = 500_000;

function blobText(raw: unknown, expected: string) {
  const blob = z
    .object({ content: z.string(), encoding: z.literal("base64") })
    .parse(raw);
  const bytes = Buffer.from(blob.content, "base64");
  const actual = createHash("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
  if (bytes.length > maxBytes || actual !== expected)
    throw new Error("Upstream blob does not match pinned tree");
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export async function loadUpstream(source: Upstream, fetcher: Fetch = fetch) {
  const base =
    "https://api.github.com/repos/" +
    source.repository.slice("https://github.com/".length);
  async function get(path: string, optional = false) {
    const response = await fetcher(base + path, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "fwtx-dao-learn-sync",
      },
      signal: AbortSignal.timeout(20_000),
      redirect: "error",
    });
    if (optional && response.status === 404) return null;
    if (!response.ok)
      throw new Error(
        `Upstream fetch failed for ${source.id} (${response.status})`,
      );
    return response.json() as Promise<unknown>;
  }
  const commit = z
    .object({ sha: revision, tree: z.object({ sha: revision }) })
    .parse(await get("/git/commits/" + source.revision));
  if (commit.sha !== source.revision)
    throw new Error("Upstream commit SHA mismatch");
  const tree = treeResponse.parse(
    await get("/git/trees/" + commit.tree.sha + "?recursive=1"),
  );
  if (tree.truncated)
    throw new Error("Incomplete upstream tree for " + source.id);
  const files = new Map(tree.tree.map((entry) => [entry.path, entry]));
  const legal = z
    .object({
      path: z.string(),
      sha: revision,
      license: z.object({ spdx_id: z.string() }),
    })
    .nullable()
    .parse(await get("/license?ref=" + source.revision, true));
  const detected = legal?.license.spdx_id ?? "NOASSERTION";
  if (detected !== source.license) {
    throw new Error(
      `License mismatch for ${source.id}: declared ${source.license}, upstream reports ${detected}`,
    );
  }
  function plainFile(path: string) {
    const entry = files.get(path);
    if (!entry || !["100644", "100755"].includes(entry.mode))
      throw new Error("Missing upstream regular file: " + path);
    return entry;
  }
  async function readBlob(path: string) {
    const entry = plainFile(path);
    if ((entry.size ?? Infinity) > maxBytes)
      throw new Error("Upstream file too large: " + path);
    return blobText(await get("/git/blobs/" + entry.sha), entry.sha);
  }
  const docUrl = (path: string) =>
    source.repository +
    "/blob/" +
    source.revision +
    "/" +
    path.split("/").map(encodeURIComponent).join("/");
  let notices: string | null = null;
  const exceptions: string[] = [];
  if (legal && mirrorLicenses.has(detected)) {
    if (plainFile(legal.path).sha !== legal.sha)
      throw new Error("License does not match pinned tree");
    const texts = [await readBlob(legal.path)];
    for (const path of files.keys()) {
      if (path === legal.path || !legalFile.test(path.split("/").at(-1)!))
        continue;
      if (/^(notice|copyright)([.-].*)?$/i.test(path))
        texts.push(await readBlob(path));
      else exceptions.push(path.slice(0, path.lastIndexOf("/") + 1));
    }
    notices = texts
      .join("\n\n")
      .split("\n")
      .map((line) => "    " + line)
      .join("\n");
  }
  return async function materialize(path: string, mirror: boolean) {
    plainFile(path);
    const url = docUrl(path);
    const credit = `${source.attribution} · ${source.license}. [Original source](${url})`;
    if (
      !mirror ||
      !notices ||
      exceptions.some((prefix) => path.startsWith(prefix))
    )
      return { body: credit, url, mirrored: false };
    const body = await readBlob(path);
    const identifiers = [
      ...body.matchAll(/SPDX-License-Identifier:\s*([^\r\n<*]+)/gi),
    ];
    if (identifiers.some((match) => match[1]?.trim() !== detected))
      return { body: credit, url, mirrored: false };
    return {
      body: `${body.trimEnd()}\n\n---\n\n${credit}\n\n${notices}\n`,
      url,
      mirrored: true,
    };
  };
}
