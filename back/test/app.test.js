"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createApp } = require("../src/app");
const { StopIndex } = require("../src/buses/stops");
const { makeService, silentLog } = require("./helpers");

async function startApp() {
  const { service, store } = makeService();
  const stops = StopIndex.fromFile(path.join(__dirname, "..", "..", "STOPS.json"));
  const buses = { departures: async (id) => ({ stop: stops.get(id), fetchedAt: new Date().toISOString(), departures: [] }) };
  const app = createApp({ librus: service, buses, stops, store, log: silentLog });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const req = (p, { token, ...init } = {}) =>
    fetch(base + p, {
      ...init,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
  return { server, req };
}

test("HTTP API end to end", async (t) => {
  const { server, req } = await startApp();
  t.after(() => server.close());

  let r = await req("/health");
  assert.equal(r.status, 200);

  r = await req("/auth/login", { method: "POST", body: JSON.stringify({ login: "" }) });
  assert.equal(r.status, 400);
  let body = await r.json();
  assert.equal(body.error.code, "VALIDATION_ERROR");
  assert.ok(body.error.details.fields.login && body.error.details.fields.password);

  r = await req("/auth/login", { method: "POST", body: "{bad json" });
  assert.equal(r.status, 400);

  r = await req("/auth/login", { method: "POST", body: JSON.stringify({ login: "jan", password: "nope" }) });
  assert.equal(r.status, 401);
  assert.equal((await r.json()).error.code, "INVALID_CREDENTIALS");

  r = await req("/auth/login", { method: "POST", body: JSON.stringify({ login: " jan ", password: "secret" }) });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  const { token, user } = await r.json();
  assert.equal(user.login, "jan");

  r = await req("/librus/grades");
  assert.equal(r.status, 401);
  assert.equal((await r.json()).error.code, "UNAUTHORIZED");

  r = await req("/librus/grades", { token });
  assert.equal(r.status, 200);
  const { subjects: grades, summary } = await r.json();
  assert.equal(grades[0].subject, "Matematyka");
  assert.equal(grades[0].average, null);
  assert.equal(summary.source, "librus"); // fake client has no REST API → Librus's own averages
  assert.equal(summary.semesters[0].average, 5);

  r = await req("/librus/overview", { token });
  assert.deepEqual((await r.json()).luckyNumber, 7);

  r = await req("/librus/timetable?from=2026-13-01", { token });
  assert.equal(r.status, 400);

  r = await req("/librus/attachments?path=../../etc/passwd", { token });
  assert.equal(r.status, 400);

  r = await req("/auth/session", { token });
  assert.equal(r.status, 200);

  r = await req("/buses/stops?q=warszawska%20barlickiego&limit=1");
  body = await r.json();
  assert.equal(body.items.length, 1);
  assert.equal(body.total, 2);

  r = await req("/buses/stops/abc/departures");
  assert.equal(r.status, 400);
  r = await req("/buses/stops/5/departures");
  assert.equal((await r.json()).stop.name, "Warszawska / Barlickiego");

  r = await req("/nope");
  assert.equal(r.status, 404);
  assert.equal((await r.json()).error.code, "NOT_FOUND");

  r = await req("/auth/logout", { method: "POST", token });
  assert.equal(r.status, 204);
  r = await req("/auth/session", { token });
  assert.equal(r.status, 401);
});

test("login rate limit: 5 failures per IP", async (t) => {
  const { server, req } = await startApp();
  t.after(() => server.close());
  const bad = () => req("/auth/login", { method: "POST", body: JSON.stringify({ login: "jan", password: "x" }) });
  for (let i = 0; i < 5; i++) assert.equal((await bad()).status, 401);
  const r = await bad();
  assert.equal(r.status, 429);
  assert.ok(Number(r.headers.get("retry-after")) > 0);
  assert.equal((await r.json()).error.code, "RATE_LIMITED");
});
