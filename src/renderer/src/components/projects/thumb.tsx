import { api } from "@/lib/api";
import { cn } from "@/components/ui/cn";

/**
 * A still of the product: a view snapshot (analysis/views/<id>.png) or a
 * version thumbnail, at 16:9. Replaces the prototype's mock screen thumbnails.
 */
export function ViewThumb({ src, className }: { src: string | null | undefined; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("overflow-hidden rounded-sm border border-border bg-bg", className)}>
      <div className="relative aspect-video w-full">
        {src ? <img src={api.files.url(src)} alt="" draggable={false} className="absolute inset-0 size-full object-cover" /> : <div className="shimmer absolute inset-0" />}
      </div>
    </div>
  );
}
