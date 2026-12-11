"use client";

import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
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
    <Panel title={`Booked appointments${data ? ` (${next.length} upcoming)` : ""}`} description="Booked by the AI assistant in customer chats" bodyClassName="p-0"
           actions={<Link href="/appointments" className="text-xs font-medium text-primary hover:underline">All appointments</Link>}>
      {next.length === 0 ? (
        <p className="p-5 text-xs text-muted-foreground">{data ? "No upcoming appointments." : "Loading…"}</p>
      ) : (
        <ul className="divide-y">
          {next.slice(0, 5).map((a) => (
            <li key={a.id}>
              <Link href={a.lead_id ? `/leads/${a.lead_id}` : "/appointments"} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 transition-colors hover:bg-muted/60">
                <span className="tabular text-sm font-semibold text-primary">{a.when}</span>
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
  const { data, error, loading, reload } = useApi<Dashboard>("/api/dashboard", {
    pollMs: (d) => ((d?.totals.in_queue ?? 0) > 0 ? 3000 : 15000),
  });

  return (
    <div className="fade-in">
      <PageHeader
        title="Dashboard"
        description="Live counts from the lead database. Inbound leads asked for service; outbound prospects were found in a synthetic directory and have not expressed interest."
        actions={
          <Button variant="outline" onClick={() => reload()} className="pressable h-9">
            <RefreshCw className="size-4" aria-hidden /> Refresh
          </Button>
        }
      />
      {error && <ErrorState message={error} onRetry={() => reload()} />}
      {loading && !data && <Loading />}
      {data && (
        <div className="grid gap-6">
          {data.totals.in_queue > 0 && (
            <p className="rounded-lg border border-primary/20 bg-secondary px-4 py-2.5 text-sm text-secondary-foreground" role="status">
              The local AI is processing {data.totals.in_queue} lead{data.totals.in_queue === 1 ? "" : "s"}. Counts update automatically.
            </p>
          )}

          <UpcomingAppointments />

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Total leads" value={data.totals.total} hint={`${data.totals.inbound} inbound · ${data.totals.outbound} outbound`} />
            <Stat label="Hot" tone="hot" value={data.totals.hot} hint="score ≥ 75" />
            <Stat label="Warm" tone="warm" value={data.totals.warm} hint="score 45–74" />
            <Stat label="Cold" tone="cold" value={data.totals.cold} hint="score < 45" />
            <Stat label="Needs review" tone="alert" value={data.totals.needs_review} hint={`${data.totals.processing_failed} failed processing`} />
            <Stat label="Excluded" tone="muted" value={data.totals.disqualified + data.totals.spam}
                  hint={`${data.totals.disqualified} disqualified · ${data.totals.spam} spam`} />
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
              <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
                <Panel title="Leads created per day" description="Last 14 days, by lead type">
                  <TrendChart data={data.trend} />
                </Panel>
                <Panel title="Top qualified inbound leads" description="Highest deterministic scores"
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
              </div>
              <div className="grid gap-6 lg:grid-cols-3">
                <Panel title="Leads by source"><HBarChart data={data.by_source} title="Leads by source" /></Panel>
                <Panel title="Leads by service" description="Processed leads only"><HBarChart data={data.by_service} title="Leads by service" /></Panel>
                <Panel title="Recent activity" bodyClassName="p-0"
                       actions={<Link href="/activity" className="text-xs font-medium text-primary hover:underline">All activity</Link>}>
                  <ul className="divide-y text-sm">
                    {data.recent_activity.slice(0, 8).map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                        <span className="truncate">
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
