import coreWebVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = [
  ...coreWebVitals,
  { ignores: ["**/.next/**", "**/.netlify/**", "**/.wrangler/**", "**/next-env.d.ts", "apps/talent/dist/**", "apps/talent/.vinext/**", "apps/talent/worker-configuration.d.ts"] },
  { settings: { next: { rootDir: "apps/web/" } } },
  {
    rules: {
      // Pre-existing patterns: hydration-safe date formatting, effect-based data loading
      // TODO: refactor these patterns when time permits
      "react-hooks/set-state-in-effect": "warn",
    },
  },
];

export default eslintConfig;
