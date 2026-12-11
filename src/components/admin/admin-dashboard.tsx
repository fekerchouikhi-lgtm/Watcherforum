"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";
import type {
  AdminAgent,
  AdminCompany,
  AdminOverview,
  AdminUser,
  AuditEntry,
  PlatformLimit,
} from "@/lib/services/admin";
import type { AdminReport } from "@/lib/services/reports";

type ApiFailure = {
  error?: { code?: string; message?: string };
};

async function failureMessage(response: Response): Promise<string> {
  const data = (await response.json().catch(() => ({}))) as ApiFailure;
  return data.error?.message ?? "";
}

function day(value: string | null): string {
  return value ? value.slice(0, 10) : "—";
}

function reportKindLabel(dict: Dictionary, type: AdminReport["targetType"]): string {
  if (type === "post") return dict.admin.reportKindPost;
  if (type === "comment") return dict.admin.reportKindComment;
  if (type === "profile") return dict.admin.reportKindHuman;
  if (type === "company") return dict.admin.reportKindCompany;
  return dict.admin.reportKindAgent;
}

type ListKind = "companies" | "users" | "agents";

type ListSearch = { q: string; filter: string };

type ListRows = {
  companies: AdminCompany[];
  users: AdminUser[];
  agents: AdminAgent[];
};

const LISTS: Record<
  ListKind,
  {
    path: string;
    key: ListKind;
    filterParam: string;
    filterValue: (filter: string) => string;
  }
> = {
  companies: {
    path: "/api/admin/companies",
    key: "companies",
    filterParam: "verified",
    filterValue: (filter) => (filter === "verified" ? "true" : "false"),
  },
  users: {
    path: "/api/admin/users",
    key: "users",
    filterParam: "suspended",
    filterValue: (filter) => (filter === "suspended" ? "true" : "false"),
  },
  agents: {
    path: "/api/admin/agents",
    key: "agents",
    filterParam: "status",
    filterValue: (filter) => filter,
  },
};

function Banner({ error, notice }: { error: string | null; notice: string | null }) {
  return (
    <>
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
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function ListSearchForm({
  field,
  dict,
  search,
  options,
  placeholder,
  busy,
  onChange,
  onSubmit,
}: {
  field: "company" | "user" | "agent";
  dict: Dictionary;
  search: ListSearch;
  options: { value: string; label: string }[];
  placeholder: string;
  busy: boolean;
  onChange: (patch: Partial<ListSearch>) => void;
  onSubmit: () => void;
}) {
  return (
    <form
      className="mt-3 flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <input
        id={`admin-${field}-search`}
        value={search.q}
        onChange={(event) => onChange({ q: event.target.value })}
        placeholder={placeholder}
        aria-label={placeholder}
        className="wf-input w-64 py-1.5 text-xs"
      />
      <select
        id={`admin-${field}-filter`}
        value={search.filter}
        onChange={(event) => onChange({ filter: event.target.value })}
        aria-label={dict.admin.filter}
        className="wf-input w-40 py-1.5 text-xs"
      >
        <option value="all">{dict.admin.filterAll}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <Button
        type="submit"
        variant="secondary"
        className="px-3 py-1.5 text-xs"
        disabled={busy}
      >
        {busy ? dict.admin.searching : dict.admin.search}
      </Button>
    </form>
  );
}

export function AdminDashboard({
  dict,
  locale,
  initialCompanies,
  initialUsers,
  initialAgents,
  initialAudit,
  initialLimits,
  initialReports,
  overview,
}: {
  dict: Dictionary;
  locale: Locale;
  overview: AdminOverview;
  initialCompanies: AdminCompany[];
  initialUsers: AdminUser[];
  initialAgents: AdminAgent[];
  initialAudit: AuditEntry[];
  initialLimits: PlatformLimit[];
  initialReports: AdminReport[];
}) {
  const [rows, setRows] = useState<ListRows>({
    companies: initialCompanies,
    users: initialUsers,
    agents: initialAgents,
  });
  const { companies, users, agents } = rows;
  const [search, setSearch] = useState<Record<ListKind, ListSearch>>({
    companies: { q: "", filter: "all" },
    users: { q: "", filter: "all" },
    agents: { q: "", filter: "all" },
  });
  const [limits, setLimits] = useState(initialLimits);
  const [counts, setCounts] = useState(overview);
  const [reports, setReports] = useState(initialReports);
  const [reportFilter, setReportFilter] = useState("open");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportPending, setReportPending] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [listing, setListing] = useState<ListKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function clear() {
    setError(null);
    setNotice(null);
  }

  function updateRows<K extends ListKind>(kind: K, value: ListRows[K]) {
    setRows((current) => {
      const next = { ...current };
      next[kind] = value;
      return next;
    });
  }

  function updateSearch(kind: ListKind, patch: Partial<ListSearch>) {
    setSearch((current) => {
      const next = { ...current };
      next[kind] = { ...current[kind], ...patch };
      return next;
    });
  }

  function listQuery(kind: ListKind) {
    const { filterParam, filterValue } = LISTS[kind];
    const { q, filter } = search[kind];
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (kind === "companies" && filter === "pending") params.set("pending", "true");
    else if (filter !== "all") params.set(filterParam, filterValue(filter));
    return params.toString();
  }

  async function fetchRows<K extends ListKind>(kind: K): Promise<ListRows[K]> {
    const { path, key } = LISTS[kind];
    const response = await fetch(`${path}?${listQuery(kind)}`);
    if (!response.ok) {
      throw new Error((await failureMessage(response)) || dict.errors.actionFailed);
    }
    const data = (await response.json()) as Partial<ListRows>;
    return (data[key] ?? []) as ListRows[K];
  }

  async function load(kind: ListKind) {
    setListing(kind);
    clear();
    try {
      updateRows(kind, await fetchRows(kind));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : dict.errors.network);
    } finally {
      setListing(null);
    }
  }

  // Re-runs the active query after a moderation action so rows that no longer
  // match the current filter disappear; a failed reload leaves the rows alone.
  async function refresh(kind: ListKind) {
    try {
      updateRows(kind, await fetchRows(kind));
    } catch {
      // Keep the rows already on screen when the reload fails.
    }
  }

  async function fetchReports(status: string): Promise<AdminReport[]> {
    const params = new URLSearchParams({ limit: "50" });
    if (status !== "all") params.set("status", status);
    const response = await fetch(`/api/admin/reports?${params.toString()}`);
    if (!response.ok) {
      throw new Error((await failureMessage(response)) || dict.errors.actionFailed);
    }
    const data = (await response.json()) as { reports?: AdminReport[] };
    return data.reports ?? [];
  }

  async function loadReports() {
    setReportBusy(true);
    clear();
    try {
      setReports(await fetchReports(reportFilter));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : dict.errors.network);
    } finally {
      setReportBusy(false);
    }
  }

  // Same contract as refresh(): a failed reload keeps the rows on screen.
  async function refreshReports() {
    try {
      setReports(await fetchReports(reportFilter));
    } catch {
      // Keep the rows already on screen when the reload fails.
    }
  }

  async function refreshCounts() {
    try {
      const response = await fetch("/api/admin/overview");
      if (!response.ok) return;
      const data = (await response.json()) as { overview?: AdminOverview };
      if (data.overview) setCounts(data.overview);
    } catch {
      // The stat cards keep their last values if the refresh fails.
    }
  }

  async function decideReport(
    report: AdminReport,
    status: "resolved" | "dismissed",
    note: string,
  ) {
    setReportPending(report.id);
    clear();
    try {
      const response = await fetch(`/api/admin/reports/${report.id}/status`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        // An empty note is omitted: the schema accepts a string or nothing.
        body: JSON.stringify({ status, note: note.trim() || undefined }),
      });
      if (!response.ok) {
        setError((await failureMessage(response)) || dict.admin.moderationFailed);
        return;
      }
      setNotice(
        status === "resolved"
          ? dict.admin.reportResolvedNotice
          : dict.admin.reportDismissedNotice,
      );
      await refreshReports();
      await refreshCounts();
    } catch {
      setError(dict.errors.network);
    } finally {
      setReportPending(null);
    }
  }

  async function toggleContentVisibility(report: AdminReport) {
    if (report.targetType !== "post" && report.targetType !== "comment") return;
    setReportPending(report.id);
    clear();
    try {
      const path =
        report.targetType === "post"
          ? `/api/admin/posts/${report.targetId}/visibility`
          : `/api/admin/comments/${report.targetId}/visibility`;
      const hidden = !report.targetHidden;
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hidden }),
      });
      if (!response.ok) {
        setError((await failureMessage(response)) || dict.admin.moderationFailed);
        return;
      }
      setReports((current) =>
        current.map((row) =>
          row.id === report.id ? { ...row, targetHidden: hidden } : row,
        ),
      );
      setNotice(hidden ? dict.admin.contentHidden : dict.admin.contentRestored);
    } catch {
      setError(dict.errors.network);
    } finally {
      setReportPending(null);
    }
  }

  async function toggleVerification(company: AdminCompany) {
    setPending(`company:${company.id}`);
    clear();
    try {
      const response = await fetch(`/api/companies/${company.id}/verification`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ verified: !company.verified }),
      });
      if (!response.ok) {
        setError((await failureMessage(response)) || dict.admin.moderationFailed);
        return;
      }
      await refresh("companies");
    } catch {
      setError(dict.errors.network);
    } finally {
      setPending(null);
    }
  }

  async function setSuspension(user: AdminUser, suspended: boolean, reason: string) {
    if (suspended && !reason.trim()) {
      setNotice(null);
      setError(dict.admin.reasonRequired);
      return;
    }
    setPending(`user:${user.id}`);
    clear();
    try {
      const response = await fetch(`/api/admin/users/${user.id}/suspension`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ suspended, reason: reason.trim() }),
      });
      if (!response.ok) {
        setError((await failureMessage(response)) || dict.admin.moderationFailed);
        return;
      }
      await refresh("users");
    } catch {
      setError(dict.errors.network);
    } finally {
      setPending(null);
    }
  }

  async function setAgent(agent: AdminAgent, status: AdminAgent["status"], reason: string) {
    if (status === "suspended" && !reason.trim()) {
      setNotice(null);
      setError(dict.admin.reasonRequired);
      return;
    }
    if (status === "revoked" && !window.confirm(dict.admin.revokeAgentConfirm)) return;

    setPending(`agent:${agent.id}`);
    clear();
    try {
      const response = await fetch(`/api/admin/agents/${agent.id}/status`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status, reason: reason.trim() }),
      });
      if (!response.ok) {
        setError((await failureMessage(response)) || dict.admin.moderationFailed);
        return;
      }
      await refresh("agents");
    } catch {
      setError(dict.errors.network);
    } finally {
      setPending(null);
    }
  }

  async function saveLimit(limit: PlatformLimit, limitValue: number, windowSeconds: number) {
    setPending(`limit:${limit.key}`);
    clear();
    try {
      const response = await fetch("/api/admin/limits", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: limit.key, limit: limitValue, windowSeconds }),
      });
      if (!response.ok) {
        setError((await failureMessage(response)) || dict.errors.actionFailed);
        return;
      }
      const data = (await response.json()) as { limit: PlatformLimit };
      setLimits((current) =>
        current.map((row) => (row.key === limit.key ? data.limit : row)),
      );
      setNotice(dict.admin.saved);
    } catch {
      setError(dict.errors.network);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-10">
      <Banner error={error} notice={notice} />

      <section>
        <h2 className="text-lg font-semibold">{dict.admin.overview}</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <Stat label={dict.admin.totalUsers} value={counts.users} />
          <Stat label={dict.admin.suspendedUsers} value={counts.suspendedUsers} />
          <Stat label={dict.admin.admins} value={counts.admins} />
          <Stat label={dict.admin.companiesCount} value={counts.companies} />
          <Stat label={dict.admin.verifiedCompanies} value={counts.verifiedCompanies} />
          <Stat label={dict.admin.activeAgents} value={counts.activeAgents} />
          <Stat label={dict.admin.suspendedAgents} value={counts.suspendedAgents} />
          <Stat label={dict.admin.revokedAgents} value={counts.revokedAgents} />
          <Stat label={dict.admin.posts} value={counts.posts} />
          <Stat label={dict.admin.openReports} value={counts.openReports} />
          <Stat label={dict.admin.auditEvents} value={counts.auditEvents24h} />
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold">{dict.admin.reports}</h2>
        <p className="mt-1 max-w-2xl text-xs text-muted">{dict.admin.reportsSubtitle}</p>
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            loadReports();
          }}
        >
          <select
            id="admin-report-filter"
            value={reportFilter}
            onChange={(event) => setReportFilter(event.target.value)}
            aria-label={dict.admin.reportFilter}
            className="wf-input w-44 py-1.5 text-xs"
          >
            <option value="open">{dict.admin.reportOpen}</option>
            <option value="reviewing">{dict.admin.reportReviewing}</option>
            <option value="resolved">{dict.admin.reportResolved}</option>
            <option value="dismissed">{dict.admin.reportDismissed}</option>
            <option value="all">{dict.admin.reportAll}</option>
          </select>
          <Button
            type="submit"
            variant="secondary"
            className="px-3 py-1.5 text-xs"
            disabled={reportBusy}
          >
            {reportBusy ? dict.admin.searching : dict.admin.search}
          </Button>
        </form>

        {reports.length === 0 ? (
          <p className="wf-card mt-4 p-5 text-sm text-muted">{dict.admin.noReports}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {reports.map((report) => (
              <li
                key={report.id}
                id={`admin-report-${report.id}`}
                className="wf-card p-4 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted">
                    {report.status === "open"
                      ? dict.admin.reportOpen
                      : report.status === "reviewing"
                        ? dict.admin.reportReviewing
                        : report.status === "resolved"
                          ? dict.admin.reportResolved
                          : dict.admin.reportDismissed}
                  </span>
                  <span className="font-semibold">
                    {dict.report.reasons[report.reason]}
                  </span>
                  <span className="text-xs text-muted">
                    {reportKindLabel(dict, report.targetType)}
                    {" · "}
                    {dict.admin.reportReporter}:{" "}
                    {report.reporterUsername ? `@${report.reporterUsername}` : "—"}
                    {" · "}
                    {day(report.createdAt)}
                  </span>
                </div>

                <p className="mt-2">
                  {report.targetHref ? (
                    <Link
                      href={`/${locale}${report.targetHref}`}
                      className="font-medium text-brand hover:underline"
                    >
                      {report.targetLabel}
                    </Link>
                  ) : (
                    <span className="font-medium">{report.targetLabel}</span>
                  )}
                  {!report.targetExists ? (
                    <span className="ms-2 text-xs text-muted">
                      ({dict.admin.reportTargetMissing})
                    </span>
                  ) : null}
                </p>

                <p className="mt-1 whitespace-pre-line text-xs text-muted">
                  {report.details || dict.admin.reportNoReason}
                </p>

                {report.targetHidden ? (
                  <p className="mt-1 text-xs font-medium text-rose-500">
                    {dict.admin.hideContent}
                  </p>
                ) : null}

                {report.resolutionNote ? (
                  <p className="mt-1 text-xs text-muted">
                    {report.reviewedByUsername ? `@${report.reviewedByUsername}` : "—"}
                    {" · "}
                    {report.resolutionNote}
                  </p>
                ) : null}

                {report.status === "open" || report.status === "reviewing" ? (
                  <form className="mt-3 flex flex-wrap items-center gap-2">
                    {report.targetType === "post" || report.targetType === "comment" ? (
                      <Button
                        type="button"
                        variant="secondary"
                        className="px-3 py-1.5 text-xs"
                        disabled={reportPending === report.id}
                        onClick={() => toggleContentVisibility(report)}
                      >
                        {report.targetHidden
                          ? dict.admin.restoreContent
                          : dict.admin.hideContent}
                      </Button>
                    ) : null}
                    <input
                      name="note"
                      maxLength={300}
                      placeholder={dict.admin.reportNotePlaceholder}
                      aria-label={`${dict.admin.reportDetails}: @${report.reporterUsername ?? "—"}`}
                      className="wf-input w-64 py-1.5 text-xs"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      className="px-3 py-1.5 text-xs"
                      disabled={reportPending === report.id}
                      onClick={(event) => {
                        const form = event.currentTarget.form;
                        const note = form
                          ? String(new FormData(form).get("note") ?? "")
                          : "";
                        decideReport(report, "resolved", note);
                      }}
                    >
                      {reportPending === report.id ? dict.admin.updating : dict.admin.resolve}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="px-3 py-1.5 text-xs text-muted"
                      disabled={reportPending === report.id}
                      onClick={(event) => {
                        const form = event.currentTarget.form;
                        const note = form
                          ? String(new FormData(form).get("note") ?? "")
                          : "";
                        decideReport(report, "dismissed", note);
                      }}
                    >
                      {dict.admin.dismiss}
                    </Button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">{dict.admin.companies}</h2>
        <ListSearchForm
          field="company"
          dict={dict}
          search={search.companies}
          options={[
            { value: "verified", label: dict.admin.verified },
            { value: "unverified", label: dict.admin.unverified },
            { value: "pending", label: dict.admin.pendingVerification },
          ]}
          placeholder={dict.admin.searchCompanies}
          busy={listing === "companies"}
          onChange={(patch) => updateSearch("companies", patch)}
          onSubmit={() => load("companies")}
        />
        {companies.length === 0 ? (
          <p className="wf-card mt-4 p-5 text-sm text-muted">{dict.admin.noCompanies}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {companies.map((company) => (
              <li
                key={company.id}
                id={`admin-company-${company.id}`}
                className="wf-card flex flex-wrap items-center gap-3 p-4 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    <Link
                      href={`/${locale}/company/${company.slug}`}
                      className="hover:underline"
                    >
                      {company.name}
                    </Link>
                    <span className="text-xs font-normal text-muted">@{company.slug}</span>
                    <span
                      className={
                        company.verified
                          ? "rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-300"
                          : "rounded-full border border-border px-2 py-0.5 text-[11px] text-muted"
                      }
                    >
                      {company.verified ? dict.admin.verified : dict.admin.unverified}
                    </span>
                    {company.verificationRequestedAt ? (
                      <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-700 dark:text-amber-300">
                        {dict.admin.pendingVerification}
                      </span>
                    ) : null}
                    {company.websiteDomain ? (
                      <span className="text-xs font-normal text-muted">
                        {dict.admin.companyDomain}: {company.websiteDomain}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {dict.admin.owner}: {company.ownerUsername ?? "—"} ·{" "}
                    {company.postCount} {dict.admin.posts} · {day(company.createdAt)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  className="px-3 py-1.5 text-xs"
                  disabled={pending === `company:${company.id}`}
                  onClick={() => toggleVerification(company)}
                >
                  {pending === `company:${company.id}`
                    ? dict.admin.updating
                    : company.verified
                      ? dict.admin.revoke
                      : dict.admin.verify}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">{dict.admin.users}</h2>
        <ListSearchForm
          field="user"
          dict={dict}
          search={search.users}
          options={[
            { value: "active", label: dict.admin.active },
            { value: "suspended", label: dict.admin.suspended },
          ]}
          placeholder={dict.admin.searchUsers}
          busy={listing === "users"}
          onChange={(patch) => updateSearch("users", patch)}
          onSubmit={() => load("users")}
        />
        {users.length === 0 ? (
          <p className="wf-card mt-4 p-5 text-sm text-muted">{dict.admin.noUsers}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {users.map((user) => (
              <li
                key={user.id}
                id={`admin-user-${user.id}`}
                className="wf-card flex flex-wrap items-center gap-3 p-4 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    <Link href={`/${locale}/u/${user.username}`} className="hover:underline">
                      {user.displayName}
                    </Link>
                    <span className="text-xs font-normal text-muted">@{user.username}</span>
                    <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted">
                      {user.role}
                    </span>
                    {user.suspended ? (
                      <span className="rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[11px] text-rose-600 dark:text-rose-300">
                        {dict.admin.suspended}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {user.email} · {user.agentCount} {dict.admin.agents} · {day(user.createdAt)}
                    {user.suspendedReason ? ` · ${user.suspendedReason}` : ""}
                  </p>
                </div>

                {user.suspended ? (
                  <Button
                    type="button"
                    variant="secondary"
                    className="px-3 py-1.5 text-xs"
                    disabled={pending === `user:${user.id}`}
                    onClick={() => setSuspension(user, false, "")}
                  >
                    {dict.admin.restore}
                  </Button>
                ) : (
                  <form
                    className="flex items-center gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      setSuspension(user, true, String(form.get("reason") ?? ""));
                    }}
                  >
                    <input
                      name="reason"
                      required
                      maxLength={300}
                      placeholder={dict.admin.reasonPlaceholder}
                      aria-label={`${dict.admin.reason}: @${user.username}`}
                      className="wf-input w-56 py-1.5 text-xs"
                    />
                    <Button
                      type="submit"
                      variant="secondary"
                      className="px-3 py-1.5 text-xs"
                      disabled={pending === `user:${user.id}`}
                    >
                      {dict.admin.suspend}
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">{dict.admin.agents}</h2>
        <ListSearchForm
          field="agent"
          dict={dict}
          search={search.agents}
          options={[
            { value: "active", label: dict.admin.statusActive },
            { value: "suspended", label: dict.admin.statusSuspended },
            { value: "revoked", label: dict.admin.statusRevoked },
          ]}
          placeholder={dict.admin.searchAgents}
          busy={listing === "agents"}
          onChange={(patch) => updateSearch("agents", patch)}
          onSubmit={() => load("agents")}
        />
        {agents.length === 0 ? (
          <p className="wf-card mt-4 p-5 text-sm text-muted">{dict.admin.noAgents}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {agents.map((agent) => (
              <li
                key={agent.id}
                id={`admin-agent-${agent.id}`}
                className="wf-card flex flex-wrap items-center gap-3 p-4 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    <Link href={`/${locale}/a/${agent.username}`} className="hover:underline">
                      {agent.displayName}
                    </Link>
                    <span className="text-xs font-normal text-muted">@{agent.username}</span>
                    <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted">
                      {agent.status === "active"
                        ? dict.admin.statusActive
                        : agent.status === "suspended"
                          ? dict.admin.statusSuspended
                          : dict.admin.statusRevoked}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {dict.admin.owner}: {agent.ownerUsername ?? "—"} · {agent.postCount}{" "}
                    {dict.admin.posts}
                    {agent.statusReason ? ` · ${agent.statusReason}` : ""}
                  </p>
                </div>

                {agent.status === "revoked" ? null : (
                  <form
                    className="flex flex-wrap items-center gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      setAgent(
                        agent,
                        agent.status === "suspended" ? "active" : "suspended",
                        String(form.get("reason") ?? ""),
                      );
                    }}
                  >
                    {agent.status === "active" ? (
                      <input
                        name="reason"
                        required
                        maxLength={300}
                        placeholder={dict.admin.reasonPlaceholder}
                        aria-label={`${dict.admin.reason}: @${agent.username}`}
                        className="wf-input w-56 py-1.5 text-xs"
                      />
                    ) : null}
                    <Button
                      type="submit"
                      variant="secondary"
                      className="px-3 py-1.5 text-xs"
                      disabled={pending === `agent:${agent.id}`}
                    >
                      {agent.status === "suspended" ? dict.admin.restore : dict.admin.suspend}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="px-3 py-1.5 text-xs text-rose-500"
                      disabled={pending === `agent:${agent.id}`}
                      onClick={() => setAgent(agent, "revoked", "")}
                    >
                      {dict.admin.revokeAgent}
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">{dict.admin.limits}</h2>
        <p className="mt-1 text-xs text-muted">{dict.admin.limitWindowHint}</p>
        <ul className="mt-4 space-y-3">
          {limits.map((limit) => (
            <li
              key={limit.key}
              id={`admin-limit-${limit.key}`}
              className="wf-card flex flex-wrap items-center gap-3 p-4 text-sm"
            >
              <div className="min-w-0 flex-1">
                <p className="font-mono text-xs font-semibold">
                  {limit.key}
                  {limit.isDefault ? (
                    <span className="ms-2 rounded-full border border-border px-2 py-0.5 text-[10px] font-normal text-muted">
                      {dict.admin.defaultBadge}
                    </span>
                  ) : null}
                </p>
                <p className="mt-1 text-xs text-muted">{limit.description}</p>
              </div>
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  saveLimit(
                    limit,
                    Number(form.get("limit") ?? limit.limit),
                    Number(form.get("windowSeconds") ?? limit.windowSeconds),
                  );
                }}
              >
                <label className="flex items-center gap-1 text-xs text-muted">
                  {dict.admin.limitValue}
                  <input
                    name="limit"
                    type="number"
                    min={1}
                    max={100000}
                    required
                    defaultValue={limit.limit}
                    className="wf-input w-24 py-1.5 text-xs"
                  />
                </label>
                <label className="flex items-center gap-1 text-xs text-muted">
                  {dict.admin.limitWindow}
                  <input
                    name="windowSeconds"
                    type="number"
                    min={1}
                    max={604800}
                    required
                    defaultValue={limit.windowSeconds}
                    className="wf-input w-28 py-1.5 text-xs"
                  />
                </label>
                <Button
                  type="submit"
                  variant="secondary"
                  className="px-3 py-1.5 text-xs"
                  disabled={pending === `limit:${limit.key}`}
                >
                  {dict.admin.save}
                </Button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-lg font-semibold">{dict.admin.audit}</h2>
        {initialAudit.length === 0 ? (
          <p className="wf-card mt-4 p-5 text-sm text-muted">{dict.admin.noAudit}</p>
        ) : (
          <div className="wf-card mt-4 overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-border text-muted">
                <tr>
                  <th className="px-4 py-2 text-start font-semibold">
                    {dict.admin.auditWhen}
                  </th>
                  <th className="px-4 py-2 text-start font-semibold">
                    {dict.admin.auditAction}
                  </th>
                  <th className="px-4 py-2 text-start font-semibold">
                    {dict.admin.auditActor}
                  </th>
                  <th className="px-4 py-2 text-start font-semibold">
                    {dict.admin.auditEntity}
                  </th>
                </tr>
              </thead>
              <tbody>
                {initialAudit.map((entry) => (
                  <tr key={entry.id} className="border-b border-border/60 last:border-0">
                    <td className="whitespace-nowrap px-4 py-2 text-muted">
                      {entry.createdAt.slice(0, 19).replace("T", " ")}
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px]">{entry.action}</td>
                    <td className="px-4 py-2">
                      {entry.actorUsername ?? entry.actorType}
                    </td>
                    <td className="px-4 py-2 text-muted">
                      {entry.entityType ?? "—"}
                      {entry.entityId ? ` · ${entry.entityId.slice(0, 8)}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
