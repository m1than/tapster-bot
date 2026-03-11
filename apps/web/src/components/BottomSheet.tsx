import { useRef, useState, useCallback, type ReactNode } from "react";

interface BottomSheetProps {
  children: ReactNode;
  collapsedHeight: number;
}

/**
 * Draggable bottom sheet that can be swiped or tapped to expand/collapse.
 * Uses touch gestures with a 30% threshold to snap open or closed.
 *
 * Tracks drag progress (0 = collapsed, 1 = expanded) in React state
 * and derives the transform in render rather than manipulating the DOM directly.
 */
export function BottomSheet({ children, collapsedHeight }: BottomSheetProps) {
  const [expanded, setExpanded] = useState(false);
  /** Drag progress while a gesture is active, or `null` when idle. */
  const [dragProgress, setDragProgress] = useState<number | null>(null);
  const [animating, setAnimating] = useState(true);

  const startY = useRef(0);
  const startProgress = useRef(0);
  const isDragging = useRef(false);

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      isDragging.current = true;
      startY.current = e.touches[0].clientY;
      startProgress.current = expanded ? 1 : 0;
      setAnimating(false);
    },
    [expanded],
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!isDragging.current) return;
      const dy = startY.current - e.touches[0].clientY;
      const windowH = window.innerHeight;
      const maxTravel = windowH - collapsedHeight;

      let progress: number;
      if (startProgress.current === 0) {
        // Was collapsed, dragging up
        progress = Math.min(1, Math.max(0, dy / maxTravel));
      } else {
        // Was expanded, dragging down
        progress = Math.min(1, Math.max(0, 1 + dy / maxTravel));
      }
      setDragProgress(progress);
    },
    [collapsedHeight],
  );

  const handleTouchEnd = useCallback(() => {
    if (!isDragging.current) return;
    isDragging.current = false;
    setAnimating(true);

    const progress = dragProgress ?? (expanded ? 1 : 0);
    if (progress > 0.3) {
      setExpanded(true);
    } else {
      setExpanded(false);
    }
    setDragProgress(null);
  }, [dragProgress, expanded]);

  const handleToggle = useCallback(() => {
    setAnimating(true);
    setExpanded((prev) => !prev);
  }, []);

  const windowH = typeof window !== "undefined" ? window.innerHeight : 800;
  const maxTravel = windowH - collapsedHeight;

  // Derive the current progress: prefer active drag, fall back to snapped state
  const currentProgress = dragProgress ?? (expanded ? 1 : 0);
  const translateY = (1 - currentProgress) * maxTravel;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl bg-background shadow-[0_-4px_24px_rgba(0,0,0,0.15)]"
      style={{
        height: `${windowH}px`,
        transform: `translateY(${translateY}px)`,
        transition: animating ? "transform 300ms ease-out" : "none",
        willChange: "transform",
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Drag handle */}
      <div
        className="flex items-center justify-center py-3 cursor-grab active:cursor-grabbing"
        onClick={handleToggle}
      >
        <div className="h-1 w-10 rounded-full bg-muted-foreground/30" />
      </div>
      {/* Content */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-8">
        {children}
      </div>
    </div>
  );
}
