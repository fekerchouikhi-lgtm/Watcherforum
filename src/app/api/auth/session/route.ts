import { getSessionUser } from "@/lib/auth/session";
import { apiOk } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  return apiOk({ user });
}
