"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const m = require("../src/librus/mappers");
const { parseDate, mondayOf, fmt } = require("../src/librus/dates");

test("dates", () => {
  assert.equal(parseDate("2026-02-31"), null);
  assert.equal(parseDate("2026-2-3"), null);
  assert.equal(fmt(parseDate("2026-12-03")), "2026-12-03");
  assert.equal(fmt(mondayOf(parseDate("2026-12-03"))), "2026-11-30"); // Thursday → Monday
  assert.equal(fmt(mondayOf(parseDate("2026-12-06"))), "2026-11-30"); // Sunday → Monday
});

test("timetable: 7 days, padded to hours, nulls kept", () => {
  const raw = {
    hours: ["08:00 - 08:45", "08:55 - 09:40"],
    table: {
      Monday: [{ subject: "Matematyka", teacher: "A", room: "1", time: "08:00 - 08:45", cancelled: false, flag: "zastępstwo", original: { subject: "Fizyka" } }, null],
      Tuesday: [null],
    },
  };
  const t = m.timetable(raw, parseDate("2026-11-30"));
  assert.equal(t.from, "2026-11-30");
  assert.equal(t.to, "2026-12-06");
  assert.equal(t.days.length, 7);
  assert.equal(t.days[0].lessons[0].original.subject, "Fizyka");
  assert.equal(t.days[0].lessons[0].original.teacher, "");
  assert.deepEqual(t.days[1].lessons, [null, null]);
  assert.equal(t.days[6].date, "2026-12-06");
  assert.equal(t.days[6].weekday, 7);
});

test("grades: NaN averages become null, 2 semesters, empty values dropped", () => {
  const g = m.grades([
    { name: "Fizyka", semester: [{ grades: [{ id: 5, value: "4+", info: "a" }, { id: NaN, value: "" }], tempAverage: NaN, average: 4.5 }], tempAverage: NaN, average: NaN },
    { name: "" },
  ]);
  assert.equal(g.length, 1);
  assert.equal(g[0].semesters.length, 2);
  assert.deepEqual(g[0].semesters[0].grades, [{ id: 5, value: "4+", info: "a" }]);
  assert.equal(g[0].semesters[0].tempAverage, null);
  assert.equal(g[0].semesters[0].average, 4.5);
  assert.deepEqual(g[0].semesters[1], { grades: [], tempAverage: null, average: null });
});

test("calendar flattens days and nulls missing ids", () => {
  const c = m.calendar([
    [{ id: -1, day: "2026-12-10", title: "Wycieczka", info: "" }],
    [{ id: 42, day: "2026-12-02", title: "Sprawdzian", info: "Nr lekcji: 3" }],
  ]);
  assert.deepEqual(c.map((e) => e.id), [42, null]);
});

test("message: html is never passed through, bad attachment paths dropped", () => {
  const msg = m.message(
    {
      id: 1, title: "T", content: "hi", html: "<script>x</script>", read: true,
      files: [{ name: "a.pdf", path: "wiadomosci/pobierz_zalacznik/1/2" }, { name: "evil", path: "https://evil/x" }],
    },
    "inbox"
  );
  assert.equal(msg.html, undefined);
  assert.equal(msg.files.length, 1);
  assert.equal(m.message(null, "inbox"), null);
});

test("overview: counters are non-negative integers", () => {
  assert.deepEqual(m.overview("7", { grades: "2", inbox: undefined }), {
    luckyNumber: 7,
    notifications: { grades: 2, absence: 0, inbox: 0, announcements: 0, calendar: 0, homework: 0 },
  });
  assert.equal(m.overview(null, {}).luckyNumber, null);
});
