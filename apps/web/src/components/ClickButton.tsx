import { useCallback } from "react";
import { Button } from "@/components/ui/button";
import { useGameStore } from "@/stores/game.store";
import { hapticFeedback } from "@/lib/telegram";
import { cn } from "@/lib/utils";

interface ClickButtonProps {
  onClick: () => void;
}

/** Primary tap button that triggers haptic feedback and disables itself when the session limit is reached. */
export function ClickButton({ onClick }: ClickButtonProps) {
  const remaining = useGameStore((s) => s.remaining);
  const isDisabled = remaining <= 0;

  const handleInteraction = useCallback(
    (e: React.MouseEvent | React.TouchEvent) => {
      e.preventDefault();
      if (isDisabled) return;
      hapticFeedback();
      onClick();
    },
    [onClick, isDisabled],
  );

  return (
    <div className="flex flex-col items-center gap-3">
      <Button
        size="lg"
        disabled={isDisabled}
        onMouseDown={handleInteraction}
        onTouchStart={handleInteraction}
        className={cn(
          "h-32 w-32 rounded-full text-2xl font-bold",
          "select-none touch-manipulation",
          "transition-transform duration-75",
          "active:scale-90",
          "bg-primary text-primary-foreground",
          "shadow-lg shadow-primary/20",
          isDisabled && "opacity-40",
        )}
      >
        TAP
      </Button>
      <span className="text-sm text-muted-foreground">
        {isDisabled
          ? "Session limit reached"
          : `${remaining.toLocaleString()} taps left`}
      </span>
    </div>
  );
}
