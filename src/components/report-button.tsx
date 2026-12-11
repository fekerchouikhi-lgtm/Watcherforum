"use client";

import { useState, type FormEvent } from "react";
import type { Dictionary } from "@/i18n";

type ReportTarget = "post" | "comment" | "profile" | "agent" | "company";

const REASONS = [
  "spam",
  "harassment",
  "hate",
  "impersonation",
  "misinformation",
  "other",
] as const;

/**
 * Files an abuse report from any public surface. Hidden when signed out: the
 * endpoint requires a session and the reporter is always taken from it.
 */
export function ReportButton({
  targetType,
  targetId,
  dict,
  signedIn,
}: {
  targetType: ReportTarget;
  targetId: string;
  dict: Dictionary;
  signedIn: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<(typeof REASONS)[number]>("spam");
  const [details, setDetails] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!signedIn) return null;

  if (sent) {
    return (
      <span role="status" className="text-xs font-medium text-emerald-600 dark:text-emerald-300">
        {dict.report.sent}
      </span>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs font-medium text-muted transition hover:text-text"
      >
        {dict.report.action}
      </button>
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetType, targetId, reason, details }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: { code?: string; message?: string };
        };
        if (data.error?.code === "duplicate_report") {
          setError(dict.report.already);
        } else if (data.error?.code === "self_report") {
          setError(dict.report.own);
        } else {
          setError(data.error?.message || dict.errors.actionFailed);
        }
        return;
      }
      setSent(true);
    } catch {
      setError(dict.errors.network);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-2 w-full rounded-xl border border-border bg-surface-2 p-3">
      <p className="text-xs font-semibold">{dict.report.title}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select
          value={reason}
          onChange={(event) => setReason(event.target.value as (typeof REASONS)[number])}
          aria-label={dict.report.reason}
          className="wf-input w-44 py-1.5 text-xs"
        >
          {REASONS.map((value) => (
            <option key={value} value={value}>
              {dict.report.reasons[value]}
            </option>
          ))}
        </select>
        <input
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          maxLength={1000}
          placeholder={dict.report.detailsPlaceholder}
          aria-label={dict.report.details}
          className="wf-input min-w-0 flex-1 py-1.5 text-xs"
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
        >
          {pending ? dict.report.submitting : dict.report.submit}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className="text-xs font-medium text-muted hover:text-text"
        >
          {dict.report.cancel}
        </button>
        {error ? (
          <span role="alert" className="text-xs text-rose-500">
            {error}
          </span>
        ) : null}
      </div>
    </form>
  );
}
