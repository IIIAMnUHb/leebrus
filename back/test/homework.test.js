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
