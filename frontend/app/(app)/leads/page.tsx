"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Copy, Download, Loader2, Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, NativeSelect, PageHeader, PriorityBadge, ScoreMeter, StatusBadge } from "@/components/app/bits";
import { useApi } from "@/hooks/use-api";
import { qs } from "@/lib/api";
import { dateTime, label, location } from "@/lib/format";
import type { LeadSummary, Paged } from "@/lib/types";
import { cn } from "@/lib/utils";

const SOURCES = ["web_form", "chat", "message", "sms_simulated", "email_simulated", "social_simulated", "csv_import", "json_import",
  "demo_dataset", "directory_import", "directory_demo", "manual_prospect"];
const SERVICES = ["lawn_mowing", "lawn_maintenance", "landscaping", "yard_cleanup", "leaf_removal", "hedge_trimming", "mulching",
  "commercial_maintenance", "mosquito_tick_control", "fertilization_weed_control", "aeration_overseeding", "snow_removal", "tree_removal", "pest_control", "pool_service", "irrigation_install", "hardscaping_construction", "indoor_service", "unknown"];
const STATUSES = ["qualified", "needs_review", "existing_customer", "disqualified", "spam", "processing_failed", "pending"];

type SortKey = "created_at" | "lead_score" | "qualification_status" | "source";
type Sort = { key: SortKey; order: "asc" | "desc" };

function SortHead({ k, children, sort, onToggle }: { k: SortKey; children: string; sort: Sort; onToggle: (k: SortKey) => void }) {
  return (
    <th scope="col" className="px-3 py-2.5 font-medium" aria-sort={sort.key === k ? (sort.order === "asc" ? "ascending" : "descending") : "none"}>
      <button onClick={() => onToggle(k)} className="inline-flex min-h-8 items-center gap-1 hover:text-foreground">
        {children}
        {sort.key === k && (sort.order === "asc" ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />)}
      </button>
    </th>
  );
}

export default function LeadsPage() {
  const router = useRouter();
  const query = useSearchParams().get("q") ?? ""; // set by the search box in the header
  const [search, setSearch] = useState(query);
  const [debounced, setDebounced] = useState(query);
  const [seenQuery, setSeenQuery] = useState(query);
  if (query !== seenQuery) {
    setSeenQuery(query);
    setSearch(query);
  }
  const [f, setF] = useState({ lead_type: "", source: "", service: "", priority: "", status: "", date_from: "", date_to: "" });
  const [sort, setSort] = useState<Sort>({ key: "created_at", order: "desc" });
  const [page, setPage] = useState(1);
  const pageSize = 25;

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const params = useMemo(() => ({
    search: debounced, ...f,
    date_from: f.date_from ? `${f.date_from}T00:00:00` : "", date_to: f.date_to ? `${f.date_to}T23:59:59` : "",
    sort: sort.key, order: sort.order, page, page_size: pageSize,
  }), [debounced, f, sort, page]);
  const path = `/api/leads${qs(params)}`;
  const { data, error, loading, reload } = useApi<Paged<LeadSummary>>(path, {
    pollMs: (d) => (d?.items.some((l) => l.processing_status === "queued" || l.processing_status === "processing") ? 2500 : null),
  });
  const exportHref = `/api/leads/export.csv${qs({ search: debounced, lead_type: f.lead_type, source: f.source, service: f.service, priority: f.priority, status: f.status })}`;
  const pages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;
  const filtersOn = Object.values(f).some(Boolean) || !!debounced;

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, order: s.order === "asc" ? "desc" : "asc" } : { key, order: "desc" }));
  }
  const sel = (k: keyof typeof f) => (v: string) => {
    setF({ ...f, [k]: v });
    setPage(1);
  };
  const head = { sort, onToggle: toggleSort };

  return (
    <div className="fade-in">
      <PageHeader
        title="All Leads"
        description="Inbound leads and outbound prospects in one table. Scores are computed by deterministic rules; outbound scores measure suitability, not interest."
        actions={
          <a href={exportHref} className={buttonVariants({ variant: "outline", className: "pressable h-9" })} download>
            <Download className="size-4" aria-hidden /> Export CSV
          </a>
        }
      />

      <div className="mb-4 grid gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, business, email, city or message…"
                 aria-label="Search leads" className="h-9 pl-9" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect label="Lead type" value={f.lead_type} onChange={sel("lead_type")}>
            <option value="">All types</option><option value="inbound">Inbound leads</option><option value="outbound">Outbound prospects</option>
          </NativeSelect>
          <NativeSelect label="Qualification" value={f.status} onChange={sel("status")}>
            <option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </NativeSelect>
          <NativeSelect label="Priority" value={f.priority} onChange={sel("priority")}>
            <option value="">All priorities</option><option value="hot">Hot</option><option value="warm">Warm</option><option value="cold">Cold</option>
          </NativeSelect>
          <NativeSelect label="Source" value={f.source} onChange={sel("source")}>
            <option value="">All sources</option>{SOURCES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </NativeSelect>
          <NativeSelect label="Service" value={f.service} onChange={sel("service")}>
            <option value="">All services</option>{SERVICES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </NativeSelect>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">From
            <input type="date" value={f.date_from} onChange={(e) => sel("date_from")(e.target.value)} aria-label="Created from"
                   className="h-9 rounded-lg border border-input bg-background px-2 text-sm text-foreground" />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">To
            <input type="date" value={f.date_to} onChange={(e) => sel("date_to")(e.target.value)} aria-label="Created to"
                   className="h-9 rounded-lg border border-input bg-background px-2 text-sm text-foreground" />
          </label>
          {filtersOn && (
            <Button variant="ghost" className="h-9 text-xs" onClick={() => { setSearch(""); setF({ lead_type: "", source: "", service: "", priority: "", status: "", date_from: "", date_to: "" }); setPage(1); }}>
              Clear filters
            </Button>
          )}
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={() => reload()} />}

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-medium">Lead</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Service</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Location</th>
                <SortHead k="source" {...head}>Source</SortHead>
                <SortHead k="qualification_status" {...head}>Status</SortHead>
                <SortHead k="lead_score" {...head}>Score</SortHead>
                <th scope="col" className="px-3 py-2.5 font-medium">Priority</th>
                <SortHead k="created_at" {...head}>Created</SortHead>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data?.items.map((l) => (
                <tr key={l.id} onClick={() => router.push(`/leads/${l.id}`)} className="cursor-pointer transition-colors hover:bg-muted/50">
                  <td className="max-w-[280px] px-3 py-2.5">
                    <Link href={`/leads/${l.id}`} onClick={(e) => e.stopPropagation()} className="block truncate font-medium hover:text-primary">
                      {l.display_name ?? `Lead #${l.id}`}
                    </Link>
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className={cn("rounded px-1 text-[10px] font-medium", l.lead_type === "inbound" ? "bg-secondary text-primary" : "bg-violet-50 text-violet-800")}>
                        {l.lead_type === "inbound" ? "IN" : "OUT"}
                      </span>
                      <span className="truncate">{l.message_preview}</span>
                    </span>
                    {(l.duplicate_of_id || l.injection_suspected) && (
                      <span className="mt-1 flex gap-1.5">
                        {l.duplicate_of_id && <span className="inline-flex items-center gap-1 text-[11px] text-amber-800"><Copy className="size-3" aria-hidden />Possible duplicate of #{l.duplicate_of_id}</span>}
                        {l.injection_suspected && <span className="inline-flex items-center gap-1 text-[11px] text-red-700"><AlertTriangle className="size-3" aria-hidden />Injection flag</span>}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{label(l.service_category)}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{location(l)}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{label(l.source)}</td>
                  <td className="px-3 py-2.5">
                    {l.processing_status === "queued" || l.processing_status === "processing" ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" aria-hidden />{label(l.processing_status)}</span>
                    ) : <StatusBadge status={l.qualification_status} />}
                  </td>
                  <td className="px-3 py-2.5"><ScoreMeter score={l.lead_score} /></td>
                  <td className="px-3 py-2.5"><PriorityBadge priority={l.priority} /></td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-xs text-muted-foreground">{dateTime(l.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {loading && !data && <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading leads…</div>}
        {data && data.items.length === 0 && (
          <div className="p-5">
            <EmptyState title={filtersOn ? "No leads match these filters" : "No leads yet"}>
              {filtersOn ? "Try clearing a filter." : "Capture a message or load the demo dataset from Lead Capture."}
            </EmptyState>
          </div>
        )}
        {data && data.total > 0 && (
          <div className="flex items-center justify-between border-t px-4 py-2.5 text-xs text-muted-foreground">
            <span className="tabular">{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, data.total)} of {data.total}</span>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="size-9" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft className="size-4" /></Button>
              <span className="tabular px-1">Page {page} / {pages}</span>
              <Button variant="ghost" size="icon" className="size-9" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight className="size-4" /></Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
