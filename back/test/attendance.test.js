"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Librus = require("librus-api");
const { parseAttendance, attendanceFromRest, loadAttendance, kindOf, kindOfStandard, parseTitle } = require("../src/librus/attendance");

const load = (html) => Librus._loadDocument(html);

/** One attendance mark as Synergia renders it (tooltip with <br>, details link in onclick). */
const mark = (id, type, date, subject, no, rodzaj) =>
  `<p class="box"><a title="Rodzaj: ${rodzaj}&lt;br&gt;Data: ${date} (pon.)&lt;br&gt;Lekcja: ${subject}&lt;br&gt;Temat zajęć: Temat&lt;br&gt;Nauczyciel: Jan Kowalski&lt;br&gt;Godzina lekcyjna: ${no}&lt;br&gt;Czy wycieczka: NIE&lt;br&gt;Dodał: Jan Kowalski" onclick="otworz_w_nowym_oknie('/przegladaj_nb/szczegoly/${id}','',500,500)" href="javascript:void(0);">${type}</a></p>`;

const row = (date, marks) =>
  `<tr class="line0"><td>${date} (pon.)</td><td class="center">${marks.join("")}</td><td>0</td><td>0</td><td>0</td><td>0</td><td>0</td></tr>`;

const page = (body) => `<html><body><table class="center big decorated"><tbody>${body}</tbody></table></body></html>`;

const S1 = [
  row("2026-10-05", [mark(1, "ob", "2026-10-05", "Matematyka", 1, "obecność"), mark(2, "nb", "2026-10-05", "Fizyka", 2, "nieobecność")]),
  row("2026-09-30", [mark(3, "sp", "2026-09-30", "Matematyka", 1, "spóźnienie"), mark(4, "zw", "2026-09-30", "WF", 2, "zwolnienie")]),
];
const S2 = [row("2027-03-02", [mark(5, "u", "2027-03-02", "Fizyka", 3, "nieobecność usprawiedliwiona"), mark(6, "ob", "2027-03-02", "Matematyka", 1, "obecność")])];

const header = (n) => `<tr><td class="center bolded" colspan="7">Okres ${n}</td></tr>`;

test("title tooltip is split into fields", () => {
  const t = parseTitle("Rodzaj: obecność<br>Data: 2026-10-05 (pon.)<br/>Lekcja: Matematyka");
  assert.deepEqual(t, { rodzaj: "obecność", data: "2026-10-05 (pon.)", lekcja: "Matematyka" });
});

test("kinds: symbols first, category as fallback", () => {
  assert.equal(kindOf("ob"), "present");
  assert.equal(kindOf("sp"), "late");
  assert.equal(kindOf("nb"), "absent");
  assert.equal(kindOf("u"), "excused");
  assert.equal(kindOf("zw"), "released");
  assert.equal(kindOf("x", "Nieobecność nieusprawiedliwiona"), "absent");
  assert.equal(kindOf("x", "Nieobecność usprawiedliwiona"), "excused");
  assert.equal(kindOf("x", "Spóźnienie"), "late");
  assert.equal(kindOf("x", "Zwolnienie z zajęć"), "released");
  assert.equal(kindOf("??"), "unknown");
});

test("headers above their rows (newest semester first) → correct semesters", () => {
  const a = parseAttendance(load(page([header(2), ...S2, header(1), ...S1].join(""))));
  assert.deepEqual(a.semesters[0].map((d) => d.date), ["2026-10-05", "2026-09-30"]);
  assert.deepEqual(a.semesters[1].map((d) => d.date), ["2027-03-02"]);
  const e = a.semesters[0][0].entries[0];
  assert.deepEqual(e, {
    id: 1, type: "ob", kind: "present", category: "obecność", subject: "Matematyka", lessonNo: 1,
    teacher: "Jan Kowalski", topic: "Temat", trip: false,
  });
});

test("headers below their rows → still correct (chosen by date order)", () => {
  const a = parseAttendance(load(page([...S1, header(1), ...S2, header(2)].join(""))));
  assert.deepEqual(a.semesters[0].map((d) => d.date), ["2026-10-05", "2026-09-30"]);
  assert.deepEqual(a.semesters[1].map((d) => d.date), ["2027-03-02"]);
});

test("no semester headers → split by date; this is the case librus-api put all in semester II", () => {
  const a = parseAttendance(load(page([...S2, ...S1].join(""))));
  assert.equal(a.semesters[0].length, 2);
  assert.equal(a.semesters[1].length, 1);
});

test("stats like Szkolny: late and released count as presence", () => {
  const { stats } = parseAttendance(load(page([header(1), ...S1, header(2), ...S2].join(""))));
  assert.equal(stats.presenceListed, true);
  const s1 = stats.semesters[0];
  assert.deepEqual(
    { lessons: s1.lessons, present: s1.present, absent: s1.absent, late: s1.late, released: s1.released, percent: s1.percent },
    { lessons: 4, present: 3, absent: 1, late: 1, released: 1, percent: 75 }
  );
  assert.deepEqual(s1.subjects.map((x) => [x.subject, x.percent]), [["Fizyka", 0], ["Matematyka", 100], ["WF", 100]]);
  assert.equal(stats.year.lessons, 6);
  assert.equal(stats.year.excused, 1);
  assert.equal(stats.year.percent, 66.7);
});

test("page without presence marks → percent null, not a fake 0 %", () => {
  const only = [row("2026-10-05", [mark(2, "nb", "2026-10-05", "Fizyka", 2, "nieobecność")])];
  const { stats, semesters } = parseAttendance(load(page(only.join(""))));
  assert.equal(semesters[0].length, 1);
  assert.equal(stats.presenceListed, false);
  assert.equal(stats.year.percent, null);
  assert.equal(stats.year.subjects[0].percent, null);
});

test("marks without tooltip use the row date; duplicates by id are dropped", () => {
  const html = page(
    `<tr class="line1"><td>2026-11-03 (wt.)</td><td><a onclick="x('/przegladaj_nb/szczegoly/9')">nb</a><a onclick="x('/przegladaj_nb/szczegoly/9')">nb</a></td></tr>`
  );
  const a = parseAttendance(load(html));
  assert.equal(a.semesters[0][0].date, "2026-11-03");
  assert.equal(a.semesters[0][0].entries.length, 1);
  assert.equal(a.semesters[0][0].entries[0].subject, null);
});

test("empty page", () => {
  const a = parseAttendance(load("<html><body>Brak danych</body></html>"));
  assert.deepEqual(a.semesters, [[], []]);
  assert.equal(a.stats.year.percent, null);
});

const REST = {
  attendances: {
    Attendances: [
      { Id: "t1", Lesson: { Id: 10 }, Date: "2026-10-05", LessonNo: 1, Semester: 1, Type: { Id: 100 }, AddedBy: { Id: 7 } },
      { Id: "t2", Lesson: { Id: 11 }, Date: "2026-10-05", LessonNo: 2, Semester: 1, Type: { Id: 1 }, AddedBy: { Id: 7 } },
      { Id: "t3", Lesson: { Id: 10 }, Date: "2027-01-28", LessonNo: 3, Semester: 2, Type: { Id: 2 }, AddedBy: { Id: 7 } },
      { Id: "t4", Lesson: { Id: 11 }, Date: "2026-10-06", LessonNo: 1, Semester: 1, Type: { Id: 55 } },
    ],
  },
  types: {
    Types: [
      { Id: 100, Name: "Obecność", Short: "ob", Standard: true },
      { Id: 1, Name: "Nieobecność", Short: "nb", Standard: true },
      { Id: 2, Name: "Spóźnienie", Short: "sp", Standard: true },
      { Id: 55, Name: "Wycieczka", Short: "wy", Standard: false, StandardType: { Id: 100 } },
    ],
  },
  lessons: { Lessons: [{ Id: 10, Subject: { Id: 1 } }, { Id: 11, Subject: { Id: 2 } }] },
  subjects: { Subjects: [{ Id: 1, Name: "Matematyka" }, { Id: 2, Name: "Fizyka" }] },
  users: { Users: [{ Id: 7, FirstName: "Anna", LastName: "Nowak" }] },
};

test("REST: semester comes from the API, not from the date (late-January lesson is in II)", () => {
  const a = attendanceFromRest(REST);
  assert.equal(a.source, "api");
  assert.deepEqual(a.semesters[0].map((d) => d.date), ["2026-10-06", "2026-10-05"]);
  assert.deepEqual(a.semesters[1].map((d) => d.date), ["2027-01-28"]);
  assert.deepEqual(a.semesters[0][1].entries[1], {
    id: 2, type: "nb", kind: "absent", category: "Nieobecność", subject: "Fizyka", lessonNo: 2,
    teacher: "Anna Nowak", topic: null, trip: false,
  });
  assert.equal(a.semesters[0][0].entries[0].kind, "present"); // custom type with StandardType 100
  assert.equal(a.stats.semesters[0].percent, 66.7);
  assert.equal(a.stats.semesters[1].late, 1);
});

test("StandardType mapping", () => {
  assert.equal(kindOfStandard({ Id: 1 }), "absent");
  assert.equal(kindOfStandard({ Id: 2 }), "late");
  assert.equal(kindOfStandard({ Id: 3 }), "excused");
  assert.equal(kindOfStandard({ Id: 4 }), "released");
  assert.equal(kindOfStandard({ Id: 100 }), "present");
  assert.equal(kindOfStandard({ Id: 900, StandardType: { Id: 3 } }), "excused");
});

test("loadAttendance: REST first, HTML page when the REST API refuses", async () => {
  const bodies = { Attendances: REST.attendances, "Attendances/Types": REST.types, Lessons: REST.lessons, Subjects: REST.subjects, Users: REST.users };
  const ok = { restGet: async (e) => bodies[e], getAttendancePage: async () => assert.fail("HTML not needed") };
  assert.equal((await loadAttendance(ok)).source, "api");

  const err = Object.assign(new Error("x"), { name: "LibrusRestError", code: "invalid_grant" });
  const warned = [];
  const refused = { restGet: async () => { throw err; }, getAttendancePage: async () => load(page(S1.join(""))) };
  const a = await loadAttendance(refused, { warn: (m) => warned.push(m) });
  assert.equal(a.source, "html");
  assert.deepEqual(warned, ["librus.rest.attendance"]);

  const net = Object.assign(new Error("socket hang up"), { code: "ECONNRESET" });
  await assert.rejects(loadAttendance({ restGet: async () => { throw net; } }), /socket hang up/);
});
