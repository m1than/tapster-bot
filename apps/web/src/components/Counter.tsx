import { useGameStore } from "@/stores/game.store";

/** Displays the user's total tap count (server-confirmed + optimistic local clicks). */
export function Counter() {
  const serverTotal = useGameStore((s) => s.serverTotal);
  const localClicks = useGameStore((s) => s.localClicks);
  const total = serverTotal + localClicks;

  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-6xl font-bold tabular-nums tracking-tight text-foreground">
        {total.toLocaleString()}
      </span>
      <span className="text-sm text-muted-foreground">total taps</span>
    </div>
  );
}
