import { MotionConfig } from "motion/react";

// Every Motion animation inside a direction respects the OS
// "reduce motion" setting without per-component checks.
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
