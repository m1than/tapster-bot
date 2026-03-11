/** Authenticated Telegram user identity. */
export interface GameUser {
  id: number;
  username: string | null;
  firstName: string | null;
}

/** Auth state returned by the useAuth hook. */
export interface AuthState {
  token: string | null;
  user: GameUser | null;
  isLoading: boolean;
  error: string | null;
}
