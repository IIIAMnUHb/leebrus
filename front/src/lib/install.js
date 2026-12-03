// "Add to Home Screen": service worker registration + install prompt handling.
//
// Chrome/Edge/Android fire `beforeinstallprompt`; we keep the event and call
// prompt() from our own button. iOS/iPadOS Safari has no such API, so we show
// step-by-step instructions instead.
import { useCallback, useEffect, useState } from "react";
import { storage } from "./storage.js";

let deferredPrompt = null;
let installed = false;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

export function isStandalone() {
  return window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

export function isIOS() {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch support tells them apart.
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Call once, before React renders, so an early beforeinstallprompt is not missed. */
export function initInstall() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // we show our own button instead of the mini-infobar
    deferredPrompt = e;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installed = true;
    emit();
  });
}

export function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* the app works without it */
    });
  });
}

/**
 * mode: "prompt" (native dialog available), "ios" (show instructions) or null
 * (already installed / browser cannot install).
 */
export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);

  const standalone = installed || isStandalone();
  const mode = standalone ? null : deferredPrompt ? "prompt" : isIOS() ? "ios" : null;

  const prompt = useCallback(async () => {
    if (!deferredPrompt) return "unavailable";
    const e = deferredPrompt;
    deferredPrompt = null; // a prompt event can be used only once
    e.prompt();
    const { outcome } = await e.userChoice;
    emit();
    return outcome;
  }, []);

  const [dismissed, setDismissed] = useState(storage.getInstallDismissed);
  const dismiss = useCallback(() => {
    storage.setInstallDismissed();
    setDismissed(true);
  }, []);

  return { mode, prompt, dismissed, dismiss };
}
