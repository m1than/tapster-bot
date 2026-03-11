import { create } from "zustand";
import type { LeaderboardEntry } from "@tapster/shared";
import { DEFAULTS } from "@tapster/shared";
import type { GameUser } from "@/types";

/**
 * Central game state combining auth, click tracking, leaderboard data, and connection status.
 */
interface GameState {
  token: string | null;
  user: GameUser | null;
  /** Unconfirmed clicks applied optimistically on the client. */
  localClicks: number;
  /** Last server-confirmed cumulative click total. */
  serverTotal: number;
  /** Clicks remaining in the current session before hitting the cap. */
  remaining: number;
  top: LeaderboardEntry[];
  myRank: { rank: number; score: number } | null;
  isConnected: boolean;
  /** True once the first leaderboard payload has been received. */
  hasSynced: boolean;
  /** Non-null when the server forcefully disconnected this session. */
  kickReason: string | null;

  setAuth: (token: string, user: GameUser) => void;
  addLocalClicks: (n: number) => void;
  /** Reconcile server-confirmed total with optimistic local clicks. */
  setServerTotal: (total: number, remaining: number) => void;
  setTop: (players: LeaderboardEntry[]) => void;
  setMyRank: (rank: number, score: number) => void;
  setConnected: (v: boolean) => void;
  setKicked: (reason: string) => void;
  setSessionLimit: () => void;
}

/**
 * Zustand store holding all client-side game state.
 * Single source of truth for auth, clicks, leaderboard, and WebSocket connection status.
 */
export const useGameStore = create<GameState>((set) => ({
  token: null,
  user: null,
  localClicks: 0,
  serverTotal: 0,
  remaining: DEFAULTS.MAX_CLICKS_PER_SESSION,
  top: [],
  myRank: null,
  isConnected: false,
  hasSynced: false,
  kickReason: null,

  setAuth: (token, user) => set({ token, user }),

  addLocalClicks: (n) =>
    set((state) => ({
      localClicks: state.localClicks + n,
      remaining: Math.max(0, state.remaining - n),
    })),

  setServerTotal: (total, remaining) =>
    set((state) => {
      // Server confirmed `total` clicks. Our display is `serverTotal + localClicks`.
      // Subtract only the confirmed portion from localClicks so unconfirmed taps aren't lost.
      const confirmed = total - state.serverTotal;
      const pendingLocal = Math.max(0, state.localClicks - confirmed);
      return {
        serverTotal: total,
        // remaining from server already accounts for confirmed clicks;
        // subtract pending local clicks that server hasn't seen yet
        remaining: Math.max(0, remaining - pendingLocal),
        localClicks: pendingLocal,
      };
    }),

  setTop: (players) => set({ top: players, hasSynced: true }),

  setMyRank: (rank, score) => set({ myRank: { rank, score }, hasSynced: true }),

  setConnected: (v) =>
    set(
      v
        ? { isConnected: true, kickReason: null }
        : { isConnected: false, hasSynced: false },
    ),

  setKicked: (reason) =>
    set({ isConnected: false, hasSynced: false, kickReason: reason }),

  setSessionLimit: () => set({ remaining: 0 }),
}));
