import { useState } from "react";
import { api } from "../api/client.js";
import { Async, Empty, Fields } from "../components/Async.jsx";
import { Group, Row, Screen, Segmented, Sheet } from "../components/ios.jsx";
import { useApi } from "../lib/useApi.js";
import { addDays, fmt, parse } from "../lib/dates.js";
import { subjectColor } from "../lib/colors.js";
import { t } from "../i18n.js";

// Read-only view of Synergia's "Zadania domowe": no submitting, no marking as done.

function HomeworkSheet({ item, onClose }) {
  const q = useApi((signal) => api.homework(item.id, { signal }), [item.id]);
  return (
    <Sheet title={item.subject} onClose={onClose}>
      <Async q={q}>
        {(d) => (
          <Fields
            data={d}
            long={["content"]}
            labels={{
              title: t.homework.topic,
              teacher: t.grades.fields.teacher,
              type: t.calendar.fields.type,
              from: t.homework.given,
              to: t.homework.deadline,
              content: t.calendar.fields.description,
            }}
          />
        )}
      </Async>
    </Sheet>
  );
}

const dayTitle = (s) => parse(s)?.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" }) || s;

/** "jutro", "za 3 dni", "dziś" — how far the deadline is. */
function dueIn(date, today) {
  const d = parse(date);
  if (!d) return null;
  const days = Math.round((d - parse(today)) / 86400000);
  if (days === 0) return t.homework.today;
  if (days === 1) return t.homework.tomorrow;
  if (days > 1) return t.homework.inDays(days);
  return null;
}

/**
 * One request for the whole school year (1 September → 60 days ahead), split here into
 * "Do zrobienia" and "Minione". Synergia refuses a filter that starts before the school year,
 * so the start is never earlier than 1 September.
 */
function schoolYearRange(today) {
  const year = today.getMonth() >= 7 ? today.getFullYear() : today.getFullYear() - 1; // from August on
  return { from: `${year}-09-01` > fmt(today) ? fmt(addDays(today, -30)) : `${year}-09-01`, to: fmt(addDays(today, 60)) };
}

export default function Homework() {
  const today = new Date();
  const todayStr = fmt(today);
  const [view, setView] = useState("upcoming");
  const [subjectId, setSubjectId] = useState("-1");
  const [open, setOpen] = useState(null);
  const { from, to } = schoolYearRange(today);
  const subjects = useApi((signal) => api.homeworkSubjects({ signal }), []);
  const q = useApi((signal) => api.homeworkList({ subjectId, from, to }, { signal }), [subjectId, from, to]);

  return (
    <Screen
      title={t.homework.title}
      toolbar={
        <Segmented
          label={t.homework.title}
          value={view}
          onChange={setView}
          options={[
            { value: "upcoming", label: t.homework.upcoming },
            { value: "past", label: t.homework.past },
          ]}
        />
      }
    >
      <Group>
        <label className="row row-input">
          <span className="row-title">{t.homework.subject}</span>
          <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="-1">{t.homework.all}</option>
            {(subjects.data || [])
              .filter((s) => s.id > 0)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
      </Group>
      <Async q={q} empty={view === "upcoming" ? t.homework.emptyUpcoming : t.homework.emptyPast}>
        {(items) => {
          const upcoming = (h) => !h.to || h.to >= todayStr;
          const list = items.filter((h) => (view === "upcoming" ? upcoming(h) : !upcoming(h)));
          if (!list.length) return <Empty>{view === "upcoming" ? t.homework.emptyUpcoming : t.homework.emptyPast}</Empty>;
          const sorted = [...list].sort((a, b) => (view === "upcoming" ? a.to.localeCompare(b.to) : b.to.localeCompare(a.to)));
          const byDay = sorted.reduce((acc, h) => ((acc[h.to] ||= []).push(h), acc), {});
          return Object.entries(byDay).map(([date, rows]) => {
            const soon = view === "upcoming" ? dueIn(date, todayStr) : null;
            return (
              <Group key={date} header={`${t.homework.deadline}: ${dayTitle(date)}${soon ? ` (${soon})` : ""}`}>
                {rows.map((h) => (
                  <Row
                    key={h.id}
                    onClick={() => setOpen(h)}
                    leading={<span className="subject-dot" style={{ background: `var(--${subjectColor(h.subject)})` }} />}
                    title={h.title || h.subject}
                    subtitle={[h.subject, h.type].filter(Boolean).join(", ")}
                    accessory={h.status ? <span className="capsule capsule-gray">{h.status}</span> : null}
                  />
                ))}
              </Group>
            );
          });
        }}
      </Async>
      {open && <HomeworkSheet item={open} onClose={() => setOpen(null)} />}
    </Screen>
  );
}
