import { context } from "esbuild";

const preview = await context({
  entryPoints: ["demo/demo.ts"],
  outfile: "demo/demo.js",
  format: "esm",
  target: "es2022",
  bundle: true,
  write: false,
});

const host = "127.0.0.1";
const { port } = await preview.serve({
  servedir: "demo",
  host,
  port: Number(process.env.PORT ?? 8124),
});
console.log(`Card preview at http://${host}:${port}/`);
