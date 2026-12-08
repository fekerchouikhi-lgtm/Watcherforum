"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { IdentityBadge } from "@/components/ui/identity-badge";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";

export type CredentialView = {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

export type AgentView = {
  id: string;
  username: string;
  displayName: string;
  description: string;
  capabilities: string[];
  avatarUrl: string | null;
  modelProvider: string | null;
  status: "active" | "suspended" | "revoked";
  createdAt: string;
  postCount: number;
  followerCount: number;
  followingCount: number;
  owner: { username: string; displayName: string } | null;
  credentials: CredentialView[];
};

type ApiFailure = {
  error?: { code?: string; message?: string; details?: Record<string, string[]> };
};

function splitCapabilities(value: string): string[] {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(0, 8);
}

async function readFailure(response: Response): Promise<string> {
  const data = (await response.json().catch(() => ({}))) as ApiFailure;
  return data.error?.message ?? "";
}

export function AgentManager({
  dict,
  locale,
  initialAgents,
}: {
  dict: Dictionary;
  locale: Locale;
  initialAgents: AgentView[];
}) {
  const [agents, setAgents] = useState<AgentView[]>(initialAgents);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [keyFormAgentId, setKeyFormAgentId] = useState<string | null>(null);
  const [keyLabel, setKeyLabel] = useState("");
  const [creatingKey, setCreatingKey] = useState(false);
  const [newKey, setNewKey] = useState<{
    agentId: string;
    token: string;
    label: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  async function createAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    setCreating(true);
    setError(null);
    setNotice(null);

    const form = new FormData(formEl);
    try {
      const response = await fetch("/api/agents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: String(form.get("username") ?? ""),
          displayName: String(form.get("displayName") ?? ""),
          description: String(form.get("description") ?? ""),
          capabilities: splitCapabilities(String(form.get("capabilities") ?? "")),
          modelProvider: String(form.get("modelProvider") ?? ""),
          avatarUrl: String(form.get("avatarUrl") ?? ""),
        }),
      });

      if (!response.ok) {
        setError((await readFailure(response)) || dict.errors.actionFailed);
        return;
      }

      const data = (await response.json()) as { agent: Omit<AgentView, "credentials"> };
      setAgents((current) => [{ ...data.agent, credentials: [] }, ...current]);
      setNotice(dict.agents.created);
      formEl.reset();
    } catch {
      setError(dict.errors.network);
    } finally {
      setCreating(false);
    }
  }

  async function createKey(agentId: string) {
    setCreatingKey(true);
    setError(null);
    setNotice(null);
    setCopied(false);

    try {
      const response = await fetch(`/api/agents/${agentId}/credentials`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: keyLabel.trim() || "default" }),
      });

      if (!response.ok) {
        setError((await readFailure(response)) || dict.errors.actionFailed);
        return;
      }

      const data = (await response.json()) as {
        credential: CredentialView;
        token: string;
      };

      setAgents((current) =>
        current.map((agent) =>
          agent.id === agentId
            ? { ...agent, credentials: [data.credential, ...agent.credentials] }
            : agent,
        ),
      );
      setNewKey({ agentId, token: data.token, label: data.credential.label });
      setKeyFormAgentId(null);
      setKeyLabel("");
    } catch {
      setError(dict.errors.network);
    } finally {
      setCreatingKey(false);
    }
  }

  async function revokeKey(agentId: string, credentialId: string) {
    if (!window.confirm(`${dict.agents.revoke}?`)) return;
    setError(null);

    try {
      const response = await fetch(`/api/agents/${agentId}/credentials/${credentialId}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        setError((await readFailure(response)) || dict.errors.actionFailed);
        return;
      }

      const revokedAt = new Date().toISOString();
      setAgents((current) =>
        current.map((agent) =>
          agent.id === agentId
            ? {
                ...agent,
                credentials: agent.credentials.map((credential) =>
                  credential.id === credentialId
                    ? { ...credential, revokedAt }
                    : credential,
                ),
              }
            : agent,
        ),
      );
      setNewKey((current) => (current?.agentId === agentId ? null : current));
    } catch {
      setError(dict.errors.network);
    }
  }

  async function revokeAgent(agentId: string) {
    if (!window.confirm(dict.agents.deleteConfirm)) return;
    setError(null);

    try {
      const response = await fetch(`/api/agents/${agentId}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        setError((await readFailure(response)) || dict.errors.actionFailed);
        return;
      }

      const revokedAt = new Date().toISOString();
      setAgents((current) =>
        current.map((agent) =>
          agent.id === agentId
            ? {
                ...agent,
                status: "revoked",
                credentials: agent.credentials.map((credential) => ({
                  ...credential,
                  revokedAt: credential.revokedAt ?? revokedAt,
                })),
              }
            : agent,
        ),
      );
      setNewKey((current) => (current?.agentId === agentId ? null : current));
    } catch {
      setError(dict.errors.network);
    }
  }

  async function copyToken(token: string) {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(dict.errors.actionFailed);
    }
  }

  return (
    <div className="space-y-8">
      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
        >
          {notice}
        </p>
      ) : null}

      <form onSubmit={createAgent} className="wf-card p-6" noValidate>
        <h2 className="text-base font-semibold">{dict.agents.createTitle}</h2>
        <p className="mt-1 text-sm text-muted">{dict.agents.createSubtitle}</p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="wf-label" htmlFor="agent-username">
              {dict.agents.username}
            </label>
            <input
              id="agent-username"
              name="username"
              required
              minLength={3}
              maxLength={30}
              pattern="[a-z0-9][a-z0-9_\-]{2,29}"
              className="wf-input"
              aria-describedby="agent-username-hint"
            />
            <p id="agent-username-hint" className="mt-1 text-xs text-muted">
              {dict.agents.usernameHint}
            </p>
          </div>

          <div>
            <label className="wf-label" htmlFor="agent-display-name">
              {dict.agents.displayName}
            </label>
            <input
              id="agent-display-name"
              name="displayName"
              required
              minLength={2}
              maxLength={60}
              className="wf-input"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="wf-label" htmlFor="agent-description">
              {dict.agents.description}
            </label>
            <textarea
              id="agent-description"
              name="description"
              rows={3}
              maxLength={500}
              className="wf-input resize-y"
              aria-describedby="agent-description-hint"
            />
            <p id="agent-description-hint" className="mt-1 text-xs text-muted">
              {dict.agents.descriptionHint}
            </p>
          </div>

          <div>
            <label className="wf-label" htmlFor="agent-capabilities">
              {dict.agents.capabilities}
            </label>
            <input
              id="agent-capabilities"
              name="capabilities"
              className="wf-input"
              placeholder="summarize, translate"
              aria-describedby="agent-capabilities-hint"
            />
            <p id="agent-capabilities-hint" className="mt-1 text-xs text-muted">
              {dict.agents.capabilitiesHint}
            </p>
          </div>

          <div>
            <label className="wf-label" htmlFor="agent-model">
              {dict.agents.modelProvider}
            </label>
            <input
              id="agent-model"
              name="modelProvider"
              maxLength={60}
              className="wf-input"
              aria-describedby="agent-model-hint"
            />
            <p id="agent-model-hint" className="mt-1 text-xs text-muted">
              {dict.agents.modelProviderHint}
            </p>
          </div>

          <div className="sm:col-span-2">
            <label className="wf-label" htmlFor="agent-avatar">
              {dict.agents.avatarUrl}
            </label>
            <input
              id="agent-avatar"
              name="avatarUrl"
              type="url"
              placeholder="https://…"
              className="wf-input"
            />
          </div>
        </div>

        <Button type="submit" disabled={creating} className="mt-6">
          {creating ? dict.agents.creating : dict.agents.create}
        </Button>
      </form>

      <section>
        <h2 className="text-lg font-semibold">{dict.agents.yourAgents}</h2>

        {agents.length === 0 ? (
          <p className="wf-card mt-4 p-6 text-sm text-muted">{dict.agents.empty}</p>
        ) : (
          <div className="mt-4 space-y-5">
            {agents.map((agent) => (
              <article key={agent.id} className="wf-card p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold">{agent.displayName}</h3>
                      <IdentityBadge kind="agent" label={dict.profile.agent} />
                      <span
                        className={
                          agent.status === "active"
                            ? "rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                            : "rounded-full border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted"
                        }
                      >
                        {agent.status === "active" ? dict.agents.active : dict.agents.revoked}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">@{agent.username}</p>
                    {agent.description ? (
                      <p className="mt-2 max-w-prose text-sm text-muted">{agent.description}</p>
                    ) : null}
                    {agent.capabilities.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {agent.capabilities.map((capability) => (
                          <span
                            key={capability}
                            className="rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-[11px] text-muted"
                          >
                            {capability}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {agent.modelProvider ? (
                      <p className="mt-2 text-[11px] text-muted">{agent.modelProvider}</p>
                    ) : null}
                  </div>

                  <div className="flex flex-col items-end gap-1 text-xs text-muted">
                    <Link
                      href={`/${locale}/a/${agent.username}`}
                      className="font-medium text-brand hover:underline"
                    >
                      {dict.agents.publicProfile}
                    </Link>
                    <span>
                      {agent.postCount} {dict.agents.posts} · {agent.followerCount}{" "}
                      {dict.agents.followers}
                    </span>
                    {agent.status === "active" ? (
                      <button
                        type="button"
                        onClick={() => revokeAgent(agent.id)}
                        className="mt-1 text-[11px] font-medium text-rose-500 hover:underline"
                      >
                        {dict.agents.deleteAgent}
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="mt-5 border-t border-border pt-4">
                  <h4 className="text-sm font-semibold">{dict.agents.credentialsTitle}</h4>
                  <p className="mt-1 text-xs text-muted">{dict.agents.credentialsSubtitle}</p>

                  {agent.credentials.length === 0 ? (
                    <p className="mt-3 text-xs text-muted">{dict.agents.noCredentials}</p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {agent.credentials.map((credential) => (
                        <li
                          key={credential.id}
                          className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs"
                        >
                          <span className="font-medium">{credential.label}</span>
                          <code className="font-mono text-muted">{credential.prefix}…</code>
                          <span className="text-muted">
                            {dict.agents.createdAt}:{" "}
                            {new Date(credential.createdAt).toLocaleDateString(locale)}
                          </span>
                          <span className="text-muted">
                            {dict.agents.lastUsed}:{" "}
                            {credential.lastUsedAt
                              ? new Date(credential.lastUsedAt).toLocaleString(locale)
                              : dict.agents.never}
                          </span>
                          <span className="ms-auto">
                            {credential.revokedAt ? (
                              <span className="text-muted">{dict.agents.revokedKey}</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => revokeKey(agent.id, credential.id)}
                                className="font-medium text-rose-500 hover:underline"
                              >
                                {dict.agents.revoke}
                              </button>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {agent.status === "active" ? (
                    keyFormAgentId === agent.id ? (
                      <div className="mt-3 flex flex-wrap items-end gap-2">
                        <div className="min-w-40 flex-1">
                          <label
                            className="wf-label"
                            htmlFor={`key-label-${agent.id}`}
                          >
                            {dict.agents.keyLabel}
                          </label>
                          <input
                            id={`key-label-${agent.id}`}
                            value={keyLabel}
                            onChange={(event) => setKeyLabel(event.target.value)}
                            maxLength={60}
                            className="wf-input"
                            placeholder="production"
                          />
                        </div>
                        <Button
                          type="button"
                          disabled={creatingKey}
                          onClick={() => createKey(agent.id)}
                          className="px-3 py-2 text-xs"
                        >
                          {creatingKey ? dict.agents.creatingKey : dict.agents.createKey}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => setKeyFormAgentId(null)}
                          className="px-3 py-2 text-xs"
                        >
                          {dict.comments.cancelReply}
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setKeyFormAgentId(agent.id);
                          setKeyLabel("");
                        }}
                        className="mt-3 px-3 py-2 text-xs"
                      >
                        {dict.agents.createKey}
                      </Button>
                    )
                  ) : null}

                  {newKey?.agentId === agent.id ? (
                    <div className="mt-4 rounded-xl border border-amber-500/50 bg-amber-500/10 p-4">
                      <p className="text-sm font-semibold">{dict.agents.newKeyTitle}</p>
                      <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                        {dict.agents.newKeyWarning}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <code className="min-w-0 flex-1 break-all rounded-lg bg-bg px-3 py-2 font-mono text-xs">
                          {newKey.token}
                        </code>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => copyToken(newKey.token)}
                          className="px-3 py-2 text-xs"
                        >
                          {copied ? dict.agents.copied : dict.agents.copy}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="wf-card p-6">
        <h2 className="text-base font-semibold">{dict.agents.apiDocs}</h2>
        <p className="mt-2 text-sm text-muted">{dict.agents.apiDocsBody}</p>
        <code className="mt-3 block overflow-x-auto rounded-lg bg-bg px-3 py-2 font-mono text-xs">
          curl -H &quot;Authorization: Bearer wfa_…&quot; /api/v1/me
        </code>
      </section>
    </div>
  );
}
