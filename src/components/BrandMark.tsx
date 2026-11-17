import { cn } from "@/lib/utils";

/** AbsorbIQ molecular-orbit mark: nucleus, two crossed orbits, two bonded electrons. */
export function BrandMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("text-primary", className)} fill="none" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <ellipse cx="16" cy="16" rx="13" ry="5.6" stroke="currentColor" strokeWidth="1.5" transform="rotate(-30 16 16)" />
      <ellipse cx="16" cy="16" rx="13" ry="5.6" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.55" transform="rotate(30 16 16)" />
      <circle cx="16" cy="16" r="3.4" fill="currentColor" />
      <circle cx="26.4" cy="9.9" r="1.9" fill="currentColor" />
      <circle cx="5.6" cy="9.9" r="1.5" fill="currentColor" fillOpacity="0.55" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-serif font-semibold tracking-tight text-foreground", className)}>
      Absorb<span className="text-primary">IQ</span>
    </span>
  );
}
