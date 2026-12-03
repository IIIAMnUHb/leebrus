import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client.js";
import { Async } from "../components/Async.jsx";
import { Group, Row, Screen } from "../components/ios.jsx";
import { useApi } from "../lib/useApi.js";
import { addDays, fmt, parse } from "../lib/dates.js";
import { parseHour, roomLabel } from "../lib/lessons.js";
import { absenceColor, subjectColor } from "../lib/colors.js";
import { entriesByDate, matchLessons } from "../lib/attendance.js";
import { t } from "../i18n.js";

function WeekStrip({ week, selected, onSelect, onShift }) {
  const today = fmt(new Date());
  return (
    <div className="weekstrip">
      <button type="button" className="weekstrip-arrow" onClick={() => onShift(-7)} aria-label={t.common.prev}>
        ‹
      </button>
      {week.days.map((d) => {
        const date = parse(d.date);
        const has = d.lessons.some(Boolean);
        return (
          <button
            key={d.date}
            type="button"
            className={`weekday ${d.date === selected ? "is-selected" : ""} ${d.date === today ? "is-today" : ""}`}
            onClick={() => onSelect(d.date)}
            aria-pressed={d.date === selected}
            aria-label={`${t.weekdays[d.weekday - 1]} ${date.getDate()}`}
          >
            <small>{t.weekdaysShort[d.weekday - 1]}</small>
            <b>{date.getDate()}</b>
            <i className={has ? "has-lessons" : ""} />
          </button>
        );
      })}
      <button type="button" className="weekstrip-arrow" onClick={() => onShift(7)} aria-label={t.common.next}>
        ›
      </button>
    </div>
  );
}

/** Attendance of one lesson, e.g. "obecny" in green, "nieobecny" in red. */
function AttendanceMark({ e }) {
  // Standard marks get a plain word; school-specific ones (e.g. "wycieczka") keep their Librus name.
  const sym = e.type.toLowerCase();
  const word = t.absences.short[sym] || (e.kind === "present" && e.category) || t.absences.kindShort[e.kind] || e.type;
  return (
    <span className={`att-mark tint-${absenceColor(e.type, e.kind)}`} title={e.category || e.type}>
      {word}
    </span>
  );
}

export default function Timetable() {
  const [params, setParams] = useSearchParams();
  const todayStr = fmt(new Date());
  const from = params.get("from") || todayStr;
  const [selected, setSelected] = useState(params.get("day") || from);
  const q = useApi((signal) => api.timetable(from, { signal }), [from]);
  // Attendance for the whole year (one request, cached); a failure only hides the marks.
  const att = useApi((signal) => api.absences({ signal }), []);

  const shift = (n) => {
    const base = parse(q.data?.from || from) || new Date();
    const next = fmt(addDays(base, n));
    setSelected(next);
    setParams({ from: next });
  };

  const goToday = () => {
    setSelected(todayStr);
    setParams({});
  };

  const inWeek = q.data?.days.some((d) => d.date === selected);
  const day = q.data?.days.find((d) => d.date === (inWeek ? selected : q.data.from));
  const title = day ? parse(day.date).toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" }) : "";

  return (
    <Screen
      title={t.nav.timetable}
      trailing={
        <button type="button" className="nav-action" onClick={goToday}>
          {t.common.today}
        </button>
      }
      toolbar={q.data && <WeekStrip week={q.data} selected={day?.date} onSelect={setSelected} onShift={shift} />}
    >
      <Async q={q} isEmpty={(d) => !d.hours.length}>
        {(w) => {
          const lessons = day.lessons.map((l, i) => ({ l, i, h: parseHour(w.hours[i]), hour: w.hours[i] })).filter((x) => x.l);
          const marks = att.data ? matchLessons(entriesByDate(att.data).get(day.date), lessons) : new Map();
          return (
            <Group header={title}>
              {lessons.length === 0 ? (
                <Row title={t.home.noLessons} className="row-muted" />
              ) : (
                lessons.map(({ l, h, hour, i }) => (
                  <Row
                    key={i}
                    className="row-lesson"
                    leading={<span className="time-col">{h ? <>{h.start}<small>{h.end}</small></> : hour}</span>}
                    title={<><span className="subject-bar" style={{ background: `var(--${subjectColor(l.subject)})` }} />{l.subject}</>}
                    subtitle={
                      <>
                        {[l.teacher, roomLabel(l.room)].filter(Boolean).join(", ")}
                        {l.original && (
                          <span className="replaced">
                            {t.timetable.instead}: <s>{l.original.subject}</s>
                          </span>
                        )}
                      </>
                    }
                    tone={l.cancelled ? "cancelled" : undefined}
                    accessory={
                      (l.flag || marks.has(i)) && (
                        <span className="lesson-tags">
                          {l.flag && <span className={`capsule ${l.cancelled ? "capsule-red" : ""}`}>{l.flag}</span>}
                          {marks.has(i) && <AttendanceMark e={marks.get(i)} />}
                        </span>
                      )
                    }
                    chevron={false}
                  />
                ))
              )}
            </Group>
          );
        }}
      </Async>
    </Screen>
  );
}
