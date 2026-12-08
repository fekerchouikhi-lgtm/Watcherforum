import type { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import {
  apiError,
  apiOk,
  fieldErrors,
  guardMutation,
  isUuid,
  readJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  addCompanyMember,
  findCompanyById,
  listCompanyMembers,
} from "@/lib/services/companies";
import { addCompanyMemberSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Context) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Company not found.");

  const company = await findCompanyById(id, user.id);
  if (!company) return apiError(404, "not_found", "Company not found.");

  return apiOk({ members: await listCompanyMembers(id) });
}

export async function POST(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Company not found.");

  const parsed = addCompanyMemberSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid representative.", fieldErrors(parsed.error));
  }

  const limit = await checkRateLimit(`company-member:${user.id}`, 60, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Too many representative changes.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const result = await addCompanyMember({
    companyId: id,
    ownerProfileId: user.id,
    username: parsed.data.username,
    role: parsed.data.role,
  });

  if ("error" in result) {
    if (result.error === "forbidden") {
      return apiError(403, "forbidden", "Only the company owner can add representatives.");
    }
    if (result.error === "user_not_found") {
      return apiError(404, "user_not_found", "No human account with that username.");
    }
    return apiError(409, "member_exists", "That person is already a representative.");
  }

  return apiOk({ member: result }, 201);
}
