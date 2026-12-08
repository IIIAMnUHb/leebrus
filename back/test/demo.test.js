"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createApp } = require("../src/app");
const { StopIndex } = require("../src/buses/stops");
const { makeService, silentLog } = require("./helpers");
const { build } = require("../src/librus/demo");

test("demo data follows today's date (Warsaw) and has changes ahead", () => {
  const d = build(new Date("2026-12-08T10:00:00Z")); // Tuesday
  assert.equal(d.GRADES[0].date, "2026-12-08");
  assert.ok(d.EVENTS.every((e) => e.date > "2026-12-08"));
  const week = d.timetable("2026-12-07");
  assert.ok(Object.values(week.table).flat().some((l) => l.cancelled));
  assert.ok(Object.values(week.table).flat().some((l) => l.original));
  // Saturday 23:30 UTC is already Sunday in Warsaw
  assert.equal(build(new Date("2026-12-12T23:30:00Z")).today.getDay(), 0);
});

test("demo account: every Librus screen answers without touching Librus", async (t) => {
  const { service, store, world } = makeService({ demo: { login: "aaa", password: "bbb" } });
  const stops = StopIndex.fromFile(path.join(__dirname, "..", "..", "STOPS.json"));
  const buses = { departures: async () => ({ departures: [] }) };
  const app = createApp({ librus: service, buses, stops, store, log: silentLog });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const req = (p, token, init = {}) =>
    fetch(base + p, { ...init, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) } });

  let r = await req("/auth/login", null, { method: "POST", body: JSON.stringify({ login: "aaa", password: "nope" }) });
  assert.equal(r.status, 401); // wrong password goes to (fake) Librus as usual
  r = await req("/auth/login", null, { method: "POST", body: JSON.stringify({ login: "aaa", password: "bbb" }) });
  assert.equal(r.status, 200);
  const { token, user } = await r.json();
  assert.equal(user.nameSurname, "Zuzanna Wiśniewska");
  const loginsBefore = world.logins;

  for (const p of ["/librus/me", "/librus/overview", "/librus/timetable", "/librus/events", "/librus/activity", "/librus/grades",
    "/librus/grades/101", "/librus/absences", "/librus/homework", "/librus/homework/301", "/librus/calendar",
    "/librus/messages", "/librus/messages/inbox/401", "/librus/announcements"]) {
    r = await req(p, token);
    assert.equal(r.status, 200, p);
  }
  r = await req("/librus/activity", token);
  const { items, changes } = await r.json();
  assert.ok(items.some((i) => i.kind === "grade") && items.some((i) => i.kind === "attendance"));
  assert.ok(changes.some((c) => c.kind === "teacherAbsent"));
  r = await req("/librus/grades/9999", token);
  assert.equal(r.status, 404);
  assert.equal(world.logins, loginsBefore);

  // After a restart the session is restored from the store and stays a demo one.
  service.entries.clear();
  r = await req("/librus/grades", token);
  assert.equal(r.status, 200);
  assert.equal(world.logins, loginsBefore);
});
