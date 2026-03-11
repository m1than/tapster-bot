import { useAuth } from "@/hooks/useAuth";
import { useWebSocket } from "@/hooks/useWebSocket";
import { useGameStore } from "@/stores/game.store";
import { KickedScreen } from "@/screens/KickedScreen";
import { LoadingScreen } from "@/screens/LoadingScreen";
import { ErrorScreen } from "@/screens/ErrorScreen";
import { DevLoginScreen } from "@/screens/DevLoginScreen";
import { GameScreen } from "@/screens/GameScreen";

export function App() {
  const { isLoading, error, handleDevAuth } = useAuth();
  const kickReason = useGameStore((s) => s.kickReason);
  const token = useGameStore((s) => s.token);
  const user = useGameStore((s) => s.user);
  const isConnected = useGameStore((s) => s.isConnected);
  const hasSynced = useGameStore((s) => s.hasSynced);

  // Connect WebSocket as soon as token is available (before GameScreen renders)
  const wsClient = useWebSocket();

  const isReady = !!token && !!user && isConnected && hasSynced;

  if (kickReason) return <KickedScreen />;

  if (isLoading || (token && !isReady)) {
    const status = isLoading
      ? "Authenticating..."
      : !isConnected
        ? "Connecting..."
        : "Syncing...";
    return <LoadingScreen status={status} />;
  }

  if (error) return <ErrorScreen message={error} />;
  if (!token || !user) return <DevLoginScreen onLogin={handleDevAuth} />;

  return <GameScreen wsClient={wsClient} />;
}
