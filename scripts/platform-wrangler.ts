import { spawn } from "node:child_process";
import { readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export async function runWrangler(
  app: string,
  base: object & { secrets?: object },
  envName: string,
  command: string | undefined,
  options: string[],
) {
  if (!command || !["dev", "deploy", "types", "secret"].includes(command))
    throw new Error("Expected dev, deploy, types or secret");

  const id = process.env[envName];
  const local = command === "dev" && !options.includes("--remote");
  const dryRun = command === "deploy" && options.includes("--dry-run");
  if (id && !/^[a-f\d]{32}$/i.test(id)) throw new Error(`Invalid ${envName}`);
  if (!id && !local && !dryRun && command !== "types")
    throw new Error(
      `Set ${envName} to the provisioned Hyperdrive configuration ID`,
    );

  function localConnectionString() {
    const url = new URL(
      process.env.DAO_TEST_DATABASE_URL ??
        "postgres://postgres@127.0.0.1:55433/dao_referral_test?sslmode=disable",
    );
    // Miniflare requires a password even when local pg_hba.conf uses trust.
    if (
      !url.password &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
      url.password = "local";
    return url.href;
  }

  const fileName = `.wrangler-config-${command === "types" ? "types" : crypto.randomUUID()}.json`;
  const file = path.join(app, fileName);
  try {
    const { secrets, ...settings } = base;
    const config = {
      ...settings,
      // Allow optional provider bindings from .dev.vars during local development.
      ...(!local && secrets ? { secrets } : {}),
      // The all-zero ID is used solely for Miniflare, type generation and offline
      // bundling. Every real deployment needs a provisioned Hyperdrive ID.
      hyperdrive: [
        {
          binding: "HYPERDRIVE",
          id: id ?? "00000000000000000000000000000000",
          ...(local
            ? {
                localConnectionString: localConnectionString(),
              }
            : {}),
        },
      ],
    };
    await writeFile(file, JSON.stringify(config), { mode: 0o600 });
    const wranglerPackage = require.resolve("wrangler/package.json");
    const manifest = JSON.parse(await readFile(wranglerPackage, "utf8"));
    const wrangler = path.join(
      path.dirname(wranglerPackage),
      manifest.bin.wrangler,
    );
    const child = spawn(wrangler, [command, ...options, "--config", fileName], {
      cwd: app,
      stdio: "inherit",
    });
    const code = await new Promise<number>((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code) => resolve(code ?? 1));
    });
    process.exitCode = code;
  } finally {
    await unlink(file).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}
