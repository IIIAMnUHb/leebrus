"use strict";
// Normalizes librus-api output into the shapes defined in api-contracts/02-librus.md.
// librus-api scrapes HTML, so every field is treated as possibly missing.

const { fmt, addDays } = require("./dates");

const str = (v) => (v === undefined || v === null ? "" : String(v).trim());
const num = (v) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const int = (v) => {
  const n = typeof v === "number" ? v : parseInt(String(v ?? ""), 10);
  return Number.isInteger(n) ? n : null;
};
const arr = (v) => (Array.isArray(v) ? v : []);

function me(info) {
  const s = info?.student || {};
  const a = info?.account || {};
  return {
    student: {
      nameSurname: str(s.nameSurname).replace(/\s+/g, " "),
      class: str(s.class),
      index: str(s.index),
      educator: str(s.educator),
    },
    account: { nameSurname: str(a.nameSurname), login: str(a.login) },
  };
}

const NOTIFICATION_KEYS = ["grades", "absence", "inbox", "announcements", "calendar", "homework"];

function overview(luckyNumber, notifications) {
  const n = {};
  for (const k of NOTIFICATION_KEYS) n[k] = Math.max(0, int(notifications?.[k]) ?? 0);
  return { luckyNumber: int(luckyNumber), notifications: n };
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function lessonCore(l) {
  return { subject: str(l.subject), teacher: str(l.teacher), room: str(l.room), time: str(l.time) };
}

function lesson(l) {
  if (!l || typeof l !== "object") return null;
  return {
    ...lessonCore(l),
    cancelled: Boolean(l.cancelled),
    flag: l.flag ? str(l.flag) : null,
    original: l.original && typeof l.original === "object" ? lessonCore(l.original) : null,
  };
}

/** @param monday Date of the requested week's Monday */
function timetable(raw, monday) {
  const hours = arr(raw?.hours).map(str);
  const table = raw?.table || {};
  const days = WEEKDAYS.map((name, i) => {
    const lessons = arr(table[name]).map(lesson);
    while (lessons.length < hours.length) lessons.push(null);
    return { weekday: i + 1, date: fmt(addDays(monday, i)), lessons: lessons.slice(0, hours.length) };
  });
  return { from: fmt(monday), to: fmt(addDays(monday, 6)), hours, days };
}

function semester(s) {
  return {
    grades: arr(s?.grades)
      .filter((g) => g && str(g.value))
      .map((g) => ({ id: int(g.id), value: str(g.value), info: str(g.info) })),
    tempAverage: num(s?.tempAverage),
    average: num(s?.average),
  };
}

function grades(raw) {
  return arr(raw)
    .filter((r) => r && str(r.name))
    .map((r) => ({
      subject: str(r.name),
      semesters: [semester(r.semester?.[0]), semester(r.semester?.[1])],
      tempAverage: num(r.tempAverage),
      average: num(r.average),
    }));
}

function grade(raw) {
  if (!raw || typeof raw !== "object" || !str(raw.grade)) return null;
  return {
    grade: str(raw.grade),
    category: str(raw.category),
    date: str(raw.date),
    teacher: str(raw.teacher),
    lesson: str(raw.lesson),
    inAverage: typeof raw.inAverage === "boolean" ? raw.inAverage : null,
    multiplier: raw.multiplier === undefined ? null : str(raw.multiplier),
    user: str(raw.user),
    comment: str(raw.comment),
  };
}

function absence(raw) {
  if (!raw || typeof raw !== "object" || !str(raw.type)) return null;
  return {
    type: str(raw.type),
    category: str(raw.category),
    date: str(raw.date),
    subject: str(raw.subject),
    lessonHour: str(raw.lessonHour),
    teacher: str(raw.teacher),
    trip: Boolean(raw.trip),
    addedBy: str(raw.addedBy),
  };
}

function subjects(raw) {
  return arr(raw)
    .filter((s) => s && int(s.id) !== null)
    .map((s) => ({ id: int(s.id), name: str(s.name) }));
}

function homeworkList(raw) {
  return arr(raw)
    .filter((h) => h && int(h.id) !== null)
    .map((h) => ({
      id: int(h.id),
      subject: str(h.subject),
      teacher: str(h.user),
      title: str(h.title),
      type: str(h.type),
      from: str(h.from),
      to: str(h.to),
      status: str(h.status),
    }));
}

function homework(raw) {
  if (!raw || typeof raw !== "object" || (!str(raw.title) && !str(raw.content))) return null;
  return {
    teacher: str(raw.user),
    title: str(raw.title),
    type: str(raw.type),
    from: str(raw.from),
    to: str(raw.to),
    content: str(raw.content),
  };
}

/** getCalendar() yields one array of events per calendar day. */
function calendar(raw) {
  return arr(raw)
    .flat()
    .filter((e) => e && (str(e.title) || str(e.info)))
    .map((e) => {
      const id = int(e.id);
      return { id: id && id > 0 ? id : null, date: str(e.day), title: str(e.title), info: str(e.info) };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

const EVENT_KEYS = ["date", "lessonNumber", "teacher", "type", "subject", "room", "description", "added", "timespan"];

function event(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  for (const k of EVENT_KEYS) out[k] = str(raw[k]);
  return Object.values(out).some(Boolean) ? out : null;
}

function messages(raw) {
  return arr(raw)
    .filter((m) => m && int(m.id) !== null)
    .map((m) => ({ id: int(m.id), user: str(m.user), title: str(m.title), date: str(m.date), read: m.read !== false }));
}

const ATTACHMENT_PATH_RE = /^wiadomosci\/pobierz_zalacznik\/\d+\/\d+$/;

function message(raw, folder) {
  if (!raw || typeof raw !== "object" || (!str(raw.title) && !str(raw.content))) return null;
  return {
    id: int(raw.id),
    folder,
    title: str(raw.title),
    user: str(raw.user),
    date: str(raw.date),
    read: raw.read !== false,
    content: str(raw.content),
    files: arr(raw.files)
      .filter((f) => f && ATTACHMENT_PATH_RE.test(str(f.path)))
      .map((f) => ({ name: str(f.name), path: str(f.path) })),
  };
}

function announcements(raw) {
  return arr(raw)
    .filter((a) => a && (str(a.title) || str(a.content)))
    .map((a) => ({ title: str(a.title), user: str(a.user), date: str(a.date), content: str(a.content) }));
}

module.exports = {
  me,
  overview,
  timetable,
  grades,
  grade,
  absence,
  subjects,
  homeworkList,
  homework,
  calendar,
  event,
  messages,
  message,
  announcements,
  ATTACHMENT_PATH_RE,
};
