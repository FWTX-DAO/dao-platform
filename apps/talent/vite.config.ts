import vinext from "vinext";
import { defineConfig } from "vite";

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  const hyperdrive = process.env.TALENT_HYPERDRIVE_ID;
  if (
    (hyperdrive || process.env.TALENT_RELEASE === "true") &&
    !/^[a-f0-9]{32}$/i.test(hyperdrive ?? "")
  ) {
    throw new Error(
      "Set TALENT_HYPERDRIVE_ID to the provisioned intake Hyperdrive ID",
    );
  }
  return {
    server: isCodexSeatbeltSandbox
      ? { watch: { useFsEvents: false, usePolling: true } }
      : undefined,
    plugins: [
      vinext(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        configPath: "./wrangler.jsonc",
        // Set this at build time when provisioning a dedicated intake Hyperdrive.
        config: hyperdrive
          ? (config) => {
              config.hyperdrive = [{ binding: "HYPERDRIVE", id: hyperdrive }];
            }
          : undefined,
      }),
    ],
  };
});
