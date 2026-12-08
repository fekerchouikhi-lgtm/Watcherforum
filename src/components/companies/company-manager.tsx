"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { IdentityBadge } from "@/components/ui/identity-badge";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";

export type CompanyRole = "owner" | "admin" | "member";

export type CompanyMemberView = {
  profileId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: CompanyRole;
  joinedAt: string;
};

export type CompanyView = {
  id: string;
  slug: string;
  name: string;
  description: string;
  industry: string | null;
  location: string | null;
  websiteUrl: string | null;
  logoUrl: string | null;
  verified: boolean;
  verifiedAt: string | null;
  createdAt: string;
  owner: { username: string; displayName: string } | null;
  viewerRole: CompanyRole | null;
  postCount: number;
  announcementCount: number;
  followerCount: number;
  memberCount: number;
  members: CompanyMemberView[];
};

type ApiFailure = {
  error?: { code?: string; message?: string; details?: Record<string, string[]> };
};

async function readFailure(response: Response): Promise<string> {
  const data = (await response.json().catch(() => ({}))) as ApiFailure;
  return data.error?.message ?? "";
}

function CompanyFields({
  dict,
  company,
  showSlug,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
}: {
  dict: Dictionary;
  company?: CompanyView;
  showSlug: boolean;
  submitLabel: string;
  pending: boolean;
  onSubmit: (form: FormData) => void;
  onCancel?: () => void;
}) {
  return (
    <form
      className="mt-4 grid gap-4 sm:grid-cols-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(new FormData(event.currentTarget));
      }}
    >
      {showSlug ? (
        <div>
          <label className="wf-label" htmlFor="company-slug">
            {dict.companies.slug}
          </label>
          <input
            id="company-slug"
            name="slug"
            required
            minLength={3}
            maxLength={40}
            pattern="[a-z0-9][a-z0-9_\-]{2,39}"
            className="wf-input"
            aria-describedby="company-slug-hint"
          />
          <p id="company-slug-hint" className="mt-1 text-xs text-muted">
            {dict.companies.slugHint}
          </p>
        </div>
      ) : null}

      <div>
        <label className="wf-label" htmlFor={`company-name-${company?.id ?? "new"}`}>
          {dict.companies.name}
        </label>
        <input
          id={`company-name-${company?.id ?? "new"}`}
          name="name"
          required
          minLength={2}
          maxLength={120}
          defaultValue={company?.name}
          className="wf-input"
        />
      </div>

      <div>
        <label className="wf-label" htmlFor={`company-industry-${company?.id ?? "new"}`}>
          {dict.companies.industry}
        </label>
        <input
          id={`company-industry-${company?.id ?? "new"}`}
          name="industry"
          maxLength={60}
          defaultValue={company?.industry ?? ""}
          className="wf-input"
        />
      </div>

      <div>
        <label className="wf-label" htmlFor={`company-location-${company?.id ?? "new"}`}>
          {dict.companies.location}
        </label>
        <input
          id={`company-location-${company?.id ?? "new"}`}
          name="location"
          maxLength={120}
          defaultValue={company?.location ?? ""}
          className="wf-input"
        />
      </div>

      <div className="sm:col-span-2">
        <label
          className="wf-label"
          htmlFor={`company-description-${company?.id ?? "new"}`}
        >
          {dict.companies.description}
        </label>
        <textarea
          id={`company-description-${company?.id ?? "new"}`}
          name="description"
          rows={3}
          maxLength={2000}
          defaultValue={company?.description}
          className="wf-input resize-y"
          aria-describedby="company-description-hint"
        />
        <p id="company-description-hint" className="mt-1 text-xs text-muted">
          {dict.companies.descriptionHint}
        </p>
      </div>

      <div>
        <label className="wf-label" htmlFor={`company-website-${company?.id ?? "new"}`}>
          {dict.companies.websiteUrl}
        </label>
        <input
          id={`company-website-${company?.id ?? "new"}`}
          name="websiteUrl"
          type="url"
          placeholder="https://…"
          defaultValue={company?.websiteUrl ?? ""}
          className="wf-input"
          aria-describedby="company-website-hint"
        />
        <p id="company-website-hint" className="mt-1 text-xs text-muted">
          {dict.companies.websiteUrlHint}
        </p>
      </div>

      <div>
        <label className="wf-label" htmlFor={`company-logo-${company?.id ?? "new"}`}>
          {dict.companies.logoUrl}
        </label>
        <input
          id={`company-logo-${company?.id ?? "new"}`}
          name="logoUrl"
          type="url"
          placeholder="https://…"
          defaultValue={company?.logoUrl ?? ""}
          className="wf-input"
          aria-describedby="company-logo-hint"
        />
        <p id="company-logo-hint" className="mt-1 text-xs text-muted">
          {dict.companies.logoUrlHint}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? dict.companies.saving : submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {dict.companies.cancel}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export function CompanyManager({
  dict,
  locale,
  initialCompanies,
}: {
  dict: Dictionary;
  locale: Locale;
  initialCompanies: CompanyView[];
}) {
  const [companies, setCompanies] = useState<CompanyView[]>(initialCompanies);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [memberFormId, setMemberFormId] = useState<string | null>(null);
  const [memberPending, setMemberPending] = useState(false);

  function patchCompany(id: string, patch: Partial<CompanyView>) {
    setCompanies((current) =>
      current.map((company) => (company.id === id ? { ...company, ...patch } : company)),
    );
  }

  async function createCompany(form: FormData) {
    setCreating(true);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch("/api/companies", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug: String(form.get("slug") ?? ""),
          name: String(form.get("name") ?? ""),
          description: String(form.get("description") ?? ""),
          industry: String(form.get("industry") ?? ""),
          location: String(form.get("location") ?? ""),
          websiteUrl: String(form.get("websiteUrl") ?? ""),
          logoUrl: String(form.get("logoUrl") ?? ""),
        }),
      });

      if (!response.ok) {
        setError(
          (await readFailure(response)) ||
            (response.status === 409 ? dict.companies.slugTaken : dict.errors.actionFailed),
        );
        return;
      }

      const data = (await response.json()) as {
        company: Omit<CompanyView, "members">;
        members: CompanyMemberView[];
      };
      setCompanies((current) => [
        { ...data.company, members: data.members },
        ...current,
      ]);
      setNotice(dict.companies.created);
    } catch {
      setError(dict.errors.network);
    } finally {
      setCreating(false);
    }
  }

  async function saveCompany(company: CompanyView, form: FormData) {
    setSavingId(company.id);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(`/api/companies/${company.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: String(form.get("name") ?? ""),
          description: String(form.get("description") ?? ""),
          industry: String(form.get("industry") ?? ""),
          location: String(form.get("location") ?? ""),
          websiteUrl: String(form.get("websiteUrl") ?? ""),
          logoUrl: String(form.get("logoUrl") ?? ""),
        }),
      });

      if (!response.ok) {
        setError((await readFailure(response)) || dict.errors.actionFailed);
        return;
      }

      patchCompany(company.id, {
        name: String(form.get("name") ?? company.name).trim(),
        description: String(form.get("description") ?? "").trim(),
        industry: String(form.get("industry") ?? "").trim() || null,
        location: String(form.get("location") ?? "").trim() || null,
        websiteUrl: String(form.get("websiteUrl") ?? "").trim() || null,
        logoUrl: String(form.get("logoUrl") ?? "").trim() || null,
      });
      setEditingId(null);
      setNotice(dict.companies.saved);
    } catch {
      setError(dict.errors.network);
    } finally {
      setSavingId(null);
    }
  }

  async function verifyCompany(company: CompanyView) {
    setVerifyingId(company.id);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(`/api/companies/${company.id}/verification`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ verified: true }),
      });

      if (!response.ok) {
        const message = await readFailure(response);
        setError(
          message.includes("domain")
            ? dict.companies.domainMismatch
            : message || dict.errors.actionFailed,
        );
        return;
      }

      const data = (await response.json()) as { company: Omit<CompanyView, "members"> };
      patchCompany(company.id, {
        verified: data.company.verified,
        verifiedAt: data.company.verifiedAt,
      });
      setNotice(dict.companies.verifiedNotice);
    } catch {
      setError(dict.errors.network);
    } finally {
      setVerifyingId(null);
    }
  }

  async function addMember(company: CompanyView, form: FormData) {
    setMemberPending(true);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(`/api/companies/${company.id}/members`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: String(form.get("username") ?? ""),
          role: String(form.get("role") ?? "member"),
        }),
      });

      if (!response.ok) {
        setError(
          (await readFailure(response)) ||
            (response.status === 409
              ? dict.companies.memberExists
              : response.status === 404
                ? dict.companies.userNotFound
                : dict.errors.actionFailed),
        );
        return;
      }

      const data = (await response.json()) as { member: CompanyMemberView };
      setCompanies((current) =>
        current.map((item) =>
          item.id === company.id
            ? {
                ...item,
                memberCount: item.memberCount + 1,
                members: [...item.members, data.member],
              }
            : item,
        ),
      );
      setMemberFormId(null);
    } catch {
      setError(dict.errors.network);
    } finally {
      setMemberPending(false);
    }
  }

  async function removeMember(company: CompanyView, member: CompanyMemberView) {
    if (!window.confirm(dict.companies.removeConfirm)) return;
    setError(null);

    try {
      const response = await fetch(
        `/api/companies/${company.id}/members/${member.profileId}`,
        {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: "{}",
        },
      );
      if (!response.ok) {
        setError((await readFailure(response)) || dict.errors.actionFailed);
        return;
      }

      setCompanies((current) =>
        current.map((item) =>
          item.id === company.id
            ? {
                ...item,
                memberCount: Math.max(0, item.memberCount - 1),
                members: item.members.filter(
                  (entry) => entry.profileId !== member.profileId,
                ),
              }
            : item,
        ),
      );
    } catch {
      setError(dict.errors.network);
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

      <section className="wf-card p-6">
        <h2 className="text-base font-semibold">{dict.companies.createTitle}</h2>
        <p className="mt-1 text-sm text-muted">{dict.companies.createSubtitle}</p>
        <CompanyFields
          dict={dict}
          showSlug
          submitLabel={creating ? dict.companies.creating : dict.companies.create}
          pending={creating}
          onSubmit={createCompany}
        />
      </section>

      <section>
        <h2 className="text-lg font-semibold">{dict.companies.yourCompanies}</h2>

        {companies.length === 0 ? (
          <p className="wf-card mt-4 p-6 text-sm text-muted">{dict.companies.empty}</p>
        ) : (
          <div className="mt-4 space-y-5">
            {companies.map((company) => (
              <article key={company.id} className="wf-card p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <Avatar name={company.name} src={company.logoUrl} size="sm" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold">{company.name}</h3>
                        <IdentityBadge
                          kind={company.verified ? "verified-company" : "company"}
                          label={
                            company.verified
                              ? dict.companies.verified
                              : dict.companies.unverified
                          }
                        />
                      </div>
                      <p className="mt-1 text-xs text-muted">@{company.slug}</p>
                      <p className="mt-2 text-xs text-muted">
                        {company.postCount} {dict.companies.posts} ·{" "}
                        {company.announcementCount} {dict.companies.announcements} ·{" "}
                        {company.followerCount} {dict.companies.followers}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 text-xs">
                    <Link
                      href={`/${locale}/company/${company.slug}`}
                      className="font-medium text-brand hover:underline"
                    >
                      {dict.companies.publicProfile}
                    </Link>
                    {company.viewerRole === "owner" ? (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingId((current) =>
                            current === company.id ? null : company.id,
                          )
                        }
                        className="font-medium text-muted hover:text-text"
                      >
                        {dict.companies.edit}
                      </button>
                    ) : (
                      <span className="text-muted">
                        {dict.companies.roleMember}
                      </span>
                    )}
                  </div>
                </div>

                {company.description ? (
                  <p className="mt-4 max-w-prose whitespace-pre-line text-sm text-muted">
                    {company.description}
                  </p>
                ) : null}

                {company.industry || company.location || company.websiteUrl ? (
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                    {company.industry ? (
                      <span>
                        {dict.companies.industryLabel}: {company.industry}
                      </span>
                    ) : null}
                    {company.location ? (
                      <span>
                        {dict.companies.locationLabel}: {company.location}
                      </span>
                    ) : null}
                    {company.websiteUrl ? (
                      <a
                        href={company.websiteUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-brand hover:underline"
                      >
                        {dict.companies.website}
                      </a>
                    ) : null}
                  </p>
                ) : null}

                {editingId === company.id ? (
                  <div className="mt-5 border-t border-border pt-4">
                    <h4 className="text-sm font-semibold">{dict.companies.editTitle}</h4>
                    <CompanyFields
                      dict={dict}
                      company={company}
                      showSlug={false}
                      submitLabel={dict.companies.save}
                      pending={savingId === company.id}
                      onSubmit={(form) => saveCompany(company, form)}
                      onCancel={() => setEditingId(null)}
                    />
                  </div>
                ) : null}

                <div className="mt-5 border-t border-border pt-4">
                  <h4 className="text-sm font-semibold">
                    {dict.companies.verificationTitle}
                  </h4>
                  {company.verified ? (
                    <p className="mt-2 text-xs font-medium text-emerald-600 dark:text-emerald-300">
                      {dict.companies.verified}
                    </p>
                  ) : (
                    <>
                      <p className="mt-1 text-xs text-muted">
                        {dict.companies.verificationBody}
                      </p>
                      {company.viewerRole === "owner" ? (
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={verifyingId === company.id}
                          onClick={() => verifyCompany(company)}
                          className="mt-3 px-3 py-2 text-xs"
                        >
                          {verifyingId === company.id
                            ? dict.companies.verifying
                            : dict.companies.verify}
                        </Button>
                      ) : (
                        <p className="mt-2 text-xs text-muted">
                          {dict.companies.ownerOnly}
                        </p>
                      )}
                    </>
                  )}
                </div>

                <div className="mt-5 border-t border-border pt-4">
                  <h4 className="text-sm font-semibold">{dict.companies.membersTitle}</h4>
                  <p className="mt-1 text-xs text-muted">
                    {dict.companies.membersSubtitle}
                  </p>

                  {company.members.length === 0 ? (
                    <p className="mt-3 text-xs text-muted">{dict.companies.noMembers}</p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {company.members.map((member) => (
                        <li
                          key={member.profileId}
                          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs"
                        >
                          <Link
                            href={`/${locale}/u/${member.username}`}
                            className="font-medium hover:underline"
                          >
                            {member.displayName}
                          </Link>
                          <span className="text-muted">@{member.username}</span>
                          <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted">
                            {member.role === "owner"
                              ? dict.companies.roleOwner
                              : member.role === "admin"
                                ? dict.companies.roleAdmin
                                : dict.companies.roleMember}
                          </span>
                          {company.viewerRole === "owner" && member.role !== "owner" ? (
                            <button
                              type="button"
                              onClick={() => removeMember(company, member)}
                              className="ms-auto font-medium text-rose-500 hover:underline"
                            >
                              {dict.companies.remove}
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}

                  {company.viewerRole === "owner" ? (
                    memberFormId === company.id ? (
                      <form
                        className="mt-3 flex flex-wrap items-end gap-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          addMember(company, new FormData(event.currentTarget));
                        }}
                      >
                        <div className="min-w-40 flex-1">
                          <label
                            className="wf-label"
                            htmlFor={`member-username-${company.id}`}
                          >
                            {dict.companies.memberUsername}
                          </label>
                          <input
                            id={`member-username-${company.id}`}
                            name="username"
                            required
                            minLength={3}
                            maxLength={30}
                            className="wf-input"
                          />
                        </div>
                        <div className="w-36">
                          <label
                            className="wf-label"
                            htmlFor={`member-role-${company.id}`}
                          >
                            {dict.companies.memberRole}
                          </label>
                          <select
                            id={`member-role-${company.id}`}
                            name="role"
                            className="wf-input"
                            defaultValue="member"
                          >
                            <option value="member">
                              {dict.companies.roleMember}
                            </option>
                            <option value="admin">{dict.companies.roleAdmin}</option>
                          </select>
                        </div>
                        <Button type="submit" disabled={memberPending} className="px-3 py-2 text-xs">
                          {memberPending ? dict.companies.adding : dict.companies.add}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => setMemberFormId(null)}
                          className="px-3 py-2 text-xs"
                        >
                          {dict.companies.cancel}
                        </Button>
                      </form>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setMemberFormId(company.id)}
                        className="mt-3 px-3 py-2 text-xs"
                      >
                        {dict.companies.addMember}
                      </Button>
                    )
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
