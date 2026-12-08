import { api } from "../api/client.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useState } from "react";
import { Group, IconTile, Row, Screen, Segmented, Switch } from "../components/ios.jsx";
import { setTheme } from "../lib/theme.js";
import { CONTACT } from "../lib/contact.js";
import { storage } from "../lib/storage.js";
import { InstallGroup } from "../components/Install.jsx";
import { useApi } from "../lib/useApi.js";
import { t } from "../i18n.js";

const glyph = (d) => (
  <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
    <path d={d} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const ITEMS = [
  { to: "/homework", label: t.nav.homework, color: "orange", key: "homework", d: "M5 3h10v14H5zM8 7h4M8 10h4M8 13h2" },
  { to: "/absences", label: t.nav.absences, color: "green", key: "absence", d: "M4 10.5l4 4 8-9" },
  { to: "/calendar", label: t.nav.calendar, color: "red", key: "calendar", d: "M3 5h14v12H3zM3 9h14M7 3v3M13 3v3" },
  { to: "/messages", label: t.nav.messages, color: "blue", key: "inbox", d: "M3 5h14v10H3zM3 5l7 6 7-6" },
];

export default function More() {
  const { user, logout } = useAuth();
  const overview = useApi((signal) => api.overview({ signal }), []);
  const n = overview.data?.notifications || {};
  const [homeAttendance, setHomeAttendance] = useState(storage.getHomeAttendance);
  const [theme, setThemeState] = useState(storage.getTheme);
  const changeTheme = (v) => {
    setTheme(v);
    setThemeState(v);
  };
  const toggleAttendance = (on) => {
    storage.setHomeAttendance(on);
    setHomeAttendance(on);
  };

  return (
    <Screen title={t.nav.more}>
      <Group header={t.more.school}>
        {ITEMS.map((it) => (
          <Row
            key={it.to}
            to={it.to}
            leading={<IconTile color={it.color}>{glyph(it.d)}</IconTile>}
            title={it.label}
            accessory={n[it.key] > 0 ? <span className="badge">{n[it.key]}</span> : null}
          />
        ))}
      </Group>
      <Group header={t.more.startScreen} footer={t.more.startScreenFooter}>
        <Row
          leading={<IconTile color="green">{glyph("M4 10.5l4 4 8-9")}</IconTile>}
          title={t.nav.absences}
          accessory={<Switch checked={homeAttendance} onChange={toggleAttendance} label={t.more.showAttendance} />}
        />
      </Group>
      <Group header={t.more.appearance} footer={t.more.appearanceFooter}>
        <div className="row row-segmented">
          <Segmented
            label={t.more.appearance}
            value={theme}
            onChange={changeTheme}
            options={[
              { value: "auto", label: t.more.themeAuto },
              { value: "light", label: t.more.themeLight },
              { value: "dark", label: t.more.themeDark },
            ]}
          />
        </div>
      </Group>
      <InstallGroup />
      <Group header={t.more.help} footer={t.more.helpFooter}>
        <Row href={CONTACT.email.href} leading={<IconTile color="blue">{glyph("M3 5h14v10H3zM3 5l7 6 7-6")}</IconTile>} title={t.more.email} detail={CONTACT.email.label} />
        <Row href={CONTACT.telegram.href} leading={<IconTile color="cyan">{glyph("M17 3L2 9.5l5 1.8M17 3l-3 14-7-5.7M17 3L7 11.3V16l2.6-2.6")}</IconTile>} title="Telegram" detail={CONTACT.telegram.label} />
        <Row href={CONTACT.github.href} leading={<IconTile color="gray">{glyph("M7 16c-3 1-3-1.5-4.5-2M12 18v-3a2.6 2.6 0 0 0-.7-2c2.4-.3 4.7-1.2 4.7-5a4 4 0 0 0-1-2.7 3.7 3.7 0 0 0-.1-2.7s-.9-.3-2.9 1a10 10 0 0 0-5 0C5 2.3 4.1 2.6 4.1 2.6a3.7 3.7 0 0 0-.1 2.7A4 4 0 0 0 3 8c0 3.8 2.3 4.7 4.7 5a2.6 2.6 0 0 0-.7 2v3")}</IconTile>} title="GitHub" detail={CONTACT.github.label} />
      </Group>
      <Group header={t.more.account}>
        <Row
          leading={<span className="avatar avatar-sm">{(user?.nameSurname || "?").charAt(0)}</span>}
          title={user?.nameSurname || user?.login || "—"}
          subtitle={[user?.class && `klasa ${user.class}`, user?.login].filter(Boolean).join(", ")}
        />
        <button type="button" className="row is-tappable row-destructive" onClick={logout}>
          {t.nav.logout}
        </button>
      </Group>
    </Screen>
  );
}
