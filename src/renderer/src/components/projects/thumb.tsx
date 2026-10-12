import { api } from "@/lib/api";
import { cn } from "@/components/ui/cn";

/** A version's thumbnail at 16:9 (letterboxed, never cropped), or a shimmer before there is one. */
export function Thumb({ src, className }: { src: string | null | undefined; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("overflow-hidden rounded-sm border border-border bg-letterbox", className)}>
      <div className="relative aspect-video w-full">
        {src ? <img src={api.files.url(src)} alt="" draggable={false} className="absolute inset-0 size-full object-contain" /> : <div className="shimmer absolute inset-0" />}
      </div>
    </div>
  );
}
