import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client.js";
import { Async, ErrorBox } from "../components/Async.jsx";
import { Group, Row, Screen, Segmented } from "../components/ios.jsx";
import { useApi } from "../lib/useApi.js";
import { mailDate } from "../lib/dates.js";
import { t } from "../i18n.js";

const TABS = ["inbox", "sent", "announcements"];

function MessageView({ folder, id }) {
  const q = useApi((signal) => api.message(folder, id, { signal }), [folder, id]);
  const [dlError, setDlError] = useState(null);
  return (
    <Screen title={q.data?.title || t.nav.messages} back={{ label: t.messages[folder], to: `/messages?tab=${folder}` }}>
      <Async q={q}>
        {(m) => (
          <>
            <Group>
              <div className="message-head">
                <span className="avatar" aria-hidden="true">
                  {(m.user || "?").trim().charAt(0)}
                </span>
                <span>
                  <b>{m.user}</b>
                  <small>{mailDate(m.date)}</small>
                </span>
              </div>
              <div className="prose">{m.content}</div>
            </Group>
            {m.files.length > 0 && (
              <Group header={t.messages.attachments}>
                {m.files.map((f) => (
                  <Row
                    key={f.path}
                    leading={<span className="file-icon" aria-hidden="true">📎</span>}
                    title={f.name}
                    onClick={() => api.downloadAttachment(f).catch(setDlError)}
                    chevron={false}
                  />
                ))}
              </Group>
            )}
            {dlError && <ErrorBox error={dlError} />}
          </>
        )}
      </Async>
    </Screen>
  );
}

function MessageList({ folder, onOpen }) {
  const q = useApi((signal) => api.messages(folder, { signal }), [folder]);
  return (
    <Async q={q}>
      {(list) => (
        <Group>
          {list.map((m) => (
            <Row
              key={m.id}
              className="row-mail"
              onClick={() => onOpen(m.id)}
              leading={<span className={`unread-dot ${m.read ? "" : "is-unread"}`} aria-label={m.read ? undefined : t.messages.unread} />}
              title={m.user || "—"}
              subtitle={m.title}
              detail={mailDate(m.date)}
            />
          ))}
        </Group>
      )}
    </Async>
  );
}

function Announcements() {
  const q = useApi((signal) => api.announcements({ signal }), []);
  return (
    <Async q={q}>
      {(list) =>
        list.map((a, i) => (
          <Group key={i} header={`${a.date}, ${a.user}`}>
            <div className="prose">
              <b className="prose-title">{a.title}</b>
              {a.content}
            </div>
          </Group>
        ))
      }
    </Async>
  );
}

export default function Messages() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get("tab")) ? params.get("tab") : "inbox";
  const openId = params.get("id");
  const set = (next) => setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)));

  if (openId && tab !== "announcements") return <MessageView folder={tab} id={openId} />;

  return (
    <Screen
      title={t.nav.messages}
      back={{ to: "/more", label: t.nav.more }}
      toolbar={
        <Segmented label={t.nav.messages} value={tab} onChange={(k) => set({ tab: k })} options={TABS.map((k) => ({ value: k, label: t.messages[k] }))} />
      }
    >
      {tab === "announcements" ? <Announcements /> : <MessageList folder={tab} onOpen={(id) => set({ tab, id: String(id) })} />}
    </Screen>
  );
}
