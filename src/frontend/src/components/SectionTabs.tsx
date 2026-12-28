import { cn } from "@/lib/utils";
import { Link, useRouterState } from "@tanstack/react-router";
import { menuItemFor } from "../lib/navigation";

/** Switches between the related pages that share one menu item. */
export function SectionTabs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const item = menuItemFor(pathname);
  // Only on the pages themselves, not on something opened from one.
  if (
    !item ||
    item.pages.length < 2 ||
    !item.pages.some((p) => p.href === pathname)
  )
    return null;

  return (
    <nav
      aria-label={item.label}
      className="print:hidden px-4 md:px-6 pt-2 border-b border-border"
    >
      <div className="mx-auto flex max-w-5xl gap-5 sm:gap-7">
        {item.pages.map((page) => {
          const isActive = page.href === pathname;
          return (
            <Link
              key={page.href}
              to={page.href}
              replace
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "-mb-px flex h-12 items-center whitespace-nowrap border-b-[3px] text-base font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "border-primary font-semibold text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {page.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
