import type { GameUser } from "@/types";

const BASE_URL = "/api";

/** Exchanges Telegram `initData` for a session token and basic user info. */
export async function authenticateTelegram(initData: string): Promise<{
  token: string;
  user: GameUser;
}> {
  const res = await fetch(`${BASE_URL}/auth/telegram`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initData }),
  });
  if (!res.ok) throw new Error("Auth failed");
  return res.json();
}
