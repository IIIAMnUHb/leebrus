// Deep links to one record, used by Aktywność and "Nowe w Librusie" on Start.
import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";

const q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== "")).toString();

/** Where an /librus/activity item (or a timetable change) leads. */
export function linkFor(a) {
  switch (a.kind) {
    case "grade":
      return `/grades?${q({ grade: a.ref, s: a.semester, v: a.title, subject: a.subject })}`;
    case "event":
      return `/timetable?${q({ from: a.date, day: a.date, event: a.ref })}`;
    case "attendance":
      return `/absences?${q({ entry: a.ref, date: a.date })}`;
    case "homework":
      return `/homework?${q({ id: a.ref })}`;
    case "notice":
      return "/messages?tab=announcements";
    default: // timetable changes, absent teachers
      return a.date ? `/timetable?${q({ from: a.date, day: a.date })}` : "/timetable";
  }
}

/**
 * Opens the record named in the URL once the screen's data is there, then drops those
 * parameters (so Back or a reload does not open it again).
 * @param keys URL parameters; the first one must be present
 * @param ready data loaded
 * @param open (values) => void
 */
export function useDeepLink(keys, ready, open) {
  const [params, setParams] = useSearchParams();
  const done = useRef(false);
  const first = params.get(keys[0]);
  useEffect(() => {
    if (!ready || !first || done.current) return;
    done.current = true;
    open(Object.fromEntries(keys.map((k) => [k, params.get(k)])));
    const next = new URLSearchParams(params);
    keys.forEach((k) => next.delete(k));
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, first]);
}
