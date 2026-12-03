import { useState } from "react";
import { api } from "../api/client.js";
import { Async, Fields } from "../components/Async.jsx";
import { Group, Row, Screen, Sheet } from "../components/ios.jsx";
import { useApi } from "../lib/useApi.js";
import { addDays, fmt, parse } from "../lib/dates.js";
import { subjectColor } from "../lib/colors.js";
import { t } from "../i18n.js";

function HomeworkSheet({ item, onClose }) {
  const q = useApi((signal) => api.homework(item.id, { signal }), [item.id]);
  return (
    <Sheet title={item.subject} onClose={onClose}>
      <Async q={q}>
        {(d) => (
          <Fields
            data={d}
            long={["content"]}
            labels={{ title: "Temat", teacher: t.grades.fields.teacher, type: t.calendar.fields.type, from: t.homework.from, to: t.homework.deadline, content: t.calendar.fields.description }}
          />
        )}
      </Async>
    </Sheet>
  );
}

const dayTitle = (s) => parse(s)?.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" }) || s;

export default function Homework() {
  const today = new Date();
  const [filter, setFilter] = useState({ subjectId: "-1", from: fmt(addDays(today, -14)), to: fmt(addDays(today, 30)) });
  const [open, setOpen] = useState(null);
  const subjects = useApi((signal) => api.homeworkSubjects({ signal }), []);
  const q = useApi((signal) => api.homeworkList(filter, { signal }), [filter.subjectId, filter.from, filter.to]);
  const set = (patch) => setFilter((f) => ({ ...f, ...patch }));

  return (
    <Screen title={t.nav.homework} back={{ to: "/more", label: t.nav.more }}>
      <Group>
        <label className="row row-input">
          <span className="row-title">{t.homework.subject}</span>
          <select value={filter.subjectId} onChange={(e) => set({ subjectId: e.target.value })}>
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
        <label className="row row-input">
          <span className="row-title">{t.homework.from}</span>
          <input type="date" onClick={(e) => e.currentTarget.showPicker?.()} value={filter.from} max={filter.to} onChange={(e) => e.target.value && set({ from: e.target.value })} />
        </label>
        <label className="row row-input">
          <span className="row-title">{t.homework.to}</span>
          <input type="date" onClick={(e) => e.currentTarget.showPicker?.()} value={filter.to} min={filter.from} onChange={(e) => e.target.value && set({ to: e.target.value })} />
        </label>
      </Group>
      <Async q={q}>
        {(items) => {
          const byDay = [...items]
            .sort((a, b) => a.to.localeCompare(b.to))
            .reduce((acc, h) => ((acc[h.to] ||= []).push(h), acc), {});
          return Object.entries(byDay).map(([date, list]) => (
            <Group key={date} header={`${t.homework.deadline}: ${dayTitle(date)}`}>
              {list.map((h) => (
                <Row
                  key={h.id}
                  onClick={() => setOpen(h)}
                  leading={<span className="subject-dot" style={{ background: `var(--${subjectColor(h.subject)})` }} />}
                  title={h.title || h.subject}
                  subtitle={`${h.subject}, ${h.type}`}
                />
              ))}
            </Group>
          ));
        }}
      </Async>
      {open && <HomeworkSheet item={open} onClose={() => setOpen(null)} />}
    </Screen>
  );
}
