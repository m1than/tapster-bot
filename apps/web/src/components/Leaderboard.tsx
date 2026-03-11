import { Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useLeaderboard } from "@/hooks/useLeaderboard";
import { cn } from "@/lib/utils";
import { UserRank } from "./UserRank";

const ROW_HEIGHT = 44; // px per leaderboard row

const MEDAL_COLORS: Record<number, string> = {
  1: "text-yellow-400",
  2: "text-zinc-300",
  3: "text-amber-600",
};

/**
 * Renders the top players list with animated rank transitions.
 * Shows the current user's rank below the list when they are not in the top entries.
 */
export function Leaderboard() {
  const { top, myRank, userId } = useLeaderboard();

  if (top.length === 0) return null;

  const isUserInTop = userId !== null && top.some((e) => e.userId === userId);

  return (
    <div className="w-full">
      <div className="flex items-center gap-2 text-base font-semibold text-foreground pb-3">
        <Trophy className="h-4 w-4" />
        Leaderboard
      </div>
      <div className="relative" style={{ height: top.length * ROW_HEIGHT }}>
        {top.map((entry) => {
          const isCurrentUser = userId !== null && entry.userId === userId;
          const medalColor = MEDAL_COLORS[entry.rank];

          return (
            <div
              key={entry.userId}
              className={cn(
                "absolute inset-x-0 flex items-center gap-3 rounded-lg px-3 text-sm",
                isCurrentUser && "bg-accent",
              )}
              style={{
                height: ROW_HEIGHT,
                top: (entry.rank - 1) * ROW_HEIGHT,
                transition: "top 300ms ease-out",
              }}
            >
              <span
                className={cn(
                  "w-6 text-center font-bold tabular-nums",
                  medalColor ?? "text-muted-foreground",
                )}
              >
                {medalColor ? (
                  <span className="text-base">
                    {entry.rank === 1
                      ? "\u{1F947}"
                      : entry.rank === 2
                        ? "\u{1F948}"
                        : "\u{1F949}"}
                  </span>
                ) : (
                  `#${entry.rank}`
                )}
              </span>

              <span
                className={cn(
                  "flex-1 truncate",
                  isCurrentUser ? "font-semibold" : "text-foreground",
                )}
              >
                {entry.username
                  ? `@${entry.username}`
                  : (entry.firstName ?? "Anonymous")}
                {isCurrentUser && (
                  <Badge variant="secondary" className="ml-2 text-[10px] py-0">
                    you
                  </Badge>
                )}
              </span>

              <span className="tabular-nums font-medium text-muted-foreground">
                {entry.score.toLocaleString()}
              </span>
            </div>
          );
        })}
      </div>

      {!isUserInTop && myRank && (
        <UserRank rank={myRank.rank} score={myRank.score} />
      )}
    </div>
  );
}
