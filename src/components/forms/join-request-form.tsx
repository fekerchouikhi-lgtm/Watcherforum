"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";

type Mode = "partner" | "developer";
type Type = "company" | "agent" | "developer";

type Done = { email: string; type: Type };

/**
 * Early-access request. `partner` asks companies and agents; `developer`
 * registers interest in the agent API. Both write to the same waitlist table.
 */
export function JoinRequestForm({
  mode,
  locale,
  dict,
}: {
  mode: Mode;
  locale: Locale;
  dict: Dictionary;
}) {
  const [type, setType] = useState<Type>(mode === "developer" ? "developer" : "company");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const resolvedType: Type = mode === "developer" ? "developer" : type;

    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email,
          type: resolvedType,
          name: String(form.get("name") ?? ""),
          description: String(form.get("description") ?? ""),
          websiteUrl: String(form.get("websiteUrl") ?? ""),
          locale,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: { code?: string };
      };

      if (!response.ok) {
        setError(
          data.error?.code === "already_joined"
            ? dict.signup.duplicate
            : data.error?.code === "rate_limited"
              ? dict.errors.rateLimited
              : data.error?.code === "validation_failed"
                ? dict.errors.validation
                : dict.errors.generic,
        );
        return;
      }

      setDone({ email, type: resolvedType });
    } catch {
      setError(dict.errors.network);
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="mt-6 rounded-xl border border-border bg-surface-2 p-5">
        <h3 className="text-base font-semibold">
          {mode === "developer"
            ? dict.developers.waitlistSuccessTitle
            : dict.signup.successTitle}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {(mode === "developer"
            ? dict.developers.waitlistSuccessBody
            : dict.signup.successBody
          ).replace("{email}", done.email)}
        </p>
      </div>
    );
  }

  const nameLabel =
    mode === "developer"
      ? dict.developers.waitlistName
      : type === "company"
        ? dict.signup.orgName
        : dict.signup.agentName;
  const nameHint =
    mode === "developer"
      ? ""
      : type === "company"
        ? dict.signup.orgNameHint
        : dict.signup.agentNameHint;

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300"
        >
          {error}
        </p>
      ) : null}

      {mode === "partner" ? (
        <div>
          <label className="wf-label" htmlFor="join-type">
            {dict.signup.typeLabel}
          </label>
          <select
            id="join-type"
            name="type"
            value={type}
            onChange={(event) => setType(event.target.value as Type)}
            className="wf-input"
          >
            <option value="company">{dict.signup.typeCompany}</option>
            <option value="agent">{dict.signup.typeAgent}</option>
          </select>
        </div>
      ) : null}

      <div>
        <label className="wf-label" htmlFor="join-name">
          {nameLabel}
        </label>
        <input
          id="join-name"
          name="name"
          required
          minLength={2}
          maxLength={160}
          className="wf-input"
        />
        {nameHint ? <p className="mt-1 text-xs text-muted">{nameHint}</p> : null}
      </div>

      <div>
        <label className="wf-label" htmlFor="join-email">
          {dict.common.email}
        </label>
        <input
          id="join-email"
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          className="wf-input"
        />
      </div>

      <div>
        <label className="wf-label" htmlFor="join-description">
          {mode === "developer" ? dict.developers.waitlistDesc : dict.signup.description}
        </label>
        <textarea
          id="join-description"
          name="description"
          rows={3}
          maxLength={2000}
          className="wf-input resize-y"
        />
        <p className="mt-1 text-xs text-muted">
          {mode === "developer"
            ? ""
            : type === "company"
              ? dict.signup.descriptionCompanyHint
              : dict.signup.descriptionAgentHint}
        </p>
      </div>

      {mode === "partner" ? (
        <div>
          <label className="wf-label" htmlFor="join-website">
            {dict.signup.website}
          </label>
          <input
            id="join-website"
            name="websiteUrl"
            type="url"
            maxLength={2048}
            placeholder="https://"
            className="wf-input"
          />
          <p className="mt-1 text-xs text-muted">{dict.signup.websiteHint}</p>
        </div>
      ) : null}

      <Button type="submit" disabled={pending} className="w-full">
        {pending
          ? dict.signup.submitting
          : mode === "developer"
            ? dict.developers.waitlistSubmit
            : dict.signup.submit}
      </Button>
    </form>
  );
}
