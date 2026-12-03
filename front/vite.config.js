import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** Lists files of public/ as URL paths. */
function publicFiles(dir, root = dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return publicFiles(full, root);
    return name.endsWith(".svg") && full.includes("icons") ? [] : [`/${relative(root, full).split("\\").join("/")}`];
  });
}

/**
 * Emits dist/sw.js from sw/sw.js with the list of files to precache and a version
 * derived from their content, so every deploy installs a fresh service worker.
 */
function serviceWorker() {
  return {
    name: "mt-service-worker",
    apply: "build",
    enforce: "post", // run after Vite has emitted index.html
    generateBundle(_options, bundle) {
      const hash = createHash("sha256");
      const built = [];
      for (const [fileName, item] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        if (!/\.(js|css|html)$/.test(fileName)) continue;
        built.push(`/${fileName}`);
        hash.update(fileName).update(item.type === "chunk" ? item.code : String(item.source));
      }
      const pub = publicFiles("public");
      for (const f of pub) hash.update(f).update(readFileSync(join("public", f)));
      const precache = [...new Set(["/index.html", ...built, ...pub])].sort();
      const source = readFileSync("sw/sw.js", "utf8")
        .replace('const VERSION = "__VERSION__";', `const VERSION = "${hash.digest("hex").slice(0, 12)}";`)
        .replace("const PRECACHE = __PRECACHE__;", `const PRECACHE = ${JSON.stringify(precache, null, 2)};`);
      if (source.includes("__VERSION__") || source.includes("__PRECACHE__")) {
        this.error("sw/sw.js placeholders were not replaced");
      }
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:3000" },
  },
  build: { outDir: "dist", sourcemap: false },
});
