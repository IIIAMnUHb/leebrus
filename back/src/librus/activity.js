"use strict";
// "Aktywność": what was added to Librus, when and by whom, newest first. Built from the JSON API
// (Synergia gateway), whose records carry the time they were added and their author:
//   Grades (AddDate, AddedBy), HomeWorks = Terminarz (AddDate, CreatedBy),
//   Attendances (AddDate, AddedBy; presence is skipped), HomeWorkAssignments (Date, Teacher),
//   SchoolNotices (CreationDate, AddedBy).
// The HTML pages have no such times, so there is no HTML fallback.

const { E } = require("../errors");
const { kindOfStandard } = require("./attendance");

const list = (json, key) => (Array.isArray(json?.[key]) ? json[key] : []);
const str = (v) => (v == null ? "" : String(v).replace(/\r\n/g, "\n").trim());
const byId = (json, key) => new Map(list(json, key).map((x) => [String(x.Id), x]));
/** The numeric id the other screens use (attendance ids may come as "t123"). */
const ref = (id) => {
  const n = Number(String(id ?? "").replace(/[^\d]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? "")) ? String(v).slice(0, 10) : "");
/** "2026-12-03 14:32:10" / ISO → "2026-12-03T14:32:10" (Warsaw local time, as Librus sends it). */
function stamp(v) {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::(\d{2}))?)?/.exec(String(v ?? ""));
  if (!m) return null;
  return `${m[1]}T${m[2] || "00:00"}:${m[3] || "00"}`;
}

const ENDPOINTS = [
  "Grades", "Grades/Categories", "HomeWorks", "HomeWorks/Categories", "Attendances", "Attendances/Types",
  "HomeWorkAssignments", "SchoolNotices", "Subjects", "Users", "Lessons",
];

/**
 * @param raw  { [endpoint]: json|null }
 * @param opts { since: "YYYY-MM-DD", limit }
 * @returns items { id, kind, at, by, subject, title, detail, date } — newest first
 *   kind: grade | event | attendance | homework | notice; `at` = when it was added;
 *   `date` = the day it is about (test day, lesson day, deadline); title/detail are raw values,
 *   the UI builds the sentences.
 */
function activityFromRest(raw, { since = "", limit = 150 } = {}) {
  const subjects = byId(raw.Subjects, "Subjects");
  const users = byId(raw.Users, "Users");
  const lessons = byId(raw.Lessons, "Lessons");
  const person = (ref) => {
    const u = users.get(String(ref?.Id));
    return u ? [u.FirstName, u.LastName].filter(Boolean).join(" ") : "";
  };
  const subjectOf = (ref, lessonRef) =>
    str(subjects.get(String(ref?.Id ?? lessons.get(String(lessonRef?.Id))?.Subject?.Id))?.Name);
  const out = [];
  const push = (item) => item.at && item.at.slice(0, 10) >= since && out.push(item);

  const gradeCats = byId(raw["Grades/Categories"], "Categories");
  for (const g of list(raw.Grades, "Grades")) {
    push({
      id: `grade:${g.Id}`, ref: ref(g.Id), kind: "grade", semester: Number(g.Semester) || null, at: stamp(g.AddDate || g.Date), by: person(g.AddedBy),
      subject: subjectOf(g.Subject), title: str(g.Grade), detail: str(gradeCats.get(String(g.Category?.Id))?.Name),
      date: day(g.Date),
      final: Boolean(g.IsSemester || g.IsFinal), proposed: Boolean(g.IsSemesterProposition || g.IsFinalProposition),
    });
  }

  const eventCats = byId(raw["HomeWorks/Categories"], "Categories");
  for (const e of list(raw.HomeWorks, "HomeWorks")) {
    push({
      id: `event:${e.Id}`, ref: ref(e.Id), kind: "event", at: stamp(e.AddDate), by: person(e.CreatedBy),
      subject: subjectOf(e.Subject), title: str(eventCats.get(String(e.Category?.Id))?.Name) || "wydarzenie",
      detail: str(e.Content), date: day(e.Date),
    });
  }

  const attTypes = byId(raw["Attendances/Types"], "Types");
  for (const a of list(raw.Attendances, "Attendances")) {
    const type = attTypes.get(String(a.Type?.Id));
    const kind = kindOfStandard(type ?? a.Type);
    if (kind === "present") continue; // obecność is the normal case — not news
    push({
      id: `attendance:${a.Id}`, ref: ref(a.Id), kind: "attendance", at: stamp(a.AddDate), by: person(a.AddedBy),
      subject: subjectOf(null, a.Lesson), title: str(type?.Short), detail: str(type?.Name), date: day(a.Date),
      attendance: kind, lessonNo: a.LessonNo == null ? null : Number(a.LessonNo),
    });
  }

  for (const h of list(raw.HomeWorkAssignments, "HomeWorkAssignments")) {
    push({
      id: `homework:${h.Id}`, ref: ref(h.Id), kind: "homework", at: stamp(h.Date), by: person(h.Teacher),
      subject: subjectOf(h.Subject, h.Lesson), title: str(h.Topic), detail: str(h.Text), date: day(h.DueDate),
    });
  }

  for (const n of list(raw.SchoolNotices, "SchoolNotices")) {
    push({
      id: `notice:${n.Id}`, ref: null, kind: "notice", at: stamp(n.CreationDate || n.StartDate), by: person(n.AddedBy),
      subject: "", title: str(n.Subject), detail: str(n.Content), date: day(n.StartDate),
    });
  }

  return out.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id)).slice(0, limit);
}

/** Loads all endpoints; one failing only drops its part, all failing is LIBRUS_UNAVAILABLE. */
async function loadActivity(client, opts, log) {
  const raw = {};
  const failures = [];
  await Promise.all(
    ENDPOINTS.map(async (e) => {
      try {
        raw[e] = await client.restGet(e);
      } catch (err) {
        if (err?.name !== "LibrusRestError") throw err; // session / network → LibrusService handles it
        failures.push({ endpoint: e, code: err.code, status: err.status });
        raw[e] = null;
      }
    })
  );
  if (failures.length) log?.warn?.("librus.rest.activity", { failures });
  if (["Grades", "HomeWorks", "Attendances", "HomeWorkAssignments", "SchoolNotices"].every((e) => raw[e] === null)) {
    throw E.librusUnavailable();
  }
  return activityFromRest(raw, opts);
}

module.exports = { activityFromRest, loadActivity, stamp };
