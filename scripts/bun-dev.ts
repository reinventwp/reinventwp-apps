// npm run dev: Bun builds the Apps page and the assistant (bot.js) and serves them on http://localhost:3017; every open
// page reloads after a save.
// - /                    dev/index.html with the local site's real data (dev/data.js, written by scripts/dev-data.sh)
// - /bot.js              also loaded by wp-admin on localhost:8000 (mu-plugin zz-hub-bot-live.php) and by the AI Agent
//                        admin dev page (localhost:3001), so its address never changes
// - /reinventwp-apps.js  the Apps page
// PORT=3018 uses another port. Production builds use Rspack (rspack.config.js).
import { watch } from "node:fs";
import path from "node:path";
import type { BunPlugin } from "bun";

const root = path.join(import.meta.dir, "..");
const port = Number(process.env.PORT) || 3017;
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Cross-Origin-Resource-Policy": "cross-origin",
  "Cache-Control": "no-store",
};
const ENTRIES: Record<string, string> = { "reinventwp-apps": "src/index.tsx", bot: "src/bot/index.tsx" };

// Same swap as in rspack.config.js: drei's HDR presets point at raw.githack.com, and the hero never uses them.
const dreiNoPresets: BunPlugin = {
  name: "drei-no-presets",
  setup(build) {
    build.onLoad(
      { filter: /@react-three[\\/]drei[\\/](core[\\/]useEnvironment|helpers[\\/]environment-assets)\.js$/ },
      async () => ({ contents: await Bun.file(path.join(root, "src/hero/three/dreiNoPresets.js")).text(), loader: "js" }),
    );
  },
};

// Added in front of both bundles: listens for saves, and reloads the page (once, also when both are on it).
const reloader = `(() => { if (window.__reinventDevReload) return; window.__reinventDevReload = new EventSource("http://localhost:${port}/events"); window.__reinventDevReload.onmessage = () => location.reload(); })();\n`;

const bundles = new Map<string, Promise<string>>();

async function build(name: string): Promise<string> {
  const started = performance.now();
  try {
    const result = await Bun.build({
      entrypoints: [path.join(root, ENTRIES[name])],
      target: "browser",
      // One file: the 3D hero (hub-3d.js in the Rspack build) is inside reinventwp-apps.js here.
      format: "iife",
      sourcemap: "inline",
      define: { "process.env.NODE_ENV": '"development"' },
      env: "disable",
      plugins: [dreiNoPresets],
    });
    const code = await result.outputs[0].text();
    console.log(`${name}.js built in ${Math.round(performance.now() - started)} ms`);
    return reloader + code;
  } catch (error) {
    // Shown in the terminal and in the browser console; the next save builds again.
    const message = error instanceof AggregateError ? error.errors.map(String).join("\n") : String(error);
    console.error(`${name}.js: build failed:\n${message}`);
    return `${reloader}console.error(${JSON.stringify(`${name}.js: build failed:\n${message}`)});`;
  }
}

function bundle(name: string): Promise<string> {
  let current = bundles.get(name);
  if (!current) bundles.set(name, (current = build(name)));
  return current;
}

const listeners = new Set<ReadableStreamDefaultController<string>>();
let timer: ReturnType<typeof setTimeout> | undefined;
watch(path.join(root, "src"), { recursive: true }, (_event, file) => {
  if (!file || /\.test\.tsx?$/.test(file) || !/\.(tsx?|js|json)$/.test(file)) return;
  // One save can touch several files: one reload for all of them.
  clearTimeout(timer);
  timer = setTimeout(async () => {
    // Only the bundles a page has asked for are built again.
    const names = [...bundles.keys()];
    bundles.clear();
    await Promise.all(names.map(bundle));
    for (const listener of listeners) listener.enqueue("data: reload\n\n");
  }, 100);
});

function events(req: Request): Response {
  let self: ReadableStreamDefaultController<string>;
  const stream = new ReadableStream<string>({
    start(controller) {
      self = controller;
      listeners.add(controller);
      controller.enqueue(": connected\n\n");
      req.signal.addEventListener("abort", () => listeners.delete(controller));
    },
    cancel: () => void listeners.delete(self),
  });
  return new Response(stream, { headers: { ...HEADERS, "Content-Type": "text/event-stream" } });
}

const script = (name: string) => async () =>
  new Response(await bundle(name), { headers: { ...HEADERS, "Content-Type": "text/javascript; charset=utf-8" } });

const server = Bun.serve({
  port,
  // Local only (task #623): never reachable from the Wi-Fi.
  hostname: "127.0.0.1",
  idleTimeout: 0,
  routes: {
    "/": async () => {
      const page = await Bun.file(path.join(root, "dev/index.html")).text();
      const scripts = Object.keys(ENTRIES).map((name) => `<script src="/${name}.js"></script>`);
      return new Response(page.replace("</body>", `${scripts.join("")}</body>`), { headers: { ...HEADERS, "Content-Type": "text/html; charset=utf-8" } });
    },
    "/data.js": async () =>
      new Response(await Bun.file(path.join(root, "dev/data.js")).text(), { headers: { ...HEADERS, "Content-Type": "text/javascript; charset=utf-8" } }),
    "/reinventwp-apps.js": script("reinventwp-apps"),
    "/bot.js": script("bot"),
    "/events": events,
  },
  // The pictures that ship beside the scripts (images/): the entry film's two photographs.
  fetch: async (req) => {
    const { pathname } = new URL(req.url);
    if (/^\/images\/[\w/-]+\.(webp|jpg|png|svg)$/.test(pathname)) {
      const file = Bun.file(path.join(root, pathname));
      if (await file.exists()) return new Response(file, { headers: HEADERS });
    }
    return new Response("Not found", { status: 404, headers: HEADERS });
  },
});

console.log(`Bun dev server ready: http://localhost:${server.port}/`);
