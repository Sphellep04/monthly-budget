import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { type FormEvent, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import {
  AUTH_BUTTON,
  AUTH_FIELD,
  AUTH_LINK,
  AuthShell,
  PasswordField,
} from "./AuthShell";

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

export function LoginPage() {
  const { signIn, signUp, isLoading, requestPasswordReset } = useAuth();
  const [mode, setMode] = useState<"sign-in" | "sign-up" | "forgot">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** Which email was just sent, if any. */
  const [sent, setSent] = useState<"reset" | "confirm" | null>(null);

  function switchMode(next: "sign-in" | "sign-up" | "forgot") {
    setMode(next);
    setError(null);
    setSent(null);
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
    <AuthShell title={sent ? "Check your email" : copy.title}>
      {sent ? (
        <div className="space-y-4">
          <p className="text-base text-muted-foreground">
            {sent === "reset"
              ? "If this address has an account, a link to set a new password is on its way to "
              : "To finish, open the link we sent to "}
            <strong className="break-words text-foreground">{email}</strong>. If
            you can't see it, look in your spam folder.
          </p>
          <button
            type="button"
            onClick={() => switchMode("sign-in")}
            className={AUTH_LINK}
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
                className={AUTH_FIELD}
              />
            </div>
            {mode !== "forgot" && (
              <div className="space-y-1.5">
                <PasswordField
                  key={mode}
                  id="password"
                  label="Password"
                  autoComplete={
                    mode === "sign-in" ? "current-password" : "new-password"
                  }
                  value={password}
                  onChange={setPassword}
                />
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
              className={AUTH_BUTTON}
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
                  className={AUTH_LINK}
                >
                  Forgot password?
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("sign-up")}
                  className={AUTH_LINK}
                >
                  Create account
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => switchMode("sign-in")}
                className={AUTH_LINK}
              >
                Back to sign in
              </button>
            )}
          </div>
        </>
      )}
    </AuthShell>
  );
}
