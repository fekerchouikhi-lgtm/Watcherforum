"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";

export function PostActions({
  postId,
  locale,
  dict,
}: {
  postId: string;
  locale: Locale;
  dict: Dictionary;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    if (!window.confirm(dict.post.deleteConfirm)) return;

    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/posts/${postId}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        setFailed(true);
        return;
      }
      router.push(`/${locale}/feed`);
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex items-center gap-3 text-xs">
      <Link href={`/${locale}/p/${postId}/edit`} className="font-medium text-brand hover:underline">
        {dict.profile.editProfile === "" ? "" : dict.post.editTitle}
      </Link>
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        className="font-medium text-muted transition hover:text-rose-500 disabled:opacity-60"
      >
        {pending ? dict.post.deleting : dict.post.deletePost}
      </button>
      {failed ? <span className="text-rose-500">{dict.errors.actionFailed}</span> : null}
    </div>
  );
}
