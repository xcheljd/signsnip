import { ImageOffIcon } from "lucide-react";
import * as api from "../api";
import { logoThumb } from "../logoThumb";
import { cn } from "@/lib/utils";

/** A batch row's logo thumbnail, or a same-size "no logo" box when the brand has none or was deleted (nothing is requested then). */
export function RowLogo({ brand, className = "h-5 w-12" }: { brand: api.BrandWithLogo | undefined; className?: string }) {
  const t = logoThumb(brand);
  if (t) return <img className={cn("shrink-0 rounded-sm bg-paper object-contain px-0.5", className)} src={api.logoUrl(t.id, t.version)} alt="" />;
  return (
    <span data-slot="logo-placeholder" title="No logo" aria-hidden
      className={cn("flex shrink-0 items-center justify-center rounded-sm border border-dashed text-muted-foreground", className)}>
      <ImageOffIcon className="size-3.5" />
    </span>
  );
}
