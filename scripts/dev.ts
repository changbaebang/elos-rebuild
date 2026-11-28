// Serves web/ and rebuilds web/main.ts on every request to /main.js. No dependencies.
const root = new URL("../web/", import.meta.url);

Bun.serve({
  port: 3000,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/main.js") {
      const build = await Bun.build({ entrypoints: [new URL("main.ts", root).pathname], target: "browser" });
      if (!build.success) return new Response(build.logs.map(String).join("\n"), { status: 500 });
      return new Response(await build.outputs[0]!.text(), { headers: { "content-type": "text/javascript" } });
    }
    const file = Bun.file(new URL(path === "/" ? "index.html" : path.slice(1), root));
    return (await file.exists()) ? new Response(file) : new Response("not found", { status: 404 });
  },
});

console.log("playground: http://localhost:3000");
