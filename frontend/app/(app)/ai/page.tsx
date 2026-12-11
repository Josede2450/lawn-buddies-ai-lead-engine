"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, CircleAlert, RefreshCw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState, Loading, NativeSelect, PageHeader, Panel, Stat } from "@/components/app/bits";
import { useApi } from "@/hooks/use-api";
import { qs } from "@/lib/api";
import { dateTime, label } from "@/lib/format";
import type { Paged, Run } from "@/lib/types";
import { cn } from "@/lib/utils";

type Status = {
  ollama: { reachable: boolean; version: string | null; installed: string[]; models: Record<string, { name: string; available: boolean }> };
  active_model: string;
  agents: { name: string; title: string; prompt_version: string; role: string; success: number; failed: number; avg_ms_success: number | null; retries: number }[];
  queue: { size: number; current_lead_id: number | null; worker_enabled: boolean };
};

function Ok({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm", ok ? "text-primary" : "text-red-700")}>
      {ok ? <CheckCircle2 className="size-4" aria-hidden /> : <XCircle className="size-4" aria-hidden />}{children}
    </span>
  );
}

export default function AIPage() {
  const status = useApi<Status>("/api/ai/status", { pollMs: 5000 });
  const [agent, setAgent] = useState("");
  const [runStatus, setRunStatus] = useState("");
  const runs = useApi<Paged<Run>>(`/api/ai/runs${qs({ agent, status: runStatus, page_size: 100 })}`, { pollMs: 8000 });
  const s = status.data;

  return (
    <div className="fade-in">
      <PageHeader title="AI Processing" description="Local model health, agent statistics and every AI run with its validation result. No chain-of-thought is stored or shown; only metadata and validated outputs."
                  actions={<Button variant="outline" className="pressable h-9" onClick={() => { status.reload(); runs.reload(); }}><RefreshCw className="size-4" aria-hidden />Refresh</Button>} />
      {status.error && <ErrorState message={status.error} />}
      {!s && status.loading && <Loading />}
      {s && (
        <div className="grid gap-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border bg-card px-4 py-3.5">
              <p className="text-xs font-medium text-muted-foreground">Ollama server</p>
              <div className="mt-1.5"><Ok ok={s.ollama.reachable}>{s.ollama.reachable ? `Running · v${s.ollama.version}` : "Not reachable"}</Ok></div>
              {!s.ollama.reachable && <p className="mt-1 text-xs text-muted-foreground">Start it with <code className="font-mono">ollama serve</code>. Leads stay queued or are marked failed — nothing is faked.</p>}
            </div>
            {Object.entries(s.ollama.models).map(([role, m]) => (
              <div key={role} className="rounded-xl border bg-card px-4 py-3.5">
                <p className="text-xs font-medium text-muted-foreground">{label(role)} model {role === "primary" && m.name === s.active_model ? "· active" : ""}</p>
                <div className="mt-1.5"><Ok ok={m.available}><code className="font-mono text-[13px]">{m.name}</code></Ok></div>
                {!m.available && <p className="mt-1 text-xs text-muted-foreground">Run <code className="font-mono">ollama pull {m.name}</code></p>}
              </div>
            ))}
          </div>
          {s.active_model !== s.ollama.models.primary?.name && (
            <p className="flex items-center gap-2 text-sm"><CircleAlert className="size-4 text-warning" aria-hidden />Active model overridden in Settings: <code className="font-mono">{s.active_model}</code></p>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Queue" value={s.queue.size} hint={s.queue.current_lead_id ? <>Processing <Link className="text-primary hover:underline" href={`/leads/${s.queue.current_lead_id}`}>#{s.queue.current_lead_id}</Link></> : "Idle"} />
            <Stat label="Successful runs" value={s.agents.reduce((a, x) => a + x.success, 0)} />
            <Stat label="Failed runs" tone="alert" value={s.agents.reduce((a, x) => a + x.failed, 0)} hint={`${s.agents.reduce((a, x) => a + x.retries, 0)} retries used`} />
          </div>

          <Panel title="Agents" description="Five specialized agents share one local model. None has tools, file, network or database access." bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr><th className="px-5 py-2.5 font-medium">Agent</th><th className="px-3 py-2.5 font-medium">Prompt</th><th className="px-3 py-2.5 text-right font-medium">Success</th><th className="px-3 py-2.5 text-right font-medium">Failed</th><th className="px-3 py-2.5 text-right font-medium">Retries</th><th className="px-5 py-2.5 text-right font-medium">Avg time</th></tr>
                </thead>
                <tbody className="divide-y">
                  {s.agents.map((a) => (
                    <tr key={a.name}>
                      <td className="px-5 py-2.5"><p className="font-medium">{a.title}</p><p className="text-xs text-muted-foreground">{a.role}</p></td>
                      <td className="px-3 py-2.5 font-mono text-xs">{a.prompt_version}</td>
                      <td className="tabular px-3 py-2.5 text-right">{a.success}</td>
                      <td className={cn("tabular px-3 py-2.5 text-right", a.failed > 0 && "text-red-700")}>{a.failed}</td>
                      <td className="tabular px-3 py-2.5 text-right">{a.retries}</td>
                      <td className="tabular px-5 py-2.5 text-right">{a.avg_ms_success !== null ? `${(a.avg_ms_success / 1000).toFixed(1)} s` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      <Panel className="mt-6" title="Recent runs" bodyClassName="p-0"
             actions={
               <div className="flex gap-2">
                 <NativeSelect label="Agent" value={agent} onChange={setAgent} className="h-8 text-xs">
                   <option value="">All agents</option>
                   {["lead_extraction", "lead_classification", "lead_discovery", "conversational_capture", "followup_recommendation"].map((a) => <option key={a} value={a}>{label(a)}</option>)}
                 </NativeSelect>
                 <NativeSelect label="Run status" value={runStatus} onChange={setRunStatus} className="h-8 text-xs">
                   <option value="">Any status</option><option value="success">Success</option><option value="failed">Failed</option>
                 </NativeSelect>
               </div>
             }>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
              <tr><th className="px-5 py-2.5 font-medium">When</th><th className="px-3 py-2.5 font-medium">Agent</th><th className="px-3 py-2.5 font-medium">Model</th><th className="px-3 py-2.5 font-medium">Status</th><th className="px-3 py-2.5 font-medium">Validation</th><th className="px-3 py-2.5 text-right font-medium">Time</th><th className="px-5 py-2.5 font-medium">Lead</th></tr>
            </thead>
            <tbody className="divide-y">
              {runs.data?.items.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="px-5 py-2 text-xs whitespace-nowrap text-muted-foreground">{dateTime(r.created_at)}</td>
                  <td className="px-3 py-2">{label(r.agent_name)}<span className="block font-mono text-[11px] text-muted-foreground">{r.prompt_version}</span></td>
                  <td className="px-3 py-2 font-mono text-xs">{r.model_name}</td>
                  <td className={cn("px-3 py-2 text-xs font-medium", r.status === "success" ? "text-primary" : "text-red-700")}>{r.status}{r.attempts > 1 && <span className="font-normal text-muted-foreground"> · {r.attempts} attempts</span>}</td>
                  <td className="max-w-[280px] px-3 py-2 text-xs">{r.validation_result}{r.error && <span className="block text-red-700">{r.error}</span>}{r.validation_details && <span className="block text-muted-foreground">{r.validation_details.join(" · ")}</span>}</td>
                  <td className="tabular px-3 py-2 text-right text-xs">{(r.duration_ms / 1000).toFixed(1)} s</td>
                  <td className="px-5 py-2 text-xs">{r.lead_id ? <Link href={`/leads/${r.lead_id}`} className="text-primary hover:underline">#{r.lead_id}</Link> : r.conversation_id ? `chat ${r.conversation_id}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {runs.data && runs.data.items.length === 0 && <p className="p-5 text-sm text-muted-foreground">No runs yet.</p>}
        </div>
      </Panel>
    </div>
  );
}
