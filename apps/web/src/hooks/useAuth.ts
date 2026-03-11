import { useEffect, useState, useCallback } from "react";
import { getTelegramWebApp, getInitData, expandWebApp } from "@/lib/telegram";
import { authenticateTelegram } from "@/lib/api";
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

  // Authenticate with the backend using Telegram initData
  useEffect(() => {
    const initData = getInitData();
    if (initData) {
      authenticateTelegram(initData)
        .then(({ token, user }) => {
          setAuth(token, user);
        })
        .catch(() => {
          setError("Authentication failed. Please try again.");
        })
        .finally(() => {
          setIsLoading(false);
        });
    } else {
      // No Telegram context (dev mode)
      setIsLoading(false);
    }
  }, [setAuth]);

  /** Mock auth for local development without Telegram. */
  const handleDevAuth = useCallback(() => {
    setAuth("dev-token", {
      id: 1,
      username: "dev_user",
      firstName: "Developer",
    });
  }, [setAuth]);

  return { isLoading, error, handleDevAuth };
}
