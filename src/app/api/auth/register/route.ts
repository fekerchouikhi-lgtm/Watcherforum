import type { NextRequest } from "next/server";
import { hashPassword } from "@/lib/auth/crypto";
import {
  issueVerificationToken,
  verificationUrl,
} from "@/lib/auth/verification";
import { sendVerificationEmail } from "@/lib/email";
import {
  apiError,
  apiOk,
  clientIp,
  fieldErrors,
  guardMutation,
  readJson,
} from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { createProfile, emailExists, usernameExists } from "@/lib/services/profiles";
import { registerSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const guard = guardMutation(request);
  if (guard) return guard;

  const parsed = registerSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(422, "validation_failed", "Invalid input.", fieldErrors(parsed.error));
  }

  const limit = await checkRateLimit(`register:${clientIp(request)}`, 10, 3600);
  if (!limit.allowed) {
    return apiError(
      429,
      "rate_limited",
      "Too many registration attempts. Try again later.",
      { retryAfter: limit.retryAfterSeconds },
    );
  }

  const { email, username, displayName, password, locale } = parsed.data;

  if (await emailExists(email)) {
    return apiError(409, "email_taken", "That email address is already registered.");
  }
  if (await usernameExists(username)) {
    return apiError(409, "username_taken", "That username is already taken.");
  }

  const passwordHash = await hashPassword(password);

  let profile;
  try {
    profile = await createProfile({ email, username, displayName, passwordHash, locale });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "23505") {
      return apiError(409, "username_taken", "That email or username is already registered.");
    }
    console.error("[register] insert failed", error);
    return apiError(500, "internal_error", "Could not create the account.");
  }

  const token = await issueVerificationToken(profile.id);
  const origin = `${(request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "")).trim()}://${request.headers.get("host") ?? request.nextUrl.host}`;
  const verifyUrl = verificationUrl(token, origin);
  const delivery = await sendVerificationEmail(email, verifyUrl);

  return apiOk(
    {
      user: {
        id: profile.id,
        username: profile.username,
        displayName: profile.display_name,
        locale: profile.locale,
        emailVerified: false,
      },
      emailDelivered: delivery.delivered,
      ...(process.env.NODE_ENV === "production" || delivery.delivered
        ? {}
        : { devVerificationUrl: verifyUrl }),
    },
    201,
  );
}
