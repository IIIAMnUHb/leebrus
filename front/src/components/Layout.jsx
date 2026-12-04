import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { t } from "../i18n.js";

// Simple glyphs in the spirit of SF Symbols (filled when the tab is active).
const ICONS = {
  home: (
    <path d="M4 11.5 14 3l10 8.5V24a1 1 0 0 1-1 1h-6v-7h-6v7H5a1 1 0 0 1-1-1z" />
  ),
  calendar: (
    <>
      <rect x="3.5" y="5.5" width="21" height="19" rx="4" />
      <path d="M3.5 11h21M9 3v5M19 3v5" className="stroke-only" />
    </>
  ),
  grades: (
    <path d="M14 3.5l3.1 6.4 7 1-5.1 4.9 1.2 7L14 19.5l-6.2 3.3 1.2-7L3.9 10.9l7-1z" />
  ),
  bus: (
    <>
      <rect x="5" y="3.5" width="18" height="18" rx="4" />
      <path d="M5 12h18M8.5 25v-3.5M19.5 25v-3.5" className="stroke-only" />
      <circle cx="9.5" cy="16.8" r="1.4" className="dot" />
      <circle cx="18.5" cy="16.8" r="1.4" className="dot" />
    </>
  ),
  activity: (
    <>
      <path d="M14 3.5a6.5 6.5 0 0 0-6.5 6.5v5L5 19h18l-2.5-4v-5A6.5 6.5 0 0 0 14 3.5z" />
      <path d="M11 22.5a3 3 0 0 0 6 0" className="stroke-only" />
    </>
  ),
  homework: (
    <>
      <path d="M6 4.5h13.5a2 2 0 0 1 2 2V24H8a2 2 0 0 1-2-2z" />
      <path d="M6 22a2 2 0 0 1 2-2h13.5M10.5 9.5h7M10.5 13.5h5" className="stroke-only" />
    </>
  ),
  more: (
    <>
      <circle cx="14" cy="14" r="11" />
      <circle cx="9" cy="14" r="1.5" className="dot" />
      <circle cx="14" cy="14" r="1.5" className="dot" />
      <circle cx="19" cy="14" r="1.5" className="dot" />
    </>
  ),
  person: (
    <>
      <circle cx="14" cy="9.5" r="5" />
      <path d="M4.5 25c.8-5 4.6-8 9.5-8s8.7 3 9.5 8z" />
    </>
  ),
};

const MORE_PATHS = ["/more", "/homework", "/absences", "/calendar", "/messages"];

export default function Layout() {
  const { isAuthed } = useAuth();
  const { pathname } = useLocation();
  const tabs = isAuthed
    ? [
        { to: "/", label: t.nav.home, icon: "home", end: true },
        { to: "/timetable", label: t.nav.timetable, icon: "calendar" },
        { to: "/grades", label: t.nav.grades, icon: "grades" },
        { to: "/activity", label: t.nav.activity, icon: "activity" },
        { to: "/buses", label: t.nav.buses, icon: "bus" },
        { to: "/more", label: t.nav.more, icon: "more", match: MORE_PATHS },
      ]
    : [
        { to: "/buses", label: t.nav.buses, icon: "bus" },
        { to: "/login", label: t.nav.login, icon: "person" },
      ];

  return (
    <div className="app">
      <main className="content">
        <Outlet />
      </main>
      <nav className="tabbar" aria-label={t.appName}>
        {tabs.map((tab) => {
          const forced = tab.match?.some((p) => pathname.startsWith(p));
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) => `tab ${isActive || forced ? "is-active" : ""}`}
            >
              <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
                {ICONS[tab.icon]}
              </svg>
              <span>{tab.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
