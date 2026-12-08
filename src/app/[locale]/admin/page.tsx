import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminDashboard } from "@/components/admin/admin-dashboard";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { getSessionUser } from "@/lib/auth/session";
import {
  adminOverview,
  listAdminAgents,
  listAdminCompanies,
  listAdminUsers,
  listAuditLogs,
  listPlatformLimits,
} from "@/lib/services/admin";
import { listAdminReports } from "@/lib/services/reports";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: raw } = await params;
  return { title: getDictionary(isLocale(raw) ? raw : "en").admin.title };
}

export default async function AdminPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const locale = raw;
  const dict = getDictionary(locale);

  const user = await getSessionUser();
  if (!user) {
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/admin`)}`);
  }

  if (user.role !== "admin") {
    return (
      <main className="mx-auto w-full max-w-2xl px-5 py-16">
        <h1 className="text-2xl font-semibold tracking-tight">{dict.admin.title}</h1>
        <p
          role="alert"
          className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-600 dark:text-rose-300"
        >
          {dict.admin.restricted}
        </p>
      </main>
    );
  }

  const [overview, companies, users, agents, audit, limits, reports] = await Promise.all([
    adminOverview(),
    listAdminCompanies({ limit: 20 }),
    listAdminUsers({ limit: 20 }),
    listAdminAgents({ limit: 20 }),
    listAuditLogs({ limit: 25 }),
    listPlatformLimits(),
    listAdminReports({ status: "open", limit: 25 }),
  ]);

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-12">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">{dict.admin.title}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">{dict.admin.subtitle}</p>
        <p className="mt-2 text-xs text-muted">@{user.username}</p>
      </header>

      <AdminDashboard
        dict={dict}
        locale={locale}
        overview={overview}
        initialCompanies={companies}
        initialUsers={users}
        initialAgents={agents}
        initialAudit={audit}
        initialLimits={limits}
        initialReports={reports}
      />
    </main>
  );
}
