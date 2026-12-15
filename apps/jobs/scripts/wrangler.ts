import { resolve, join } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { runWrangler } from "../../../scripts/platform-wrangler";
import { loadCatalog } from "../../../packages/content/src/catalog";
import base from "../wrangler.base.json";

const app = resolve(import.meta.dir, "..");
if (["dev", "deploy"].includes(process.argv[2] ?? "")) {
  const courses = await loadCatalog(resolve(app, "../.."), { apply: true });
  const directory = join(app, "generated");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "catalog.json"), JSON.stringify(courses), {
    mode: 0o600,
  });
}
await runWrangler(
  app,
  base,
  "DAO_JOBS_HYPERDRIVE_ID",
  process.argv[2],
  process.argv.slice(3),
);
