"use strict";
// Terminarz events (kartkówki, sprawdziany, wycieczki…) for the timetable. Like Szkolny.eu
// (LibrusApiEvents.kt, LibrusApiEventTypes.kt) the JSON API is the primary source:
// `HomeWorks` = events with Date, LessonNo, TimeFrom, Subject, Category, Content, CreatedBy;
// `HomeWorks/Categories` = their names. Fallback: the Synergia calendar page (terminarz), whose
// cells are free text, parsed heuristically.

const list = (json, key) => (Array.isArray(json?.[key]) ? json[key] : []);
const str = (v) => (v == null ? "" : String(v).replace(/\r\n/g, "\n").trim());
const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? "")) ? String(v).slice(0, 10) : "");
const byId = (json, key) => new Map(list(json, key).map((x) => [String(x.Id), x]));
const fullName = (u) => [u?.FirstName, u?.LastName].filter(Boolean).join(" ");
const lessonNo = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const hhmm = (v) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v ?? ""));
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
};
const byDate = (a, b) => a.date.localeCompare(b.date) || (a.lessonNo ?? 99) - (b.lessonNo ?? 99);

/** @param {{ homeworks, categories, subjects, users }} raw JSON of HomeWorks, HomeWorks/Categories, Subjects, Users */
function eventsFromRest({ homeworks, categories, subjects, users }) {
  const cats = byId(categories, "Categories");
  const subj = byId(subjects, "Subjects");
  const people = byId(users, "Users");
  return list(homeworks, "HomeWorks")
    .filter((e) => e && e.Id != null && day(e.Date))
    .map((e) => ({
      id: Number(e.Id),
      date: day(e.Date),
      lessonNo: lessonNo(e.LessonNo),
      timeFrom: hhmm(e.TimeFrom),
      subject: str(subj.get(String(e.Subject?.Id))?.Name),
      category: str(cats.get(String(e.Category?.Id))?.Name) || "Wydarzenie",
      content: str(e.Content),
      teacher: fullName(people.get(String(e.CreatedBy?.Id))),
    }))
    .sort(byDate);
}

const field = (text, name) => new RegExp(`${name}:\\s*([^\\n]+)`, "i").exec(text)?.[1]?.trim() || "";

/**
 * Calendar page items ({ id, date, title, info } from mappers.calendar). Cells look like
 * "Sprawdzian: Matematyka\nNr lekcji: 3" or carry "Rodzaj: / Przedmiot: / Opis:" lines.
 */
function eventsFromCalendar(items) {
  return items
    .filter((e) => e && day(e.date))
    .map((e, i) => {
      const text = [e.title, e.info].filter(Boolean).join("\n");
      const lines = str(e.title).split("\n").map((l) => l.trim()).filter((l) => l && !/^nr lekcji/i.test(l));
      const head = lines[0] || "";
      const colon = /^([^:]{2,40}):\s*(.+)$/.exec(head);
      const category = field(text, "Rodzaj") || (colon ? colon[1] : head) || "Wydarzenie";
      const subject = field(text, "Przedmiot") || (colon && !/^(rodzaj|opis)$/i.test(colon[1]) ? colon[2] : "");
      const content = field(text, "Opis") || lines.slice(1).filter((l) => !/^(rodzaj|przedmiot|opis|dodał)/i.test(l)).join("\n");
      return {
        id: e.id ?? -(i + 1),
        date: day(e.date),
        lessonNo: lessonNo(/Nr lekcji:\s*(\d+)/i.exec(text)?.[1]),
        timeFrom: null,
        subject: str(subject),
        category: str(category),
        content: str(content),
        teacher: field(text, "Nauczyciel") || field(text, "Dodał"),
      };
    })
    .sort(byDate);
}

/** Months (1–12, year) touched by [from, to]. */
function monthsBetween(from, to) {
  const out = [];
  let [y, m] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push({ month: m, year: y });
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

/**
 * @param {(raw) => object[]} mapCalendar mappers.calendar (HTML fallback only)
 * @returns {{ source: "api"|"html", events }} events with from ≤ date ≤ to
 */
async function loadEvents(client, { from, to }, mapCalendar, log) {
  const within = (events) => events.filter((e) => e.date >= from && e.date <= to);
  if (typeof client.restGet === "function") {
    try {
      const homeworks = await client.restGet("HomeWorks");
      const [categories, subjects, users] = await Promise.all(
        ["HomeWorks/Categories", "Subjects", "Users"].map((e) => client.restGet(e).catch(() => null))
      );
      return { source: "api", events: within(eventsFromRest({ homeworks, categories, subjects, users })) };
    } catch (err) {
      if (err?.name !== "LibrusRestError") throw err; // network errors → proxy failover in LibrusService
      log?.warn?.("librus.rest.events", { code: err.code, status: err.status });
    }
  }
  const pages = [];
  for (const { month, year } of monthsBetween(from, to)) pages.push(...mapCalendar(await client.calendar.getCalendar(month, year)));
  return { source: "html", events: within(eventsFromCalendar(pages)) };
}

module.exports = { eventsFromRest, eventsFromCalendar, loadEvents, monthsBetween };
