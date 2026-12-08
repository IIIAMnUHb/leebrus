import { useState } from "react";
import { api } from "../api/client.js";
import { Async, Fields } from "../components/Async.jsx";
import { Group, Screen, Segmented, Sheet } from "../components/ios.jsx";
import { useApi } from "../lib/useApi.js";
import { useDeepLink } from "../lib/links.js";
import { gradeColor, subjectColor } from "../lib/colors.js";
import { t } from "../i18n.js";

function GradeSheet({ grade, subject, onClose }) {
  const q = useApi((signal) => api.grade(grade.id, "regular", { signal }), [grade.id]);
  return (
    <Sheet title={subject} onClose={onClose}>
      <div className="grade-hero">
        <span className={`grade-pill grade-pill-lg tint-${gradeColor(grade.value)}`}>{grade.value}</span>
      </div>
      <Async q={q}>
        {(d) => (
          <Fields
            data={d}
            labels={Object.fromEntries(Object.entries(t.grades.fields).filter(([k]) => k !== "grade" && k !== "lesson"))}
            long={["comment"]}
            format={(k, v) => (k === "inAverage" ? (v ? t.grades.yes : t.grades.no) : v)}
          />
        )}
      </Async>
      {q.error && grade.info && <div className="prose">{grade.info}</div>}
    </Sheet>
  );
}

const avg = (v) => (v == null ? null : v.toFixed(2).replace(".", ","));

/** Semester summary card: weighted average over subjects + expected certificate average. */
function Summary({ s, source }) {
  if (s.average == null) return null;
  return (
    <>
      <div className={`avg-hero tint-${gradeColor(String(Math.round(s.average)))}`}>
        <span className="avg-hero-label">{t.grades.semesterAverage}</span>
        <span className="avg-hero-value">{avg(s.average)}</span>
        <span className="avg-hero-sub">{t.grades.fromSubjects.replace("{n}", s.subjects)}</span>
        {s.expected != null && (
          <span className="avg-hero-expected">
            {t.grades.expected}: <b>{avg(s.expected)}</b>
          </span>
        )}
      </div>
      <p className="att-note">
        {source !== "api" ? t.grades.summaryFooterLibrus : s.weighted ? t.grades.summaryFooterApi : t.grades.summaryFooterPlain}
      </p>
    </>
  );
}

export default function Grades() {
  const q = useApi((signal) => api.grades({ signal }), []);
  const [semester, setSemester] = useState(0);
  const [open, setOpen] = useState(null);
  // /grades?grade=<id>&s=<semester>&v=<value>&subject=<name> (from Aktywność / Start)
  useDeepLink(["grade", "s", "v", "subject"], q.data !== undefined, ({ grade, s, v, subject }) => {
    const id = Number(grade);
    for (const row of q.data.subjects) {
      for (const [i, sem] of row.semesters.entries()) {
        const g = sem.grades.find((x) => x.id === id);
        if (g) {
          setSemester(i);
          return setOpen({ grade: g, subject: row.subject });
        }
      }
    }
    if (Number(s) === 1 || Number(s) === 2) setSemester(Number(s) - 1);
    if (v) setOpen({ grade: { id, value: v, info: "" }, subject: subject || "" });
  });

  return (
    <Screen
      title={t.nav.grades}
      toolbar={
        <Segmented
          label={t.grades.semester}
          value={semester}
          onChange={setSemester}
          options={[0, 1].map((s) => ({ value: s, label: `${t.grades.semester} ${s + 1}` }))}
        />
      }
    >
      <Async q={q} isEmpty={(d) => !d.subjects.length}>
        {({ subjects: rows, summary }) => (
          <>
          <Summary s={summary.semesters[semester]} source={summary.source} />
          <Group>
            {rows.map((r) => {
              const s = r.semesters[semester];
              const average = avg(s.computedAverage ?? s.average ?? s.tempAverage);
              return (
                <div key={r.subject} className="row row-grades">
                  <span className="row-main">
                    <span className="row-title">
                      <span className="subject-dot" style={{ background: `var(--${subjectColor(r.subject)})` }} />
                      {r.subject}
                    </span>
                    <span className="grade-pills">
                      {s.grades.length === 0 && <span className="row-subtitle">{t.grades.noGrades}</span>}
                      {s.grades.map((g, i) => (
                        <button
                          key={`${g.id}-${i}`}
                          type="button"
                          className={`grade-pill tint-${gradeColor(g.value)}`}
                          disabled={!g.id}
                          aria-label={`${t.grades.fields.grade} ${g.value}`}
                          onClick={() => setOpen({ grade: g, subject: r.subject })}
                        >
                          {g.value}
                        </button>
                      ))}
                    </span>
                    {(s.finalGrade || s.proposedGrade) && (
                      <span className="row-subtitle grade-final">
                        {s.finalGrade
                          ? `${t.grades.finalGrade}: ${s.finalGrade}`
                          : `${t.grades.proposedGrade}: ${s.proposedGrade}`}
                      </span>
                    )}
                  </span>
                  {average && (
                    <span className="row-detail average" title={t.grades.average}>
                      {average}
                    </span>
                  )}
                </div>
              );
            })}
          </Group>
          </>
        )}
      </Async>
      {open && <GradeSheet grade={open.grade} subject={open.subject} onClose={() => setOpen(null)} />}
    </Screen>
  );
}
