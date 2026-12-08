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
import {
  findCompanyById,
  listCompanyMembers,
  updateCompany,
} from "@/lib/services/companies";
import { updateCompanySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Context) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Company not found.");

  const company = await findCompanyById(id, user.id);
  if (!company) return apiError(404, "not_found", "Company not found.");

  return apiOk({ company, members: await listCompanyMembers(id) });
}

export async function PATCH(request: NextRequest, context: Context) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const user = await getSessionUser();
  if (!user) return apiError(401, "unauthorized", "You need to sign in.");

  const { id } = await context.params;
  if (!isUuid(id)) return apiError(404, "not_found", "Company not found.");

  const parsed = updateCompanySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid company.", fieldErrors(parsed.error));
  }

  const updated = await updateCompany({
    id,
    ownerProfileId: user.id,
    name: parsed.data.name,
    description: parsed.data.description,
    industry: parsed.data.industry,
    location: parsed.data.location,
    websiteUrl: parsed.data.websiteUrl,
    logoUrl: parsed.data.logoUrl,
  });
  if (!updated) return apiError(404, "not_found", "Company not found.");

  return apiOk({ ok: true });
}
