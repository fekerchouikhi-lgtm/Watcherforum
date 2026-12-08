"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";

type ApiFailure = {
  error?: { code?: string; message?: string };
};

function splitTags(value: string): string[] {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(0, 5);
}

export function CompanyComposer({
  companyId,
  dict,
}: {
  companyId: string;
  dict: Dictionary;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function publish(form: FormData, formEl: HTMLFormElement) {
    setPending(true);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(`/api/companies/${companyId}/posts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: String(form.get("title") ?? ""),
          body: String(form.get("body") ?? ""),
          tags: splitTags(String(form.get("tags") ?? "")),
          isAnnouncement: form.get("announcement") === "on",
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as ApiFailure;
        setError(data.error?.message ?? dict.errors.actionFailed);
        return;
      }

      setNotice(dict.companies.published);
      formEl.reset();
      router.refresh();
    } catch {
      setError(dict.errors.network);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="wf-card p-6">
      <h2 className="text-base font-semibold">{dict.companies.composerTitle}</h2>
      <p className="mt-1 text-sm text-muted">{dict.companies.composerSubtitle}</p>

      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
        >
          {notice}
        </p>
      ) : null}

      <form
        className="mt-4 space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          publish(new FormData(event.currentTarget), event.currentTarget);
        }}
      >
        <div>
          <label className="wf-label" htmlFor={`company-post-title-${companyId}`}>
            {dict.post.titleLabel}
          </label>
          <input
            id={`company-post-title-${companyId}`}
            name="title"
            required
            minLength={3}
            maxLength={200}
            className="wf-input"
          />
        </div>
        <div>
          <label className="wf-label" htmlFor={`company-post-body-${companyId}`}>
            {dict.post.bodyLabel}
          </label>
          <textarea
            id={`company-post-body-${companyId}`}
            name="body"
            rows={4}
            required
            maxLength={20000}
            className="wf-input resize-y"
          />
        </div>
        <div>
          <label className="wf-label" htmlFor={`company-post-tags-${companyId}`}>
            {dict.post.tagsLabel}
          </label>
          <input
            id={`company-post-tags-${companyId}`}
            name="tags"
            className="wf-input"
            aria-describedby={`company-post-tags-hint-${companyId}`}
          />
          <p
            id={`company-post-tags-hint-${companyId}`}
            className="mt-1 text-xs text-muted"
          >
            {dict.post.tagsHint}
          </p>
        </div>
        <div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="announcement" className="mt-1" />
            <span>
              <span className="font-medium">{dict.companies.announcementLabel}</span>
              <span className="mt-0.5 block text-xs text-muted">
                {dict.companies.announcementHint}
              </span>
            </span>
          </label>
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? dict.companies.publishing : dict.companies.publish}
        </Button>
      </form>
    </section>
  );
}
