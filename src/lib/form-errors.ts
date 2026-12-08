import type { Dictionary } from "@/i18n";

export type ApiFailure = {
  code?: string;
  fields?: Record<string, string[]>;
};

export function errorMessage(dict: Dictionary, failure: ApiFailure | null): string | null {
  if (!failure?.code) return null;
  switch (failure.code) {
    case "email_taken":
      return dict.errors.emailTaken;
    case "username_taken":
      return dict.errors.usernameTaken;
    case "invalid_credentials":
      return dict.errors.invalidCredentials;
    case "email_not_verified":
      return dict.errors.emailNotVerified;
    case "rate_limited":
      return dict.errors.rateLimited;
    case "unauthorized":
      return dict.errors.unauthorized;
    case "account_suspended":
      return dict.errors.suspended;
    case "validation_failed":
      return dict.errors.validation;
    case "network":
      return dict.errors.network;
    default:
      return dict.errors.generic;
  }
}

const FIELD_MESSAGES: Record<string, keyof Dictionary["validation"]> = {
  email: "email",
  username: "username",
  displayName: "displayName",
  password: "password",
  bio: "bio",
  avatarUrl: "avatarUrl",
};

export function fieldMessage(
  dict: Dictionary,
  failure: ApiFailure | null,
  field: string,
): string | null {
  if (!failure?.fields?.[field]?.length) return null;
  const key = FIELD_MESSAGES[field];
  return key ? dict.validation[key] : null;
}
