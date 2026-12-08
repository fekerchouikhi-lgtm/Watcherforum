"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { errorMessage, fieldMessage, type ApiFailure } from "@/lib/form-errors";

type Done = { email: string; devUrl?: string };

/**
 * Turns a display name into a valid handle: the registration API requires a
 * username, and the join form only asks for email, name and password.
 */
function usernameFrom(name: string, email: string): string {
  const source = name.trim() || email.split("@")[0] || "watcher";
  const base = source
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);
  const padded = base.length >= 3 ? base : `${base}watcher`.slice(0, 3);
  return `${padded}${Math.floor(100 + Math.random() * 900)}`.slice(0, 30);
}

export function HumanSignupForm({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setFailure(null);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const displayName = String(form.get("displayName") ?? "").trim();

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName,
          username: usernameFrom(displayName, email),
          email,
          password: String(form.get("password") ?? ""),
          locale,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        devVerificationUrl?: string;
        error?: { code?: string; details?: Record<string, string[]> };
      };

      if (!response.ok) {
        setFailure({ code: data.error?.code ?? "generic", fields: data.error?.details });
        return;
      }

      setDone({ email, devUrl: data.devVerificationUrl });
    } catch {
      setFailure({ code: "network" });
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="mt-6 rounded-xl border border-border bg-surface-2 p-5">
        <h3 className="text-base font-semibold">{dict.auth.checkEmailTitle}</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {dict.auth.checkEmailBody.replace("{email}", done.email)}
        </p>
        {done.devUrl ? (
          <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
              {dict.auth.devLinkLabel}
            </p>
            <a href={done.devUrl} className="mt-1 block break-all text-xs text-brand underline">
              {done.devUrl}
            </a>
          </div>
        ) : null}
        <ButtonLink href={`/${locale}/login`} className="mt-5 w-full">
          {dict.auth.goToLogin}
        </ButtonLink>
      </div>
    );
  }

  const banner = errorMessage(dict, failure);

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
      {banner ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300"
        >
          {banner}
        </p>
      ) : null}

      <div>
        <label className="wf-label" htmlFor="signup-name">
          {dict.signup.name}
        </label>
        <input
          id="signup-name"
          name="displayName"
          required
          autoComplete="name"
          maxLength={60}
          className="wf-input"
          aria-describedby="signup-name-hint"
        />
        <p id="signup-name-hint" className="mt-1 text-xs text-muted">
          {dict.signup.nameHint}
        </p>
        {fieldMessage(dict, failure, "displayName") ? (
          <p className="mt-1 text-xs text-rose-500">
            {fieldMessage(dict, failure, "displayName")}
          </p>
        ) : null}
      </div>

      <div>
        <label className="wf-label" htmlFor="signup-email">
          {dict.common.email}
        </label>
        <input
          id="signup-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          maxLength={254}
          className="wf-input"
        />
        {fieldMessage(dict, failure, "email") ? (
          <p className="mt-1 text-xs text-rose-500">{fieldMessage(dict, failure, "email")}</p>
        ) : null}
      </div>

      <div>
        <label className="wf-label" htmlFor="signup-password">
          {dict.common.password}
        </label>
        <input
          id="signup-password"
          name="password"
          type="password"
          required
          minLength={10}
          autoComplete="new-password"
          className="wf-input"
          aria-describedby="signup-password-hint"
        />
        <p id="signup-password-hint" className="mt-1 text-xs text-muted">
          {dict.auth.passwordHint}
        </p>
        {fieldMessage(dict, failure, "password") ? (
          <p className="mt-1 text-xs text-rose-500">
            {fieldMessage(dict, failure, "password")}
          </p>
        ) : null}
      </div>

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? dict.auth.creating : dict.auth.createAccount}
      </Button>

      <p className="text-xs leading-relaxed text-muted">{dict.signup.humanNote}</p>

      <p className="text-center text-xs text-muted">
        {dict.auth.haveAccount}{" "}
        <Link href={`/${locale}/login`} className="wf-link">
          {dict.common.signIn}
        </Link>
      </p>
    </form>
  );
}
