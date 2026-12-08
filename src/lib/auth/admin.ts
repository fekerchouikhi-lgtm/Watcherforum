import { NextResponse } from "next/server";
import { apiError } from "@/lib/http";
import { getSessionUser, type SessionUser } from "./session";

/**
 * Guards the administration API. Moderators cannot reach it in Phase 5:
 * the role exists in the schema but no dashboard permission is granted to it.
 */
export async function requireAdmin(): Promise<
  { user: SessionUser; response: null } | { user: null; response: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return { user: null, response: apiError(401, "unauthorized", "You need to sign in.") };
  }
  if (user.role !== "admin") {
    return {
      user: null,
      response: apiError(403, "forbidden", "Only platform administrators can do that."),
    };
  }
  return { user, response: null };
}
