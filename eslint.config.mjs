import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // A page section keeps its last drawing while its owner types (renderSection in IndexPage). A value missing from its dependencies would
  // show stale, and nothing else would say so: a missing one fails the check, and a comment in the file cannot turn that off.
  {
    files: ["src/components/page/IndexPage.tsx"],
    linterOptions: { noInlineConfig: true },
    rules: { "react-hooks/exhaustive-deps": "error" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "convex/_generated/**",
  ]),
]);

export default eslintConfig;
