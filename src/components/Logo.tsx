/** `moon` : lune seule et « Night » en couleur, le logo de la V5.2. */
export function Logo({ className = "", moon = false }: { className?: string; moon?: boolean }) {
  if (moon) {
    return (
      <span className="gn-moon">
        <svg viewBox="0 0 64 64" fill="currentColor" aria-hidden="true"><path d="M49 44A24 24 0 0 1 21 9A27 27 0 1 0 55 42Z" /></svg>
        <span>Game<b>Night</b></span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-2 font-semibold tracking-tight text-foreground ${className}`}
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-accent-foreground">
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className="h-4 w-4"
          aria-hidden="true"
        >
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      </span>
      GameNight
    </span>
  );
}
