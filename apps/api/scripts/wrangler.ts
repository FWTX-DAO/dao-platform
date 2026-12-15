import { resolve } from "node:path";
import base from "../wrangler.base.json";
import { runWrangler } from "../../../scripts/platform-wrangler";
await runWrangler(
  resolve(import.meta.dir, ".."),
  base,
  "DAO_HYPERDRIVE_ID",
  process.argv[2],
  process.argv.slice(3),
);
