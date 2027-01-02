import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { authErrorMessage } from "../lib/authError";
import { setMonthStart } from "../lib/payMonth";
import { clearPersistedQueries } from "../lib/queryPersister";
import { openedFromResetLink, supabase } from "../lib/supabaseClient";

interface AuthContextValue {
  session: Session | null;
  userId: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  /** True while the session comes from a password-recovery email link, before a new password is set. */
  isPasswordRecovery: boolean;
  signIn: (
    email: string,
    password: string,
  ) => Promise<{ error: string | null }>;
  signUp: (
    email: string,
    password: string,
  ) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  deleteAccount: () => Promise<{ error: string | null }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const lastUserId = useRef<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] =
    useState(openedFromResetLink);

  useEffect(() => {
    // Synced figures are kept on the device so the app opens offline. They
    // belong to one person, so they go as soon as that person signs out or
    // somebody else signs in.
    function forgetPreviousUser(event: string, next: Session | null) {
      const nextId = next?.user.id ?? null;
      const switched =
        lastUserId.current != null &&
        nextId != null &&
        lastUserId.current !== nextId;
      if (event === "SIGNED_OUT" || switched) {
        queryClient.clear();
        setMonthStart(1);
        clearPersistedQueries().catch(() => {});
      }
      lastUserId.current = nextId;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setIsInitializing(false);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        forgetPreviousUser(event, nextSession);
        setSession(nextSession);
        // Supabase signs the user into a temporary session when they follow
        // a password-reset email link. Track that distinctly so the app can
        // route them to "set a new password" instead of straight into data
        // they didn't intend to unlock this session for.
        if (event === "PASSWORD_RECOVERY") {
          setIsPasswordRecovery(true);
        } else if (event === "SIGNED_OUT") {
          setIsPasswordRecovery(false);
        }
      },
    );

    return () => subscription.subscription.unsubscribe();
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      userId: session?.user.id ?? null,
      isAuthenticated: !!session,
      isLoading: isInitializing,
      isPasswordRecovery,
      signIn: async (email, password) => {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        return { error: authErrorMessage(error) };
      },
      signUp: async (email, password) => {
        const { error } = await supabase.auth.signUp({ email, password });
        return { error: authErrorMessage(error) };
      },
      signOut: async () => {
        const { error } = await supabase.auth.signOut();
        // Offline, Supabase keeps the session, so say so rather than do nothing.
        if (error) {
          toast.error("Couldn't sign out", {
            description: "Check your connection and try again.",
          });
        }
      },
      requestPasswordReset: async (email) => {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        return { error: authErrorMessage(error) };
      },
      updatePassword: async (newPassword) => {
        const { error } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (!error) setIsPasswordRecovery(false);
        return { error: authErrorMessage(error) };
      },
      deleteAccount: async () => {
        // Runs server-side (supabase/functions/delete-account) because
        // deleting the auth user requires the service-role key, which must
        // never be shipped to the browser. Row deletion cascades from that.
        const { error } = await supabase.functions.invoke("delete-account");
        if (!error) await supabase.auth.signOut();
        return { error: authErrorMessage(error) };
      },
    }),
    [session, isInitializing, isPasswordRecovery],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
