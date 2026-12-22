import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../utils/cn";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

/** The main action on a screen: a folded, corner-cut slab. */
export function FacetButton({ className, onInk = false, ...props }: ButtonProps & { onInk?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "facet px-9 py-3.5 text-xl leading-none font-semibold",
        onInk ? "on-ink" : "facet-solid",
        className,
      )}
      {...props}
    />
  );
}

export function IconButton({ label, children, className, ...props }: ButtonProps & { label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn("grid size-11 place-items-center transition-colors hover:bg-ink/12", className)}
      {...props}
    >
      <svg viewBox="0 0 24 24" className="size-7" aria-hidden="true">
        {children}
      </svg>
    </button>
  );
}

/* Icons are drawn with straight edges only. */

export const PauseIcon = () => (
  <g fill="currentColor">
    <polygon points="5,4 10,4 10,20 5,20" />
    <polygon points="14,4 19,4 19,20 14,20" />
  </g>
);

export const SoundIcon = ({ muted }: { muted: boolean }) => (
  <>
    <polygon points="2,9 6.5,9 12,4 12,20 6.5,15 2,15" fill="currentColor" />
    <polyline
      points={muted ? "15.5,9 21.5,15 18.5,12 21.5,9 15.5,15" : "15,8.5 17.5,12 15,15.5"}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="miter"
    />
    {!muted && (
      <polyline points="18.4,5.5 22,12 18.4,18.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="miter" />
    )}
  </>
);
