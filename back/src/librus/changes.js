"use strict";
// Upcoming changes for "Aktywność": cancelled lessons and substitutions in this and next week's
// timetable (the same Synergia page as Plan lekcji), and absent teachers from the JSON API
// `TeacherFreeDays` (as Szkolny.eu, LibrusApiTeacherFreeDays.kt). Librus gives no time at which a
// change was announced, so these are listed by the day they concern, not in the time-ordered log.

const { fmt, addDays, mondayOf } = require("./dates");

const list = (json, key) => (Array.isArray(json?.[key]) ? json[key] : []);
const str = (v) => (v == null ? "" : String(v).trim());
const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? "")) ? String(v).slice(0, 10) : "");
const hhmm = (v) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v ?? ""));
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
};

/**
 * @param weeks mapped timetables (mappers.timetable) — { hours, days: [{ date, lessons }] }
 * @returns changes for days in [from, to]: cancelled lessons and substitutions
 */
function timetableChanges(weeks, from, to) {
  const out = [];
  for (const w of weeks) {
    for (const d of w?.days || []) {
      if (d.date < from || d.date > to) continue;
      d.lessons.forEach((l, i) => {
        if (!l || !(l.cancelled || l.original || l.flag)) return;
        out.push({
          id: `lesson:${d.date}:${i}`,
          kind: l.cancelled ? "cancelled" : l.original ? "substitution" : "changed",
          date: d.date,
          dateTo: null,
          lessonNo: i,
          hour: str(w.hours?.[i]),
          subject: l.subject,
          teacher: l.teacher,
          original: l.original ? { subject: l.original.subject, teacher: l.original.teacher } : null,
          note: l.flag || "",
        });
      });
    }
  }
  return out;
}

/** @param raw { TeacherFreeDays, Users } JSON; absences overlapping [from, to] */
function teacherAbsences(raw, from, to) {
  const users = new Map(list(raw.Users, "Users").map((u) => [String(u.Id), u]));
  return list(raw.TeacherFreeDays, "TeacherFreeDays")
    .map((a) => {
      const u = users.get(String(a.Teacher?.Id));
      return {
        id: `teacher:${a.Id}`,
        kind: "teacherAbsent",
        date: day(a.DateFrom),
        dateTo: day(a.DateTo) || day(a.DateFrom),
        timeFrom: hhmm(a.TimeFrom),
        timeTo: hhmm(a.TimeTo),
        teacher: u ? [u.FirstName, u.LastName].filter(Boolean).join(" ") : "",
        subject: "",
        original: null,
        note: str(a.Name),
      };
    })
    .filter((a) => a.date && a.dateTo >= from && a.date <= to);
}

const byDate = (a, b) => a.date.localeCompare(b.date) || (a.lessonNo ?? -1) - (b.lessonNo ?? -1);

/**
 * Today and the next 13 days. Each source may fail on its own (then it is just missing).
 * @param mapTimetable mappers.timetable
 */
async function loadChanges(client, today, mapTimetable, log) {
  const from = fmt(today);
  const to = fmt(addDays(today, 13));
  const mondays = [mondayOf(today), addDays(mondayOf(today), 7), addDays(mondayOf(today), 14)].filter((m) => fmt(m) <= to);
  const [weeks, absent] = await Promise.all([
    Promise.all(
      mondays.map((m) =>
        client.calendar
          .getTimetable(fmt(m), fmt(addDays(m, 6)))
          .then((raw) => mapTimetable(raw, m))
      )
    ),
    typeof client.restGet === "function"
      ? Promise.all(["TeacherFreeDays", "Users"].map((e) => client.restGet(e).catch((err) => {
          if (err?.name !== "LibrusRestError") throw err;
          log?.warn?.("librus.rest.teacherFreeDays", { endpoint: e, code: err.code });
          return null;
        }))).then(([TeacherFreeDays, Users]) => teacherAbsences({ TeacherFreeDays, Users }, from, to))
      : [],
  ]);
  return [...timetableChanges(weeks, from, to), ...absent].sort(byDate);
}

module.exports = { timetableChanges, teacherAbsences, loadChanges };
