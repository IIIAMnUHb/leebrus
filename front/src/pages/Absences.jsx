import { useState } from "react";
import { api } from "../api/client.js";
import { Async, Fields } from "../components/Async.jsx";
import { Group, Row, Screen, Segmented, Sheet } from "../components/ios.jsx";
import { useApi } from "../lib/useApi.js";
import { useDeepLink } from "../lib/links.js";
import { absenceColor } from "../lib/colors.js";
import { currentSemester, fmtPercent, percentColor } from "../lib/attendance.js";
import { parse } from "../lib/dates.js";
import { t } from "../i18n.js";

const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

function EntrySheet({ entry, date, onClose }) {
  const data = { ...entry, date, type: entry.category ? `${entry.type} — ${entry.category}` : entry.type, category: null };
  return (
    <Sheet title={t.common.details} onClose={onClose}>
      <Fields
        data={data}
        labels={t.absences.fields}
        long={["topic"]}
        format={(k, v) => (k === "trip" ? (v ? t.grades.yes : t.grades.no) : v)}
      />
    </Sheet>
  );
}

/** Activity-style ring with the overall percentage in the middle. */
function Ring({ percent }) {
  const r = 52;
  const len = 2 * Math.PI * r;
  const p = percent == null ? 0 : Math.max(0, Math.min(100, percent));
  return (
    <svg className={`att-ring tint-${percentColor(percent)}`} viewBox="0 0 128 128" role="img" aria-label={fmtPercent(percent)}>
      <circle cx="64" cy="64" r={r} className="att-ring-track" />
      <circle cx="64" cy="64" r={r} className="att-ring-value" strokeDasharray={`${(p / 100) * len} ${len}`} transform="rotate(-90 64 64)" />
      <text x="64" y="64" dominantBaseline="central" textAnchor="middle">
        {fmtPercent(percent)}
      </text>
    </svg>
  );
}

function Stats({ s, presenceListed }) {
  if (!s.lessons && !s.released) return <Group><Row title={t.absences.noLessons} className="row-muted" /></Group>;
  return (
    <>
      {presenceListed ? (
        <div className="att-hero">
          <Ring percent={s.percent} />
          <div className="att-hero-text">
            <span className="att-hero-label">{t.absences.overall}</span>
            <span className="att-hero-sub">{fill(t.absences.ofLessons, s)}</span>
          </div>
        </div>
      ) : (
        <p className="att-note">{t.absences.noPresence}</p>
      )}

      <Group footer={presenceListed ? t.absences.statsFooter : undefined}>
        <Row title={t.absences.absent} subtitle={s.excused ? `${t.absences.excused}: ${s.excused}` : null} detail={String(s.absent)} />
        <Row title={t.absences.late} detail={String(s.late)} />
        <Row title={t.absences.released} detail={String(s.released)} />
      </Group>

      {s.subjects.length > 0 && (
        <Group header={t.absences.bySubject}>
          {s.subjects.map((x) => (
            <div key={x.subject} className="row row-att">
              <span className="row-main">
                <span className="row-title">{x.subject}</span>
                <span className="row-subtitle">
                  {fill(t.absences.subjectLine, x)}
                  {x.late > 0 && `, ${fill(t.absences.lateLine, x)}`}
                </span>
                {x.percent != null && (
                  <span className={`att-bar tint-${percentColor(x.percent)}`} aria-hidden="true">
                    <i style={{ width: `${x.percent}%` }} />
                  </span>
                )}
              </span>
              {x.percent != null && <span className={`att-percent tint-${percentColor(x.percent)}`}>{fmtPercent(x.percent)}</span>}
            </div>
          ))}
        </Group>
      )}
    </>
  );
}

function List({ days, onOpen }) {
  // Presence ("ob") is the normal case; the list shows only what stands out.
  const rows = days
    .map((d) => ({ ...d, entries: d.entries.filter((e) => e.type.toLowerCase() !== "ob") }))
    .filter((d) => d.entries.length);
  return (
    <Group>
      {rows.length === 0 ? (
        <Row title={t.absences.noAbsences} className="row-muted" />
      ) : (
        rows.map((r) => {
          // A few marks sit on the right; a long day (e.g. 6× "nb") goes under the date,
          // so the subjects are not squeezed into a narrow column.
          const pills = (
            <span className="grade-pills">
              {r.entries.map((e, i) => (
                <button
                  key={`${e.id}-${i}`}
                  type="button"
                  className={`grade-pill tint-${absenceColor(e.type, e.kind)}`}
                  aria-label={[e.category || e.type, e.subject].filter(Boolean).join(", ")}
                  onClick={() => onOpen({ entry: e, date: r.date })}
                >
                  {e.type}
                </button>
              ))}
            </span>
          );
          const below = r.entries.length > 3;
          return (
            <div key={r.date} className="row">
              <span className="row-main">
                <span className="row-title">
                  {parse(r.date)?.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "long" }) || r.date}
                </span>
                <span className="row-subtitle">{[...new Set(r.entries.map((e) => e.subject).filter(Boolean))].join(", ")}</span>
                {below && pills}
              </span>
              {!below && pills}
            </div>
          );
        })
      )}
    </Group>
  );
}

export default function Absences() {
  const q = useApi((signal) => api.absences({ signal }), []);
  const [view, setView] = useState("stats");
  const [period, setPeriod] = useState(null); // null → current semester once data arrives
  const [open, setOpen] = useState(null);
  // /absences?entry=<id>&date=<YYYY-MM-DD> (from Aktywność / Start)
  useDeepLink(["entry", "date"], q.data !== undefined, ({ entry, date }) => {
    const id = Number(entry);
    for (const [i, days] of q.data.semesters.entries()) {
      for (const d of days) {
        const e = d.entries.find((x) => (id && x.id === id)) || (d.date === date && !id ? d.entries[0] : null);
        if (e) {
          setView("list");
          setPeriod(i);
          return setOpen({ entry: e, date: d.date });
        }
      }
    }
    setView("list");
  });

  return (
    <Screen
      title={t.nav.absences}
      back={{ to: "/more", label: t.nav.more }}
      toolbar={
        <Segmented
          label={t.nav.absences}
          value={view}
          onChange={setView}
          options={[
            { value: "stats", label: t.absences.viewStats },
            { value: "list", label: t.absences.viewList },
          ]}
        />
      }
    >
      <Async q={q} isEmpty={() => false}>
        {(d) => {
          const p = period ?? currentSemester(d);
          return (
            <>
              <div className="period-switch">
                <Segmented
                  label={t.absences.semester}
                  value={p}
                  onChange={setPeriod}
                  options={[
                    { value: 0, label: `${t.absences.semester} 1` },
                    { value: 1, label: `${t.absences.semester} 2` },
                    { value: "year", label: t.absences.year },
                  ]}
                />
              </div>
              {view === "stats" ? (
                <Stats s={p === "year" ? d.stats.year : d.stats.semesters[p]} presenceListed={d.stats.presenceListed} />
              ) : (
                <List days={p === "year" ? [...d.semesters[1], ...d.semesters[0]] : d.semesters[p]} onOpen={setOpen} />
              )}
            </>
          );
        }}
      </Async>
      {open && <EntrySheet entry={open.entry} date={open.date} onClose={() => setOpen(null)} />}
    </Screen>
  );
}
