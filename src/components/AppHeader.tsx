import { Link } from "@tanstack/react-router";
import { UserRound } from "lucide-react";
import { BrandMark, Wordmark } from "@/components/BrandMark";

const links = [
  { to: "/", label: "Home" },
  { to: "/predict", label: "Predict" },
  { to: "/history", label: "History" },
  { to: "/methodology", label: "Methodology" },
  { to: "/resources", label: "Resources" },
] as const;

export function AppHeader() {
  return (
    <header className="border-b border-border bg-card/70 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
          <BrandMark className="h-7 w-7" />
          <Wordmark className="text-lg" />
        </Link>
        <nav aria-label="Main" className="flex flex-1 items-center gap-1 overflow-x-auto">
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              activeOptions={{ exact: true }}
              className="whitespace-nowrap rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              activeProps={{ className: "bg-accent text-accent-foreground font-medium" }}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <span className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex" title="Local session — no sign-in required">
          <UserRound className="h-4 w-4" aria-hidden /> Local session
        </span>
      </div>
    </header>
  );
}

export function ResearchNotice() {
  return (
    <p className="text-xs text-muted-foreground">
      For research use only. Not for clinical, diagnostic or medical decision-making.
    </p>
  );
}
