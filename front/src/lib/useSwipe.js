import { useRef, useState } from "react";

const LOCK = 10; // px before deciding horizontal vs vertical
const COMMIT = 70; // px of travel that switches the page
const FLICK = 0.45; // px/ms: a quick flick switches even when short

/**
 * Horizontal swipe on touch screens, the page still scrolls vertically (touch-action: pan-y).
 * The element follows the finger; releasing past COMMIT (or flicking) calls onNext / onPrev.
 * @returns {{ handlers, offset, dragging }} spread `handlers` on the element, translate it by `offset`
 */
export function useSwipe({ onNext, onPrev }) {
  const start = useRef(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  const handlers = {
    onTouchStart(e) {
      if (e.touches.length !== 1) return;
      const p = e.touches[0];
      start.current = { x: p.clientX, y: p.clientY, t: Date.now(), axis: null };
    },
    onTouchMove(e) {
      const s = start.current;
      if (!s) return;
      const p = e.touches[0];
      const dx = p.clientX - s.x;
      const dy = p.clientY - s.y;
      if (!s.axis) {
        if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return;
        s.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
        if (s.axis === "x") setDragging(true);
      }
      if (s.axis === "x") setOffset(dx);
    },
    onTouchEnd(e) {
      const s = start.current;
      start.current = null;
      if (!s || s.axis !== "x") return;
      const dx = (e.changedTouches[0]?.clientX ?? s.x) - s.x;
      const speed = Math.abs(dx) / Math.max(1, Date.now() - s.t);
      setDragging(false);
      setOffset(0);
      if (Math.abs(dx) >= COMMIT || (Math.abs(dx) > 25 && speed > FLICK)) (dx < 0 ? onNext : onPrev)?.();
    },
    onTouchCancel() {
      start.current = null;
      setDragging(false);
      setOffset(0);
    },
  };

  return { handlers, offset, dragging };
}
