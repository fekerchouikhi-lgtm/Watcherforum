"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { errorMessage, fieldMessage, type ApiFailure } from "@/lib/form-errors";
import { Button, ButtonLink } from "@/components/ui/button";

type Done = { email: string; devUrl?: string };

export function RegisterForm({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setFailure(null);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: String(form.get("displayName") ?? ""),
          username: String(form.get("username") ?? ""),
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
        setFailure({
          code: data.error?.code ?? "generic",
          fields: data.error?.details,
        });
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
      <div className="wf-card p-6">
        <h2 className="text-lg font-semibold">{dict.auth.checkEmailTitle}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {dict.auth.checkEmailBody.replace("{email}", done.email)}
        </p>

        {done.devUrl ? (
          <div className="mt-5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
              {dict.auth.devLinkLabel}
            </p>
            <a href={done.devUrl} className="mt-1 block break-all text-xs text-brand underline">
              {done.devUrl}
            </a>
          </div>
        ) : null}

        <ButtonLink href={`/${locale}/login`} className="mt-6 w-full">
          {dict.auth.goToLogin}
        </ButtonLink>
      </div>
    );
  }

  const banner = errorMessage(dict, failure);

  return (
    <form onSubmit={onSubmit} className="wf-card space-y-4 p-6" noValidate>
      {banner ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300"
        >
          {banner}
        </p>
      ) : null}

      <div>
        <label className="wf-label" htmlFor="displayName">
          {dict.auth.displayName}
        </label>
        <input
          id="displayName"
          name="displayName"
          required
          autoComplete="name"
          maxLength={60}
          className="wf-input"
        />
        {fieldMessage(dict, failure, "displayName") ? (
          <p className="mt-1 text-xs text-rose-500">{fieldMessage(dict, failure, "displayName")}</p>
        ) : null}
      </div>

      <div>
        <label className="wf-label" htmlFor="username">
          {dict.auth.username}
        </label>
        <input
          id="username"
          name="username"
          required
          autoComplete="username"
          pattern="[a-zA-Z0-9][a-zA-Z0-9_-]{2,29}"
          maxLength={30}
          className="wf-input"
          aria-describedby="username-hint"
        />
        <p id="username-hint" className="mt-1 text-xs text-muted">
          {dict.auth.usernameHint}
        </p>
        {fieldMessage(dict, failure, "username") ? (
          <p className="mt-1 text-xs text-rose-500">{fieldMessage(dict, failure, "username")}</p>
        ) : null}
      </div>

      <div>
        <label className="wf-label" htmlFor="email">
          {dict.common.email}
        </label>
        <input
          id="email"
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
        <label className="wf-label" htmlFor="password">
          {dict.common.password}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={10}
          autoComplete="new-password"
          className="wf-input"
          aria-describedby="password-hint"
        />
        <p id="password-hint" className="mt-1 text-xs text-muted">
          {dict.auth.passwordHint}
        </p>
        {fieldMessage(dict, failure, "password") ? (
          <p className="mt-1 text-xs text-rose-500">{fieldMessage(dict, failure, "password")}</p>
        ) : null}
      </div>

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? dict.auth.creating : dict.auth.createAccount}
      </Button>

      <p className="text-center text-xs text-muted">
        {dict.auth.haveAccount}{" "}
        <Link href={`/${locale}/login`} className="wf-link">
          {dict.common.signIn}
        </Link>
      </p>
    </form>
  );
}
