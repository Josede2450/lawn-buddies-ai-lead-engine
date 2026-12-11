"use client";

import type { ReactNode } from "react";
import { AlertTriangle, Ban, Flame, Inbox, Layers, Loader2, Search, Snowflake, UsersRound, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { label } from "@/lib/format";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-heading text-[1.75rem] leading-tight font-semibold tracking-tight text-foreground">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, description, actions, children, className, bodyClassName, icon: Icon }: {
  title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string; icon?: LucideIcon;
}) {
  return (
    <section className={cn("staff-panel min-w-0 rounded-xl border bg-card", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-3.5">
          {Icon && <span className="staff-icon grid size-10 shrink-0 place-items-center rounded-xl"><Icon className="size-5" aria-hidden /></span>}
          <div className="min-w-0 flex-1">
            {title && <h2 className="text-sm font-semibold text-foreground">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function Stat({ label: l, value, hint, tone = "default", icon }: {
  label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "hot" | "warm" | "cold" | "alert" | "muted"; icon?: LucideIcon;
}) {
  const [ToneIcon, color] = ({
    default: [UsersRound, "bg-[#e6f6dc] text-[#2f7d14]"], hot: [Flame, "bg-red-50 text-red-600"],
    warm: [Layers, "bg-amber-50 text-amber-600"], cold: [Snowflake, "bg-blue-50 text-blue-600"],
    alert: [Search, "bg-yellow-50 text-yellow-700"], muted: [Ban, "bg-stone-100 text-stone-600"],
  } as const)[tone];
  const Icon = icon ?? ToneIcon;
  return (
    <div className="staff-stat flex min-w-0 flex-wrap content-between items-center gap-3 border bg-card p-4">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-2xl", color)}><Icon className="size-5" aria-hidden /></span>
      <div className="min-w-0 flex-1 basis-16"><div className="tabular text-2xl leading-tight font-bold">{value}</div>
        <div className="text-sm text-muted-foreground">{l}</div></div>
      {hint && <div className="w-full text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = {
  qualified: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  needs_review: "bg-amber-50 text-amber-800 ring-amber-600/25",
  existing_customer: "bg-sky-50 text-sky-800 ring-sky-600/20",
  disqualified: "bg-slate-100 text-slate-700 ring-slate-500/20",
  spam: "bg-rose-50 text-rose-700 ring-rose-600/20",
  processing_failed: "bg-red-50 text-red-700 ring-red-600/25",
  pending: "bg-slate-50 text-slate-600 ring-slate-400/25",
};

export function StatusBadge({ status }: { status: string | null }) {
  const s = status ?? "pending";
  return (
    <span className={cn("inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset", STATUS_STYLE[s] ?? STATUS_STYLE.pending)}>
      {label(s)}
    </span>
  );
}

const PRIORITY_STYLE: Record<string, string> = {
  hot: "bg-red-600 text-white",
  warm: "bg-amber-400 text-amber-950",
  cold: "bg-sky-100 text-sky-900",
};

export function PriorityBadge({ priority }: { priority: string | null }) {
  if (!priority) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className={cn("inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-semibold tracking-wide uppercase", PRIORITY_STYLE[priority])}>
      {priority}
    </span>
  );
}

export function ScoreMeter({ score, compact = false }: { score: number | null; compact?: boolean }) {
  if (score === null || score === undefined) return <span className="text-xs text-muted-foreground">Not scored</span>;
  const color = score >= 75 ? "bg-primary" : score >= 45 ? "bg-warning" : "bg-slate-400";
  return (
    <div className="flex items-center gap-2">
      <span className="tabular w-7 text-right text-sm font-semibold">{score}</span>
      {!compact && (
        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted" role="presentation">
          <div className={cn("h-full rounded-full", color)} style={{ width: `${score}%` }} />
        </div>
      )}
    </div>
  );
}

export function TypeTag({ type }: { type: "inbound" | "outbound" }) {
  return (
    <span className={cn(
      "inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-medium ring-1 ring-inset",
      type === "inbound" ? "bg-white text-primary ring-primary/30" : "bg-violet-50 text-violet-800 ring-violet-600/20",
    )}>
      {type === "inbound" ? "Inbound lead" : "Outbound prospect"}
    </span>
  );
}

const SOURCE_STYLE: Record<string, string> = {
  customer_provided: "bg-sky-50 text-sky-800 ring-sky-600/20",
  directory_record: "bg-sky-50 text-sky-800 ring-sky-600/20",
  ai_extracted: "bg-violet-50 text-violet-800 ring-violet-600/20",
  chat_captured: "bg-violet-50 text-violet-800 ring-violet-600/20",
  pattern_extracted: "bg-slate-100 text-slate-700 ring-slate-500/20",
  manual_correction: "bg-amber-50 text-amber-800 ring-amber-600/25",
};

export function ProvenanceChip({ source }: { source?: string }) {
  if (!source) return null;
  return (
    <span className={cn("inline-flex h-[18px] items-center rounded px-1 text-[10px] font-medium ring-1 ring-inset", SOURCE_STYLE[source] ?? SOURCE_STYLE.pattern_extracted)}>
      {label(source)}
    </span>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center">
      <Inbox className="size-5 text-muted-foreground" aria-hidden />
      <p className="mt-2 text-sm font-medium">{title}</p>
      {children && <p className="mt-1 max-w-sm text-xs text-muted-foreground">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="flex-1">{message}</div>
      {onRetry && (
        <button onClick={onRetry} className="pressable rounded-md px-2 py-0.5 text-xs font-medium underline-offset-2 hover:underline">
          Retry
        </button>
      )}
    </div>
  );
}

export function Loading({ label: l = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground" role="status">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {l}…
    </div>
  );
}

export function NativeSelect({ value, onChange, children, className, label: aria, id }: {
  value: string; onChange: (v: string) => void; children: ReactNode; className?: string; label: string; id?: string;
}) {
  return (
    <select
      id={id}
      aria-label={aria}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        "h-9 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40",
        className,
      )}
    >
      {children}
    </select>
  );
}

export function Field({ label: l, children, htmlFor, hint }: { label: string; children: ReactNode; htmlFor?: string; hint?: string }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={htmlFor} className="text-xs font-medium text-foreground">{l}</label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function SyntheticNotice({ children }: { children?: ReactNode }) {
  return (
    <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      {children ?? "Prototype with synthetic data only. Use made-up names, example.com emails and 555-01xx phone numbers."}
    </p>
  );
}
