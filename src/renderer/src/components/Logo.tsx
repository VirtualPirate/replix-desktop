import { cn } from "@/components/ui/cn";

// Replix mark: the front frame is an R whose leg kicks out through its bottom-right corner; one back frame at 40%
// keeps the stack.
export function LogoMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true" className={cn("shrink-0", className)}>
      <path fill="currentColor" opacity=".4" d="M9 3H27A6 6 0 0 1 33 9H15A6 6 0 0 0 9 15V30A6 6 0 0 1 3 24V9A6 6 0 0 1 9 3Z" />
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M15 9H33A6 6 0 0 1 39 15V21A6 6 0 0 1 33 27L45 45H36L24 27H18V36H15A6 6 0 0 1 9 30V15A6 6 0 0 1 15 9ZM18 15H27A3 3 0 0 1 27 21H18Z"
      />
    </svg>
  );
}

const sizes = {
  sm: { mark: 20, text: "text-md" },
  md: { mark: 24, text: "text-lg" },
} as const;

/** Mark + wordmark. sm 20/16px, md 24/18px. */
export function Logo({ size = "md", className }: { size?: keyof typeof sizes; className?: string }) {
  const s = sizes[size];
  return (
    <span className={cn("inline-flex items-center gap-sm text-text", className)} translate="no">
      <LogoMark size={s.mark} />
      <span className={cn("font-semibold tracking-logo", s.text)}>Replix</span>
    </span>
  );
}
