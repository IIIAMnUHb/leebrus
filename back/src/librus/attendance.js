"use strict";
// Parser for the Synergia attendance page (przegladaj_nb/uczen) and attendance statistics.
// Replaces librus-api's getAbsences(), which needs a cell whose text is exactly "Okres 1"
// and, without it, put the whole year into one group (shown as semester II).
// Shapes: api-contracts/02-librus.md, GET /librus/absences.

const DETAILS_RE = /przegladaj_nb\/szczegoly\/(\d+)/;
const DATE_RE = /(\d{4})-(\d{2})-(\d{2})/;
const SEMESTER_RE = /^(?:okres|semestr)\s*(1|2|i{1,2})\b/i;
const HEADER_TAGS = new Set(["td", "th", "span", "div", "h2", "h3", "h4", "b", "strong", "p"]);

const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const orNull = (v) => (v === "" ? null : v);

/** "Rodzaj: obecność<br>Data: 2026-10-05 (pon.)<br>Lekcja: Matematyka" → { rodzaj, data, lekcja } */
function parseTitle(title) {
  const out = {};
  for (const line of String(title || "").split(/<br\s*\/?>|\n/i)) {
    const text = line.replace(/<[^>]*>/g, "");
    const i = text.indexOf(":");
    if (i <= 0) continue;
    out[clean(text.slice(0, i)).toLowerCase()] = clean(text.slice(i + 1));
  }
  return out;
}

const pick = (t, ...keys) => {
  for (const k of keys) if (t[k]) return t[k];
  return "";
};

/**
 * Base type of a mark, as in Szkolny.eu (Attendance.TYPE_*):
 * "present" | "late" | "absent" | "excused" | "released" | "unknown".
 * Used only for the HTML fallback; the REST API gives StandardType directly.
 */
function kindOf(type, category = "") {
  const sym = clean(type).toLowerCase();
  if (sym === "ob" || sym === "ns") return "present";
  if (sym === "sp") return "late";
  if (sym === "nb") return "absent";
  if (sym === "u") return "excused";
  if (sym === "zw") return "released";
  const c = clean(category).toLowerCase();
  if (/zwoln/.test(c)) return "released";
  if (/spóźn|spozn/.test(c)) return "late";
  if (/usprawiedl/.test(c) && !/nieusprawiedl/.test(c)) return "excused";
  if (/wycieczk|szkoln/.test(c)) return "present";
  if (/nieobecn/.test(c)) return "absent";
  if (/obecn/.test(c)) return "present";
  return "unknown";
}

/** Attendances/Types StandardType id → base type (LibrusApiAttendanceTypes.kt in Szkolny). */
function kindOfStandard(type) {
  const std = Number(type?.StandardType?.Id ?? type?.Id);
  if (std === 1) return "absent";
  if (std === 2) return "late";
  if (std === 3) return "excused";
  if (std === 4) return "released";
  return "present"; // 100 and custom school types count as presence
}

const list = (json, key) => (Array.isArray(json?.[key]) ? json[key] : []);
const byId = (items) => new Map(items.filter((x) => x && x.Id != null).map((x) => [String(x.Id), x]));

/**
 * Builds the /librus/absences response from the REST API, like LibrusApiAttendances.kt:
 * Attendances (date, LessonNo, Semester, Type.Id, Lesson.Id) + Attendances/Types + Lessons → Subjects.
 * @param {{ attendances, types, lessons?, subjects?, users? }} raw JSON bodies of the endpoints
 */
function attendanceFromRest({ attendances, types, lessons, subjects, users }) {
  const typeMap = byId(list(types, "Types"));
  const lessonMap = byId(list(lessons, "Lessons"));
  const subjectMap = byId(list(subjects, "Subjects"));
  const userMap = byId(list(users, "Users"));
  const semesters = [new Map(), new Map()];
  for (const a of list(attendances, "Attendances")) {
    const date = DATE_RE.exec(String(a?.Date || ""))?.[0];
    if (!date) continue;
    const t = typeMap.get(String(a.Type?.Id));
    const lesson = lessonMap.get(String(a.Lesson?.Id));
    const subject = subjectMap.get(String(lesson?.Subject?.Id));
    const teacher = userMap.get(String(a.AddedBy?.Id ?? lesson?.Teacher?.Id));
    const sem = Number(a.Semester) === 2 ? 1 : Number(a.Semester) === 1 ? 0 : semesterByDate(date);
    const idNum = Number(String(a.Id ?? "").replace(/[^\d]/g, ""));
    const entry = {
      id: Number.isFinite(idNum) && idNum > 0 ? idNum : null,
      type: clean(t?.Short) || "?",
      kind: t ? kindOfStandard(t) : "unknown",
      category: orNull(clean(t?.Name)),
      subject: orNull(clean(subject?.Name)),
      lessonNo: Number.isInteger(Number(a.LessonNo)) ? Number(a.LessonNo) : null,
      teacher: teacher ? orNull(clean(`${teacher.FirstName || ""} ${teacher.LastName || ""}`)) : null,
      topic: null,
      trip: Boolean(a.Trip),
    };
    const days = semesters[sem];
    if (!days.has(date)) days.set(date, []);
    days.get(date).push(entry);
  }
  const result = { source: "api", semesters: semesters.map(toDays) };
  result.stats = attendanceStats(result.semesters);
  return result;
}

function entryFrom($, a) {
  const $a = $(a);
  const type = clean($a.text());
  if (!type) return null;
  const t = parseTitle($a.attr("title"));
  const idMatch = DETAILS_RE.exec(`${$a.attr("onclick") || ""} ${$a.attr("href") || ""}`);
  let date = DATE_RE.exec(pick(t, "data"))?.[0] || null;
  if (!date) {
    // Fall back to the date in the first cell of the row the mark sits in.
    $a.parents("tr").each((_, tr) => {
      const m = DATE_RE.exec($(tr).children("td, th").first().text());
      if (m) {
        date = m[0];
        return false;
      }
      return undefined;
    });
  }
  if (!date) return null;
  const category = pick(t, "rodzaj", "kategoria");
  const lessonNo = parseInt(pick(t, "godzina lekcyjna", "nr lekcji", "lekcja nr"), 10);
  const trip = pick(t, "czy wycieczka", "wycieczka");
  return {
    date,
    entry: {
      id: idMatch ? Number(idMatch[1]) : null,
      type,
      kind: kindOf(type, category),
      category: orNull(category),
      subject: orNull(pick(t, "lekcja", "przedmiot")),
      lessonNo: Number.isInteger(lessonNo) ? lessonNo : null,
      teacher: orNull(pick(t, "nauczyciel")),
      topic: orNull(pick(t, "temat zajęć", "temat")),
      trip: trip ? /^tak/i.test(trip) : false,
    },
  };
}

/** Map(date → entries) → days, newest first, entries by lesson number. */
function toDays(map) {
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
    .map(([date, entries]) => ({
      date,
      entries: entries
        .map((e, i) => ({ e, i }))
        .sort((a, b) => (a.e.lessonNo ?? 99) - (b.e.lessonNo ?? 99) || a.i - b.i)
        .map((x) => x.e),
    }));
}

/** Sept–Jan → 0 (semester I), Feb–Aug → 1 (semester II). */
const semesterByDate = (date) => {
  const month = Number(date.slice(5, 7));
  return month >= 9 || month === 1 ? 0 : 1;
};

/** Which of two assignments has its semester I strictly before semester II (fewer date overlaps). */
function overlap(marks, sems) {
  let lastFirst = "";
  let firstSecond = "9999";
  marks.forEach((m, i) => {
    if (sems[i] === 0 && m.date > lastFirst) lastFirst = m.date;
    if (sems[i] === 1 && m.date < firstSecond) firstSecond = m.date;
  });
  return marks.filter((m, i) => (sems[i] === 0 ? m.date > firstSecond : m.date < lastFirst)).length;
}

/**
 * @param $ cheerio document of https://synergia.librus.pl/przegladaj_nb/uczen
 * @returns {{ semesters: Array<Array<{date, entries}>>, stats }}
 */
function parseAttendance($) {
  // One pass in document order: semester headers and attendance marks.
  const stream = [];
  const seen = new Set();
  $("a, td, th, span, div, h2, h3, h4, b, strong, p").each((_, el) => {
    const tag = (el.tagName || el.name || "").toLowerCase();
    const $el = $(el);
    if (tag === "a") {
      const linked = DETAILS_RE.test(`${$el.attr("onclick") || ""} ${$el.attr("href") || ""}`);
      if (!linked && !/rodzaj:|kategoria:/i.test($el.attr("title") || "")) return;
      const mark = entryFrom($, el);
      if (!mark) return;
      const key = mark.entry.id ?? `${mark.date}|${mark.entry.lessonNo}|${mark.entry.type}|${stream.length}`;
      if (seen.has(key)) return;
      seen.add(key);
      stream.push({ mark });
    } else if (HEADER_TAGS.has(tag) && $el.children().length <= 1) {
      const m = SEMESTER_RE.exec(clean($el.text()));
      if (m && clean($el.text()).length <= 12) {
        const n = /^(2|ii)$/i.test(m[1]) ? 1 : 0;
        const last = stream[stream.length - 1];
        if (!(last && "header" in last && last.header === n)) stream.push({ header: n });
      }
    }
  });

  const marks = stream.filter((s) => s.mark).map((s) => s.mark);
  const headers = stream.filter((s) => "header" in s);

  let sems;
  if (headers.length === 0) {
    sems = marks.map((m) => semesterByDate(m.date));
  } else {
    // Librus puts "Okres N" either above its rows or below them; take the reading
    // in which semester I ends before semester II starts.
    const before = [];
    let cur = null;
    for (const s of stream) {
      if ("header" in s) cur = s.header;
      else before.push(cur ?? semesterByDate(s.mark.date));
    }
    const after = [];
    let next = null;
    for (let i = stream.length - 1; i >= 0; i--) {
      const s = stream[i];
      if ("header" in s) next = s.header;
      else after.unshift(next ?? semesterByDate(s.mark.date));
    }
    // Ties (e.g. one semester has no marks yet) go to the reading that agrees with the calendar.
    const score = (x) => overlap(marks, x) * 1000 + marks.filter((m, i) => x[i] !== semesterByDate(m.date)).length;
    sems = score(after) < score(before) ? after : before;
  }

  const semesters = [new Map(), new Map()];
  marks.forEach((m, i) => {
    const days = semesters[sems[i]];
    if (!days.has(m.date)) days.set(m.date, []);
    days.get(m.date).push(m.entry);
  });
  const result = { source: "html", semesters: semesters.map(toDays) };
  result.stats = attendanceStats(result.semesters);
  return result;
}

function counter() {
  return { lessons: 0, present: 0, absent: 0, excused: 0, late: 0, released: 0, percent: null };
}

// Szkolny.eu (AttendanceListFragment.kt): presence = present + late + released, over all counted marks.
function add(c, e) {
  if (e.kind === "unknown") return;
  c.lessons++;
  if (e.kind === "absent" || e.kind === "excused") c.absent++;
  else c.present++;
  if (e.kind === "excused") c.excused++;
  if (e.kind === "late") c.late++;
  if (e.kind === "released") c.released++;
}

const percent = (c) => (c.lessons ? Math.round((c.present / c.lessons) * 1000) / 10 : null);

function statsOf(days, presenceListed) {
  const total = counter();
  const subjects = new Map();
  for (const d of days) {
    for (const e of d.entries) {
      add(total, e);
      if (e.kind === "unknown") continue;
      const name = e.subject || "Inne";
      if (!subjects.has(name)) subjects.set(name, { subject: name, ...counter() });
      add(subjects.get(name), e);
    }
  }
  const finish = (c) => {
    c.percent = presenceListed ? percent(c) : null;
    return c;
  };
  const items = [...subjects.values()].map(finish);
  items.sort((a, b) => (a.percent ?? 101) - (b.percent ?? 101) || a.subject.localeCompare(b.subject, "pl"));
  return { ...finish(total), subjects: items };
}

/** Stats per semester and for the whole year. */
function attendanceStats(semesters) {
  const presenceListed = semesters.some((days) => days.some((d) => d.entries.some((e) => e.kind === "present" || e.kind === "late")));
  return {
    presenceListed,
    semesters: semesters.map((days) => statsOf(days, presenceListed)),
    year: statsOf(semesters.flat(), presenceListed),
  };
}

/**
 * REST API first (like Szkolny.eu), the HTML page as a fallback when the API is unavailable
 * for this account (e.g. the password grant is refused).
 */
async function loadAttendance(client, log) {
  if (typeof client.restGet === "function") {
    try {
      const [attendances, types] = await Promise.all([client.restGet("Attendances"), client.restGet("Attendances/Types")]);
      // Lessons/Subjects/Users only add names: their failure must not lose the marks.
      const [lessons, subjects, users] = await Promise.all(
        ["Lessons", "Subjects", "Users"].map((e) => client.restGet(e).catch(() => null))
      );
      return attendanceFromRest({ attendances, types, lessons, subjects, users });
    } catch (err) {
      if (err?.name !== "LibrusRestError") throw err; // network errors → proxy failover in LibrusService
      log?.warn?.("librus.rest.attendance", { code: err.code, status: err.status });
    }
  }
  return parseAttendance(await client.getAttendancePage());
}

module.exports = { parseAttendance, attendanceFromRest, attendanceStats, loadAttendance, kindOf, kindOfStandard, parseTitle };
