import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { type FormEvent, useState } from "react";
import { useAuth } from "../hooks/useAuth";

export function LoginPage() {
  const { signIn, signUp, isLoading, requestPasswordReset } = useAuth();
  const [mode, setMode] = useState<"sign-in" | "sign-up" | "forgot">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  function switchMode(next: "sign-in" | "sign-up" | "forgot") {
    setMode(next);
    setError(null);
    setResetSent(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (mode === "forgot") {
      setSubmitting(true);
      const { error: resetError } = await requestPasswordReset(email);
      setSubmitting(false);
      if (resetError) {
        setError(resetError);
      } else {
        setResetSent(true);
      }
      return;
    }

    setSubmitting(true);
    const { error: authError } =
      mode === "sign-in"
        ? await signIn(email, password)
        : await signUp(email, password);
    setSubmitting(false);
    if (authError) {
      setError(authError);
    }
  }

  return (
    <div className="theme-light min-h-screen flex flex-col md:flex-row bg-background">
      <div className="relative isolate overflow-hidden bg-[#033F29] text-white rounded-b-[2.5rem] md:rounded-none px-7 pt-[max(2.5rem,env(safe-area-inset-top,0px))] pb-44 md:w-[46%] md:px-12 md:py-14">
        <img
          src="/art/hero.webp"
          alt=""
          width={1100}
          height={1270}
          className="absolute -z-10 -bottom-32 right-0 w-[118%] max-w-none min-[480px]:w-[80%] min-[480px]:-bottom-56 min-[480px]:[mask-image:linear-gradient(to_right,transparent,black_35%)] md:[mask-image:none] md:-bottom-10 md:w-[130%] select-none"
          draggable={false}
        />
        <p className="font-display text-lg font-semibold">BudgetWise</p>
        <h1 className="font-display text-4xl md:text-5xl font-bold tracking-[-0.03em] leading-[1.08] mt-6 max-w-sm">
          Know where every dollar goes.
        </h1>
      </div>

      {/* ── Sign-in form ── */}
      <div className="flex-1 flex items-start md:items-center justify-center px-6 pt-8 pb-[max(2.5rem,env(safe-area-inset-bottom,0px))]">
        <div className="w-full max-w-sm flex flex-col gap-6">
          <h2 className="font-display text-2xl font-bold text-foreground tracking-tight">
            {mode === "sign-in"
              ? "Sign in"
              : mode === "sign-up"
                ? "Create your account"
                : "Reset your password"}
          </h2>

          {mode === "forgot" && resetSent ? (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground leading-relaxed">
                If an account exists for <strong>{email}</strong>, a reset link
                is on its way. Check your inbox (and spam folder).
              </p>
              <button
                type="button"
                onClick={() => switchMode("sign-in")}
                className="text-xs font-medium text-muted-foreground hover:text-primary transition-colors text-left"
              >
                Back to sign in
              </button>
            </div>
          ) : (
            <>
              <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="email" className="text-xs font-medium">
                    Email
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
                {mode !== "forgot" && (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="password" className="text-xs font-medium">
                        Password
                      </Label>
                      {mode === "sign-in" && (
                        <button
                          type="button"
                          onClick={() => switchMode("forgot")}
                          className="text-xs font-medium text-muted-foreground hover:text-primary transition-colors"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <Input
                      id="password"
                      type="password"
                      autoComplete={
                        mode === "sign-in" ? "current-password" : "new-password"
                      }
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  </div>
                )}

                {error && (
                  <p
                    role="alert"
                    className="text-xs text-destructive leading-relaxed"
                  >
                    {error}
                  </p>
                )}

                <Button
                  type="submit"
                  size="lg"
                  className={cn(
                    "w-full font-semibold text-sm h-12 rounded-md mt-1",
                    "bg-primary hover:bg-primary/90 text-primary-foreground",
                  )}
                  disabled={isLoading || submitting}
                >
                  {submitting ? (
                    <>
                      <Spinner className="w-4 h-4 flex-shrink-0" />
                      <span>
                        {mode === "sign-in"
                          ? "Signing in…"
                          : mode === "sign-up"
                            ? "Signing up…"
                            : "Sending…"}
                      </span>
                    </>
                  ) : (
                    <span>
                      {mode === "sign-in"
                        ? "Sign in"
                        : mode === "sign-up"
                          ? "Create account"
                          : "Send reset link"}
                    </span>
                  )}
                </Button>
              </form>

              <button
                type="button"
                onClick={() =>
                  switchMode(mode === "sign-up" ? "sign-in" : "sign-up")
                }
                className="text-xs font-medium text-muted-foreground hover:text-primary transition-colors text-left"
              >
                {mode === "sign-up"
                  ? "Already have an account? Sign in"
                  : mode === "forgot"
                    ? "Back to sign in"
                    : "New here? Create an account"}
              </button>
            </>
          )}

          <p className="text-xs text-muted-foreground md:hidden">
            © {new Date().getFullYear()} BudgetWise
          </p>
        </div>
      </div>
    </div>
  );
}
