import { NextResponse, type NextRequest } from "next/server";
import { consumeVerificationToken } from "@/lib/auth/verification";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");

  if (!token) {
    return NextResponse.redirect(
      new URL("/en/login?verified=invalid", request.url),
      { status: 303 },
    );
  }

  const result = await consumeVerificationToken(token);
  const locale = result?.locale ?? "en";
  const status = result ? "1" : "invalid";

  return NextResponse.redirect(
    new URL(`/${locale}/login?verified=${status}`, request.url),
    { status: 303 },
  );
}
