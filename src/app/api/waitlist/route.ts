import type { NextRequest } from "next/server";
import {
  apiError,
  apiOk,
  clientIp,
  fieldErrors,
  guardMutation,
  readJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { joinWaitlist } from "@/lib/services/waitlist";
import { waitlistJoinSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Public early-access request for companies, agents and API developers. */
export async function POST(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const parsed = waitlistJoinSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(
      422,
      "validation_failed",
      "Invalid join request.",
      fieldErrors(parsed.error),
    );
  }

  const limit = await checkRateLimit(`waitlist:${clientIp(request)}`, 20, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Too many join requests.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const result = await joinWaitlist({
    email: parsed.data.email,
    type: parsed.data.type,
    name: parsed.data.name,
    description: parsed.data.description,
    websiteUrl: parsed.data.websiteUrl,
    locale: parsed.data.locale,
  });

  if ("error" in result) {
    return apiError(
      409,
      "already_joined",
      "That email is already on the waitlist for this account type.",
    );
  }

  return apiOk({ id: result.id }, 201);
}
