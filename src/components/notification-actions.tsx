"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Dictionary } from "@/i18n";

export function NotificationActions({ dict }: { dict: Dictionary }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function markAllRead() {
    setPending(true);
    try {
      await fetch("/api/notifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={markAllRead}
      disabled={pending}
      className="rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-muted transition hover:text-text disabled:opacity-60"
    >
      {dict.notifications.markAllRead}
    </button>
  );
}
