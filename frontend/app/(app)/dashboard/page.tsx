"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
  Activity, ArrowRight, Bot, CalendarCheck2, ChartNoAxesColumnIncreasing, CheckCircle2, ChevronRight, CircleAlert,
  CircleCheck, Database, Download, Flame, Layers, Settings, ShieldCheck, UsersRound, type LucideIcon,
} from "lucide-react";
import { ErrorState, Loading, PageHeader, Panel, PriorityBadge } from "@/components/app/bits";
import { HBarChart, TrendChart } from "@/components/app/charts";
import { useApi } from "@/hooks/use-api";
import { label, location, relative } from "@/lib/format";
import type { AppointmentList, Dashboard, LeadSummary, Paged } from "@/lib/types";
import { cn } from "@/lib/utils";

type AiStatus = {
  ollama: { reachable: boolean };
  agents: { success: number; failed: number }[];
  queue: { worker_enabled: boolean };
};
type Recent = LeadSummary & { created_at: string };

/** A tiny trend line drawn from real daily counts. */
function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const points = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100},${28 - (v / max) * 26}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 w-24 shrink-0 text-[#3fa815]" aria-hidden>
      <polygon points={`0,30 ${points} 100,30`} fill="currentColor" opacity="0.12" />
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Kpi({ href, icon: Icon, tint, value, name, note, spark }: {
  href: string; icon: LucideIcon; tint: string; value: ReactNode; name: string; note: string; spark?: number[];
}) {
  return (
    <li>
      <Link href={href} className="staff-stat flex h-full items-center gap-4 border p-5">
        <span className={cn("grid size-14 shrink-0 place-items-center rounded-2xl", tint)}><Icon className="size-7" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="tabular block text-3xl leading-tight font-extrabold">{value}</span>
          <span className="block text-sm font-medium">{name}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{note}</span>
        </span>
        {spark && <span className="self-end max-sm:hidden"><Sparkline values={spark} /></span>}
      </Link>
    </li>
  );
}

function RecentLeads() {
  const { data } = useApi<Paged<Recent>>("/api/leads?page_size=5", { pollMs: 10000 });
  return (
    <Panel icon={UsersRound} title="Recent Leads" description="Latest leads captured" bodyClassName="p-0"
           actions={<Link href="/leads" className="staff-more">View all leads <ArrowRight aria-hidden /></Link>}>
      {!data?.items.length ? <p className="p-5 text-sm text-muted-foreground">{data ? "No leads yet." : "Loading…"}</p> : (
        <ul className="divide-y">
          {data.items.map((l) => (
            <li key={l.id}>
              <Link href={`/leads/${l.id}`} className="staff-row flex items-center gap-3 px-5 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{l.display_name ?? `Lead #${l.id}`}</span>
                  <span className="block truncate text-xs text-muted-foreground">{label(l.service_category)} · {location(l)}</span>
                </span>
                <PriorityBadge priority={l.priority} />
                <span className="w-16 shrink-0 text-right text-xs text-muted-foreground">{relative(l.created_at)}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function AutomationHealth({ status }: { status: AiStatus | null }) {
  const ai = !!status?.ollama.reachable && !!status.queue.worker_enabled;
  const rows: [string, boolean][] = [
    ["Lead capture", true], ["AI reading and sorting", ai], ["Lead scoring", true], ["Follow-up drafts", ai], ["Appointment booking", true],
  ];
  return (
    <Panel icon={Activity} title="Automation Health" description="Status of each automated step" bodyClassName="p-0">
      {!status ? <p className="p-5 text-sm text-muted-foreground">Checking…</p> : (
        <ul className="divide-y">
          {rows.map(([name, ok]) => (
            <li key={name} className="flex items-center gap-3 px-5 py-2.5 text-sm">
              {ok ? <CircleCheck className="size-5 shrink-0 text-primary" aria-hidden /> : <CircleAlert className="size-5 shrink-0 text-amber-600" aria-hidden />}
              <span className="flex-1">{name}</span>
              <span className={cn("rounded-md px-2.5 py-0.5 text-xs font-semibold", ok ? "bg-primary/10 text-primary" : "bg-amber-100 text-amber-800")}>{ok ? "Running" : "Paused"}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const TOOLS = [
  { href: "/settings", icon: Settings, title: "Business Settings", text: "Services, areas and scoring" },
  { href: "/ai", icon: Bot, title: "AI Processing", text: "Agents and run history" },
  { href: "/capture", icon: Database, title: "Data Import", text: "Add or import leads" },
  { href: "/activity", icon: CheckCircle2, title: "Activity Logs", text: "See who did what" },
];

export default function DashboardPage() {
  const [trendDays, setTrendDays] = useState(14);
  const { data, error, loading, reload } = useApi<Dashboard>("/api/dashboard", {
    pollMs: (d) => ((d?.totals.in_queue ?? 0) > 0 ? 3000 : 15000),
  });
  const appts = useApi<AppointmentList>("/api/appointments", { pollMs: 10000 });
  const ai = useApi<AiStatus>("/api/ai/status", { pollMs: 10000 });

  const days = data?.trend.slice(-trendDays) ?? [];
  const booked = appts.data?.items.filter((a) => a.status !== "cancelled") ?? [];
  const upcoming = appts.data ? booked.filter((a) => a.status === "booked" && a.starts_at >= appts.data!.now) : [];
  const succeeded = ai.data?.agents.reduce((n, a) => n + a.success, 0) ?? 0;
  const runs = succeeded + (ai.data?.agents.reduce((n, a) => n + a.failed, 0) ?? 0);

  return (
    <div className="fade-in">
      <PageHeader
        title="Operations Overview"
        description="Live leads, appointments and automation health. All data is synthetic."
        actions={
          <>
            <select aria-label="Lead trend period" value={trendDays} onChange={(e) => setTrendDays(Number(e.target.value))}
                    className="h-11 rounded-xl border bg-card px-3 text-sm font-semibold">
              <option value={7}>Last 7 days</option>
              <option value={14}>Last 14 days</option>
            </select>
            <a href="/api/leads/export.csv" download className="staff-cta"><Download className="size-4" aria-hidden /> Export Report</a>
          </>
        }
      />
      {error && <ErrorState message={error} onRetry={() => reload()} />}
      {loading && !data && <Loading />}
      {data && (
        <div className="grid gap-5">
          {data.totals.in_queue > 0 && (
            <p className="rounded-lg border border-primary/20 bg-secondary px-4 py-2.5 text-sm text-secondary-foreground" role="status">
              The local AI is processing {data.totals.in_queue} lead{data.totals.in_queue === 1 ? "" : "s"}. Counts update automatically.
            </p>
          )}

          <ul className="grid gap-4 sm:grid-cols-2 min-[87.5rem]:grid-cols-4">
            <Kpi href="/leads" icon={UsersRound} tint="bg-[#e6f6dc] text-[#2f7d14]" value={data.totals.total} name="Total Leads"
                 note={`${data.totals.inbound} inbound · ${data.totals.outbound} outbound`} spark={days.map((d) => d.inbound + d.outbound)} />
            <Kpi href="/leads" icon={Flame} tint="bg-red-50 text-red-600" value={data.totals.hot} name="Hot Leads"
                 note={`${data.totals.warm} warm · ${data.totals.cold} cold`} />
            <Kpi href="/appointments" icon={CalendarCheck2} tint="bg-[#e6f6dc] text-[#2f7d14]" value={appts.data ? booked.length : "—"} name="Appointments"
                 note={`${upcoming.length} upcoming`} spark={days.map((d) => booked.filter((a) => a.created_at.startsWith(d.date)).length)} />
            <Kpi href="/ai" icon={CircleCheck} tint="bg-[#e6f6dc] text-[#2f7d14]" value={runs ? `${Math.round((succeeded / runs) * 100)}%` : "—"} name="AI Run Success"
                 note={runs ? `${succeeded} of ${runs} AI runs finished` : "No AI runs yet"} />
          </ul>

          <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
            <Panel icon={ChartNoAxesColumnIncreasing} title="Lead Trend" description={`Inbound leads vs. outbound prospects, last ${trendDays} days`}>
              <TrendChart data={days} />
            </Panel>
            <RecentLeads />
          </div>

          <div className="grid gap-5 lg:grid-cols-2 min-[87.5rem]:grid-cols-3">
            <AutomationHealth status={ai.data} />
            <Panel icon={Layers} title="Leads by Service" description="Processed leads only">
              <HBarChart data={data.by_service} title="Leads by service" />
            </Panel>
            <Panel icon={ShieldCheck} title="System & Account" description="Admin tools and quick actions" className="lg:max-[87.5rem]:col-span-2">
              <ul className="grid gap-3 sm:grid-cols-2">
                {TOOLS.map(({ href, icon: Icon, title, text }) => (
                  <li key={href}>
                    <Link href={href} className="staff-tool">
                      <Icon className="size-6 shrink-0 text-primary" aria-hidden />
                      <span className="min-w-0 flex-1"><strong>{title}</strong><span>{text}</span></span>
                      <ChevronRight className="size-4 shrink-0 text-primary" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <Panel icon={CalendarCheck2} title={`Booked appointments${appts.data ? ` (${upcoming.length} upcoming)` : ""}`} bodyClassName="p-0"
                 actions={<Link href="/appointments" className="staff-more">All appointments <ArrowRight aria-hidden /></Link>}>
            {upcoming.length === 0 ? <p className="p-5 text-sm text-muted-foreground">{appts.data ? "No upcoming appointments." : "Loading…"}</p> : (
              <ul className="divide-y">
                {upcoming.slice(0, 5).map((a) => (
                  <li key={a.id}>
                    <Link href={a.lead_id ? `/leads/${a.lead_id}` : "/appointments"} className="staff-row flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5">
                      <span className="tabular rounded-lg bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">
                        {new Date(a.starts_at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                      </span>
                      <span className="min-w-0 flex-1 basis-40 truncate text-sm">{a.customer_name} · {a.service}</span>
                      <span className="truncate text-xs text-muted-foreground">{a.location}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
