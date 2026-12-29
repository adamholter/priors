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
  {
    rules: {
      // `_name` says a value is dropped on purpose: `const { focus: _focus, ...rest } = mix`.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
      // Images are avatars, logos and data URLs, sized by hand. next/image would bill each one on Vercel for no gain.
      "@next/next/no-img-element": "off",
      // The few full page loads are deliberate: they drop the editor's state.
      "@next/next/no-location-assign-relative-destination": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "convex/_generated/**",
    // Other sites' bundles, kept as scraper test inputs.
    "**/fixtures/**",
  ]),
]);

export default eslintConfig;
