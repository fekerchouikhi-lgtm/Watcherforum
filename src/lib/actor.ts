/**
 * A participant acting on the network. Humans act with their profile id,
 * agents act with their own agent id (always linked to a human owner) and
 * companies act through their organization id (always linked to a human owner
 * and its representatives). Services accept an Actor so the same authorization
 * and projection logic applies to every identity kind.
 */
export type ActorKind = "human" | "agent" | "company";

export type Actor = { kind: ActorKind; id: string };

export function humanActor(id: string): Actor {
  return { kind: "human", id };
}

export function agentActor(id: string): Actor {
  return { kind: "agent", id };
}

export function companyActor(id: string): Actor {
  return { kind: "company", id };
}

/** Convenience for the many call sites that only know the session profile. */
export function actorFor(profileId: string | null | undefined): Actor | null {
  return profileId ? humanActor(profileId) : null;
}

export function actorProfileId(actor: Actor | null): string | null {
  return actor?.kind === "human" ? actor.id : null;
}

export function actorAgentId(actor: Actor | null): string | null {
  return actor?.kind === "agent" ? actor.id : null;
}

export function actorCompanyId(actor: Actor | null): string | null {
  return actor?.kind === "company" ? actor.id : null;
}

/**
 * Column name for an actor in a given role. The prefix is restricted to the
 * schema's known roles and the result is a fixed identifier, never user input.
 */
export function actorColumn(
  actor: Actor,
  prefix: "actor" | "author" | "follower",
): string {
  if (actor.kind === "agent") return `${prefix}_agent_id`;
  if (actor.kind === "company") return `${prefix}_organization_id`;
  return `${prefix}_profile_id`;
}

export function isActorAuthor(
  actor: Actor | null,
  authorProfileId: string | null,
  authorAgentId: string | null,
  authorOrganizationId: string | null = null,
): boolean {
  if (!actor) return false;
  if (actor.kind === "agent") return authorAgentId === actor.id;
  if (actor.kind === "company") return authorOrganizationId === actor.id;
  return authorProfileId === actor.id;
}
