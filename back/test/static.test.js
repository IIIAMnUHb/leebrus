"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createApp } = require("../src/app");
const { StopIndex } = require("../src/buses/stops");
const { makeService, silentLog } = require("./helpers");

test("static files: SW/manifest revalidated, hashed assets immutable, SPA fallback", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mt-static-"));
  fs.mkdirSync(path.join(dir, "assets"));
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><div id=root></div>");
  fs.writeFileSync(path.join(dir, "sw.js"), "self.addEventListener('fetch',()=>{})");
  fs.writeFileSync(path.join(dir, "manifest.webmanifest"), "{}");
  fs.writeFileSync(path.join(dir, "assets", "index-abc123.js"), "1");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const { service, store } = makeService();
  const stops = new StopIndex([{ id: "1", name: "A" }]);
  const app = createApp({ librus: service, buses: {}, stops, store, staticDir: dir, log: silentLog });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  let r = await fetch(`${base}/sw.js`);
  assert.equal(r.headers.get("cache-control"), "no-cache");
  assert.match(r.headers.get("content-type"), /javascript/);
  r = await fetch(`${base}/manifest.webmanifest`);
  assert.equal(r.headers.get("cache-control"), "no-cache");
  assert.match(r.headers.get("content-type"), /manifest\+json/);
  r = await fetch(`${base}/assets/index-abc123.js`);
  assert.equal(r.headers.get("cache-control"), "public, max-age=31536000, immutable");
  r = await fetch(`${base}/timetable`);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /id=root/);
});
