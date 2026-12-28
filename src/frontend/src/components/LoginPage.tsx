import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { EyeIcon, EyeSlashIcon } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { Wordmark } from "./Wordmark";

const COPY = {
  "sign-in": { title: "Welcome back", action: "Sign in", busy: "Signing in…" },
  "sign-up": {
    title: "Create your account",
    action: "Create account",
    busy: "Creating account…",
  },
  forgot: {
    title: "Reset your password",
    action: "Send reset link",
    busy: "Sending…",
  },
};

const FIELD =
  "h-[3.25rem] rounded-2xl border-border bg-muted/60 px-4 text-base shadow-none";
const LINK =
  "min-h-11 text-base font-semibold text-primary hover:underline underline-offset-4";

export function LoginPage() {
  const { signIn, signUp, isLoading, requestPasswordReset } = useAuth();
  const [mode, setMode] = useState<"sign-in" | "sign-up" | "forgot">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  /** Which email was just sent, if any. */
  const [sent, setSent] = useState<"reset" | "confirm" | null>(null);

  function switchMode(next: "sign-in" | "sign-up" | "forgot") {
    setMode(next);
    setError(null);
    setSent(null);
    setShowPassword(false);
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
        setSent("reset");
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
    } else if (mode === "sign-up") {
      // Only seen when the address has to be confirmed first. Otherwise the
      // new account is already signed in and this page is gone.
      setSent("confirm");
    }
  }

  const copy = COPY[mode];

  return (
    <div className="theme-light relative isolate flex min-h-dvh flex-col overflow-hidden bg-[#033F29] lg:flex-row lg:items-center lg:justify-between lg:gap-10 lg:px-[6vw] lg:py-10">
      <div className="relative -z-10 min-h-[19rem] flex-1 px-7 pt-[max(2.5rem,env(safe-area-inset-top,0px))] text-white lg:static lg:min-h-0 lg:self-stretch lg:p-0">
        <img
          src="/art/hero.webp"
          alt=""
          width={1100}
          height={1270}
          className="absolute -z-10 -bottom-44 right-0 w-[118%] max-w-none min-[480px]:-bottom-72 min-[480px]:w-full lg:-bottom-[29vw] lg:left-0 lg:w-screen [mask-image:linear-gradient(to_bottom,transparent,black_25%)] select-none"
          draggable={false}
        />
        <Wordmark className="h-[2.1rem] lg:h-11" />
        <h1 className="mt-7 max-w-[20rem] font-display text-[2.6rem] font-bold leading-[1.05] tracking-[-0.035em] lg:mt-8 lg:max-w-lg lg:text-6xl">
          Know where every dollar goes.
        </h1>
      </div>

      <main className="rounded-t-[2.25rem] bg-card px-6 pt-8 pb-[max(1.75rem,env(safe-area-inset-bottom,0px))] lg:w-[27rem] lg:shrink-0 lg:rounded-[2.25rem] lg:p-10 lg:shadow-premium">
        <div className="mx-auto w-full max-w-md space-y-6">
          <h2 className="font-display text-[1.75rem] font-bold leading-tight tracking-tight text-foreground">
            {sent ? "Check your email" : copy.title}
          </h2>

          {sent ? (
            <div className="space-y-4">
              <p className="text-base text-muted-foreground">
                {sent === "reset"
                  ? "If this address has an account, a link to set a new password is on its way to "
                  : "To finish, open the link we sent to "}
                <strong className="break-words text-foreground">{email}</strong>
                . If you can't see it, look in your spam folder.
              </p>
              <button
                type="button"
                onClick={() => switchMode("sign-in")}
                className={LINK}
              >
                Back to sign in
              </button>
            </div>
          ) : (
            <>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="email" className="text-base font-medium">
                    Email
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={FIELD}
                  />
                </div>
                {mode !== "forgot" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="password" className="text-base font-medium">
                      Password
                    </Label>
                    <div className="relative">
                      <Input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete={
                          mode === "sign-in"
                            ? "current-password"
                            : "new-password"
                        }
                        autoCapitalize="none"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`${FIELD} pr-14`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                        className="absolute inset-y-0 right-0 flex w-14 items-center justify-center rounded-2xl text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {showPassword ? (
                          <EyeSlashIcon className="h-6 w-6" />
                        ) : (
                          <EyeIcon className="h-6 w-6" />
                        )}
                      </button>
                    </div>
                    {mode === "sign-up" && (
                      <p className="text-sm text-muted-foreground">
                        At least 6 characters
                      </p>
                    )}
                  </div>
                )}

                {error && (
                  <p role="alert" className="text-base text-destructive">
                    {error}
                  </p>
                )}

                <Button
                  type="submit"
                  className="!mt-6 h-[3.25rem] w-full rounded-2xl text-base font-semibold"
                  disabled={isLoading || submitting}
                >
                  {submitting && <Spinner className="h-5 w-5 shrink-0" />}
                  {submitting ? copy.busy : copy.action}
                </Button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-x-6">
                {mode === "sign-in" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className={LINK}
                    >
                      Forgot password?
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode("sign-up")}
                      className={LINK}
                    >
                      Create account
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => switchMode("sign-in")}
                    className={LINK}
                  >
                    Back to sign in
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
