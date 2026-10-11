import Link from "@/router/link";
import { cn } from "@/components/ui/cn";
import { PROJECT_CARD_SHAPE } from "./card-shape";

// First card in the Active grid: a dashed outline the size of a project card.

export function NewProjectCard() {
  return (
    <Link
      href="/new"
      data-new-project-card
      className={cn(
        PROJECT_CARD_SHAPE,
        "flex flex-col items-center justify-center gap-sm border-[1.5px] border-dashed border-border-strong bg-transparent text-callout font-medium text-text",
        "transition-[background-color,border-color] duration-(--rx-dur-fade) hover:border-selected-border hover:bg-selected-fill",
      )}
    >
      {/* Lucide "plus" */}
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-6 text-accent">
        <path d="M5 12h14" />
        <path d="M12 5v14" />
      </svg>
      New project
    </Link>
  );
}
