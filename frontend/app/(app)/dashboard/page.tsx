"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, ArrowRight, CalendarCheck2, ChartNoAxesColumnIncreasing, CheckCircle2, Layers, Plus, RefreshCw, Target, Trophy } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState, ErrorState, Loading, PageHeader, Panel, PriorityBadge, ScoreMeter, Stat } from "@/components/app/bits";
import { HBarChart, TrendChart } from "@/components/app/charts";
import { useApi } from "@/hooks/use-api";
import { label, location, relative } from "@/lib/format";
import type { AppointmentList, Dashboard } from "@/lib/types";

function UpcomingAppointments() {
  const { data } = useApi<AppointmentList>("/api/appointments", { pollMs: 10000 });
  const next = data?.items.filter((a) => a.status === "booked" && a.starts_at >= data.now) ?? [];
  return (
    <Panel icon={CalendarCheck2} title={`Booked appointments${data ? ` (${next.length} upcoming)` : ""}`} bodyClassName="p-0"
           actions={<Link href="/appointments" className="text-xs font-medium text-primary hover:underline">All appointments</Link>}>
      {next.length === 0 ? (
        <p className="p-5 text-xs text-muted-foreground">{data ? "No upcoming appointments." : "Loading…"}</p>
      ) : (
        <ul className="divide-y">
          {next.slice(0, 5).map((a) => (
            <li key={a.id}>
              <Link href={a.lead_id ? `/leads/${a.lead_id}` : "/appointments"} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 transition-colors hover:bg-muted/60">
                <span className="tabular rounded-lg bg-[#edf7e4] px-3 py-1 text-sm font-semibold text-primary">{a.when}</span>
                <span className="min-w-0 flex-1 basis-40 truncate text-sm">{a.customer_name} · {a.service}</span>
                <span className="truncate text-xs text-muted-foreground">{a.location}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export default function DashboardPage() {
  const [trendDays, setTrendDays] = useState(14);
  const { data, error, loading, reload } = useApi<Dashboard>("/api/dashboard", {
    pollMs: (d) => ((d?.totals.in_queue ?? 0) > 0 ? 3000 : 15000),
  });

  return (
    <div className="fade-in">
      <div className="dashboard-summary">
        <PageHeader
          title="Dashboard"
          description="Live counts from the lead database. Inbound leads asked for service; outbound prospects were found in a synthetic directory and have not expressed interest."
          actions={
            <>
              <select aria-label="Lead trend period" value={trendDays} onChange={e => setTrendDays(Number(e.target.value))}
                      className="h-10 rounded-xl border bg-white px-3 text-sm">
                <option value={7}>Trend · Last 7 days</option>
                <option value={14}>Trend · Last 14 days</option>
              </select>
              <Button variant="outline" aria-label="Refresh dashboard" title="Refresh dashboard" onClick={() => reload()} className="size-10 rounded-xl bg-white">
                <RefreshCw className="size-4" aria-hidden />
              </Button>
              <Link href="/capture" className="inline-flex h-10 items-center gap-2 rounded-full bg-[#06263e] px-5 text-sm font-bold text-white hover:bg-[#123951]"><Plus className="size-4" aria-hidden /> New Lead</Link>
            </>
          }
        />
      </div>
      {error && <ErrorState message={error} onRetry={() => reload()} />}
      {loading && !data && <Loading />}
      {data && (
        <div className="grid gap-6">
          {data.totals.in_queue > 0 && (
            <p className="rounded-lg border border-primary/20 bg-secondary px-4 py-2.5 text-sm text-secondary-foreground" role="status">
              The local AI is processing {data.totals.in_queue} lead{data.totals.in_queue === 1 ? "" : "s"}. Counts update automatically.
            </p>
          )}

          <div className="dashboard-metrics grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
            <Stat label="Total leads" value={data.totals.total} hint={`${data.totals.inbound} inbound · ${data.totals.outbound} outbound`} />
            <Stat label="Hot leads" tone="hot" value={data.totals.hot} hint="Score ≥ 75" />
            <Stat label="Warm leads" tone="warm" value={data.totals.warm} hint="Score 45–74" />
            <Stat label="Cold leads" tone="cold" value={data.totals.cold} hint="Score < 45" />
            <Stat label="Needs review" tone="alert" value={data.totals.needs_review} hint={`${data.totals.processing_failed} failed processing`} />
            <Stat label="Excluded" tone="muted" value={data.totals.disqualified + data.totals.spam}
                  hint={`${data.totals.disqualified} disqualified · ${data.totals.spam} spam`} />
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.07fr_1fr]">
            <Panel icon={ChartNoAxesColumnIncreasing} title="Leads created per day" description={`Last ${trendDays} days · by lead type`}>
              <TrendChart data={data.trend.slice(-trendDays)} />
            </Panel>
            <UpcomingAppointments />
          </div>
          {data.totals.total === 0 ? (
            <EmptyState title="No leads yet" action={
              <div className="flex gap-2">
                <Link href="/capture" className={buttonVariants({ className: "pressable" })}>Capture a lead</Link>
                <Link href="/finder" className={buttonVariants({ variant: "outline", className: "pressable" })}>Find prospects</Link>
              </div>
            }>
              Submit a synthetic message, load the demo dataset, or import a business directory to see the pipeline work.
            </EmptyState>
          ) : (
            <>
              <div className="dashboard-details grid gap-4 md:grid-cols-2">
                <Panel icon={Target} title="Leads by source"><HBarChart data={data.by_source} title="Leads by source" /></Panel>
                <Panel icon={Layers} title="Leads by service" description="Processed leads only"><HBarChart data={data.by_service} title="Leads by service" /></Panel>
                <Panel icon={Trophy} title="Top qualified inbound leads" description="Highest deterministic scores"
                       actions={<Link href="/leads" className="text-xs font-medium text-primary hover:underline">All leads</Link>}
                       bodyClassName="p-0">
                  {data.top_leads.length === 0 ? (
                    <p className="p-5 text-xs text-muted-foreground">No qualified inbound leads yet.</p>
                  ) : (
                    <ul className="divide-y">
                      {data.top_leads.map((l) => (
                        <li key={l.id}>
                          <Link href={`/leads/${l.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-muted/60">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{l.display_name ?? `Lead #${l.id}`}</p>
                              <p className="truncate text-xs text-muted-foreground">{label(l.service_category)} · {location(l)}</p>
                            </div>
                            <ScoreMeter score={l.lead_score} compact />
                            <PriorityBadge priority={l.priority} />
                            <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
                <Panel icon={Activity} title="Recent activity" bodyClassName="p-0"
                       actions={<Link href="/activity" className="text-xs font-medium text-primary hover:underline">All activity</Link>}>
                  <ul className="divide-y text-sm">
                    {data.recent_activity.slice(0, 8).map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                        <CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden />
                        <span className="min-w-0 flex-1 truncate">
                          {label(a.action)}
                          {a.entity_type === "lead" && a.entity_id && (
                            <Link href={`/leads/${a.entity_id}`} className="ml-1 text-primary hover:underline">#{a.entity_id}</Link>
                          )}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">{relative(a.timestamp)}</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
