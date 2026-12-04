/** Two interlocking links, used as the connector between cards and as the brand mark. */
export function ChainKnot({ className = "", hot = false }: { className?: string; hot?: boolean }) {
  return (
    <svg viewBox="0 0 28 44" className={className} aria-hidden="true">
      <rect
        x="5"
        y="2"
        width="18"
        height="24"
        rx="9"
        fill="none"
        strokeWidth="3.5"
        className={hot ? "stroke-molten" : "stroke-line"}
      />
      <rect x="5" y="18" width="18" height="24" rx="9" fill="none" strokeWidth="3.5" className="stroke-dim/60" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 40" className={className} aria-hidden="true">
      <g fill="none" strokeWidth="6" strokeLinecap="round">
        <rect x="4" y="8" width="30" height="24" rx="12" className="stroke-molten" />
        <rect x="30" y="8" width="30" height="24" rx="12" className="stroke-bone" />
      </g>
    </svg>
  );
}
