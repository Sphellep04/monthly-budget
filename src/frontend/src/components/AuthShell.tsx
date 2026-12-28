import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EyeIcon, EyeSlashIcon } from "@phosphor-icons/react";
import { type ReactNode, useEffect, useState } from "react";
import { Wordmark } from "./Wordmark";

export const AUTH_FIELD =
  "h-[3.25rem] rounded-2xl border-border bg-muted/60 px-4 text-base shadow-none";
export const AUTH_LINK =
  "min-h-11 text-base font-semibold text-primary hover:underline underline-offset-4";
export const AUTH_BUTTON =
  "!mt-6 h-[3.25rem] w-full rounded-2xl text-base font-semibold";

/** The pages seen before the app opens: artwork, with a sheet for the form. */
export function AuthShell({
  title,
  children,
}: { title: string; children: ReactNode }) {
  // iPhones colour the strip behind the clock from the page's background,
  // which is black in dark mode.
  useEffect(() => {
    const { style } = document.body;
    style.backgroundColor = "#033F29";
    return () => {
      style.backgroundColor = "";
    };
  }, []);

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
            {title}
          </h2>
          {children}
        </div>
      </main>
    </div>
  );
}

export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
}) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeSlashIcon : EyeIcon;
  return (
    <>
      <Label htmlFor={id} className="text-base font-medium">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          required
          minLength={6}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${AUTH_FIELD} pr-14`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-0 flex w-14 items-center justify-center rounded-2xl text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon className="h-6 w-6" />
        </button>
      </div>
    </>
  );
}
