"use strict";
// MZDiK Radom SOAP helpers (PublicService.asmx on rkm.mzdik.radom.pl).
const { XMLParser } = require("fast-xml-parser");

const ENVELOPE = (body) =>
  `<?xml version='1.0' encoding='utf-8'?><soap:Envelope xmlns:xsi='http://www.w3.org/2001/XMLSchema-instance' xmlns:xsd='http://www.w3.org/2001/XMLSchema' xmlns:soap='http://schemas.xmlsoap.org/soap/envelope/'><soap:Body>${body}</soap:Body></soap:Envelope>`;

const xmlEscape = (s) =>
  String(s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]);

const departuresRequest = (stopId, requestToken) =>
  ENVELOPE(
    `<CNR_GetRealDepartures xmlns='http://PublicService/'><id>${xmlEscape(stopId)}</id><s>${xmlEscape(requestToken)}</s></CNR_GetRealDepartures>`
  );

const streetsRequest = (requestToken) =>
  ENVELOPE(`<GetStreets xmlns='http://PublicService/'><s>${xmlEscape(requestToken)}</s></GetStreets>`);

const parser = new XMLParser({
  ignoreAttributes: false,
  parseAttributeValue: false, // keep line numbers like "05" and times as strings
  isArray: (name) => name === "Day" || name === "R" || name === "S",
});

const toArr = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);

const TZ = "Europe/Warsaw";
const clockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** Minutes since midnight in Radom for a Date. */
function minutesOfDay(date) {
  const [h, m] = clockFmt.format(date).split(":").map(Number);
  return h * 60 + m;
}
const pad = (n) => String(n).padStart(2, "0");
const clock = (mins) => `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`;

const MIN_RE = /^<?\s*(\d+)\s*min/i;
const HHMM_RE = /^(\d{1,2}):(\d{2})$/;

/**
 * MZDiK sends two shapes in S@tm / S@t:
 *   live prediction:  tm="16 min",  t="16 min"   (or t="<1min", tm=">>" when leaving)
 *   timetable only:   tm="29",      t="21:29"    (tm is just the minute of the hour)
 * → { inText: "16 min" | "21:29", time: "HH:MM", inMinutes, live }
 */
function normalizeTimes(tm, t, now) {
  const nowMin = minutesOfDay(now);
  const live = MIN_RE.exec(tm) || MIN_RE.exec(t);
  if (live || tm === ">>" || /^<\s*1\s*min/i.test(t)) {
    const inMinutes = live ? Number(live[1]) : 0;
    return { inText: inMinutes === 0 ? "<1 min" : `${inMinutes} min`, time: clock(nowMin + inMinutes), inMinutes, live: true };
  }
  const hm = HHMM_RE.exec(t) || HHMM_RE.exec(tm);
  if (hm) {
    const at = Number(hm[1]) * 60 + Number(hm[2]);
    let diff = at - nowMin;
    if (diff < -60) diff += 1440; // after midnight
    const time = `${pad(Number(hm[1]))}:${hm[2]}`;
    return { inText: time, time, inMinutes: Math.max(0, diff), live: false };
  }
  return { inText: tm || t, time: t || null, inMinutes: null, live: false };
}

/**
 * Parses a CNR_GetRealDepartures SOAP response.
 * @returns {null | { name: string|null, departures: object[] }} null = token expired
 */
function parseDepartures(xml, now = new Date()) {
  const json = parser.parse(xml);
  const response = json?.["soap:Envelope"]?.["soap:Body"]?.CNR_GetRealDeparturesResponse;
  if (!response) throw new Error("Unexpected SOAP response");
  const result = response.CNR_GetRealDeparturesResult;
  if (!result) return null;

  const stop = result?.Schedules?.Stop;
  const departures = [];
  for (const day of toArr(stop?.Day)) {
    const rows = toArr(day?.R)
      .map((r) => {
        const s = toArr(r?.S)[0];
        if (!s) return null;
        const order = Number(s["@_s"]);
        return {
          line: String(r["@_nr"] ?? "").trim(),
          direction: String(r["@_dir"] ?? "").trim(),
          ...normalizeTimes(String(s["@_tm"] ?? "").trim(), String(s["@_t"] ?? "").trim(), now),
          order: Number.isFinite(order) ? order : Number.MAX_SAFE_INTEGER,
        };
      })
      .filter((d) => d && d.line);
    rows.sort((a, b) => a.order - b.order);
    departures.push(...rows);
  }
  const name = stop?.["@_name"] ? String(stop["@_name"]).trim() : null;
  return { name, departures };
}

module.exports = { departuresRequest, streetsRequest, parseDepartures, normalizeTimes, xmlEscape };
