"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { FileUp, Loader2, Radar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, ErrorState, NativeSelect, PageHeader, Panel, PriorityBadge, ScoreMeter, StatusBadge } from "@/components/app/bits";
import { LeadResult } from "@/components/app/lead-result";
import { useApi } from "@/hooks/use-api";
import { ApiError, post, qs, upload } from "@/lib/api";
import { label, location } from "@/lib/format";
import type { LeadSummary, Paged } from "@/lib/types";

type DirRecord = { id: string; business_name: string; category: string; description: string; city: string; state: string };

export default function FinderPage() {
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [sort, setSort] = useState("created_at");
  const [busy, setBusy] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [single, setSingle] = useState<Record<string, string>>({});
  const [lastId, setLastId] = useState<number | null>(null);
  const [showDir, setShowDir] = useState(false);
  const prospects = useApi<Paged<LeadSummary>>(`/api/leads${qs({ lead_type: "outbound", status, priority, sort, order: "desc", page_size: 100 })}`, {
    pollMs: (d) => (d?.items.some((l) => l.processing_status === "queued" || l.processing_status === "processing") ? 2500 : null),
  });
  const dir = useApi<{ notice: string; records: DirRecord[] }>(showDir ? "/api/discovery/demo-directory" : null);

  async function act(name: string, fn: () => Promise<void>) {
    setBusy(name);
    try {
      await fn();
      prospects.reload(true);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  function analyze(e: FormEvent) {
    e.preventDefault();
    act("single", async () => {
      const body = Object.fromEntries(Object.entries(single).filter(([, v]) => v.trim()));
      const r = await post<{ lead_ids: number[] }>("/api/discovery/analyze", body);
      setLastId(r.lead_ids[0]);
      setSingle({});
    });
  }

  const pending = prospects.data?.items.filter((l) => l.processing_status === "queued" || l.processing_status === "processing").length ?? 0;
  const set = (k: string) => (e: { target: { value: string } }) => setSingle({ ...single, [k]: e.target.value });

  return (
    <div className="fade-in">
      <PageHeader title="Lead Finder" description="Outbound discovery over a synthetic local business directory. The AI judges whether a business could benefit from lawn care; it never claims the business wants to buy." />

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Demo directory" description="A new batch of 12 fictional businesses every run">
          <div className="grid gap-3">
            <Button className="pressable h-9 w-fit" disabled={!!busy}
                    onClick={() => act("demo", async () => { setSort("created_at"); setStatus(""); setPriority(""); const r = await post<{ created: number }>("/api/discovery/demo-directory/random?count=12"); toast.success(`${r.created} new businesses queued for the discovery agent`); })}>
              {busy === "demo" ? <Loader2 className="size-4 animate-spin" /> : <Radar className="size-4" aria-hidden />} Run discovery on demo directory
            </Button>
            <button onClick={() => setShowDir(!showDir)} className="w-fit text-xs text-primary hover:underline">{showDir ? "Hide" : "Preview"} directory records</button>
          </div>
        </Panel>
        <Panel title="Import a directory" description="CSV or JSON with business_name, category, description, city, state, zip_code…">
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (file) act("import", async () => { const r = await upload<{ created: number; skipped: unknown[] }>("/api/discovery/import", file); toast.success(`${r.created} queued, ${r.skipped.length} skipped`); }); }}>
            <label htmlFor="dir-file" className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 py-2.5 text-sm hover:bg-muted/50"
                   title="Try sample_data/business_directory_sample.csv">
              <FileUp className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 truncate">{file ? file.name : "Choose a CSV or JSON file"}</span>
              <input id="dir-file" type="file" accept=".csv,.json" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <p className="-mt-1 truncate text-xs text-muted-foreground">Sample: <code className="font-mono">sample_data/business_directory_sample.csv</code></p>
            <Button type="submit" variant="outline" className="pressable h-9 w-fit" disabled={!file || !!busy}>
              {busy === "import" && <Loader2 className="size-4 animate-spin" />} Import and analyze
            </Button>
          </form>
        </Panel>
        <Panel title="Analyze one prospect" description="Enter a new fictional business">
          <form className="grid gap-2.5" onSubmit={analyze}>
            <Input aria-label="Business name" placeholder="Business name *" value={single.business_name ?? ""} onChange={set("business_name")} required className="h-9" />
            <div className="grid grid-cols-2 gap-2">
              <Input aria-label="Category" placeholder="Category (e.g. hotel)" value={single.category ?? ""} onChange={set("category")} className="h-9" />
              <Input aria-label="City" placeholder="City" value={single.city ?? ""} onChange={set("city")} className="h-9" />
            </div>
            <Textarea aria-label="Description" placeholder="Description of the property" rows={2} value={single.description ?? ""} onChange={set("description")} />
            <Button type="submit" variant="outline" className="pressable h-9 w-fit" disabled={!single.business_name?.trim() || !!busy}>
              {busy === "single" && <Loader2 className="size-4 animate-spin" />} Analyze
            </Button>
          </form>
        </Panel>
      </div>

      {lastId && <div className="mt-4"><LeadResult leadId={lastId} /></div>}

      {showDir && (
        <Panel className="mt-6" title="Demo directory records" description={dir.data?.notice}>
          {dir.loading ? <p className="text-sm text-muted-foreground">Loading…</p> : (
            <ul className="grid max-h-72 gap-2 overflow-y-auto text-sm sm:grid-cols-2">
              {dir.data?.records.map((r) => (
                <li key={r.id} className="rounded-lg bg-muted/50 px-3 py-2">
                  <p className="font-medium">{r.business_name} <span className="text-xs font-normal text-muted-foreground">· {label(r.category)} · {r.city}, {r.state}</span></p>
                  <p className="text-xs text-muted-foreground">{r.description}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      <Panel className="mt-6" bodyClassName="p-0"
             title="Discovered prospects"
             description={pending ? `Discovery agent working… ${pending} remaining` : sort === "created_at" ? "Newest first. All analyzed prospects are saved; track them with the pipeline status on each prospect." : "Sorted by suitability score. All analyzed prospects are saved; track them with the pipeline status on each prospect."}
             actions={
               <div className="flex gap-2">
                 <NativeSelect label="Sort" value={sort} onChange={setSort} className="h-8 text-xs">
                   <option value="created_at">Newest first</option><option value="lead_score">Best fit first</option>
                 </NativeSelect>
                 <NativeSelect label="Status" value={status} onChange={setStatus} className="h-8 text-xs">
                   <option value="">All</option><option value="qualified">Qualified</option><option value="needs_review">Needs review</option><option value="disqualified">Not a fit</option>
                 </NativeSelect>
                 <NativeSelect label="Suitability" value={priority} onChange={setPriority} className="h-8 text-xs">
                   <option value="">Any suitability</option><option value="hot">High</option><option value="warm">Medium</option><option value="cold">Low</option>
                 </NativeSelect>
               </div>
             }>
        {prospects.error && <div className="p-4"><ErrorState message={prospects.error} /></div>}
        {prospects.data && prospects.data.items.length === 0 && (
          <div className="p-5"><EmptyState title="No prospects yet">Run discovery on the demo directory or import your own synthetic directory.</EmptyState></div>
        )}
        {prospects.data && prospects.data.items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">Business</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Potential service</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Location</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Suitability</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Purchase intent</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {prospects.data.items.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/40">
                    <td className="max-w-[300px] px-4 py-2.5">
                      <Link href={`/leads/${p.id}`} className="font-medium hover:text-primary">{p.display_name}</Link>
                      <p className="truncate text-xs text-muted-foreground">{p.message_preview}</p>
                    </td>
                    <td className="px-3 py-2.5">{label(p.service_category)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{location(p)}</td>
                    <td className="px-3 py-2.5">
                      {p.processing_status === "queued" || p.processing_status === "processing"
                        ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" />Analyzing</span>
                        : <StatusBadge status={p.qualification_status === "disqualified" ? "disqualified" : p.qualification_status} />}
                    </td>
                    <td className="px-3 py-2.5"><div className="flex items-center gap-2"><ScoreMeter score={p.lead_score} /><PriorityBadge priority={p.priority} /></div></td>
                    <td className="px-3 py-2.5 text-xs">{p.purchase_intent === "expressed" ? <span className="font-medium text-primary">Expressed in record</span> : <span className="text-muted-foreground">Unknown</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
