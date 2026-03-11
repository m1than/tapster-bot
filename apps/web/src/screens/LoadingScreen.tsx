interface LoadingScreenProps {
  status: string;
}

/** Full-screen spinner with a pulsing status label (Authenticating / Connecting / Syncing). */
export function LoadingScreen({ status }: LoadingScreenProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-background">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-muted border-t-primary" />
      <span className="text-sm text-muted-foreground animate-pulse">
        {status}
      </span>
    </div>
  );
}
