import { useState } from "react";
import { CONTACT } from "../lib/contact.js";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { Group, Spinner } from "../components/ios.jsx";
import { errorText, t } from "../i18n.js";

/** Only same-origin relative paths are allowed as redirect targets. */
function safeNext(next) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

export default function Login() {
  const { isAuthed, login } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [form, setForm] = useState({ login: "", password: "" });
  const [error, setError] = useState(params.get("expired") ? { code: "UNAUTHORIZED" } : null);
  const [busy, setBusy] = useState(false);
  const next = safeNext(params.get("next"));

  if (isAuthed) return <Navigate to={next} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(form.login.trim(), form.password);
      navigate(next, { replace: true });
    } catch (err) {
      setError(err);
      setForm((f) => ({ ...f, password: "" })); // never keep the password around
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <div className="app-icon" aria-hidden="true">
        <svg width="46" height="46" viewBox="0 0 28 28">
          <rect x="5" y="3.5" width="18" height="18" rx="4" fill="#fff" />
          <rect x="7.5" y="6" width="13" height="6" rx="1.5" fill="var(--blue)" />
          <circle cx="9.5" cy="16.8" r="1.6" fill="var(--blue)" />
          <circle cx="18.5" cy="16.8" r="1.6" fill="var(--blue)" />
          <path d="M8.5 25v-3.5M19.5 25v-3.5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </div>
      <h1 className="login-title">{t.login.title}</h1>
      <p className="login-sub">{t.login.subtitle}</p>

      <form onSubmit={submit} className="login-form">
        <Group footer={t.login.privacy}>
          <label className="row row-input">
            <span className="row-title">{t.login.login}</span>
            <input
              autoComplete="username"
              autoCapitalize="none"
              spellCheck="false"
              placeholder={t.login.loginPlaceholder}
              value={form.login}
              maxLength={64}
              required
              onChange={(e) => setForm({ ...form, login: e.target.value })}
            />
          </label>
          <label className="row row-input">
            <span className="row-title">{t.login.password}</span>
            <input
              type="password"
              autoComplete="current-password"
              placeholder={t.login.passwordPlaceholder}
              value={form.password}
              maxLength={256}
              required
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </label>
        </Group>
        {error && (
          <p className="login-error" role="alert">
            {errorText(error)}
          </p>
        )}
        <button className="btn-filled" disabled={busy || !form.login || !form.password}>
          {busy ? <Spinner size={18} /> : t.login.submit}
        </button>
      </form>
      <p className="login-help">
        {t.login.help}{" "}
        <a href={CONTACT.email.href}>{CONTACT.email.label}</a>
        {` ${t.login.or} `}
        <a href={CONTACT.telegram.href} target="_blank" rel="noopener noreferrer">
          Telegram {CONTACT.telegram.label}
        </a>
      </p>
    </div>
  );
}
