import { useGameStore } from "@/stores/game.store";
import { useClicker } from "@/hooks/useClicker";
import { useConfetti } from "@/hooks/useConfetti";
import { Counter } from "@/components/Counter";
import { ClickButton } from "@/components/ClickButton";
import { Leaderboard } from "@/components/Leaderboard";
import { BottomSheet } from "@/components/BottomSheet";
import type { WsClient } from "@/lib/ws-client";

interface GameScreenProps {
  wsClient: WsClient | null;
}

/** Main game UI containing the tap counter, click button, and leaderboard bottom sheet. */
export function GameScreen({ wsClient }: GameScreenProps) {
  const serverTotal = useGameStore((s) => s.serverTotal);
  const localClicks = useGameStore((s) => s.localClicks);

  const { click } = useClicker(wsClient);

  // Confetti celebration at 10,000 taps
  const total = serverTotal + localClicks;
  useConfetti(total);

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex flex-1 flex-col items-center justify-center gap-8 px-4 pt-6 pb-48">
        <Counter />
        <ClickButton onClick={click} />
      </div>
      <BottomSheet collapsedHeight={240}>
        <Leaderboard />
      </BottomSheet>
    </div>
  );
}
