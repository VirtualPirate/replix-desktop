import { ButtonLink } from "@/components/ui/button";

// Friendly replacement for a 404: missing projects, demos and unknown pages.
export function Gone({ title = "This project doesn't exist anymore", href = "/", action = "Go to projects" }: { title?: string; href?: string; action?: string }) {
  return (
    <div className="flex min-h-[calc(100dvh-var(--rx-toolbar-h))] flex-col items-center justify-center px-2xl pb-8xl text-center">
      <h1 className="text-large-title font-semibold tracking-tight">{title}</h1>
      <ButtonLink href={href} className="mt-2xl">
        {action}
      </ButtonLink>
    </div>
  );
}
