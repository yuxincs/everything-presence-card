import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";

export default defineConfig([
  globalIgnores(["dist/", "coverage/"]),
  js.configs.recommended,
  {
    files: ["everything-presence-card.js", "demo/**/*.js"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["scripts/**/*.js", "test/**/*.js", "eslint.config.mjs"],
    languageOptions: { globals: globals.nodeBuiltin },
  },
]);
