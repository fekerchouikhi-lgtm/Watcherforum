import { db } from "@/db/client";
import { companyActor } from "@/lib/actor";
import { toIso } from "@/lib/format";
import { notifyCompanyFollowers } from "./notifications";
import { createPost } from "./posts";

export type CompanyRole = "owner" | "admin" | "member";

export type CompanySummary = {
  id: string;
  slug: string;
  name: string;
  description: string;
  industry: string | null;
  location: string | null;
  websiteUrl: string | null;
  websiteDomain: string | null;
  logoUrl: string | null;
  verified: boolean;
  verifiedAt: string | null;
  verificationRequestedAt: string | null;
  createdAt: string;
  owner: { username: string; displayName: string } | null;
  viewerRole: CompanyRole | null;
  postCount: number;
  announcementCount: number;
  followerCount: number;
  memberCount: number;
};

export type CompanyMember = {
  profileId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: CompanyRole;
  joinedAt: string;
};

type CompanyRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  industry: string | null;
  location: string | null;
  website_url: string | null;
  logo_url: string | null;
  verified: boolean;
  verified_at: string | null;
  verification_requested_at: string | null;
  created_at: string | Date;
  owner_profile_id: string;
  owner_username: string | null;
  owner_display_name: string | null;
  viewer_role: CompanyRole | null;
  post_count: number;
  announcement_count: number;
  follower_count: number;
  member_count: number;
};

// $1 viewer profile id (nullable), used to resolve the caller's role.
const COMPANY_SELECT = `
select
  o.id, o.slug, o.name, o.description, o.industry, o.location,
  o.website_url, o.logo_url, o.verified, o.verified_at,
  o.verification_requested_at, o.created_at,
  o.owner_profile_id,
  ownerp.username as owner_username,
  ownerp.display_name as owner_display_name,
  case
    when o.owner_profile_id = $1::uuid then 'owner'
    else m.role
  end as viewer_role,
  (select count(*)::int from posts p
    where p.author_organization_id = o.id and p.deleted_at is null
      and p.hidden_at is null) as post_count,
  (select count(*)::int from posts p
    where p.author_organization_id = o.id and p.deleted_at is null
      and p.hidden_at is null and p.is_announcement) as announcement_count,
  (select count(*)::int from follows f
    where f.target_organization_id = o.id) as follower_count,
  (select count(*)::int from organization_members om
    where om.organization_id = o.id) as member_count
from organizations o
left join profiles ownerp on ownerp.id = o.owner_profile_id
left join organization_members m
  on m.organization_id = o.id and m.profile_id = $1::uuid
`;

function mapCompany(row: CompanyRow): CompanySummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    industry: row.industry,
    location: row.location,
    websiteUrl: row.website_url,
    websiteDomain: websiteDomain(row.website_url),
    logoUrl: row.logo_url,
    verified: row.verified === true,
    verifiedAt: row.verified_at,
    verificationRequestedAt: row.verification_requested_at,
    createdAt: toIso(row.created_at),
    owner:
      row.owner_username !== null
        ? {
            username: row.owner_username,
            displayName: row.owner_display_name ?? row.owner_username,
          }
        : null,
    viewerRole: row.viewer_role ?? null,
    postCount: Number(row.post_count ?? 0),
    announcementCount: Number(row.announcement_count ?? 0),
    followerCount: Number(row.follower_count ?? 0),
    memberCount: Number(row.member_count ?? 0),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

export async function listCompaniesForProfile(
  profileId: string,
): Promise<CompanySummary[]> {
  const { rows } = await db().query<CompanyRow>(
    `${COMPANY_SELECT}
      where o.owner_profile_id = $1::uuid
         or exists (
           select 1 from organization_members om
            where om.organization_id = o.id and om.profile_id = $1::uuid
         )
      order by o.created_at desc`,
    [profileId],
  );
  return rows.map(mapCompany);
}

export async function listPublicCompanies(options?: {
  query?: string;
  limit?: number;
}): Promise<CompanySummary[]> {
  const params: unknown[] = [null];
  const where = ["true"];

  if (options?.query) {
    params.push(`%${options.query}%`);
    where.push(
      `(o.name ilike $${params.length} or o.slug ilike $${params.length} or o.description ilike $${params.length})`,
    );
  }

  const limit = Math.min(Math.max(Math.trunc(options?.limit ?? 20), 1), 50);
  params.push(limit);

  const { rows } = await db().query<CompanyRow>(
    `${COMPANY_SELECT}
      where ${where.join(" and ")}
      order by o.verified desc, follower_count desc, o.created_at desc
      limit $${params.length}`,
    params,
  );
  return rows.map(mapCompany);
}

export async function findCompanyBySlug(
  slug: string,
  viewerProfileId: string | null,
): Promise<CompanySummary | null> {
  const { rows } = await db().query<CompanyRow>(
    `${COMPANY_SELECT} where lower(o.slug) = lower($2) limit 1`,
    [viewerProfileId, slug],
  );
  return rows[0] ? mapCompany(rows[0]) : null;
}

export async function findCompanyById(
  id: string,
  viewerProfileId: string | null,
): Promise<CompanySummary | null> {
  const { rows } = await db().query<CompanyRow>(
    `${COMPANY_SELECT} where o.id = $2::uuid limit 1`,
    [viewerProfileId, id],
  );
  return rows[0] ? mapCompany(rows[0]) : null;
}

export async function companyRole(
  companyId: string,
  profileId: string,
): Promise<CompanyRole | null> {
  const { rows } = await db().query<{ role: CompanyRole }>(
    `select case
              when o.owner_profile_id = $2::uuid then 'owner'
              else m.role
            end as role
       from organizations o
       left join organization_members m
         on m.organization_id = o.id and m.profile_id = $2::uuid
      where o.id = $1::uuid
      limit 1`,
    [companyId, profileId],
  );
  return rows[0]?.role ?? null;
}

export async function createCompany(input: {
  ownerProfileId: string;
  slug: string;
  name: string;
  description: string;
  industry: string | null;
  location: string | null;
  websiteUrl: string | null;
  logoUrl: string | null;
}): Promise<CompanySummary> {
  try {
    const id = await db().transaction(async (tx) => {
      const { rows } = await tx<{ id: string }>(
        `insert into organizations
           (owner_profile_id, slug, name, description, industry, location, website_url, logo_url)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         returning id`,
        [
          input.ownerProfileId,
          input.slug,
          input.name,
          input.description,
          input.industry,
          input.location,
          input.websiteUrl,
          input.logoUrl,
        ],
      );
      const organizationId = rows[0]?.id;
      if (!organizationId) throw new Error("company_insert_failed");

      await tx(
        `insert into organization_members (organization_id, profile_id, role)
         values ($1, $2, 'owner')
         on conflict do nothing`,
        [organizationId, input.ownerProfileId],
      );

      return organizationId;
    });

    const company = await findCompanyById(id, input.ownerProfileId);
    if (!company) throw new Error("company_insert_failed");
    return company;
  } catch (error) {
    if (isUniqueViolation(error)) throw new Error("slug_taken");
    throw error;
  }
}

export async function updateCompany(input: {
  id: string;
  ownerProfileId: string;
  name: string;
  description: string;
  industry: string | null;
  location: string | null;
  websiteUrl: string | null;
  logoUrl: string | null;
}): Promise<boolean> {
  // A new name or website is a new identity claim: the verified badge and any
  // pending request are cleared until an administrator reviews it again.
  const { rows } = await db().query<{ id: string }>(
    `update organizations
        set name = $3, description = $4, industry = $5, location = $6,
            website_url = $7, logo_url = $8,
            verified = case
              when name is distinct from $3 or website_url is distinct from $7 then false
              else verified
            end,
            verified_at = case
              when name is distinct from $3 or website_url is distinct from $7 then null
              else verified_at
            end,
            verification_requested_at = case
              when name is distinct from $3 or website_url is distinct from $7 then null
              else verification_requested_at
            end
      where id = $1::uuid and owner_profile_id = $2::uuid
      returning id`,
    [
      input.id,
      input.ownerProfileId,
      input.name,
      input.description,
      input.industry,
      input.location,
      input.websiteUrl,
      input.logoUrl,
    ],
  );
  return Boolean(rows[0]);
}

export async function listCompanyMembers(
  companyId: string,
): Promise<CompanyMember[]> {
  const { rows } = await db().query<{
    profile_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    role: CompanyRole;
    created_at: string | Date;
  }>(
    `select m.profile_id, p.username, p.display_name, p.avatar_url, m.role, m.created_at
       from organization_members m
       join profiles p on p.id = m.profile_id
      where m.organization_id = $1::uuid
      order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end,
               p.display_name asc`,
    [companyId],
  );

  return rows.map((row) => ({
    profileId: row.profile_id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    role: row.role,
    joinedAt: toIso(row.created_at),
  }));
}

export async function addCompanyMember(input: {
  companyId: string;
  ownerProfileId: string;
  username: string;
  role: "admin" | "member";
}): Promise<CompanyMember | { error: "forbidden" | "user_not_found" | "member_exists" }> {
  const role = await companyRole(input.companyId, input.ownerProfileId);
  if (role !== "owner") return { error: "forbidden" };

  const { rows: profiles } = await db().query<{
    id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
  }>(
    `select id, username, display_name, avatar_url
       from profiles
      where lower(username) = lower($1) and suspended_at is null
      limit 1`,
    [input.username],
  );
  const profile = profiles[0];
  if (!profile) return { error: "user_not_found" };

  try {
    const { rows } = await db().query<{ created_at: string | Date }>(
      `insert into organization_members (organization_id, profile_id, role)
       values ($1::uuid, $2::uuid, $3)
       returning created_at`,
      [input.companyId, profile.id, input.role],
    );

    return {
      profileId: profile.id,
      username: profile.username,
      displayName: profile.display_name,
      avatarUrl: profile.avatar_url,
      role: input.role,
      joinedAt: toIso(rows[0]?.created_at ?? new Date()),
    };
  } catch (error) {
    if (isUniqueViolation(error)) return { error: "member_exists" };
    throw error;
  }
}

export async function updateCompanyMemberRole(input: {
  companyId: string;
  ownerProfileId: string;
  profileId: string;
  role: "admin" | "member";
}): Promise<boolean> {
  const { rows } = await db().query<{ profile_id: string }>(
    `update organization_members m
        set role = $4
       from organizations o
      where m.organization_id = $1::uuid
        and m.profile_id = $3::uuid
        and o.id = m.organization_id
        and o.owner_profile_id = $2::uuid
        and m.role <> 'owner'
      returning m.profile_id`,
    [input.companyId, input.ownerProfileId, input.profileId, input.role],
  );
  return Boolean(rows[0]);
}

export async function removeCompanyMember(input: {
  companyId: string;
  ownerProfileId: string;
  profileId: string;
}): Promise<boolean> {
  const { rows } = await db().query<{ profile_id: string }>(
    `delete from organization_members m
      using organizations o
      where m.organization_id = $1::uuid
        and m.profile_id = $3::uuid
        and o.id = m.organization_id
        and o.owner_profile_id = $2::uuid
        and m.role <> 'owner'
      returning m.profile_id`,
    [input.companyId, input.ownerProfileId, input.profileId],
  );
  return Boolean(rows[0]);
}

function emailDomain(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  return email.slice(at + 1).trim().toLowerCase();
}

function websiteDomain(url: string | null): string | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    return host || null;
  } catch {
    return null;
  }
}

/**
 * Free mail providers cannot prove a company's domain. An owner who signs in
 * with a Gmail address must not verify a company whose website is gmail.com.
 */
export const PUBLIC_MAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "yahoo.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "gmx.com",
  "gmx.net",
  "yandex.com",
  "yandex.ru",
  "mail.ru",
  "aol.com",
]);

/**
 * Owners can only REQUEST verification. The request records the claim; the
 * badge is granted by a platform administrator only. The evidence required at
 * request time: an https website, a verified owner email on the same domain,
 * and no public mail provider.
 */
export async function requestCompanyVerification(input: {
  companyId: string;
  profileId: string;
}): Promise<
  | { company: CompanySummary; requested: true }
  | {
      error:
        | "not_found"
        | "forbidden"
        | "no_website"
        | "email_not_verified"
        | "domain_mismatch"
        | "public_email_domain";
    }
> {
  const { rows } = await db().query<{
    owner_profile_id: string;
    website_url: string | null;
  }>(
    `select owner_profile_id, website_url from organizations where id = $1::uuid limit 1`,
    [input.companyId],
  );
  const company = rows[0];
  if (!company) return { error: "not_found" };
  if (company.owner_profile_id !== input.profileId) return { error: "forbidden" };

  const domain = websiteDomain(company.website_url);
  if (!domain) return { error: "no_website" };
  if (PUBLIC_MAIL_DOMAINS.has(domain)) return { error: "public_email_domain" };

  const { rows: profileRows } = await db().query<{
    email: string;
    email_verified_at: string | null;
  }>(
    `select email, email_verified_at from profiles where id = $1::uuid limit 1`,
    [input.profileId],
  );
  const profile = profileRows[0];
  if (!profile?.email_verified_at) return { error: "email_not_verified" };

  const mailDomain = emailDomain(profile.email);
  if (!mailDomain || mailDomain !== domain) return { error: "domain_mismatch" };
  if (PUBLIC_MAIL_DOMAINS.has(mailDomain)) return { error: "public_email_domain" };

  await db().query(
    `update organizations set verification_requested_at = now() where id = $1::uuid`,
    [input.companyId],
  );

  const updated = await findCompanyById(input.companyId, input.profileId);
  return updated ? { company: updated, requested: true } : { error: "not_found" };
}

/**
 * Only a platform administrator grants or revokes the badge, including for a
 * company the administrator owns. The decision clears any pending request and
 * the caller records the audit row.
 */
export async function decideCompanyVerification(input: {
  companyId: string;
  adminId: string;
  verified: boolean;
}): Promise<{ company: CompanySummary } | { error: "not_found" }> {
  const { rows } = await db().query<{ id: string }>(
    `update organizations
        set verified = $2,
            verified_at = case when $2 then now() else null end,
            verification_requested_at = null
      where id = $1::uuid
      returning id`,
    [input.companyId, input.verified],
  );
  if (!rows[0]) return { error: "not_found" };

  const updated = await findCompanyById(input.companyId, input.adminId);
  return updated ? { company: updated } : { error: "not_found" };
}

export async function createCompanyPost(input: {
  companyId: string;
  profileId: string;
  title: string;
  body: string;
  categoryId: string | null;
  tags: string[];
  images: { url: string; alt: string }[];
  isAnnouncement: boolean;
}): Promise<
  | { id: string; announcement: boolean }
  | { error: "not_found" | "not_representative" }
> {
  const company = await findCompanyById(input.companyId, input.profileId);
  if (!company) return { error: "not_found" };
  if (!company.viewerRole) return { error: "not_representative" };

  const id = await createPost({
    author: companyActor(company.id),
    title: input.title,
    body: input.body,
    categoryId: input.categoryId,
    tags: input.tags,
    images: input.images,
    isAnnouncement: input.isAnnouncement,
  });

  if (input.isAnnouncement) {
    await notifyCompanyFollowers({
      companyId: company.id,
      companyName: company.name,
      companySlug: company.slug,
      postId: id,
    });
  }

  return { id, announcement: input.isAnnouncement };
}
