import { useState } from "react";
import { useInstall } from "../lib/install.js";
import { t } from "../i18n.js";
import { Group, IconTile, Row, Sheet } from "./ios.jsx";

const ShareGlyph = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M10 2v11M6 5.5 10 2l4 3.5M6.5 8.5H5v9h10v-9h-1.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const AddGlyph = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
    <rect x="2.5" y="2.5" width="15" height="15" rx="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M10 6.5v7M6.5 10h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/** The app icon as shown in the banner and the sheet. */
export const AppIcon = ({ size = 44 }) => (
  <img className="app-icon-img" src="/icons/icon-192.png" width={size} height={size} alt="" aria-hidden="true" />
);

function IosSheet({ onClose }) {
  const steps = [
    { text: t.install.step1, glyph: <ShareGlyph /> },
    { text: t.install.step2, glyph: <AddGlyph /> },
    { text: t.install.step3, glyph: <b className="step-word">{t.install.add}</b> },
  ];
  return (
    <Sheet title={t.install.sheetTitle} onClose={onClose}>
      <div className="install-hero">
        <AppIcon size={72} />
        <b>{t.appName}</b>
      </div>
      <Group footer={t.install.iosFooter}>
        <ol className="install-steps">
          {steps.map((s, i) => (
            <li key={i} className="row">
              <span className="step-num" aria-hidden="true">
                {i + 1}
              </span>
              <span className="row-main">{s.text}</span>
              <span className="step-glyph">{s.glyph}</span>
            </li>
          ))}
        </ol>
      </Group>
    </Sheet>
  );
}

/** Shared behaviour: native prompt where possible, instructions on iOS. */
function useInstallFlow() {
  const install = useInstall();
  const [sheet, setSheet] = useState(false);
  const start = async () => {
    if (install.mode === "prompt") await install.prompt();
    else if (install.mode === "ios") setSheet(true);
  };
  return { ...install, start, sheet: sheet ? <IosSheet onClose={() => setSheet(false)} /> : null };
}

/** Dismissible suggestion card (Start screen, Buses for guests). */
export function InstallBanner() {
  const flow = useInstallFlow();
  if (!flow.mode || flow.dismissed) return flow.sheet;
  return (
    <>
      <div className="group">
        <div className="group-body install-banner">
          <AppIcon />
          <span className="row-main">
            <span className="row-title">{t.install.bannerTitle}</span>
            <span className="row-subtitle">{t.install.bannerSub}</span>
          </span>
          <button type="button" className="btn-capsule" onClick={flow.start}>
            {t.install.add}
          </button>
          <button type="button" className="banner-close" aria-label={t.install.close} onClick={flow.dismiss}>
            ✕
          </button>
        </div>
      </div>
      {flow.sheet}
    </>
  );
}

/** Permanent entry in "Więcej" — shown while the app can still be installed. */
export function InstallGroup() {
  const flow = useInstallFlow();
  if (!flow.mode) return flow.sheet;
  return (
    <>
      <Group header={t.install.section} footer={t.install.rowSub}>
        <Row
          onClick={flow.start}
          leading={
            <IconTile color="blue">
              <span className="tile-glyph">
                <AddGlyph />
              </span>
            </IconTile>
          }
          title={t.install.row}
        />
      </Group>
      {flow.sheet}
    </>
  );
}
