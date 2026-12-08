"use client";

import { useState, type FormEvent } from "react";
import type { Dictionary } from "@/i18n";
import { localeNames, locales, type Locale } from "@/i18n/config";
import { errorMessage, fieldMessage, type ApiFailure } from "@/lib/form-errors";
import { Button } from "@/components/ui/button";

export function SettingsForm({
  dict,
  locale,
  profile,
  email,
  emailVerified,
  role,
}: {
  dict: Dictionary;
  locale: Locale;
  profile: {
    displayName: string;
    username: string;
    bio: string;
    avatarUrl: string | null;
    locale: Locale;
  };
  email: string;
  emailVerified: boolean;
  role: string;
}) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [saved, setSaved] = useState(false);
  const [selectedLocale, setSelectedLocale] = useState<Locale>(profile.locale);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setFailure(null);
    setSaved(false);

    const form = new FormData(event.currentTarget);
    const nextLocale = String(form.get("locale") ?? profile.locale);

    try {
      const response = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: String(form.get("displayName") ?? ""),
          bio: String(form.get("bio") ?? ""),
          avatarUrl: String(form.get("avatarUrl") ?? ""),
          locale: nextLocale,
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

      if (nextLocale !== locale) {
        document.cookie = `wf_locale=${nextLocale}; path=/; max-age=31536000; samesite=lax`;
        window.location.assign(`/${nextLocale}/settings`);
        return;
      }

      setSaved(true);
    } catch {
      setFailure({ code: "network" });
    } finally {
      setPending(false);
    }
  }

  const banner = errorMessage(dict, failure);

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <section className="wf-card p-6">
        <h2 className="text-base font-semibold">{dict.settings.profileSection}</h2>

        {banner ? (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300"
          >
            {banner}
          </p>
        ) : null}

        {saved ? (
          <p
            role="status"
            className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
          >
            {dict.settings.saved}
          </p>
        ) : null}

        <div className="mt-4 space-y-4">
          <div>
            <label className="wf-label" htmlFor="displayName">
              {dict.settings.displayName}
            </label>
            <input
              id="displayName"
              name="displayName"
              defaultValue={profile.displayName}
              required
              minLength={2}
              maxLength={60}
              className="wf-input"
            />
            {fieldMessage(dict, failure, "displayName") ? (
              <p className="mt-1 text-xs text-rose-500">
                {fieldMessage(dict, failure, "displayName")}
              </p>
            ) : null}
          </div>

          <div>
            <label className="wf-label" htmlFor="bio">
              {dict.settings.bio}
            </label>
            <textarea
              id="bio"
              name="bio"
              defaultValue={profile.bio}
              rows={4}
              maxLength={500}
              className="wf-input resize-y"
              aria-describedby="bio-hint"
            />
            <p id="bio-hint" className="mt-1 text-xs text-muted">
              {dict.settings.bioHint}
            </p>
          </div>

          <div>
            <label className="wf-label" htmlFor="avatarUrl">
              {dict.settings.avatarUrl}
            </label>
            <input
              id="avatarUrl"
              name="avatarUrl"
              type="url"
              defaultValue={profile.avatarUrl ?? ""}
              placeholder="https://…"
              className="wf-input"
              aria-describedby="avatar-hint"
            />
            <p id="avatar-hint" className="mt-1 text-xs text-muted">
              {dict.settings.avatarUrlHint}
            </p>
            {fieldMessage(dict, failure, "avatarUrl") ? (
              <p className="mt-1 text-xs text-rose-500">
                {fieldMessage(dict, failure, "avatarUrl")}
              </p>
            ) : null}
          </div>

          <div>
            <label className="wf-label" htmlFor="locale">
              {dict.settings.locale}
            </label>
            <select
              id="locale"
              name="locale"
              value={selectedLocale}
              onChange={(event) => setSelectedLocale(event.target.value as Locale)}
              className="wf-input"
            >
              {locales.map((code) => (
                <option key={code} value={code}>
                  {localeNames[code]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Button type="submit" disabled={pending} className="mt-6">
          {pending ? dict.common.saving : dict.common.save}
        </Button>
      </section>

      <section className="wf-card p-6">
        <h2 className="text-base font-semibold">{dict.settings.accountSection}</h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="wf-label">{dict.settings.emailLabel}</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <span>{email}</span>
              <span
                className={
                  emailVerified
                    ? "rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                    : "rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300"
                }
              >
                {emailVerified ? dict.settings.emailVerified : dict.settings.emailUnverified}
              </span>
            </dd>
          </div>
          <div>
            <dt className="wf-label">{dict.auth.username}</dt>
            <dd>@{profile.username}</dd>
          </div>
          <div>
            <dt className="wf-label">{dict.settings.roleLabel}</dt>
            <dd className="capitalize">{role}</dd>
          </div>
        </dl>
      </section>
    </form>
  );
}
