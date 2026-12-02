import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Node keeper scripts are CommonJS on purpose (@anchor-lang/core is CJS).
    "scripts/**",
    // Vendored from Predict's builder kit.
    "src/lib/pm/helpers.ts",
    "src/lib/pm/burner.ts",
  ]),
]);

export default eslintConfig;
