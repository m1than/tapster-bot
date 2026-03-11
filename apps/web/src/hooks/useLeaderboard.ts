import { useMemo } from "react";
import { useGameStore } from "@/stores/game.store";

/**
 * Derives an optimistic leaderboard by patching the current user's score with unconfirmed local clicks.
 * Re-sorts entries and recalculates ranks so position changes appear instantly.
 */
export function useLeaderboard() {
  const top = useGameStore((s) => s.top);
  const myRank = useGameStore((s) => s.myRank);
  const userId = useGameStore((s) => s.user?.id ?? null);
  const serverTotal = useGameStore((s) => s.serverTotal);
  const localClicks = useGameStore((s) => s.localClicks);

  const optimisticTotal = serverTotal + localClicks;

  // Patch current user's score and re-sort so rank changes show immediately
  const optimisticTop = useMemo(() => {
    if (userId === null) return top;
    const patched = top.map((entry) =>
      entry.userId === userId
        ? { ...entry, score: Math.max(entry.score, optimisticTotal) }
        : entry,
    );
    patched.sort((a, b) => b.score - a.score);
    return patched.map((entry, i) => ({ ...entry, rank: i + 1 }));
  }, [top, userId, optimisticTotal]);

  // Patch personal rank score
  const optimisticMyRank = useMemo(() => {
    if (!myRank) return null;
    return { ...myRank, score: Math.max(myRank.score, optimisticTotal) };
  }, [myRank, optimisticTotal]);

  return { top: optimisticTop, myRank: optimisticMyRank, userId };
}
