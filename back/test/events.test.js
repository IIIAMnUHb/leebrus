"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { eventsFromRest, eventsFromCalendar, loadEvents, monthsBetween } = require("../src/librus/events");
const { LibrusRestError } = require("../src/librus/client");

const REST = {
  homeworks: {
    HomeWorks: [
      { Id: 2, Date: "2026-12-10", LessonNo: "3", TimeFrom: "10:00:00", Subject: { Id: 10 }, Category: { Id: 5 }, Content: "Funkcje", CreatedBy: { Id: 1 } },
      { Id: 1, Date: "2026-12-08", Category: { Id: 6 }, Content: "Wycieczka do Krakowa" },
    ],
  },
  categories: { Categories: [{ Id: 5, Name: "kartkówka" }, { Id: 6, Name: "wycieczka" }] },
  subjects: { Subjects: [{ Id: 10, Name: "Matematyka" }] },
  users: { Users: [{ Id: 1, FirstName: "Anna", LastName: "Nowak" }] },
};

test("events from HomeWorks: category names, lesson number, time, sorted by date", () => {
  assert.deepEqual(eventsFromRest(REST), [
    { id: 1, date: "2026-12-08", lessonNo: null, timeFrom: null, subject: "", category: "wycieczka", content: "Wycieczka do Krakowa", teacher: "" },
    { id: 2, date: "2026-12-10", lessonNo: 3, timeFrom: "10:00", subject: "Matematyka", category: "kartkówka", content: "Funkcje", teacher: "Anna Nowak" },
  ]);
});

test("events from the calendar page: 'Rodzaj: Przedmiot' text and labelled lines", () => {
  const r = eventsFromCalendar([
    { id: 7, date: "2026-12-10", title: "Sprawdzian: Matematyka\nNr lekcji: 3", info: "" },
    { id: 8, date: "2026-12-11", title: "Kartkówka", info: "Przedmiot: Fizyka\nOpis: dynamika" },
  ]);
  assert.deepEqual(r.map(({ lessonNo, subject, category, content }) => ({ lessonNo, subject, category, content })), [
    { lessonNo: 3, subject: "Matematyka", category: "Sprawdzian", content: "" },
    { lessonNo: null, subject: "Fizyka", category: "Kartkówka", content: "dynamika" },
  ]);
});

test("monthsBetween spans a year boundary", () => {
  assert.deepEqual(monthsBetween("2026-12-28", "2027-01-03"), [{ month: 12, year: 2026 }, { month: 1, year: 2027 }]);
});

test("loadEvents: REST filtered to the week; calendar pages on gateway error", async () => {
  const api = { restGet: async (e) => ({ HomeWorks: REST.homeworks, "HomeWorks/Categories": REST.categories, Subjects: REST.subjects, Users: REST.users })[e] };
  const r = await loadEvents(api, { from: "2026-12-07", to: "2026-12-09" }, () => []);
  assert.deepEqual([r.source, r.events.map((e) => e.id)], ["api", [1]]);

  const months = [];
  const html = {
    restGet: async () => { throw new LibrusRestError("AccessDeny", 403); },
    calendar: { getCalendar: async (month, year) => (months.push(`${year}-${month}`), [{ id: 9, date: `${year}-${String(month).padStart(2, "0")}-02`, title: "Kartkówka: Fizyka" }]) },
  };
  const h = await loadEvents(html, { from: "2026-12-28", to: "2027-01-03" }, (raw) => raw);
  assert.deepEqual(months, ["2026-12", "2027-1"]);
  assert.deepEqual([h.source, h.events.map((e) => e.date)], ["html", ["2027-01-02"]]);
});
