import { mkdir, readFile, writeFile } from "node:fs/promises";
import manifest from "../hacs.json" with { type: "json" };
import pkg from "../package.json" with { type: "json" };

const filename = `${pkg.name}.js`;
if (manifest.filename !== filename || !manifest.name?.trim()) {
  throw new Error(`hacs.json must specify a display name and filename "${filename}".`);
}

// The source is already a standalone browser module. Only stamp the release copy.
const source = await readFile(filename, "utf8");
const banner = `/*! ${manifest.name} v${pkg.version} | ${pkg.license} */`;
await mkdir("dist", { recursive: true });
await writeFile(`dist/${filename}`, `${banner}\n${source}`);
