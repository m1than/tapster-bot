import { useEffect, useRef } from "react";
import confetti from "canvas-confetti";

/**
 * Fires a celebration confetti animation once the total crosses the given threshold.
 * Uses a ref to ensure the effect fires only once per session.
 */
export function useConfetti(total: number, threshold = 10_000) {
  const firedRef = useRef(false);

  useEffect(() => {
    if (total >= threshold && !firedRef.current) {
      firedRef.current = true;
      const duration = 3000;
      const end = Date.now() + duration;
      const frame = () => {
        confetti({
          particleCount: 4,
          angle: 60,
          spread: 55,
          origin: { x: 0, y: 0.6 },
        });
        confetti({
          particleCount: 4,
          angle: 120,
          spread: 55,
          origin: { x: 1, y: 0.6 },
        });
        confetti({
          particleCount: 3,
          angle: 90,
          spread: 100,
          origin: { x: 0.5, y: 0.3 },
        });
        if (Date.now() < end) requestAnimationFrame(frame);
      };
      frame();
    }
  }, [total, threshold]);
}
