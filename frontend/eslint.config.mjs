import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import svelte from "eslint-plugin-svelte";

export default tseslint.config(
  {
    ignores: ["dist/", "node_modules/"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...svelte.configs["flat/recommended"],
  {
    files: ["**/*.svelte"],
    languageOptions: {
      parserOptions: {
        // Parse <script lang="ts"> blocks with the TypeScript parser.
        parser: tseslint.parser,
      },
    },
    rules: {
      // no-undef only understands plain-JS scope; Svelte templates and TS
      // type references trip it. The TS checker covers those files instead.
      "no-undef": "off",
      // Bare references inside $effect are how Svelte 5 declares reactive
      // dependencies; they are intentional unused expressions.
      "@typescript-eslint/no-unused-expressions": "off",
    },
  },
  {
    files: ["**/*.mjs"],
    languageOptions: {
      globals: globals.node,
    },
  },
);
