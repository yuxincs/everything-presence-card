import { build } from "esbuild";
import manifest from "../hacs.json" with { type: "json" };
import pkg from "../package.json" with { type: "json" };

const filename = `${pkg.name}.js`;
if (manifest.filename !== filename || !manifest.name.trim()) {
  throw new Error(`hacs.json must specify a display name and filename "${filename}".`);
}

await build({
  entryPoints: ["src/everything-presence-card.ts"],
  outfile: `dist/${filename}`,
  format: "esm",
  target: "es2022",
  bundle: true,
  minify: true,
  charset: "utf8",
  banner: { js: `/*! ${manifest.name} v${pkg.version} | ${pkg.license} | Generated from src/ */` },
});
