import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CompanyManager, type CompanyView } from "@/components/companies/company-manager";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { getSessionUser } from "@/lib/auth/session";
import {
  listCompaniesForProfile,
  listCompanyMembers,
} from "@/lib/services/companies";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: raw } = await params;
  return { title: getDictionary(isLocale(raw) ? raw : "en").companies.title };
}

export default async function CompaniesPage({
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
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/companies`)}`);
  }

  const companies = await listCompaniesForProfile(user.id);
  const initialCompanies: CompanyView[] = await Promise.all(
    companies.map(async (company) => ({
      ...company,
      members: await listCompanyMembers(company.id),
    })),
  );

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.companies.title}</h1>
      <p className="mt-1 mb-8 text-sm text-muted">{dict.companies.subtitle}</p>

      <CompanyManager
        dict={dict}
        locale={locale}
        initialCompanies={initialCompanies}
      />
    </main>
  );
}
