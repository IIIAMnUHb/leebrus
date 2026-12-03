"use strict";
// "Zadania domowe" — read only. Like Szkolny.eu (LibrusApiHomework.kt) the JSON API
// `HomeWorkAssignments` is the primary source: it returns the whole school year with the task
// text, no date filter involved. The Synergia page `moje_zadania` (the same module, rendered
// as HTML) is the fallback when the gateway is not available.

const list = (json, key) => (Array.isArray(json?.[key]) ? json[key] : []);
const str = (v) => (v == null ? "" : String(v).replace(/\r\n/g, "\n").trim());
const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? "")) ? String(v).slice(0, 10) : "");
const byId = (json, key) => new Map(list(json, key).map((x) => [String(x.Id), x]));
const fullName = (u) => [u?.FirstName, u?.LastName].filter(Boolean).join(" ");

/**
 * @param {{ assignments, subjects, users, lessons }} raw JSON of HomeWorkAssignments, Subjects, Users, Lessons
 * @returns items in the /librus/homework shape, plus `content` (the task text)
 */
function homeworkFromRest({ assignments, subjects, users, lessons }) {
  const subjectsById = byId(subjects, "Subjects");
  const usersById = byId(users, "Users");
  const lessonsById = byId(lessons, "Lessons");
  return list(assignments, "HomeWorkAssignments")
    .filter((h) => h && h.Id != null)
    .map((h) => {
      const lesson = lessonsById.get(String(h.Lesson?.Id));
      const subjectId = h.Subject?.Id ?? lesson?.Subject?.Id;
      return {
        id: Number(h.Id),
        subject: str(subjectsById.get(String(subjectId))?.Name),
        teacher: fullName(usersById.get(String(h.Teacher?.Id ?? lesson?.Teacher?.Id))),
        title: str(h.Topic),
        type: str(h.Category?.Name) || "Zadanie domowe",
        from: day(h.Date),
        to: day(h.DueDate),
        status: "",
        content: str(h.Text),
      };
    });
}

/** Items whose deadline (or, without one, the date given) falls into [from, to]. */
function inRange(items, from, to) {
  return items.filter((h) => {
    const d = h.to || h.from;
    return !d || (d >= from && d <= to);
  });
}

/**
 * @returns {{ source: "api"|"html", items }} — `items` already filtered by the date range;
 * the subject filter only applies to the HTML fallback (Synergia filters there itself).
 */
async function loadHomework(client, { subjectId, from, to }, log) {
  if (typeof client.restGet === "function") {
    try {
      const assignments = await client.restGet("HomeWorkAssignments");
      // Names only: their failure must not lose the tasks.
      const [subjects, users, lessons] = await Promise.all(
        ["Subjects", "Users", "Lessons"].map((e) => client.restGet(e).catch(() => null))
      );
      const items = inRange(homeworkFromRest({ assignments, subjects, users, lessons }), from, to);
      // An empty answer is cheap to double-check: the HTML page is the module Librus itself shows.
      if (items.length) return { source: "api", items };
    } catch (err) {
      if (err?.name !== "LibrusRestError") throw err; // network errors → proxy failover in LibrusService
      log?.warn?.("librus.rest.homework", { code: err.code, status: err.status });
    }
  }
  return { source: "html", items: await client.homework.listHomework(subjectId, from, to) };
}

module.exports = { homeworkFromRest, loadHomework, inRange };
