"use strict";
// Weighted grade averages from the Librus REST API, computed the way Szkolny.eu does
// (LibrusApiGrades.kt, LibrusApiGradeCategories.kt, GradesListFragment.kt):
//   value:  "4" → 4, "4+" → 4.5, "4-" → 3.75 (Utils.getGradeValue)
//   weight: category Weight if CountToTheAverage, else 0; 0 for "+", "-", "np", "bz" and non-numeric
//   average = Σ value·weight / Σ weight over regular (constituent) grades of the semester;
//   if no category has a weight (schools with an arithmetic average: Grades/Categories then has
//   no Weight field at all), the plain mean of numeric grades — Szkolny's averageWithoutWeight.
// Librus itself often hides averages from students, which is why they were missing.

const VALUE_RE = /^([1-6])([+-]?)$/;

/** Szkolny's Utils.getGradeValue: "-" = −0.25, "+" = +0.5; anything else 0 (not a number). */
function gradeValue(name) {
  const m = VALUE_RE.exec(String(name ?? "").trim());
  if (!m) return 0;
  const base = Number(m[1]);
  return m[2] === "+" ? base + 0.5 : m[2] === "-" ? base - 0.25 : base;
}

/** Szkolny's GradesManager.getRoundedGrade: x.75 and above rounds up. */
function roundedGrade(avg) {
  return Math.floor(avg) + (avg % 1 >= 0.75 ? 1 : 0);
}

const list = (json, key) => (Array.isArray(json?.[key]) ? json[key] : []);
const round2 = (n) => Math.round(n * 100) / 100;
const norm = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();

function kindOf(g) {
  if (g.IsConstituent) return "normal";
  if (g.IsSemester) return "final";
  if (g.IsSemesterProposition) return "proposed";
  if (g.IsFinal) return "yearFinal";
  if (g.IsFinalProposition) return "yearProposed";
  return "normal";
}

/**
 * @param {{ grades, categories, subjects }} raw JSON of Grades, Grades/Categories, Subjects
 * @returns Map(normalized subject name → { semesters: [S, S] }), S = { average, count, final, proposed }
 */
function averagesFromRest({ grades, categories, subjects }) {
  const weights = new Map(
    list(categories, "Categories").map((c) => [String(c.Id), c.CountToTheAverage ? Number(c.Weight) || 0 : 0])
  );
  const names = new Map(list(subjects, "Subjects").map((s) => [String(s.Id), String(s.Name ?? "")]));
  const out = new Map();
  const slot = (subjectId) => {
    const key = norm(names.get(String(subjectId)));
    if (!key) return null;
    if (!out.has(key)) {
      out.set(key, {
        semesters: [0, 1].map(() => ({ sum: 0, weights: 0, plain: 0, count: 0, final: null, proposed: null })),
      });
    }
    return out.get(key);
  };

  for (const g of list(grades, "Grades")) {
    const s = slot(g.Subject?.Id);
    const sem = Number(g.Semester);
    if (!s || (sem !== 1 && sem !== 2)) continue;
    const acc = s.semesters[sem - 1];
    const name = String(g.Grade ?? "").trim();
    const kind = kindOf(g);
    if (kind === "final") acc.final = name || null;
    else if (kind === "proposed") acc.proposed = name || null;
    if (kind !== "normal") continue;
    const value = gradeValue(name);
    const weight = value > 0 ? weights.get(String(g.Category?.Id)) ?? 0 : 0;
    if (value > 0) {
      acc.count++;
      acc.plain += value;
    }
    acc.sum += value * weight;
    acc.weights += weight;
  }

  for (const s of out.values()) {
    s.semesters = s.semesters.map((a) => ({
      average: a.weights > 0 ? round2(a.sum / a.weights) : a.count > 0 ? round2(a.plain / a.count) : null,
      weighted: a.weights > 0,
      count: a.count,
      final: a.final,
      proposed: a.proposed,
    }));
  }
  return out;
}

/**
 * Adds computed averages to the /librus/grades rows and returns the overall summary.
 * Overall semester average = mean over subjects of (final grade, else rounded average),
 * like Szkolny's "przewidywana średnia"; `weighted` = plain mean of subject averages.
 */
function mergeAverages(rows, computed) {
  const sums = [0, 1].map(() => ({ expected: [], weighted: [], anyWeights: false }));
  for (const row of rows) {
    const c = computed?.get(norm(row.subject));
    row.semesters.forEach((sem, i) => {
      const s = c?.semesters[i];
      sem.computedAverage = s?.average ?? null;
      if (s?.weighted) sums[i].anyWeights = true;
      sem.finalGrade = s?.final ?? null;
      sem.proposedGrade = s?.proposed ?? null;
      const avg = sem.computedAverage ?? sem.average ?? sem.tempAverage;
      const finalValue = gradeValue(sem.finalGrade);
      if (avg != null) sums[i].weighted.push(avg);
      if (finalValue > 0) sums[i].expected.push(finalValue);
      else if (avg != null) sums[i].expected.push(roundedGrade(avg));
    });
  }
  const mean = (xs) => (xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  return {
    source: computed ? "api" : "librus",
    semesters: sums.map((s) => ({
      average: mean(s.weighted),
      expected: mean(s.expected),
      subjects: s.weighted.length,
      weighted: s.anyWeights,
    })),
  };
}

module.exports = { gradeValue, roundedGrade, averagesFromRest, mergeAverages };
