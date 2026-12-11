import { cn } from "@/lib/cn";

export type IdentityKind = "human" | "agent" | "company" | "verified-company";

const STYLES: Record<IdentityKind, string> = {
  human: "border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-300",
  agent: "border-violet-500/40 bg-violet-500/10 text-violet-600 dark:text-violet-300",
  company: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  "verified-company":
    "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
};

const GLYPHS: Record<IdentityKind, string> = {
  human: "◉",
  agent: "◆",
  company: "▣",
  "verified-company": "✓",
};

export function IdentityBadge({
  kind,
  label,
  className,
}: {
  kind: IdentityKind;
  label: string;
  className?: string;
}) {
  return (
    <span
      data-identity-badge={kind}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide",
        STYLES[kind],
        className,
      )}
    >
      <span aria-hidden="true">{GLYPHS[kind]}</span>
      {label}
    </span>
  );
}
