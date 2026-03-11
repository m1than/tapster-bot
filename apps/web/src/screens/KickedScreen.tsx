/** Shown when the server forcefully disconnected the session (multi-device conflict). */
export function KickedScreen() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-background px-4">
      <span className="text-4xl">&#x1F6AB;</span>
      <p className="text-foreground text-center font-semibold">
        Session active on another device
      </p>
      <p className="text-muted-foreground text-center text-sm">
        You can only play from one device at a time. Close the other session
        and reload.
      </p>
    </div>
  );
}
