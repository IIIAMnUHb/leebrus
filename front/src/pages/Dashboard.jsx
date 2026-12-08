import { Link } from "react-router-dom";
import { api } from "../api/client.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { Async } from "../components/Async.jsx";
import { Eta, LineBadge, splitEta, useDepartures } from "../components/Departures.jsx";
import { Group, Row, Screen, Spinner } from "../components/ios.jsx";
import { InstallBanner } from "../components/Install.jsx";
import { useApi } from "../lib/useApi.js";
import { storage } from "../lib/storage.js";
import { useFavStops } from "../lib/favorites.js";
import { matchesPin, pinKey, usePinnedBuses } from "../lib/pins.js";
import { fmt } from "../lib/dates.js";
import { dayLessons, roomLabel } from "../lib/lessons.js";
import { isRunning, useNow } from "../lib/useNow.js";
import { absenceColor, subjectColor } from "../lib/colors.js";
import { currentSemester, fmtPercent, percentColor } from "../lib/attendance.js";
import { describe, ItemRow } from "./Activity.jsx";
import { t } from "../i18n.js";

const NOTIF_LINKS = {
  grades: "/grades",
  absence: "/absences",
  inbox: "/messages",
  announcements: "/messages?tab=announcements",
  calendar: "/calendar",
  homework: "/homework",
};

// Librus counts what is new per section; the newest records of that kind (from Aktywność)
// are shown instead of the bare count, each opening the record itself.
const NOTIF_KIND = { grades: "grade", absence: "attendance", calendar: "event", homework: "homework", announcements: "notice" };
const PER_KIND = 3;

function News({ notifications, activity }) {
  const entries = Object.entries(notifications).filter(([, n]) => n > 0);
  if (entries.length === 0) {
    return (
      <Group header={t.home.news}>
        <Row title={t.home.nothingNew} className="row-muted" />
      </Group>
    );
  }
  const items = activity.data?.items || [];
  let more = false;
  const rows = entries.flatMap(([k, n]) => {
    const kind = NOTIF_KIND[k];
    const latest = kind ? items.filter((a) => a.kind === kind).slice(0, Math.min(n, PER_KIND)) : [];
    if (!latest.length) {
      return [<Row key={k} to={NOTIF_LINKS[k]} title={t.home.notif[k]} accessory={<span className="badge">{n}</span>} />];
    }
    if (n > latest.length) more = true;
    return latest.map((a) => <ItemRow key={a.id} a={a} d={{ ...describe(a), by: a.by }} time={a.at.endsWith("00:00:00") ? undefined : a.at.slice(11, 16)} />);
  });
  return (
    <Group header={t.home.news}>
      {rows}
      {more && <Row to="/activity" title={t.home.allChanges} className="row-link" />}
    </Group>
  );
}

function LuckyWidget({ overview }) {
  const n = overview.data?.luckyNumber;
  return (
    <div className="widget widget-lucky">
      <span className="widget-label">{t.home.lucky}</span>
      <span className="widget-number">{overview.data === undefined ? <Spinner /> : n ?? "–"}</span>
    </div>
  );
}

function NextLessonWidget({ week }) {
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  const lessons = week.data ? dayLessons(week.data, fmt(now)) : [];
  const upcoming = lessons.filter((x) => !x.h || x.h.endMin > minutes);
  const next = upcoming[0];
  const isNow = next?.h && next.h.startMin <= minutes;

  return (
    <Link to="/timetable" className="widget widget-lesson" style={next ? { "--accent": `var(--${subjectColor(next.l.subject)})` } : undefined}>
      <span className="widget-label">{isNow ? t.home.now : t.home.nextLesson}</span>
      {week.data === undefined ? (
        <Spinner />
      ) : next ? (
        <>
          <span className="widget-title">{next.l.subject}</span>
          <span className="widget-sub">
            {next.h ? `${next.h.start}–${next.h.end}` : next.hour}
            {next.l.room && `, ${roomLabel(next.l.room)}`}
          </span>
          <span className="widget-foot">{t.home.lessonsLeft.replace("{n}", upcoming.length)}</span>
        </>
      ) : (
        <span className="widget-title muted">{lessons.length ? t.home.afterLessons : t.home.noLessons}</span>
      )}
    </Link>
  );
}

/** Attendance this semester: % present and counts of marks other than "ob"; links to /absences. */
function AttendanceWidget() {
  const q = useApi((signal) => api.absences({ signal }), []);
  let body;
  if (q.error) body = <span className="widget-sub">{t.home.attendanceError}</span>;
  else if (!q.data) body = <Spinner />;
  else {
    const sem = currentSemester(q.data);
    const st = q.data.stats.semesters[sem];
    const counts = {};
    for (const d of q.data.semesters[sem])
      for (const e of d.entries)
        if (e.type.toLowerCase() !== "ob") (counts[e.type] ||= { n: 0, kind: e.kind }).n++;
    const order = Object.entries(counts).sort((a, b) => b[1].n - a[1].n);
    body = (
      <div className="attendance-body">
        {st.percent != null && <span className={`attendance-percent tint-${percentColor(st.percent)}`}>{fmtPercent(st.percent)}</span>}
        {order.length === 0 ? (
          <span className="widget-sub">{t.absences.noAbsences}</span>
        ) : (
          <ul className="attendance-counts">
            {order.map(([type, { n, kind }]) => (
              <li key={type}>
                <span className={`grade-pill tint-${absenceColor(type, kind)}`}>{type}</span>
                <b>{n}</b>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  return (
    <Link to="/absences" className="widget widget-wide widget-attendance">
      <span className="widget-label">
        {t.nav.absences}
        <span className="widget-label-sub"> · {t.home.thisSemester}</span>
      </span>
      {body}
    </Link>
  );
}

/** A favourite stop: its next 3 departures. `compact` (several stops on Start) drops the direction. */
function BusWidget({ stopId, compact }) {
  const q = useDepartures(stopId);
  const rows = q.data?.departures.slice(0, 3) || [];
  return (
    <Link to={`/buses/${stopId}`} className={`widget widget-bus ${compact ? "is-compact" : ""}`}>
      <span className="widget-label">{q.data?.stop.name || t.buses.nextBus}</span>
      {q.data === undefined ? (
        q.error ? <span className="widget-sub">{t.errors.BUSES_UNAVAILABLE}</span> : <Spinner />
      ) : rows.length === 0 ? (
        <span className="widget-sub">{t.buses.noDepartures}</span>
      ) : (
        <ul className="widget-buses">
          {rows.map((r, i) => (
            <li key={`${r.line}-${i}`}>
              <LineBadge line={r.line} />
              {compact ? <span className="widget-gap" /> : <span className="widget-dir">{r.direction}</span>}
              <Eta d={r} />
            </li>
          ))}
        </ul>
      )}
    </Link>
  );
}

/** One widget per pinned bus: nearest departure of that line + the next one. */
function PinnedBusWidget({ pin }) {
  const q = useDepartures(pin.stopId);
  const stopName = q.data?.stop.name;
  const matches = (q.data?.departures || []).filter((d) => matchesPin(pin, d));
  const [first, second] = matches;
  const eta = first && splitEta(first);
  const showTime = first && first.time && first.time !== first.inText;

  return (
    <Link
      to={`/buses/${pin.stopId}`}
      className="widget widget-pin"
      aria-label={`${t.buses.lineTo.replace("{line}", pin.line).replace("{dir}", pin.direction)}, ${stopName || ""}`}
    >
      <span className="pin-head">
        <LineBadge line={pin.line} />
        <span className="pin-dir">{pin.direction || `Linia ${pin.line}`}</span>
      </span>
      <span className="pin-stop">{stopName || "…"}</span>
      {q.data === undefined ? (
        q.error ? <span className="pin-none">{t.errors.BUSES_UNAVAILABLE}</span> : <Spinner />
      ) : !first ? (
        <span className="pin-none">{t.buses.noneSoon}</span>
      ) : (
        <span className="pin-when">
          <span className={`pin-eta ${first.live === false ? "is-scheduled" : ""}`}>
            <b>{eta.value}</b>
            {eta.unit && <small>{eta.unit}</small>}
          </span>
          <span className="pin-times">
            {showTime && `${t.buses.at} ${first.time}`}
            {showTime && second && <br />}
            {second && `${t.buses.next} ${second.time || second.inText}`}
          </span>
        </span>
      )}
    </Link>
  );
}

/** One line of a stacked widget: line number and the nearest departure, nothing else. */
function StackedPinRow({ pin }) {
  const q = useDepartures(pin.stopId);
  const first = (q.data?.departures || []).find((d) => matchesPin(pin, d));
  const eta = first && splitEta(first);
  return (
    <Link
      to={`/buses/${pin.stopId}`}
      className="stack-row"
      aria-label={`${t.buses.lineTo.replace("{line}", pin.line).replace("{dir}", pin.direction)}, ${q.data?.stop.name || ""}`}
    >
      <LineBadge line={pin.line} />
      {q.data === undefined ? (
        q.error ? <span className="stack-none">–</span> : <Spinner />
      ) : !first ? (
        <span className="stack-none">–</span>
      ) : (
        <span className={`stack-eta ${first.live === false ? "is-scheduled" : ""}`}>
          <b>{eta.value}</b>
          {eta.unit && <small>{eta.unit}</small>}
        </span>
      )}
    </Link>
  );
}

/** Two pinned buses in one widget, one per row (like a stacked iOS widget). */
function StackedPinsWidget({ pins }) {
  return (
    <div className="widget widget-pin widget-stack">
      {pins.map((p) => (
        <StackedPinRow key={pinKey(p)} pin={p} />
      ))}
    </div>
  );
}

/** Pinned buses go in pairs (one stacked widget each); an odd last one keeps the full widget. */
function pinTiles(pins) {
  const tiles = [];
  for (let i = 0; i + 1 < pins.length; i += 2) tiles.push({ key: pinKey(pins[i]) + pinKey(pins[i + 1]), pair: [pins[i], pins[i + 1]] });
  if (pins.length % 2 === 1) tiles.push({ key: pinKey(pins[pins.length - 1]), single: pins[pins.length - 1] });
  return tiles;
}

export default function Dashboard() {
  const { user } = useAuth();
  const overview = useApi((signal) => api.overview({ signal }), []);
  // Only for "Nowe w Librusie": what exactly is new. Loaded only when Librus reports something
  // new in a section that has records (it is ~16 requests to Librus); a failure keeps the counts.
  const hasNews = Object.keys(NOTIF_KIND).some((k) => overview.data?.notifications?.[k] > 0);
  const activity = useApi((signal) => api.activity({ signal }), [], { enabled: hasNews });
  const week = useApi((signal) => api.timetable(undefined, { signal }), []);
  const fav = useFavStops();
  const { pins } = usePinnedBuses();
  const tiles = pinTiles(pins);
  const today = fmt(new Date());
  const firstName = user?.nameSurname?.split(" ")[0];
  const dateLine = new Date().toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" });

  return (
    <Screen title={firstName ? `${t.home.hello}, ${firstName}` : t.home.hello}>
      <p className="screen-caption">
        {dateLine}
        {user?.class && `, klasa ${user.class}`}
      </p>

      <InstallBanner />

      <div className="widgets">
        <LuckyWidget overview={overview} />
        <NextLessonWidget week={week} />
        {storage.getHomeAttendance() && <AttendanceWidget />}
        {tiles.map((tile) =>
          tile.pair ? <StackedPinsWidget key={tile.key} pins={tile.pair} /> : <PinnedBusWidget key={tile.key} pin={tile.single} />
        )}
        {/* a single favourite stop spans the full width; several are half-width tiles */}
        {(tiles.length + (fav.ids.length > 1 ? fav.ids.length : 0)) % 2 === 1 && (
          <Link to="/buses" className="widget widget-add">
            <span aria-hidden="true">+</span>
            <small>{t.buses.addBus}</small>
          </Link>
        )}
        {fav.ids.map((id) => (
          <BusWidget key={id} stopId={id} compact={fav.ids.length > 1} />
        ))}
        {fav.ids.length === 0 && pins.length === 0 && (
          <Link to="/buses" className="widget widget-bus widget-empty">
            <span className="widget-label">{t.buses.nextBus}</span>
            <span className="widget-sub">{t.buses.pinEmpty}</span>
          </Link>
        )}
      </div>

      <Async q={overview} isEmpty={() => false}>
        {(o) => <News notifications={o.notifications} activity={activity} />}
      </Async>

      <Async q={week} isEmpty={() => false}>
        {(w) => {
          const lessons = dayLessons(w, today);
          return (
            <TodayLessons lessons={lessons} />
          );
        }}
      </Async>
    </Screen>
  );
}

/** Today's lessons on Start; the one running now is lifted out as a card. */
function TodayLessons({ lessons }) {
  const now = useNow();
  return (
    <Group header={t.home.todayLessons}>
      {lessons.length === 0 ? (
        <Row title={t.home.noLessons} className="row-muted" />
      ) : (
        lessons.map(({ l, h, hour, i }) => (
          <Row
            key={i}
            to="/timetable"
            className={!l.cancelled && isRunning(h, now) ? "row-lesson is-now" : "row-lesson"}
            style={{ "--c": `var(--${subjectColor(l.subject)})` }}
            leading={<span className="time-col">{h ? <>{h.start}<small>{h.end}</small></> : hour}</span>}
            title={<><span className="subject-bar" style={{ background: `var(--${subjectColor(l.subject)})` }} />{l.subject}</>}
            subtitle={roomLabel(l.room) || null}
            tone={l.cancelled ? "cancelled" : undefined}
            accessory={l.flag ? <span className="capsule">{l.flag}</span> : null}
            chevron={false}
          />
        ))
      )}
    </Group>
  );
}
