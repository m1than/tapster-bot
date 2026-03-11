/** Returns the Telegram WebApp SDK object, or `null` when running outside Telegram. */
export function getTelegramWebApp() {
  return window.Telegram?.WebApp ?? null;
}

/** Returns the raw `initData` string used for server-side auth, or `null` outside Telegram. */
export function getInitData(): string | null {
  const data = getTelegramWebApp()?.initData;
  // The SDK always sets initData to "" outside Telegram; treat it as absent.
  return data || null;
}

/** Expands the Telegram Mini App to full viewport height. */
export function expandWebApp(): void {
  getTelegramWebApp()?.expand();
}

/** Triggers a medium-intensity haptic impact via the Telegram SDK. Fails silently if unavailable. */
export function hapticFeedback(): void {
  try {
    getTelegramWebApp()?.HapticFeedback?.impactOccurred("medium");
  } catch {
    // Haptic not available
  }
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        expand: () => void;
        ready: () => void;
        close: () => void;
        HapticFeedback?: {
          impactOccurred: (
            style: "light" | "medium" | "heavy" | "rigid" | "soft",
          ) => void;
          notificationOccurred: (type: "error" | "success" | "warning") => void;
          selectionChanged: () => void;
        };
        MainButton: {
          show: () => void;
          hide: () => void;
          setText: (text: string) => void;
        };
      };
    };
  }
}
