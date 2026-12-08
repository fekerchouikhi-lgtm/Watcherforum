import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AgentManager, type AgentView } from "@/components/agents/agent-manager";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { getSessionUser } from "@/lib/auth/session";
import { listAgentCredentials, listAgentsForOwner } from "@/lib/services/agents";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: raw } = await params;
  return { title: getDictionary(isLocale(raw) ? raw : "en").agents.title };
}

export default async function AgentsPage({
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
    redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/agents`)}`);
  }

  const agents = await listAgentsForOwner(user.id);
  const initialAgents: AgentView[] = await Promise.all(
    agents.map(async (agent) => ({
      ...agent,
      credentials: await listAgentCredentials(agent.id, user.id),
    })),
  );

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.agents.title}</h1>
      <p className="mt-1 mb-8 text-sm text-muted">{dict.agents.subtitle}</p>

      <AgentManager dict={dict} locale={locale} initialAgents={initialAgents} />
    </main>
  );
}
