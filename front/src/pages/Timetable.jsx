import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client.js";
import { Async } from "../components/Async.jsx";
import { Group, Row, Screen, Sheet } from "../components/ios.jsx";
import { useApi } from "../lib/useApi.js";
import { addDays, fmt, parse } from "../lib/dates.js";
import { parseHour, roomLabel } from "../lib/lessons.js";
import { absenceColor, subjectColor } from "../lib/colors.js";
import { entriesByDate, matchLessons } from "../lib/attendance.js";
import { capitalize, eventColor, placeEvents } from "../lib/events.js";
import { isRunning, useNow } from "../lib/useNow.js";
import { useSwipe } from "../lib/useSwipe.js";
import { useDeepLink } from "../lib/links.js";
import { t } from "../i18n.js";

function WeekStrip({ week, selected, onSelect, onShift }) {
  const today = fmt(new Date());
  return (
    <div className="weekstrip">
      <button
        type="button"
        className="weekstrip-arrow"
        onClick={() => onShift(-7)}
        aria-label={t.common.prev}
      >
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
      <button
        type="button"
        className="weekstrip-arrow"
        onClick={() => onShift(7)}
        aria-label={t.common.next}
      >
        ›
      </button>
    </div>
  );
}

/** Attendance of one lesson, e.g. "obecny" in green, "nieobecny" in red. */
function AttendanceMark({ e }) {
  // Standard marks get a plain word; school-specific ones (e.g. "wycieczka") keep their Librus name.
  const sym = e.type.toLowerCase();
  const word =
    t.absences.short[sym] ||
    (e.kind === "present" && e.category) ||
    t.absences.kindShort[e.kind] ||
    e.type;
  return (
    <span
      className={`att-mark tint-${absenceColor(e.type, e.kind)}`}
      title={e.category || e.type}
    >
      {word}
    </span>
  );
}

/** Kartkówka, sprawdzian… as a small capsule in the calendar's colour. */
function EventTag({ e }) {
  return (
    <span className={`att-mark tint-${eventColor(e.category)}`}>
      {capitalize(e.category)}
    </span>
  );
}

/** Details of the Terminarz events of one lesson (or of the whole day). */
function EventsSheet({ title, events, onClose }) {
  return (
    <Sheet title={title} onClose={onClose}>
      {events.map((e) => (
        <Group key={e.id} header={capitalize(e.category)}>
          <Row
            title={e.content || capitalize(e.category)}
            className="row-wrap"
          />
          {e.subject && <Row title={t.grades.subject} detail={e.subject} />}
          {e.teacher && (
            <Row title={t.grades.fields.teacher} detail={e.teacher} />
          )}
        </Group>
      ))}
    </Sheet>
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
  // Terminarz of the week (kartkówki, sprawdziany…); a failure only hides the tags.
  const ev = useApi((signal) => api.events(from, { signal }), [from]);
  const [openEvents, setOpenEvents] = useState(null);
  const now = useNow();
  // /timetable?from=<date>&day=<date>&event=<id> (from Aktywność / Start)
  useDeepLink(["event"], ev.data !== undefined, ({ event }) => {
    const e = ev.data.find((x) => x.id === Number(event));
    if (e) setOpenEvents({ title: e.subject || capitalize(e.category), events: [e] });
  });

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
  // While the next week loads, show the spinner rather than a day of the old week.
  const stale = q.loading && !inWeek;
  const day = q.data?.days.find(
    (d) => d.date === (inWeek ? selected : q.data.from),
  );
  // Swipe between days: weekends without lessons are skipped, crossing a week loads it.
  const [direction, setDirection] = useState(0);
  const goDay = (step) => {
    if (!day) return;
    const lessonsOn = (date) => q.data.days.find((d) => d.date === date)?.lessons.some(Boolean);
    let next = addDays(parse(day.date), step);
    for (let k = 0; k < 2; k++) {
      const wd = next.getDay(); // 0 = Sunday, 6 = Saturday
      if ((wd === 0 || wd === 6) && !lessonsOn(fmt(next))) next = addDays(next, step);
    }
    const date = fmt(next);
    setDirection(step);
    setSelected(date);
    if (!q.data.days.some((d) => d.date === date)) setParams({ from: date });
  };
  const pager = useRef(null);
  useSwipe(pager, { onNext: () => goDay(1), onPrev: () => goDay(-1) });

  const title = day
    ? parse(day.date).toLocaleDateString("pl-PL", {
        weekday: "long",
        day: "numeric",
        month: "long",
      })
    : "";

  return (
    <Screen
      title={t.nav.timetable}
      trailing={
        <button type="button" className="nav-action" onClick={goToday}>
          {t.common.today}
        </button>
      }
      toolbar={
        q.data && (
          <WeekStrip
            week={q.data}
            selected={day?.date}
            onSelect={setSelected}
            onShift={shift}
          />
        )
      }
    >
      <div ref={pager} className="day-pager">
      <div key={day?.date} className={direction > 0 ? "day-enter-next" : direction < 0 ? "day-enter-prev" : undefined}>
      <Async q={stale ? { data: undefined } : q} isEmpty={(d) => !d.hours.length}>
        {(w) => {
          const lessons = day.lessons
            .map((l, i) => ({
              l,
              i,
              h: parseHour(w.hours[i]),
              hour: w.hours[i],
            }))
            .filter((x) => x.l);
          const marks = att.data
            ? matchLessons(entriesByDate(att.data).get(day.date), lessons)
            : new Map();
          const events = placeEvents(
            (ev.data || []).filter((e) => e.date === day.date),
            lessons,
          );
          return (
            <>
              {events.day.length > 0 && (
                <Group header={t.timetable.events}>
                  {events.day.map((e) => (
                    <Row
                      key={e.id}
                      leading={
                        <span
                          className="subject-dot"
                          style={{
                            background: `var(--${eventColor(e.category)})`,
                          }}
                        />
                      }
                      title={e.content || capitalize(e.category)}
                      subtitle={[capitalize(e.category), e.subject]
                        .filter(Boolean)
                        .join(", ")}
                      onClick={() =>
                        setOpenEvents({
                          title: capitalize(e.category),
                          events: [e],
                        })
                      }
                    />
                  ))}
                </Group>
              )}
              <Group header={title}>
                {lessons.length === 0 ? (
                  <Row title={t.home.noLessons} className="row-muted" />
                ) : (
                  lessons.map(({ l, h, hour, i }) => {
                    const tags = events.byLesson.get(i) || [];
                    return (
                      <Row
                        key={i}
                        className={`row-lesson ${day.date === fmt(now) && !l.cancelled && isRunning(h, now) ? "is-now" : ""}`}
                    style={{ "--c": `var(--${subjectColor(l.subject)})` }}
                        leading={
                          <span className="time-col">
                            {h ? (
                              <>
                                {h.start}
                                <small>{h.end}</small>
                              </>
                            ) : (
                              hour
                            )}
                          </span>
                        }
                        title={
                          <>
                            <span
                              className="subject-bar"
                              style={{
                                background: `var(--${subjectColor(l.subject)})`,
                              }}
                            />
                            {l.subject}
                          </>
                        }
                        subtitle={
                          <>
                            {[l.teacher, roomLabel(l.room)]
                              .filter(Boolean)
                              .join(", ")}
                            {l.original && (
                              <span className="replaced">
                                {t.timetable.instead}:{" "}
                                <s>{l.original.subject}</s>
                              </span>
                            )}
                            {tags.map((e) => (
                              <span key={e.id} className="lesson-event">
                            {e.content || capitalize(e.category)}
                          </span>
                            ))}
                          </>
                        }
                        onClick={
                          tags.length
                            ? () =>
                                setOpenEvents({
                                  title: l.subject,
                                  events: tags,
                                })
                            : undefined
                        }
                        tone={l.cancelled ? "cancelled" : undefined}
                        accessory={
                          (l.flag || marks.has(i) || tags.length > 0) && (
                            <span className="lesson-tags">
                              {l.flag && (
                                <span
                                  className={`capsule ${l.cancelled ? "capsule-red" : ""}`}
                                >
                                  {l.flag}
                                </span>
                              )}
                              {tags.map((e) => (
                                <EventTag key={e.id} e={e} />
                              ))}
                              {marks.has(i) && (
                                <AttendanceMark e={marks.get(i)} />
                              )}
                            </span>
                          )
                        }
                        chevron={false}
                      />
                    );
                  })
                )}
              </Group>
            </>
          );
        }}
      </Async>
      </div>
      </div>
      {openEvents && (
        <EventsSheet
          title={openEvents.title}
          events={openEvents.events}
          onClose={() => setOpenEvents(null)}
        />
      )}
    </Screen>
  );
}
