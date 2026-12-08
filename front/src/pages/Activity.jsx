import { api } from "../api/client.js";
import { Async } from "../components/Async.jsx";
import { Group, IconTile, Row, Screen } from "../components/ios.jsx";
import { useApi } from "../lib/useApi.js";
import { addDays, fmt, parse } from "../lib/dates.js";
import { absenceColor } from "../lib/colors.js";
import { capitalize, eventColor } from "../lib/events.js";
import { linkFor } from "../lib/links.js";
import { parseHour } from "../lib/lessons.js";
import { t } from "../i18n.js";

// "Aktywność": what was added to Librus and by whom, newest first (like a notification centre).

const glyph = (d) => (
  <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
    <path d={d} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const GLYPH = {
  event: "M3 5h14v12H3zM3 9h14M7 3v3M13 3v3",
  attendance: "M10 3a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM10 6v4l3 2",
  homework: "M5 3h10v14H5zM8 7h4M8 10h4M8 13h2",
  notice: "M4 8v4h3l5 4V4L7 8zM15 7.5a3 3 0 0 1 0 5",
  cancelled: "M5 5l10 10M15 5L5 15",
  substitution: "M4 7h11l-3-3M16 13H5l3 3",
  teacher: "M10 9a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM4 17c.6-3.2 3-5 6-5s5.4 1.8 6 5",
};

const shortDay = (s) => parse(s)?.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "long" }) || s;
const time = (at) => at.slice(11, 16);

function dayHeader(date, today) {
  if (date === today) return t.activity.today;
  if (date === fmt(addDays(parse(today), -1))) return t.activity.yesterday;
  return parse(date)?.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" }) || date;
}

/** A change in the coming days (no "added at" time in Librus): cancelled, substitution, absent teacher. */
function describeChange(c) {
  const at = parseHour(c.hour)?.start;
  const when = [shortDay(c.date), at && `${t.activity.at} ${at}`].filter(Boolean).join(", ");
  switch (c.kind) {
    case "cancelled":
      return { tile: <IconTile color="red">{glyph(GLYPH.cancelled)}</IconTile>, title: `${t.activity.cancelled} · ${c.subject}`, what: when, by: c.teacher };
    case "substitution":
      return {
        tile: <IconTile color="orange">{glyph(GLYPH.substitution)}</IconTile>,
        title: `${t.activity.substitution} · ${c.subject}`,
        what: [when, c.original?.subject && `${t.timetable.instead} ${c.original.subject}`].filter(Boolean).join(", "),
        by: [c.teacher, c.original?.teacher && c.original.teacher !== c.teacher && `${t.timetable.instead} ${c.original.teacher}`].filter(Boolean).join(", "),
      };
    case "teacherAbsent": {
      const range = c.dateTo && c.dateTo !== c.date ? `${shortDay(c.date)} – ${shortDay(c.dateTo)}` : shortDay(c.date);
      const hours = c.timeFrom && c.timeTo ? `, ${c.timeFrom}–${c.timeTo}` : "";
      return { tile: <IconTile color="purple">{glyph(GLYPH.teacher)}</IconTile>, title: `${t.activity.teacherAbsent}: ${c.teacher || "?"}`, what: range + hours, by: c.note };
    }
    default:
      return { tile: <IconTile color="yellow">{glyph(GLYPH.substitution)}</IconTile>, title: `${capitalize(c.note)} · ${c.subject}`, what: when, by: c.teacher };
  }
}

/** Turns an item into { tile, title, what } — the sentence the row shows (the link: linkFor). */
export function describe(a) {
  const subj = a.subject ? ` · ${a.subject}` : "";
  switch (a.kind) {
    case "grade":
      return {
        tile: (
          <IconTile color="blue">
            <b className="activity-grade">{a.title}</b>
          </IconTile>
        ),
        title: `${a.final ? t.activity.finalGrade : a.proposed ? t.activity.proposedGrade : t.activity.grade} ${a.title}${subj}`,
        what: capitalize(a.detail),
      };
    case "event":
      return {
        tile: <IconTile color={eventColor(a.title)}>{glyph(GLYPH.event)}</IconTile>,
        title: `${capitalize(a.title)}${subj}`,
        what: [`${t.activity.on} ${shortDay(a.date)}`, a.detail].filter(Boolean).join(": "),
      };
    case "attendance":
      return {
        tile: <IconTile color={absenceColor(a.title, a.attendance)}>{glyph(GLYPH.attendance)}</IconTile>,
        title: `${capitalize(a.detail || a.title)}${subj}`,
        what: [a.lessonNo != null && `${t.activity.lesson} ${a.lessonNo}`, shortDay(a.date)].filter(Boolean).join(", "),
      };
    case "homework":
      return {
        tile: <IconTile color="orange">{glyph(GLYPH.homework)}</IconTile>,
        title: `${t.activity.homework}${subj}`,
        what: [a.title, a.date && `${t.activity.due} ${shortDay(a.date)}`].filter(Boolean).join(", "),
      };
    default:
      return {
        tile: <IconTile color="indigo">{glyph(GLYPH.notice)}</IconTile>,
        title: a.title || t.activity.notice,
        what: t.activity.notice,
      };
  }
}

export function ItemRow({ a, d, time }) {
  return (
    <Row
      className="row-activity"
      to={linkFor(a)}
      leading={d.tile}
      title={d.title}
      subtitle={
        <>
          {d.what && <span className="activity-what">{d.what}</span>}
          {d.by && <span className="activity-by">{d.by}</span>}
        </>
      }
      detail={time}
    />
  );
}

export default function Activity() {
  const q = useApi((signal) => api.activity({ signal }), []);
  const today = fmt(new Date());

  return (
    <Screen title={t.activity.title}>
      <Async q={q} isEmpty={(d) => !d.items.length && !d.changes.length} empty={t.activity.empty}>
        {({ items, changes }) => {
          const byDay = items.reduce((acc, a) => ((acc[a.at.slice(0, 10)] ||= []).push(a), acc), {});
          return (
            <>
              {changes.length > 0 && (
                <Group header={t.activity.changes} footer={t.activity.changesNote}>
                  {changes.map((c) => (
                    <ItemRow key={c.id} a={c} d={{ ...describeChange(c) }} />
                  ))}
                </Group>
              )}
              {Object.entries(byDay).map(([date, rows]) => (
                <Group key={date} header={dayHeader(date, today)}>
                  {rows.map((a) => (
                    <ItemRow
                      key={a.id}
                      a={a}
                      d={{ ...describe(a), by: a.by }}
                      time={a.at.endsWith("00:00:00") ? undefined : time(a.at)}
                    />
                  ))}
                </Group>
              ))}
              <p className="att-note">{t.activity.note}</p>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
