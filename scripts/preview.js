import { createReadStream } from "node:fs";
import { createServer } from "node:http";

const host = "127.0.0.1";
const port = Number(process.env.PORT ?? 8124);
const routes = new Map([
  ["/", "demo/index.html"],
  ["/demo.js", "demo/demo.js"],
  ["/everything-presence-card.js", "everything-presence-card.js"],
]);

createServer((request, response) => {
  const file = routes.get(request.url);
  if (!file) return response.writeHead(404).end();

  const type = file.endsWith(".js") ? "text/javascript" : "text/html";
  response.setHeader("Content-Type", `${type}; charset=utf-8`);
  createReadStream(file)
    .on("error", () => response.writeHead(500).end())
    .pipe(response);
}).listen(port, host, () => console.log(`Card preview at http://${host}:${port}/`));
