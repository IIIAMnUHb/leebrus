// Small iOS-style UI kit: Screen (large title that collapses), Group/Row (inset grouped
// lists), Segmented, Sheet, SearchField, Spinner. Behaviour mirrors UIKit defaults.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { t } from "../i18n.js";

/** Screen with a large title; a compact title appears in the blurred bar on scroll. */
export function Screen({ title, back, trailing, children, toolbar }) {
  const sentinel = useRef(null);
  const [compact, setCompact] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting), { rootMargin: "-52px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    document.title = `${title} — ${t.appName}`;
  }, [title]);

  return (
    <div className="screen">
      <header className={`navbar ${compact ? "is-compact" : ""}`}>
        <div className="navbar-side">
          {back && (
            <button type="button" className="nav-back" onClick={() => (back.to ? navigate(back.to) : navigate(-1))}>
              <Chevron dir="left" />
              {back.label}
            </button>
          )}
        </div>
        <span className="navbar-title" aria-hidden={!compact}>
          {title}
        </span>
        <div className="navbar-side navbar-trailing">{trailing}</div>
      </header>
      <h1 className="large-title" ref={sentinel}>
        {title}
      </h1>
      {toolbar && <div className="screen-toolbar">{toolbar}</div>}
      <div className="screen-body">{children}</div>
    </div>
  );
}

export function Chevron({ dir = "right" }) {
  const d = dir === "left" ? "M10 2 3 9l7 7" : "M3 2l7 7-7 7";
  return (
    <svg className={`chevron chevron-${dir}`} width="9" height="18" viewBox="0 0 13 18" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Inset grouped section. */
export function Group({ header, footer, children, className = "" }) {
  return (
    <section className={`group ${className}`}>
      {header && <h2 className="group-header">{header}</h2>}
      <div className="group-body">{children}</div>
      {footer && <p className="group-footer">{footer}</p>}
    </section>
  );
}

/**
 * Table-view cell. Renders as a button/link when interactive.
 * `leading` — icon/badge on the left; `detail` — secondary value on the right.
 */
export function Row({ leading, title, subtitle, detail, accessory, onClick, to, href, chevron, className = "", tone, ...rest }) {
  const content = (
    <>
      {leading && <span className="row-leading">{leading}</span>}
      <span className="row-main">
        <span className={`row-title ${tone ? `tone-${tone}` : ""}`}>{title}</span>
        {subtitle && <span className="row-subtitle">{subtitle}</span>}
      </span>
      {detail !== undefined && detail !== null && detail !== "" && <span className="row-detail">{detail}</span>}
      {accessory}
      {(chevron ?? Boolean(onClick || to || href)) && <Chevron />}
    </>
  );
  const cls = `row ${onClick || to || href ? "is-tappable" : ""} ${className}`;
  // External link (mail, Telegram, GitHub): leaves the app, so a new tab and no referrer.
  if (href) {
    const external = /^https?:/.test(href);
    return (
      <a href={href} className={cls} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})} {...rest}>
        {content}
      </a>
    );
  }
  if (to) return <Link to={to} className={cls} {...rest}>{content}</Link>;
  if (onClick) return <button type="button" className={cls} onClick={onClick} {...rest}>{content}</button>;
  return <div className={cls} {...rest}>{content}</div>;
}

export function Segmented({ options, value, onChange, label }) {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          className={value === o.value ? "is-selected" : ""}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Bottom sheet with a grabber; closes on backdrop tap and Escape. */
export function Sheet({ title, onClose, children }) {
  const panel = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    panel.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.classList.add("has-sheet");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("has-sheet");
      prev?.focus?.();
    };
  }, [onClose]);

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={panel}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-grabber" aria-hidden="true" />
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="sheet-done" onClick={onClose}>
            {t.common.done}
          </button>
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body
  );
}

/**
 * UIAlertController action sheet: a title, a group of actions and a separate Cancel.
 * actions: [{ label, onSelect, destructive?, disabled? }]
 */
export function ActionSheet({ title, message, actions, onClose }) {
  const first = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    first.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.classList.add("has-sheet");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("has-sheet");
      prev?.focus?.();
    };
  }, [onClose]);

  return createPortal(
    <div className="sheet-backdrop action-backdrop" onClick={onClose}>
      <div className="action-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="action-group">
          {(title || message) && (
            <div className="action-header">
              {title && <b>{title}</b>}
              {message && <span>{message}</span>}
            </div>
          )}
          {actions.map((a, i) => (
            <button
              key={a.label}
              ref={i === 0 ? first : undefined}
              type="button"
              className={`action-btn ${a.destructive ? "is-destructive" : ""}`}
              disabled={a.disabled}
              onClick={() => {
                a.onSelect();
                onClose();
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
        <button type="button" className="action-btn action-cancel" onClick={onClose}>
          {t.common.cancel}
        </button>
      </div>
    </div>,
    document.body
  );
}

export function SearchField({ value, onChange, placeholder }) {
  return (
    <label className="searchfield">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="6.8" cy="6.8" r="5.3" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="m10.8 10.8 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        maxLength={64}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" className="searchfield-clear" aria-label={t.common.clear} onClick={() => onChange("")}>
          ✕
        </button>
      )}
    </label>
  );
}

/** UIActivityIndicatorView: 8 fading spokes. */
export function Spinner({ size = 20 }) {
  return (
    <span className="spinner" style={{ width: size, height: size }} role="status" aria-label={t.common.loading}>
      {Array.from({ length: 8 }, (_, i) => (
        <i key={i} style={{ transform: `rotate(${i * 45}deg)`, animationDelay: `${(i - 8) * 0.1}s` }} />
      ))}
    </span>
  );
}

/** SF Symbols "pin.fill"-like glyph. */
export function PinGlyph({ size = 14 }) {
  return (
    <svg className="pin-glyph" width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M5 1.5h6l-.8 4.2 2.6 2.6v1.2H8.6V15h-1.2V9.5H3.2V8.3l2.6-2.6z" fill="currentColor" />
    </svg>
  );
}

/** Rounded-square icon like in Settings.app. */
export function IconTile({ color, children }) {
  return (
    <span className="icon-tile" style={{ background: `var(--${color})` }} aria-hidden="true">
      {children}
    </span>
  );
}

/** UISwitch look-alike: a real checkbox with role="switch". */
export function Switch({ checked, onChange, label }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden="true" />
    </label>
  );
}
