"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { activityFromRest, loadActivity, stamp } = require("../src/librus/activity");
const { LibrusRestError } = require("../src/librus/client");

const RAW = {
  Subjects: { Subjects: [{ Id: 10, Name: "Matematyka" }, { Id: 11, Name: "Fizyka" }] },
  Users: { Users: [{ Id: 1, FirstName: "Anna", LastName: "Nowak" }] },
  Lessons: { Lessons: [{ Id: 30, Subject: { Id: 11 } }] },
  Grades: { Grades: [{ Id: 5, Grade: "4+", Subject: { Id: 10 }, Category: { Id: 2 }, AddedBy: { Id: 1 }, Date: "2026-12-02", AddDate: "2026-12-02 12:10:00" }] },
  "Grades/Categories": { Categories: [{ Id: 2, Name: "kartkówka" }] },
  HomeWorks: { HomeWorks: [{ Id: 7, Date: "2026-12-10", Subject: { Id: 10 }, Category: { Id: 3 }, Content: "Funkcje", CreatedBy: { Id: 1 }, AddDate: "2026-12-03 14:32:10" }] },
  "HomeWorks/Categories": { Categories: [{ Id: 3, Name: "kartkówka" }] },
  Attendances: { Attendances: [
    { Id: 8, Date: "2026-12-01", LessonNo: 2, Lesson: { Id: 30 }, Type: { Id: 1 }, AddedBy: { Id: 1 }, AddDate: "2026-12-01 09:00:00" },
    { Id: 9, Date: "2026-12-01", LessonNo: 3, Type: { Id: 100 }, AddDate: "2026-12-01 10:00:00" },
  ] },
  "Attendances/Types": { Types: [{ Id: 1, Short: "nb", Name: "nieobecność", Standard: true }, { Id: 100, Short: "ob", Name: "obecność", Standard: true }] },
  HomeWorkAssignments: { HomeWorkAssignments: [{ Id: 4, Topic: "Rozprawka", Date: "2026-10-01", DueDate: "2026-10-08" }] },
  SchoolNotices: null,
};

test("stamp normalizes Librus times", () => {
  assert.equal(stamp("2026-12-03 14:32:10"), "2026-12-03T14:32:10");
  assert.equal(stamp("2026-12-03"), "2026-12-03T00:00:00");
  assert.equal(stamp(""), null);
});

test("activity: newest first, who and when, presence skipped, old items cut", () => {
  const items = activityFromRest(RAW, { since: "2026-11-01" });
  assert.deepEqual(items.map((i) => [i.kind, i.at, i.by, i.subject, i.title]), [
    ["event", "2026-12-03T14:32:10", "Anna Nowak", "Matematyka", "kartkówka"],
    ["grade", "2026-12-02T12:10:00", "Anna Nowak", "Matematyka", "4+"],
    ["attendance", "2026-12-01T09:00:00", "Anna Nowak", "Fizyka", "nb"],
  ]);
  assert.equal(items[0].date, "2026-12-10");
  assert.equal(items[1].detail, "kartkówka");
  assert.equal(items[2].attendance, "absent");
});

test("loadActivity: one endpoint failing drops its part; all failing → LIBRUS_UNAVAILABLE", async () => {
  const deny = () => { throw new LibrusRestError("AccessDeny", 403); };
  const partial = { restGet: async (e) => (e === "Grades" ? deny() : RAW[e]) };
  const items = await loadActivity(partial, { since: "2026-11-01" });
  assert.deepEqual(items.map((i) => i.kind), ["event", "attendance"]);
  await assert.rejects(loadActivity({ restGet: async () => deny() }, {}), { code: "LIBRUS_UNAVAILABLE" });
});

const { timetableChanges, teacherAbsences, loadChanges } = require("../src/librus/changes");

test("activity items carry the id other screens use", () => {
  const raw = { ...RAW, Attendances: { Attendances: [{ Id: "t88", Date: "2026-12-01", Type: { Id: 1 }, AddDate: "2026-12-01 09:00:00" }] } };
  const a = activityFromRest(raw, { since: "2026-11-01" }).find((i) => i.kind === "attendance");
  assert.equal(a.ref, 88);
});

test("changes: cancelled lessons and substitutions from the timetable, within the range", () => {
  const week = {
    hours: ["08:00 - 08:45", "08:55 - 09:40"],
    days: [
      { date: "2026-12-07", lessons: [{ subject: "Fizyka", teacher: "Jan Z", cancelled: true, flag: "odwołane", original: null }, null] },
      { date: "2026-12-08", lessons: [null, { subject: "Biologia", teacher: "Maria L", cancelled: false, flag: "zastępstwo", original: { subject: "Fizyka", teacher: "Jan Z" } }] },
      { date: "2026-12-01", lessons: [{ subject: "X", cancelled: true }] },
    ],
  };
  assert.deepEqual(timetableChanges([week], "2026-12-07", "2026-12-20").map((c) => [c.kind, c.date, c.lessonNo, c.hour, c.subject, c.original?.subject ?? null]), [
    ["cancelled", "2026-12-07", 0, "08:00 - 08:45", "Fizyka", null],
    ["substitution", "2026-12-08", 1, "08:55 - 09:40", "Biologia", "Fizyka"],
  ]);
});

test("changes: absent teachers overlapping the range, with names and hours", () => {
  const raw = {
    TeacherFreeDays: { TeacherFreeDays: [
      { Id: 1, Teacher: { Id: 1 }, DateFrom: "2026-12-05", DateTo: "2026-12-09" },
      { Id: 2, Teacher: { Id: 1 }, DateFrom: "2026-12-10", DateTo: "2026-12-10", TimeFrom: "8:00:00", TimeTo: "12:30:00" },
      { Id: 3, Teacher: { Id: 1 }, DateFrom: "2026-11-01", DateTo: "2026-11-02" },
    ] },
    Users: RAW.Users,
  };
  assert.deepEqual(teacherAbsences(raw, "2026-12-07", "2026-12-20").map((a) => [a.date, a.dateTo, a.timeFrom, a.timeTo, a.teacher]), [
    ["2026-12-05", "2026-12-09", null, null, "Anna Nowak"],
    ["2026-12-10", "2026-12-10", "08:00", "12:30", "Anna Nowak"],
  ]);
});

test("loadChanges: two weeks of timetable + TeacherFreeDays; a REST failure only drops absences", async () => {
  const weeks = [];
  const client = {
    calendar: { getTimetable: async (from) => (weeks.push(from), { from }) },
    restGet: async () => { throw new LibrusRestError("AccessDeny", 403); },
  };
  const map = (raw, monday) => ({ hours: ["08:00 - 08:45"], days: [{ date: raw.from, lessons: [{ subject: "Fizyka", cancelled: true }] }] });
  const r = await loadChanges(client, new Date(2026, 11, 8), map);
  assert.deepEqual(weeks, ["2026-12-07", "2026-12-14", "2026-12-21"]);
  assert.deepEqual(r.map((c) => c.date), ["2026-12-14", "2026-12-21"]); // 2026-12-07 is before today
});
