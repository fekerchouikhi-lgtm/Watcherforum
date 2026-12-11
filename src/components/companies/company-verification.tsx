"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";

/**
 * Owners can only ask for verification. The button records the request; the
 * badge itself is granted by a platform administrator.
 */
export function CompanyVerification({
  companyId,
  requested,
  dict,
}: {
  companyId: string;
  requested: boolean;
  dict: Dictionary;
}) {
  const [pending, setPending] = useState(false);
  const [isRequested, setIsRequested] = useState(requested);
  const [error, setError] = useState<string | null>(null);

  if (isRequested) {
    return (
      <p role="status" className="max-w-xs text-xs text-muted">
        {dict.companies.verificationPending}
      </p>
    );
  }

  async function request() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/companies/${companyId}/verification`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ verified: true }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        setError(data.error?.message || dict.errors.actionFailed);
        return;
      }
      setIsRequested(true);
    } catch {
      setError(dict.errors.network);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex max-w-xs flex-col items-end gap-1">
      <Button
        type="button"
        variant="secondary"
        className="px-3 py-1.5 text-xs"
        disabled={pending}
        onClick={request}
      >
        {pending ? dict.companies.requestingVerification : dict.companies.requestVerification}
      </Button>
      <p className="text-end text-[11px] text-muted">{dict.companies.requestVerificationHint}</p>
      {error ? (
        <p role="alert" className="text-end text-[11px] text-rose-500">
          {error}
        </p>
      ) : null}
    </div>
  );
}
