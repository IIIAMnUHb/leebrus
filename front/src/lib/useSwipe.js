import { useEffect, useRef } from "react";

const LOCK = 8; // px before deciding horizontal vs vertical
const COMMIT = 60; // px of travel that switches the page
const FLICK = 0.35; // px/ms: a quick flick switches even when short
const EDGE = 20; // px at the screen edges belong to the system back/forward gesture

/**
 * Horizontal swipe anywhere on the screen (lesson list, week strip, title), touch screens only.
 * The page still scrolls vertically. `ref` (the element that follows the finger) is moved
 * directly, without re-rendering on every touchmove. Releasing past COMMIT, or flicking,
 * calls onNext (finger moved left) / onPrev (finger moved right).
 * Ignored while a sheet is open, on the tab bar and in form fields.
 */
export function useSwipe(ref, { onNext, onPrev }) {
  const cb = useRef({ onNext, onPrev });
  cb.current = { onNext, onPrev };

  useEffect(() => {
    let s = null;
    const el = () => ref.current;
    const move = (dx, animate) => {
      const node = el();
      if (!node) return;
      node.style.transition = animate ? "" : "none";
      node.style.transform = dx ? `translateX(${dx}px)` : "";
    };

    const onStart = (e) => {
      if (e.touches.length !== 1) return (s = null);
      const p = e.touches[0];
      const target = e.target instanceof Element ? e.target : null;
      if (
        document.querySelector(".sheet") ||
        target?.closest(".tabbar, input, select, textarea, .sheet") ||
        p.clientX < EDGE ||
        p.clientX > window.innerWidth - EDGE
      ) {
        return (s = null);
      }
      s = { x: p.clientX, y: p.clientY, t: performance.now(), axis: null, dx: 0 };
    };
    const onMove = (e) => {
      if (!s) return;
      const p = e.touches[0];
      const dx = p.clientX - s.x;
      const dy = p.clientY - s.y;
      if (!s.axis) {
        if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return;
        s.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
      }
      if (s.axis !== "x") return;
      if (e.cancelable) e.preventDefault(); // keep the page from scrolling while paging
      s.dx = dx;
      move(dx, false);
    };
    const onEnd = () => {
      if (!s) return;
      const { axis, dx, t } = s;
      s = null;
      if (axis !== "x") return;
      move(0, true);
      const speed = Math.abs(dx) / Math.max(1, performance.now() - t);
      if (Math.abs(dx) >= COMMIT || (Math.abs(dx) > 20 && speed > FLICK)) {
        (dx < 0 ? cb.current.onNext : cb.current.onPrev)?.();
      }
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd, { passive: true });
    document.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, [ref]);
}
