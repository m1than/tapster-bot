interface UserRankProps {
  rank: number;
  score: number;
}

/** Displays the current user's rank and score when they fall outside the visible top-N leaderboard. */
export function UserRank({ rank, score }: UserRankProps) {
  return (
    <div className="mt-3 rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted-foreground text-center">
      Your rank: <span className="font-semibold text-foreground">#{rank}</span>{" "}
      ({score.toLocaleString()} taps)
    </div>
  );
}
