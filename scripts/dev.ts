// Serves the playground, rebuilding on every request. No dependencies.
import { join } from "node:path";
import { bundle, examples, web } from "./build.ts";

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/") return new Response(Bun.file(join(web, "index.html")));
    if (path === "/examples.json") return Response.json(await examples());
    if (path === "/main.js") {
      try {
        return new Response(await bundle(), { headers: { "content-type": "text/javascript" } });
      } catch (error) {
        console.error(error);
        return new Response(String(error), { status: 500 });
      }
    }
    return new Response("not found", { status: 404 });
  },
});

console.log(`playground: http://localhost:${server.port}`);
