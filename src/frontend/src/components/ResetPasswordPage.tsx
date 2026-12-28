import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { AUTH_BUTTON, AuthShell, PasswordField } from "./AuthShell";

export function ResetPasswordPage() {
  const { isAuthenticated, isPasswordRecovery, isLoading, updatePassword } =
    useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The two passwords don't match.");
      return;
    }
    setSubmitting(true);
    const { error: updateError } = await updatePassword(password);
    setSubmitting(false);
    if (updateError) {
      setError(updateError);
      return;
    }
    setDone(true);
    setTimeout(() => navigate({ to: "/" }), 1500);
  }

  // Saving ends the recovery session, so this has to be checked first.
  if (done) {
    return (
      <AuthShell title="Password updated">
        <p className="text-base text-muted-foreground">
          You're signed in. Taking you to BudgetWise…
        </p>
      </AuthShell>
    );
  }

  if (isLoading) {
    return (
      <AuthShell title="Set a new password">
        <div className="flex justify-center py-10">
          <Spinner className="h-7 w-7" />
        </div>
      </AuthShell>
    );
  }

  if (!isPasswordRecovery || !isAuthenticated) {
    return (
      <AuthShell title="This link has expired">
        <p className="text-base text-muted-foreground">
          Reset links only work once, and for a short time. Go back and tap
          "Forgot password?" to get a new one.
        </p>
        <Button className={AUTH_BUTTON} onClick={() => navigate({ to: "/" })}>
          Back to sign in
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Set a new password">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <PasswordField
            id="new-password"
            label="New password"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
          />
          <p className="text-sm text-muted-foreground">At least 6 characters</p>
        </div>
        <div className="space-y-1.5">
          <PasswordField
            id="confirm-password"
            label="Type it again"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={setConfirmPassword}
          />
        </div>
        {error && (
          <p role="alert" className="text-base text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className={AUTH_BUTTON} disabled={submitting}>
          {submitting && <Spinner className="h-5 w-5 shrink-0" />}
          {submitting ? "Saving…" : "Save password"}
        </Button>
      </form>
    </AuthShell>
  );
}
