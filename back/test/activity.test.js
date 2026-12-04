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
