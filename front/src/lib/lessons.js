// Helpers around timetable hour strings such as "08:00 - 08:45".
export function parseHour(hour = "") {
  const m = /(\d{1,2}):(\d{2})\D+(\d{1,2}):(\d{2})/.exec(hour);
  if (!m) return null;
  return { start: `${m[1].padStart(2, "0")}:${m[2]}`, end: `${m[3].padStart(2, "0")}:${m[4]}`, startMin: +m[1] * 60 + +m[2], endMin: +m[3] * 60 + +m[4] };
}

/** "12" → "sala 12"; "sala gim." stays as is. */
export function roomLabel(room = "") {
  if (!room) return "";
  return /^(sala|s\.|aula|hala)/i.test(room) ? room : `sala ${room}`;
}

/** Lessons of one day with their hours, skipping free periods. */
export function dayLessons(week, date) {
  const day = week?.days.find((d) => d.date === date);
  return (day?.lessons || [])
    .map((l, i) => ({ l, i, h: parseHour(week.hours[i]), hour: week.hours[i] }))
    .filter((x) => x.l);
}
