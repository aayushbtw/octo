import ultraciteFmt from "ultracite/oxfmt";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import { defineConfig } from "vite-plus";
import { voidPlugin } from "void";

export default defineConfig({
  fmt: {
    ...ultraciteFmt,
    ignorePatterns: [...(ultraciteFmt.ignorePatterns ?? []), ".claude/**"],
  },
  lint: {
    extends: [core, antiSlop],
    ignorePatterns: [...(core.ignorePatterns ?? []), ".claude/**"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    options: { typeAware: true, typeCheck: true },
    overrides: [
      {
        // oxc#30960: this rule crashes oxlint 1.97 on `declare module`. Drop once vite-plus ships the fix.
        files: ["middleware/00.timing.ts"],
        rules: { "anti-slop/require-readable-spacing": "off" },
      },
    ],
    rules: {
      // The code uses function declarations; core's func-style default demands expressions.
      "func-style": ["error", "declaration", { allowArrowFunctions: true }],
      // Hono middleware awaits next() and then reads or rewrites c.res.
      "node/callback-return": "off",
      // node-html-parser elements have no dataset.
      "unicorn/prefer-dom-node-dataset": "off",
      // parseInt reads the leading count out of scraped text like "5 contributions"; Number() gives NaN.
      "unicorn/prefer-number-coercion": "off",
      // Response objects keep the field order the README documents.
      "sort-keys": "off",
      "vite-plus/prefer-vite-plus-imports": "error",
    },
  },
  plugins: [voidPlugin()],
});
