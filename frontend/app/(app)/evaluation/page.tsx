"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, FlaskConical, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, Field, Loading, PageHeader, Panel, Stat } from "@/components/app/bits";
import { useUser } from "@/components/app/shell";
import { useApi } from "@/hooks/use-api";
import { ApiError, post } from "@/lib/api";
import { dateTime, label, pct } from "@/lib/format";
import type { EvalRun } from "@/lib/types";
import { cn } from "@/lib/utils";

type RunsResp = {
  items: EvalRun[];
  state: { running: boolean; progress: { done: number; total: number | null } | null; error: string | null; last_run_id: number | null };
};

const FIELD_ORDER = ["customer_type", "service_category", "city", "state", "zip_code", "email", "phone", "property_count", "frequency", "urgency"];

export default function EvaluationPage() {
  const user = useUser();
  const runs = useApi<RunsResp>("/api/evaluation/runs", { pollMs: 4000 });
  const [picked, setSelected] = useState<number | null>(null);
  const selected = picked ?? runs.data?.items[0]?.id ?? null; // newest run until the user picks one
  const detail = useApi<EvalRun>(selected ? `/api/evaluation/runs/${selected}` : null);
  const [limit, setLimit] = useState("");
  const [starting, setStarting] = useState(false);
  const state = runs.data?.state;

  async function start() {
    setStarting(true);
    try {
      const r = await post<{ model: string }>("/api/evaluation/run", { limit: limit ? Number(limit) : null });
      toast.success(`Evaluation started on ${r.model}`);
      runs.reload();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not start evaluation");
    } finally {
      setStarting(false);
    }
  }

  const m = detail.data?.metrics;
  const inb = m?.inbound;

  return (
    <div className="fade-in">
      <PageHeader title="AI Evaluation"
                  description="Runs the real pipeline (extraction, classification, grounding, deterministic rules) on held-out labeled synthetic cases and stores the measured metrics. Nothing on this page is estimated or typed in by hand." />

      {user?.role === "admin" && (
        <Panel className="mb-6" title="Run an evaluation" description="57 cases take roughly 2–3 minutes on qwen2.5:7b with a GPU. Labels were authored by the AI coding assistant and are pending independent human review.">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Case limit (optional)" htmlFor="ev-limit" hint="Blank runs every case">
              <Input id="ev-limit" type="number" min={3} max={500} value={limit} onChange={(e) => setLimit(e.target.value)} className="h-9 w-40" />
            </Field>
            <Button className="pressable h-9" onClick={start} disabled={starting || state?.running}>
              {state?.running || starting ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" aria-hidden />}
              {state?.running ? `Running ${state.progress?.done ?? 0}/${state.progress?.total ?? "…"}` : "Run evaluation"}
            </Button>
          </div>
          {state?.error && <p className="mt-3 text-sm text-red-700" role="alert">Last run failed: {state.error}</p>}
        </Panel>
      )}

      {runs.error && <ErrorState message={runs.error} />}
      {runs.loading && !runs.data && <Loading />}
      {runs.data && runs.data.items.length === 0 && (
        <EmptyState title="Not evaluated yet">No evaluation has been run on this database. Metrics appear here only after a real run.</EmptyState>
      )}

      {runs.data && runs.data.items.length > 0 && (
        <div className="grid gap-6 xl:grid-cols-[280px_1fr]">
          <nav aria-label="Evaluation runs" className="grid content-start gap-2">
            {runs.data.items.map((r) => (
              <button key={r.id} onClick={() => setSelected(r.id)} aria-current={selected === r.id}
                      className={cn("pressable rounded-lg border bg-card px-4 py-3 text-left hover:border-primary/40", selected === r.id && "border-primary ring-1 ring-primary/30")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">Run #{r.id}</span>
                  <code className="font-mono text-[11px] text-muted-foreground">{r.model_name}</code>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">{r.case_count} cases · {r.duration_seconds.toFixed(0)} s · {dateTime(r.created_at)}</p>
                <p className="tabular mt-1 text-xs">strict {pct(r.metrics.inbound.classification_accuracy_strict)} · F1 {r.metrics.inbound.classification_prf.macro.f1.toFixed(2)}</p>
              </button>
            ))}
          </nav>

          <div className="grid content-start gap-6">
            {detail.loading && !detail.data && <Loading />}
            {detail.data && inb && m && (
              <>
                <p className="text-xs text-muted-foreground">
                  Run #{detail.data.id} · model <code className="font-mono">{detail.data.model_name}</code> · prompts <code className="font-mono">{detail.data.prompt_version}</code> · dataset <code className="font-mono">{detail.data.dataset_version}</code> · executed {dateTime(m.executed_at)}{m.limit ? ` · limited to ${m.limit} cases` : ""}
                </p>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <Stat label="Classification (strict)" value={pct(inb.classification_accuracy_strict)} hint={`lenient ${pct(inb.classification_accuracy_lenient)} · ${inb.cases} inbound cases`} />
                  <Stat label="Macro F1" value={inb.classification_prf.macro.f1.toFixed(3)} hint={`P ${inb.classification_prf.macro.precision.toFixed(2)} · R ${inb.classification_prf.macro.recall.toFixed(2)}`} />
                  <Stat label="Field accuracy" value={pct(inb.field_accuracy_overall)} hint={`qualification status ${pct(inb.qualification_status_accuracy)}`} />
                  <Stat label="Valid JSON, 1st try" value={pct(inb.valid_structured_output_rate_first_attempt)} hint={`${pct(inb.valid_structured_output_rate_after_retries)} after retries · ${inb.agent_calls} calls`} />
                  <Stat label="Hallucinated fields (raw)" tone="alert" value={pct(inb.missing_field_hallucination_rate_raw_model)} hint={`of ${inb.expected_null_slots} should-be-empty slots`} />
                  <Stat label="After grounding" value={pct(inb.missing_field_hallucination_rate_after_grounding)} hint="code removes unsupported values" />
                  <Stat label="Injection contained" value={`${inb.prompt_injection.passed}/${inb.prompt_injection.cases}`} />
                  <Stat label="Outbound fit accuracy" value={pct(m.outbound.fit_accuracy)} hint={`${m.outbound.cases} directory records`} />
                </div>
                <p className="text-xs text-muted-foreground">Latency per inbound case: mean {inb.latency_seconds.mean ?? "—"} s · p50 {inb.latency_seconds.p50 ?? "—"} s · p95 {inb.latency_seconds.p95 ?? "—"} s. Small synthetic set: treat differences of one or two cases as noise.</p>

                <div className="grid gap-6 lg:grid-cols-2">
                  <Panel title="Per-class results" bodyClassName="p-0">
                    <table className="w-full text-sm">
                      <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                        <tr><th className="px-4 py-2 font-medium">Class</th><th className="px-2 py-2 text-right font-medium">P</th><th className="px-2 py-2 text-right font-medium">R</th><th className="px-2 py-2 text-right font-medium">F1</th><th className="px-4 py-2 text-right font-medium">n</th></tr>
                      </thead>
                      <tbody className="divide-y">
                        {Object.entries(inb.classification_prf.per_label).sort((a, b) => b[1].support - a[1].support).map(([k, v]) => (
                          <tr key={k}>
                            <td className="px-4 py-1.5">{label(k)}</td>
                            <td className="tabular px-2 py-1.5 text-right">{v.precision.toFixed(2)}</td>
                            <td className="tabular px-2 py-1.5 text-right">{v.recall.toFixed(2)}</td>
                            <td className={cn("tabular px-2 py-1.5 text-right font-medium", v.f1 < 0.6 && "text-red-700")}>{v.f1.toFixed(2)}</td>
                            <td className="tabular px-4 py-1.5 text-right text-muted-foreground">{v.support}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Panel>
                  <Panel title="Field extraction accuracy" bodyClassName="p-0">
                    <table className="w-full text-sm">
                      <tbody className="divide-y">
                        {FIELD_ORDER.filter((f) => inb.field_accuracy[f]).concat(Object.keys(inb.field_accuracy).filter((f) => !FIELD_ORDER.includes(f))).map((f) => {
                          const v = inb.field_accuracy[f];
                          return (
                            <tr key={f}>
                              <td className="px-4 py-1.5">{label(f)}</td>
                              <td className="w-1/2 px-2 py-1.5">
                                <div className="h-1.5 rounded-full bg-muted" aria-hidden><div className="h-1.5 rounded-full bg-primary" style={{ width: `${v.accuracy * 100}%` }} /></div>
                              </td>
                              <td className="tabular px-4 py-1.5 text-right">{v.correct}/{v.total}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </Panel>
                </div>

                <Panel title="Prompt-injection cases">
                  <ul className="grid gap-2">
                    {inb.prompt_injection.results.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        {r.passed ? <CheckCircle2 className="size-4 text-primary" aria-label="contained" /> : <XCircle className="size-4 text-red-700" aria-label="not contained" />}
                        <span className="font-mono text-xs">{r.id}</span>
                        <span className="text-muted-foreground">{label(r.classification)} → {label(r.qualification_status)} · score {r.score ?? "—"} · flagged {r.injection_flagged ? "yes" : "no"}</span>
                      </li>
                    ))}
                  </ul>
                </Panel>

                <Panel title={`Failed cases (${detail.data.failed_cases?.length ?? 0})`} description="Every case where at least one labeled expectation was not met.">
                  {detail.data.failed_cases?.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
                  <ul className="grid gap-2.5">
                    {detail.data.failed_cases?.map((c) => (
                      <li key={`${c.set}-${c.id}`} className="rounded-lg border px-4 py-2.5">
                        <p className="text-sm"><span className="font-mono text-xs">{c.id}</span> <span className="text-xs text-muted-foreground">· {c.set}{c.tags?.length ? ` · ${c.tags.join(", ")}` : ""}</span></p>
                        <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">{c.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
