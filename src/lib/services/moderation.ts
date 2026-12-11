import { db } from "@/db/client";
import { toIso } from "@/lib/format";
import { recordAuditLog } from "./admin";

export type HiddenContent = {
  id: string;
  hiddenAt: string | null;
  hiddenReason: string | null;
};

export type ContentKind = "post" | "comment";

/**
 * Hiding is reversible and never deletes: the row keeps its body, author and
 * replies, and every public read path filters on hidden_at. Restoring clears
 * the three moderation columns and writes another audit row.
 */
export async function setContentHidden(input: {
  kind: ContentKind;
  id: string;
  adminId: string;
  hidden: boolean;
  reason: string | null;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<{ content: HiddenContent } | { error: "not_found" }> {
  const table = input.kind === "post" ? "posts" : "comments";

  const { rows } = await db().query<{
    id: string;
    hidden_at: string | null;
    hidden_reason: string | null;
  }>(
    `update ${table}
        set hidden_at = case when $2 then now() else null end,
            hidden_by_profile_id = case when $2 then $3::uuid else null end,
            hidden_reason = case when $2 then $4 else null end
      where id = $1::uuid
      returning id, hidden_at, hidden_reason`,
    [input.id, input.hidden, input.adminId, input.reason],
  );
  const row = rows[0];
  if (!row) return { error: "not_found" };

  await recordAuditLog({
    actorProfileId: input.adminId,
    action: `${input.kind}.${input.hidden ? "hide" : "restore"}`,
    entityType: input.kind,
    entityId: row.id,
    ip: input.ip,
    userAgent: input.userAgent,
    metadata: { reason: input.reason, hidden: input.hidden },
  });

  return {
    content: {
      id: row.id,
      hiddenAt: row.hidden_at ? toIso(row.hidden_at) : null,
      hiddenReason: row.hidden_reason,
    },
  };
}
