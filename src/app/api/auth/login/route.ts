import type { NextRequest } from "next/server";
import { verifyPassword } from "@/lib/auth/crypto";
import {
  LOCALE_COOKIE,
  SESSION_COOKIE,
  createSession,
  sessionCookieOptions,
} from "@/lib/auth/session";
import {
  apiError,
  apiOk,
  clientIp,
  fieldErrors,
  guardMutation,
  readJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { findProfileByEmail } from "@/lib/services/profiles";
import { loginSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const parsed = loginSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid input.", fieldErrors(parsed.error));
  }

  const ip = clientIp(request);
  const limit = await checkRateLimit(`login:${ip}:${parsed.data.email}`, 10, 900);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Too many sign-in attempts.", {
      retryAfter: limit.retryAfterSeconds,
    });
  }

  const profile = await findProfileByEmail(parsed.data.email);
  const passwordOk = profile
    ? await verifyPassword(parsed.data.password, profile.password_hash)
    : false;

  if (!profile || !passwordOk) {
    return apiError(401, "invalid_credentials", "Incorrect email or password.");
  }
  if (profile.suspended_at) {
    return apiError(403, "account_suspended", "This account is suspended.");
  }
  if (!profile.email_verified_at) {
    return apiError(
      403,
      "email_not_verified",
      "Confirm your email address before signing in.",
    );
  }

  const session = await createSession(profile.id, {
    userAgent: request.headers.get("user-agent") ?? undefined,
    ip,
  });

  const response = apiOk({
    user: {
      id: profile.id,
      username: profile.username,
      displayName: profile.display_name,
      locale: profile.locale,
      role: profile.role,
    },
  });
  response.cookies.set(SESSION_COOKIE, session.token, sessionCookieOptions());
  response.cookies.set(LOCALE_COOKIE, profile.locale, {
    path: "/",
    sameSite: "lax",
    maxAge: 365 * 24 * 60 * 60,
  });
  return response;
}
