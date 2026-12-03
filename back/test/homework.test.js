"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const cheerio = require("cheerio");
const { parseHomeworkRows } = require("../src/librus/client");

const row = (cells, button = true) =>
  `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}<td>${
    button ? `<input type="button" onclick="otworz_w_nowym_oknie('/moje_zadania/podglad/4242','',600,400)">` : ""
  }</td></tr>`;

test("homework rows: parsed by column, rows without a podgląd link are skipped", () => {
  const html = `<table class="decorated myHomeworkTable"><tbody>
    ${row(["Matematyka", "Jan Kowalski", " Zadania\n str. 12 ", "Praca domowa", "2026-12-01", "", "2026-12-08", "", "Nowe"])}
    ${row(["Fizyka", "Anna Nowak", "Bez linku", "Praca domowa", "2026-12-01", "", "2026-12-09", "", ""], false)}
  </tbody></table>`;
  assert.deepEqual(parseHomeworkRows(cheerio.load(html)), [
    { id: 4242, subject: "Matematyka", user: "Jan Kowalski", title: "Zadania str. 12", type: "Praca domowa", from: "2026-12-01", to: "2026-12-08", status: "Nowe" },
  ]);
});

test("homework rows: empty page → empty list", () => {
  assert.deepEqual(parseHomeworkRows(cheerio.load("<p>Brak zadań</p>")), []);
});

const { homeworkFromRest, loadHomework } = require("../src/librus/homework");
const { LibrusRestError } = require("../src/librus/client");

const REST = {
  assignments: {
    HomeWorkAssignments: [
      { Id: 7, Teacher: { Id: 2 }, Lesson: { Id: 30 }, Topic: "Rozprawka", Text: "Lalka,\r\n2 strony", Date: "2026-11-02", DueDate: "2026-11-09" },
      { Id: 8, Teacher: { Id: 2 }, Subject: { Id: 10 }, Topic: "Zadania 1–5", Text: "str. 45", Date: "2026-12-01", DueDate: "2026-12-05" },
      { Id: 9, Topic: "Z poprzedniego roku", Date: "2026-05-01", DueDate: "2026-05-08" },
    ],
  },
  subjects: { Subjects: [{ Id: 10, Name: "Matematyka" }, { Id: 11, Name: "Język polski" }] },
  users: { Users: [{ Id: 2, FirstName: "Ewa", LastName: "Krawczyk" }] },
  lessons: { Lessons: [{ Id: 30, Subject: { Id: 11 }, Teacher: { Id: 2 } }] },
};

test("homework from HomeWorkAssignments: subject via Lesson or Subject, text kept", () => {
  const items = homeworkFromRest(REST);
  assert.deepEqual(items[0], {
    id: 7, subject: "Język polski", teacher: "Ewa Krawczyk", title: "Rozprawka", type: "Zadanie domowe",
    from: "2026-11-02", to: "2026-11-09", status: "", content: "Lalka,\n2 strony",
  });
  assert.equal(items[1].subject, "Matematyka");
});

test("loadHomework: REST first (whole year, filtered by deadline), HTML on gateway error", async () => {
  const api = { restGet: async (e) => ({ HomeWorkAssignments: REST.assignments, Subjects: REST.subjects, Users: REST.users, Lessons: REST.lessons })[e] };
  const r = await loadHomework(api, { subjectId: -1, from: "2026-09-01", to: "2027-01-31" });
  assert.equal(r.source, "api");
  assert.deepEqual(r.items.map((h) => h.id), [7, 8]);

  const html = [{ id: 1 }];
  const fallback = {
    restGet: async () => { throw new LibrusRestError("AccessDeny", 403); },
    homework: { listHomework: async (sid, from, to) => (sid === -1 && from === "2026-09-01" ? html : []) },
  };
  assert.deepEqual(await loadHomework(fallback, { subjectId: -1, from: "2026-09-01", to: "2027-01-31" }), { source: "html", items: html });
});

test("loadHomework: empty JSON answer → HTML page is checked too", async () => {
  const client = { restGet: async (e) => (e === "HomeWorkAssignments" ? { HomeWorkAssignments: [] } : null), homework: { listHomework: async () => [{ id: 5 }] } };
  assert.deepEqual(await loadHomework(client, { subjectId: -1, from: "2026-09-01", to: "2027-01-31" }), { source: "html", items: [{ id: 5 }] });
});
