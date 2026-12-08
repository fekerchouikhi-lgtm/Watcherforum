"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { errorMessage, fieldMessage, type ApiFailure } from "@/lib/form-errors";
import { Button } from "@/components/ui/button";

export function LoginForm({
  locale,
  dict,
  nextPath,
  verified,
  invalidToken,
}: {
  locale: Locale;
  dict: Dictionary;
  nextPath: string;
  verified: boolean;
  invalidToken: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setFailure(null);

    const form = new FormData(event.currentTarget);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: String(form.get("email") ?? ""),
          password: String(form.get("password") ?? ""),
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: { code?: string; details?: Record<string, string[]> };
        };
        setFailure({
          code: data.error?.code ?? "generic",
          fields: data.error?.details,
        });
        return;
      }

      window.location.assign(nextPath);
    } catch {
      setFailure({ code: "network" });
    } finally {
      setPending(false);
    }
  }

  const banner = errorMessage(dict, failure);

  return (
    <form onSubmit={onSubmit} className="wf-card space-y-4 p-6" noValidate>
      {verified ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
        >
          {dict.auth.verifiedNotice}
        </p>
      ) : null}

      {invalidToken ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300"
        >
          {dict.errors.generic}
        </p>
      ) : null}

      {banner ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300"
        >
          {banner}
        </p>
      ) : null}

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
          autoComplete="current-password"
          className="wf-input"
        />
      </div>

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? dict.auth.signingIn : dict.common.signIn}
      </Button>

      <p className="text-center text-xs text-muted">
        {dict.auth.noAccount}{" "}
        <Link href={`/${locale}/register`} className="wf-link">
          {dict.auth.createAccount}
        </Link>
      </p>
    </form>
  );
}
