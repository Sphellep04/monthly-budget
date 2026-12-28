import { cn } from "@/lib/utils";
import type { ArtName } from "../lib/categoryStyle";

/** A 3D object. Decorative: the name it illustrates is always written beside it. */
export function Art({
  name,
  className,
}: { name: ArtName; className?: string }) {
  return (
    <img
      src={`/art/${name}.webp`}
      alt=""
      width={400}
      height={400}
      decoding="async"
      draggable={false}
      className={cn("object-contain select-none", className)}
    />
  );
}

/** The object on a tile tinted with its own colour. */
export function ArtTile({
  name,
  color,
  className,
}: { name: ArtName; color?: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-2xl w-14 h-14",
        !color && "bg-muted",
        className,
      )}
      style={color ? { backgroundColor: `${color}1F` } : undefined}
    >
      <Art name={name} className="w-[86%] h-[86%]" />
    </span>
  );
}

export function PageTitle({
  title,
  sub,
  art,
}: { title: string; sub?: string; art: ArtName }) {
  return (
    <div className="flex items-center gap-3 md:gap-4 min-w-0">
      <Art name={art} className="w-16 h-16 md:w-20 md:h-20 shrink-0" />
      <div className="min-w-0">
        <h1 className="font-display text-3xl font-bold text-foreground tracking-tight leading-tight">
          {title}
        </h1>
        {sub && <p className="text-sm text-muted-foreground mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}
