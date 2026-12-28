import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { MENU, menuItemFor } from "../lib/navigation";
import { NotificationInbox } from "./NotificationInbox";
import { QuickAddDialog } from "./QuickAddDialog";
import { SettingsModal } from "./SettingsModal";
import { Wordmark } from "./Wordmark";

export function SidebarInner({
  onNavClick,
  onSettingsOpen,
  onQuickAddOpen,
}: {
  onNavClick?: () => void;
  onSettingsOpen: () => void;
  onQuickAddOpen: () => void;
}) {
  const { signOut } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const current = menuItemFor(pathname);

  return (
    <div className="flex flex-col h-full">
      {/* ── Brand ── */}
      {/* 3rem clears a typical status bar on its own; env() grows it further
          for devices that actually report a safe-area inset (notches, etc). */}
      <div className="px-5 pt-[max(3rem,env(safe-area-inset-top,0px))] pb-4">
        <Wordmark className="h-7 text-sidebar-foreground" />
      </div>

      {/* ── Quick Add ── */}
      <div className="px-3 pb-4">
        <Button
          onClick={onQuickAddOpen}
          className="w-full justify-center text-sm font-semibold rounded-xl h-10 shadow-elevated button-hover"
        >
          Quick Add
        </Button>
      </div>

      {/* ── Nav ── */}
      <nav className="flex-1 px-3 space-y-1 overflow-y-auto pb-4">
        {MENU.map((item) => {
          const isActive = item === current;
          return (
            <Link
              key={item.label}
              to={item.pages[0].href}
              onClick={onNavClick}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center px-3 rounded-xl text-base font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                isActive
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* ── Bottom ── */}
      {/* Bottom padding clears the home indicator in standalone PWA mode */}
      <div className="px-3 pt-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] border-t border-sidebar-border/50 space-y-0.5">
        <NotificationInbox />
        <Button
          variant="ghost"
          size="sm"
          onClick={onSettingsOpen}
          className="w-full justify-start text-sm text-muted-foreground hover:text-foreground hover:bg-muted/60 rounded-xl h-9 px-3 font-medium"
        >
          Settings
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={signOut}
          className="w-full justify-start text-sm text-muted-foreground hover:text-destructive hover:bg-destructive/8 rounded-xl h-9 px-3 font-medium"
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}

/** Desktop-only sidebar. Mobile navigation lives in MobileTabBar instead. */
export function Sidebar() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  return (
    <>
      <aside className="hidden md:flex print:!hidden w-[220px] flex-shrink-0 h-screen bg-sidebar border-r border-sidebar-border/70 flex-col sticky top-0">
        <SidebarInner
          onSettingsOpen={() => setSettingsOpen(true)}
          onQuickAddOpen={() => setQuickAddOpen(true)}
        />
      </aside>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
      <QuickAddDialog open={quickAddOpen} onOpenChange={setQuickAddOpen} />
    </>
  );
}
