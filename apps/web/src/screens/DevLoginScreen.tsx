import { Button } from "@/components/ui/button";

interface DevLoginScreenProps {
  onLogin: () => void;
}

/** Dev-mode fallback screen shown when no Telegram context is detected. */
export function DevLoginScreen({ onLogin }: DevLoginScreenProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-background px-4">
      <p className="text-muted-foreground text-center text-sm">
        No Telegram context detected.
      </p>
      <Button variant="outline" onClick={onLogin}>
        Dev Mode Login
      </Button>
    </div>
  );
}
