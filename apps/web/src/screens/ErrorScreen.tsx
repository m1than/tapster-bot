interface ErrorScreenProps {
  message: string;
}

/** Full-screen authentication error display. */
export function ErrorScreen({ message }: ErrorScreenProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-background px-4">
      <p className="text-destructive text-center">{message}</p>
    </div>
  );
}
