import { db } from "@/db/client";

export type WaitlistType = "company" | "agent" | "developer";

export type WaitlistEntry = {
  email: string;
  type: WaitlistType;
  name: string;
  description: string;
  websiteUrl: string | null;
  locale: string;
};

/**
 * Adds an early-access request. The unique index on (lower(email), type) makes
 * the duplicate check race-free; the service translates it to a 409.
 */
export async function joinWaitlist(
  entry: WaitlistEntry,
): Promise<{ id: string } | { error: "duplicate" }> {
  try {
    const { rows } = await db().query<{ id: string }>(
      `insert into waitlist (email, type, name, agent_desc, website_url, locale)
       values ($1, $2, $3, $4, $5, $6)
       returning id`,
      [
        entry.email.toLowerCase(),
        entry.type,
        entry.name,
        entry.description,
        entry.websiteUrl,
        entry.locale,
      ],
    );
    const row = rows[0];
    return row ? { id: row.id } : { error: "duplicate" };
  } catch (error) {
    if ((error as { code?: string }).code === "23505") return { error: "duplicate" };
    throw error;
  }
}
