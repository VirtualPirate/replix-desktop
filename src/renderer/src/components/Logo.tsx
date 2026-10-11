import { useId } from "react";
import { cn } from "@/components/ui/cn";

// Replix mark: three stacked frames, the front one with a play cut-out.
export function LogoMark({ size = 24, className }: { size?: number; className?: string }) {
  const maskId = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true" className={cn("shrink-0", className)}>
      <mask id={maskId}>
        <rect x="0" y="0" width="48" height="48" fill="white" />
        <polygon points="27,24 27,34 35,29" fill="black" />
      </mask>
      <rect x="4" y="4" width="28" height="22" rx="5" fill="currentColor" opacity="0.28" />
      <rect x="10" y="11" width="28" height="22" rx="5" fill="currentColor" opacity="0.58" />
      <rect x="16" y="18" width="28" height="22" rx="5" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  );
}

const sizes = {
  sm: { mark: 20, text: "text-md" },
  md: { mark: 24, text: "text-lg" },
  lg: { mark: 32, text: "text-title" },
} as const;

/** Mark + wordmark. sm 20/16px, md 24/18px, lg 32/24px. */
export function Logo({ size = "md", className }: { size?: keyof typeof sizes; className?: string }) {
  const s = sizes[size];
  return (
    <span className={cn("inline-flex items-center gap-sm text-text", className)} translate="no">
      <LogoMark size={s.mark} />
      <span className={cn("font-semibold tracking-logo", s.text)}>Replix</span>
    </span>
  );
}
