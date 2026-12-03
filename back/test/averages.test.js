"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { gradeValue, roundedGrade, averagesFromRest, mergeAverages } = require("../src/librus/averages");

test("grade values like Szkolny", () => {
  assert.equal(gradeValue("4"), 4);
  assert.equal(gradeValue("4+"), 4.5);
  assert.equal(gradeValue("4-"), 3.75);
  assert.equal(gradeValue("6+"), 6.5);
  assert.equal(gradeValue("np"), 0);
  assert.equal(gradeValue("+"), 0);
  assert.equal(roundedGrade(3.74), 3);
  assert.equal(roundedGrade(3.75), 4);
});

const raw = {
  subjects: { Subjects: [{ Id: 1, Name: "Matematyka" }, { Id: 2, Name: "Fizyka" }] },
  categories: {
    Categories: [
      { Id: 10, Name: "sprawdzian", Weight: 3, CountToTheAverage: true },
      { Id: 11, Name: "kartkówka", Weight: 2, CountToTheAverage: true },
      { Id: 12, Name: "aktywność", Weight: 5, CountToTheAverage: false },
    ],
  },
  grades: {
    Grades: [
      { Id: 1, Subject: { Id: 1 }, Category: { Id: 10 }, Grade: "5", Semester: 1, IsConstituent: true },
      { Id: 2, Subject: { Id: 1 }, Category: { Id: 11 }, Grade: "3-", Semester: 1, IsConstituent: true },
      { Id: 3, Subject: { Id: 1 }, Category: { Id: 12 }, Grade: "1", Semester: 1, IsConstituent: true },
      { Id: 4, Subject: { Id: 1 }, Category: { Id: 10 }, Grade: "np", Semester: 1, IsConstituent: true },
      { Id: 5, Subject: { Id: 1 }, Category: { Id: 10 }, Grade: "4", Semester: 1, IsSemester: true },
      { Id: 6, Subject: { Id: 2 }, Category: { Id: 11 }, Grade: "2+", Semester: 1, IsConstituent: true },
      { Id: 7, Subject: { Id: 2 }, Category: { Id: 11 }, Grade: "6", Semester: 2, IsConstituent: true },
    ],
  },
};

test("weighted average per subject and semester; not-counted categories and 'np' have weight 0", () => {
  const c = averagesFromRest(raw);
  const mat = c.get("matematyka").semesters[0];
  // (5·3 + 2.75·2) / 5 = 4.1
  assert.deepEqual(mat, { average: 4.1, weighted: true, count: 3, final: "4", proposed: null });
  assert.equal(c.get("fizyka").semesters[0].average, 2.5);
  assert.equal(c.get("fizyka").semesters[1].average, 6);
});

test("merge: computed averages on rows + semester summary (final grade, else rounded average)", () => {
  const rows = [
    { subject: "Matematyka", semesters: [{ grades: [], tempAverage: null, average: null }, { grades: [], tempAverage: null, average: null }] },
    { subject: "Fizyka", semesters: [{ grades: [], tempAverage: null, average: null }, { grades: [], tempAverage: null, average: null }] },
    { subject: "Religia", semesters: [{ grades: [], tempAverage: 5, average: null }, { grades: [], tempAverage: null, average: null }] },
  ];
  const summary = mergeAverages(rows, averagesFromRest(raw));
  assert.equal(rows[0].semesters[0].computedAverage, 4.1);
  assert.equal(rows[0].semesters[0].finalGrade, "4");
  assert.equal(rows[2].semesters[0].computedAverage, null);
  // weighted: mean(4.1, 2.5, 5) ; expected: mean(4 final, 2 rounded, 5 rounded)
  assert.deepEqual(summary.semesters[0], { average: 3.87, expected: 3.67, subjects: 3, weighted: true });
  assert.deepEqual(summary.semesters[1], { average: 6, expected: 6, subjects: 1, weighted: true });
  assert.equal(summary.source, "api");
});

test("merge without the REST API falls back to Librus's own averages", () => {
  const rows = [{ subject: "A", semesters: [{ grades: [], tempAverage: 4.5, average: null }, { grades: [], tempAverage: null, average: null }] }];
  const summary = mergeAverages(rows, null);
  assert.equal(summary.source, "librus");
  assert.equal(summary.semesters[0].average, 4.5);
  assert.equal(summary.semesters[1].average, null);
});

test("school without category weights → arithmetic mean of numeric grades (as in this Librus)", () => {
  const c = averagesFromRest({
    subjects: { Subjects: [{ Id: 1, Name: "Matematyka" }] },
    categories: { Categories: [{ Id: 10, Name: "sprawdzian" }] }, // no Weight / CountToTheAverage at all
    grades: { Grades: ["5", "4-", "nb", "+", "1"].map((v, i) => ({ Id: i, Subject: { Id: 1 }, Category: { Id: 10 }, Grade: v, Semester: 1, IsConstituent: true })) },
  });
  // (5 + 3.75 + 1) / 3
  assert.deepEqual(c.get("matematyka").semesters[0], { average: 3.25, weighted: false, count: 3, final: null, proposed: null });
});
