import { useEffect, useState, useCallback } from "react";
import { getTelegramWebApp, getInitData, expandWebApp } from "@/lib/telegram";
import { authenticateTelegram, authenticateTest } from "@/lib/api";
import { useGameStore } from "@/stores/game.store";

/**
 * Handles Telegram authentication on mount, with a dev-mode fallback
 * when no Telegram context is detected.
 *
 * @returns Auth loading/error state and a handler for dev-mode login.
 */
export function useAuth() {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const setAuth = useGameStore((s) => s.setAuth);

  // Initialize Telegram WebApp SDK
  useEffect(() => {
    const tg = getTelegramWebApp();
    tg?.ready();
    expandWebApp();
  }, []);

  // Authenticate with the backend
  useEffect(() => {
    const initData = getInitData();
    const isDev = import.meta.env.DEV;

    async function auth() {
      // 1. Try Telegram auth when initData is available
      if (initData) {
        try {
          return await authenticateTelegram(initData);
        } catch {
          // In dev mode, fall back to test auth instead of failing
          if (isDev) {
            console.warn(
              "[auth] Telegram auth failed in dev — falling back to /auth/test",
            );
          } else {
            throw new Error("Authentication failed. Please try again.");
          }
        }
      }

      // 2. Dev fallback (no Telegram context OR Telegram auth failed in dev)
      if (isDev) {
        return authenticateTest(1, "dev_user", "Developer");
      }

      throw new Error("No Telegram context available.");
    }

    auth()
      .then(({ token, user }) => {
        setAuth(token, user);
      })
      .catch((err: Error) => {
        setError(err.message ?? "Authentication failed.");
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [setAuth]);

  /** Dev auth: calls /auth/test to get a real server session. */
  const handleDevAuth = useCallback(() => {
    setIsLoading(true);
    authenticateTest(1, "dev_user", "Developer")
      .then(({ token, user }) => {
        setAuth(token, user);
      })
      .catch(() => {
        setError("Dev auth failed. Is the API server running?");
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [setAuth]);

  return { isLoading, error, handleDevAuth };
}
