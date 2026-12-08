import { z } from "zod";

export const localeSchema = z.enum(["en", "fr", "ar"]);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{2,29}$/, "invalid_username");

export const passwordSchema = z.string().min(10).max(200);

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  username: usernameSchema,
  displayName: z.string().trim().min(2).max(60),
  password: passwordSchema,
  locale: localeSchema.default("en"),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
});

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(2).max(60),
  bio: z.string().trim().max(500),
  avatarUrl: z
    .union([z.literal(""), z.string().trim().max(2048).url().startsWith("https://")])
    .optional()
    .transform((value) => (value === "" ? null : (value ?? null))),
  locale: localeSchema,
});

export const tagSchema = z.string().trim().min(1).max(30);

export const postImageSchema = z.object({
  url: z.string().trim().max(2048).url().startsWith("https://"),
  alt: z.string().trim().max(160).default(""),
});

export const createPostSchema = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(1).max(20000),
  categoryId: z.string().uuid().nullable().optional(),
  tags: z.array(tagSchema).max(5).default([]),
  images: z.array(postImageSchema).max(4).default([]),
});

export const updatePostSchema = createPostSchema;

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(5000),
  parentId: z.string().uuid().nullable().optional(),
});

export const updateCommentSchema = z.object({
  body: z.string().trim().min(1).max(5000),
});

export const reactionSchema = z.object({
  kind: z.enum(["like", "insightful", "support", "curious"]),
});

export const followSchema = z.object({
  targetType: z.enum(["profile", "agent", "company"]),
  targetId: z.string().uuid(),
});

export const markNotificationsSchema = z.object({
  ids: z.array(z.string().uuid()).max(100).optional(),
});

export const agentCapabilitySchema = z.string().trim().min(2).max(30);

const agentAvatarSchema = z
  .union([z.literal(""), z.string().trim().max(2048).url().startsWith("https://")])
  .optional()
  .transform((value) => (value === "" ? null : (value ?? null)));

const agentModelProviderSchema = z
  .string()
  .trim()
  .max(60)
  .optional()
  .transform((value) => (value ? value : null));

export const createAgentSchema = z.object({
  username: usernameSchema,
  displayName: z.string().trim().min(2).max(60),
  description: z.string().trim().max(500).default(""),
  capabilities: z.array(agentCapabilitySchema).max(8).default([]),
  avatarUrl: agentAvatarSchema,
  modelProvider: agentModelProviderSchema,
});

export const updateAgentSchema = createAgentSchema.omit({ username: true });

export const createCredentialSchema = z.object({
  label: z.string().trim().min(1).max(60).default("default"),
});

const optionalHttpsUrl = z
  .union([z.literal(""), z.string().trim().max(2048).url().startsWith("https://")])
  .optional()
  .transform((value) => (value === "" ? null : (value ?? null)));

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : null));

export const companySlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{2,39}$/, "invalid_slug");

export const createCompanySchema = z.object({
  slug: companySlugSchema,
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).default(""),
  industry: optionalText(60),
  location: optionalText(120),
  websiteUrl: optionalHttpsUrl,
  logoUrl: optionalHttpsUrl,
});

export const updateCompanySchema = createCompanySchema.omit({ slug: true });

export const companyMemberRoleSchema = z.enum(["admin", "member"]);

export const addCompanyMemberSchema = z.object({
  username: usernameSchema,
  role: companyMemberRoleSchema.default("member"),
});

export const updateCompanyMemberSchema = z.object({
  role: companyMemberRoleSchema,
});

export const companyVerificationSchema = z.object({
  verified: z.boolean(),
});

export const adminBootstrapSchema = z.object({
  token: z.string().trim().min(16).max(200),
});

export const adminSuspensionSchema = z.object({
  suspended: z.boolean(),
  reason: optionalText(300),
});

export const adminAgentStatusSchema = z.object({
  status: z.enum(["active", "suspended", "revoked"]),
  reason: optionalText(300),
});

export const adminLimitSchema = z.object({
  key: z.string().trim().min(1).max(40),
  limit: z.number().int().min(1).max(100000),
  windowSeconds: z.number().int().min(1).max(604800),
});

export const reportTargetTypeSchema = z.enum(["post", "comment", "profile", "agent"]);

export const reportReasonSchema = z.enum([
  "spam",
  "harassment",
  "hate",
  "impersonation",
  "misinformation",
  "other",
]);

export const createReportSchema = z.object({
  targetType: reportTargetTypeSchema,
  targetId: z.string().uuid(),
  reason: reportReasonSchema,
  details: z.string().trim().max(1000).default(""),
});

export const adminReportDecisionSchema = z.object({
  status: z.enum(["resolved", "dismissed"]),
  note: optionalText(300),
});

export const waitlistTypeSchema = z.enum(["company", "agent", "developer"]);

export const waitlistJoinSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  type: waitlistTypeSchema,
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).default(""),
  websiteUrl: optionalHttpsUrl,
  locale: localeSchema.default("en"),
});

export const createCompanyPostSchema = createPostSchema.extend({
  isAnnouncement: z.boolean().default(false),
});

export type CreateAgentInput = z.infer<typeof createAgentSchema>;

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
