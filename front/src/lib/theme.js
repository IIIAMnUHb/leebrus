// Light / dark / automatic theme. "auto" follows the system (prefers-color-scheme);
// a forced theme sets data-theme on <html>, which styles.css honours.
import { storage } from "./storage.js";

const BAR = { light: "#f2f2f7", dark: "#000000" };

export function applyTheme(theme = storage.getTheme()) {
  const root = document.documentElement;
  if (theme === "light" || theme === "dark") root.dataset.theme = theme;
  else delete root.dataset.theme;
  // Browser / status bar colour: the two <meta name="theme-color"> follow the choice.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    const scheme = /dark/.test(meta.getAttribute("media") || "") ? "dark" : "light";
    meta.setAttribute("content", BAR[theme === "light" || theme === "dark" ? theme : scheme]);
  }
}

export function setTheme(theme) {
  storage.setTheme(theme);
  applyTheme(theme);
}
