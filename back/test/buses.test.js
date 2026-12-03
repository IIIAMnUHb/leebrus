"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { StopIndex, normalize } = require("../src/buses/stops");
const { parseDepartures, departuresRequest, normalizeTimes } = require("../src/buses/soap");
const { BusService, parseHomepage } = require("../src/buses/service");
const { silentLog } = require("./helpers");

const stops = StopIndex.fromFile(path.join(__dirname, "..", "..", "STOPS.json"));

const soap = (inner) =>
  `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><CNR_GetRealDeparturesResponse xmlns="http://PublicService/">${inner}</CNR_GetRealDeparturesResponse></soap:Body></soap:Envelope>`;
const DEPARTURES_XML = soap(
  `<CNR_GetRealDeparturesResult><Schedules><Stop name="Warszawska / Barlickiego"><Day><R nr="05" dir="Firlej"><S s="600" t="16 min" tm="16 min"/></R><R nr="2" dir="Dworzec"><S s="300" t="&lt;1min" tm="0 min"/></R><R nr="3" dir="Godów"><S s="900" t="21:29" tm="29"/></R></Day></Stop></Schedules></CNR_GetRealDeparturesResult>`
);
const EXPIRED_XML = soap("");

test("normalize strips Polish diacritics", () => {
  assert.equal(normalize("  Żółć  ŁÓDŹ "), "zolc lodz");
});

test("stop search", () => {
  assert.equal(stops.stops.length, 698);
  const r = stops.search("zeromskiego", 3);
  assert.equal(r.items.length, 3);
  assert.ok(r.total >= 3);
  assert.ok(r.items.every((s) => s.name.startsWith("Żeromskiego")));
  assert.equal(stops.search("warsz BARL").total, 2);
  assert.equal(stops.search("").total, 698);
  assert.deepEqual(stops.get("5"), { id: "5", name: "Warszawska / Barlickiego" });
  assert.equal(stops.get("nope"), null);
});

// 2026-12-03 21:00 in Radom (CET = UTC+1)
const NOW = new Date("2026-12-03T20:00:00Z");

test("parseDepartures sorts by S@s and normalizes MZDiK's two time formats", () => {
  const r = parseDepartures(DEPARTURES_XML, NOW);
  assert.equal(r.name, "Warszawska / Barlickiego");
  assert.deepEqual(r.departures, [
    { line: "2", direction: "Dworzec", inText: "<1 min", time: "21:00", inMinutes: 0, live: true, order: 300 },
    { line: "05", direction: "Firlej", inText: "16 min", time: "21:16", inMinutes: 16, live: true, order: 600 },
    // timetable-only row: MZDiK puts just the minute ("29") in tm
    { line: "3", direction: "Godów", inText: "21:29", time: "21:29", inMinutes: 29, live: false, order: 900 },
  ]);
  assert.equal(parseDepartures(EXPIRED_XML), null);
  assert.throws(() => parseDepartures("<html/>"));
});

test("departuresRequest escapes input", () => {
  assert.ok(departuresRequest("1<x>", "a'b").includes("1&lt;x&gt;"));
});

test("parseHomepage", () => {
  const html = '<html><script src="cache/js/ABCDEFGHIJKLMNOPQRSTUVWX_rest_of_the_name_123.js"></script>';
  assert.deepEqual(parseHomepage(html), { cookieToken: "ABCDEFGHIJKLMNOPQRSTUVWX", scriptPath: "ABCDEFGHIJKLMNOPQRSTUVWX_rest_of_the_name_123.js".slice(0, 47) });
  assert.throws(() => parseHomepage("<html/>"));
});

test("BusService refreshes an expired token once, caches results", async () => {
  let soapCalls = 0;
  const svc = new BusService({ stops, log: silentLog, fetchImpl: async () => { soapCalls++; return { ok: true, text: async () => (soapCalls === 1 ? EXPIRED_XML : DEPARTURES_XML) }; } });
  let tokenLoads = 0;
  svc._loadTokens = async () => ({ cookieToken: "c", requestToken: `r${++tokenLoads}` });
  const r = await svc.departures("5");
  assert.equal(r.stop.id, "5");
  assert.equal(r.departures.length, 3);
  assert.equal(tokenLoads, 2);
  await svc.departures("5");
  assert.equal(soapCalls, 2, "second call served from cache");
  await assert.rejects(svc.departures("999999"), { code: "NOT_FOUND" });
});

test("BusService maps upstream failure to BUSES_UNAVAILABLE", async () => {
  const svc = new BusService({ stops, log: silentLog, fetchImpl: async () => ({ ok: false, status: 500, text: async () => "" }) });
  svc._loadTokens = async () => ({ cookieToken: "c", requestToken: "r" });
  await assert.rejects(svc.departures("5"), { code: "BUSES_UNAVAILABLE", status: 502 });
});

test("normalizeTimes: leaving now, after midnight, unknown text", () => {
  assert.deepEqual(normalizeTimes(">>", "", NOW), { inText: "<1 min", time: "21:00", inMinutes: 0, live: true });
  const late = new Date("2026-12-03T22:50:00Z"); // 23:50
  assert.deepEqual(normalizeTimes("5", "00:05", late), { inText: "00:05", time: "00:05", inMinutes: 15, live: false });
  assert.deepEqual(normalizeTimes("58 min", "58 min", late), { inText: "58 min", time: "00:48", inMinutes: 58, live: true });
  assert.deepEqual(normalizeTimes("?", "", NOW), { inText: "?", time: null, inMinutes: null, live: false });
});
