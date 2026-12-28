import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";

export function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] px-6 text-center">
      <h1 className="font-display text-3xl font-bold text-foreground">
        This page doesn't exist
      </h1>
      <p className="text-base text-muted-foreground mt-2 mb-6 max-w-sm">
        The link may be old or mistyped. Your budgets and expenses are safe.
      </p>
      <Button asChild>
        <Link to="/">Go to Home</Link>
      </Button>
    </div>
  );
}
