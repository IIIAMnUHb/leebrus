import { useState } from "react";
import { api } from "../api/client.js";
import { Async, Fields } from "../components/Async.jsx";
import { Group, Row, Screen, Sheet } from "../components/ios.jsx";
import { useApi } from "../lib/useApi.js";
import { fmt, parse } from "../lib/dates.js";
import { t } from "../i18n.js";

function EventSheet({ ev, onClose }) {
  const q = useApi((signal) => api.event(ev.id, { signal }), [ev.id]);
  return (
    <Sheet title={ev.title.split("\n")[0]} onClose={onClose}>
      <Async q={q}>{(d) => <Fields data={d} labels={t.calendar.fields} long={["description"]} />}</Async>
    </Sheet>
  );
}

export default function Calendar() {
  const now = new Date();
  const [ym, setYm] = useState({ month: now.getMonth() + 1, year: now.getFullYear() });
  const [open, setOpen] = useState(null);
  const q = useApi((signal) => api.calendar(ym.month, ym.year, { signal }), [ym.month, ym.year]);
  const shift = (n) =>
    setYm(({ month, year }) => {
      const d = new Date(year, month - 1 + n, 1);
      return { month: d.getMonth() + 1, year: d.getFullYear() };
    });
  const today = fmt(now);

  return (
    <Screen
      title={t.nav.calendar}
      back={{ to: "/more", label: t.nav.more }}
      toolbar={
        <div className="month-switch">
          <button type="button" className="nav-action" onClick={() => shift(-1)} aria-label={t.common.prev}>
            ‹
          </button>
          <span>
            {t.months[ym.month - 1]} {ym.year}
          </span>
          <button type="button" className="nav-action" onClick={() => shift(1)} aria-label={t.common.next}>
            ›
          </button>
        </div>
      }
    >
      <Async q={q} empty={t.calendar.noEvents}>
        {(events) => {
          const byDay = events.reduce((acc, e) => ((acc[e.date] ||= []).push(e), acc), {});
          return Object.entries(byDay).map(([date, list]) => (
            <Group
              key={date}
              className={date < today ? "is-past" : ""}
              header={`${date === today ? `${t.common.today}, ` : ""}${parse(date)?.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" }) || date}`}
            >
              {list.map((e, i) => {
                const [first, ...rest] = e.title.split("\n");
                return (
                  <Row
                    key={`${e.id}-${i}`}
                    title={first}
                    subtitle={rest.join(", ") || null}
                    onClick={e.id ? () => setOpen(e) : undefined}
                  />
                );
              })}
            </Group>
          ));
        }}
      </Async>
      {open && <EventSheet ev={open} onClose={() => setOpen(null)} />}
    </Screen>
  );
}
