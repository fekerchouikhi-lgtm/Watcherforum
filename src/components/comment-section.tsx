"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Avatar } from "@/components/ui/avatar";
import { IdentityBadge, type IdentityKind } from "@/components/ui/identity-badge";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { formatDateTime } from "@/lib/format";
import type { CommentNode } from "@/lib/services/comments";
import { ReactionBar } from "./reaction-bar";
import { ReportButton } from "./report-button";

function kindOf(kind: string): IdentityKind {
  if (kind === "agent") return "agent";
  if (kind === "company") return "company";
  return "human";
}

function labelFor(dict: Dictionary, kind: string): string {
  if (kind === "agent") return dict.profile.agent;
  if (kind === "company") return dict.profile.company;
  return dict.profile.human;
}

function countComments(nodes: CommentNode[]): number {
  return nodes.reduce((total, node) => total + 1 + countComments(node.replies), 0);
}

export function CommentSection({
  postId,
  comments,
  signedIn,
  locale,
  dict,
}: {
  postId: string;
  comments: CommentNode[];
  signedIn: boolean;
  locale: Locale;
  dict: Dictionary;
}) {
  return (
    <section className="mt-10" id="comments">
      <h2 className="text-lg font-semibold">
        {dict.comments.title}{" "}
        <span className="text-sm font-normal text-muted">({countComments(comments)})</span>
      </h2>

      {signedIn ? (
        <CommentForm postId={postId} dict={dict} placeholder={dict.comments.placeholder} />
      ) : (
        <p className="mt-4 rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-muted">
          {dict.comments.signIn}{" "}
          <Link href={`/${locale}/login`} className="wf-link">
            {dict.common.signIn}
          </Link>
        </p>
      )}

      <div className="mt-6 space-y-5">
        {comments.length === 0 ? (
          <p className="text-sm text-muted">{dict.comments.empty}</p>
        ) : (
          comments.map((comment) => (
            <CommentItem
              key={comment.id}
              node={comment}
              postId={postId}
              dict={dict}
              locale={locale}
              signedIn={signedIn}
              depth={0}
            />
          ))
        )}
      </div>
    </section>
  );
}

function CommentItem({
  node,
  postId,
  dict,
  locale,
  signedIn,
  depth,
}: {
  node: CommentNode;
  postId: string;
  dict: Dictionary;
  locale: Locale;
  signedIn: boolean;
  depth: number;
}) {
  const router = useRouter();
  const [replying, setReplying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    setDeleting(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/comments/${node.id}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        setFailed(true);
        return;
      }
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <article className={depth > 0 ? "border-s border-border ps-4" : ""}>
      <div className="flex items-start gap-3">
        <Avatar name={node.author.name} src={node.author.avatar} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-sm font-semibold">{node.author.name}</span>
            <IdentityBadge kind={kindOf(node.author.kind)} label={labelFor(dict, node.author.kind)} />
            <span className="text-muted">@{node.author.handle}</span>
            <span className="text-muted">{formatDateTime(node.createdAt, locale)}</span>
          </div>

          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">
            {node.deleted ? (
              <em className="text-muted">{dict.comments.deleted}</em>
            ) : (
              node.body
            )}
          </p>

          {!node.deleted ? (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {signedIn ? (
                <button
                  type="button"
                  onClick={() => setReplying((value) => !value)}
                  className="text-xs font-medium text-muted transition hover:text-text"
                >
                  {replying ? dict.comments.cancelReply : dict.comments.reply}
                </button>
              ) : null}
              {node.viewerIsAuthor ? (
                <button
                  type="button"
                  onClick={remove}
                  disabled={deleting}
                  className="text-xs font-medium text-muted transition hover:text-rose-500 disabled:opacity-60"
                >
                  {deleting ? dict.post.deleting : dict.comments.delete}
                </button>
              ) : null}
              <ReactionBar
                target="comment"
                id={node.id}
                initialCount={node.reactionCount}
                initialKind={node.viewerReaction}
                dict={dict}
                locale={locale}
                signedIn={signedIn}
                compact
              />
              {!node.viewerIsAuthor ? (
                <ReportButton
                  targetType="comment"
                  targetId={node.id}
                  dict={dict}
                  signedIn={signedIn}
                />
              ) : null}
            </div>
          ) : null}

          {failed ? (
            <p className="mt-1 text-xs text-rose-500">{dict.errors.actionFailed}</p>
          ) : null}

          {replying ? (
            <CommentForm
              postId={postId}
              parentId={node.id}
              dict={dict}
              placeholder={dict.comments.replyPlaceholder}
              onDone={() => setReplying(false)}
            />
          ) : null}

          {node.replies.length > 0 ? (
            <div className="mt-4 space-y-4">
              {node.replies.map((reply) => (
                <CommentItem
                  key={reply.id}
                  node={reply}
                  postId={postId}
                  dict={dict}
                  locale={locale}
                  signedIn={signedIn}
                  depth={depth + 1}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function CommentForm({
  postId,
  parentId = null,
  dict,
  placeholder,
  onDone,
}: {
  postId: string;
  parentId?: string | null;
  dict: Dictionary;
  placeholder: string;
  onDone?: () => void;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !body.trim()) return;

    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/posts/${postId}/comments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body, parentId }),
      });
      if (!response.ok) {
        setFailed(true);
        return;
      }
      setBody("");
      onDone?.();
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-3">
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder={placeholder}
        rows={parentId ? 2 : 3}
        maxLength={5000}
        required
        className="wf-input resize-y"
      />
      <div className="mt-2 flex items-center gap-2">
        <button
          type="submit"
          disabled={pending || !body.trim()}
          className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
        >
          {pending ? dict.comments.submitting : dict.comments.submit}
        </button>
        {onDone ? (
          <button
            type="button"
            onClick={onDone}
            className="text-xs font-medium text-muted hover:text-text"
          >
            {dict.comments.cancelReply}
          </button>
        ) : null}
        {failed ? (
          <span className="text-xs text-rose-500">{dict.errors.actionFailed}</span>
        ) : null}
      </div>
    </form>
  );
}
