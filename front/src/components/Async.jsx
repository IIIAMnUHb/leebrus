import { errorText, t } from "../i18n.js";
import { Group, Row, Spinner } from "./ios.jsx";

export function Loading() {
  return (
    <div className="state" aria-live="polite">
      <Spinner />
    </div>
  );
}

export function ErrorBox({ error, onRetry }) {
  return (
    <div className="state state-error" role="alert">
      <p>{errorText(error)}</p>
      {onRetry && (
        <button type="button" className="btn-plain" onClick={onRetry}>
          {t.common.retry}
        </button>
      )}
    </div>
  );
}

export function Empty({ children }) {
  return <div className="state">{children || t.common.empty}</div>;
}

/** Renders loading / error / empty / data states for a useApi() result. */
export function Async({ q, isEmpty = (d) => d == null || (Array.isArray(d) && d.length === 0), empty, children }) {
  if (q.error && q.data === undefined) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (q.data === undefined) return <Loading />;
  return (
    <>
      {q.error && <ErrorBox error={q.error} onRetry={q.reload} />}
      {isEmpty(q.data) ? <Empty>{empty}</Empty> : children(q.data)}
    </>
  );
}

/** Key/value rows inside an inset group (like Contacts.app details); empty values hidden. */
export function Fields({ data, labels, format = (k, v) => v, long = [] }) {
  const entries = Object.entries(labels).filter(([k]) => !["", null, undefined].includes(data?.[k]));
  const short = entries.filter(([k]) => !long.includes(k));
  const longOnes = entries.filter(([k]) => long.includes(k));
  return (
    <>
      {short.length > 0 && (
        <Group>
          {short.map(([k, label]) => (
            <Row key={k} title={label} detail={String(format(k, data[k]))} className="row-field" />
          ))}
        </Group>
      )}
      {longOnes.map(([k, label]) => (
        <Group key={k} header={label}>
          <div className="prose">{String(format(k, data[k]))}</div>
        </Group>
      ))}
    </>
  );
}
