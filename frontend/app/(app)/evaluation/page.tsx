"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, FlaskConical, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Field, Loading, NativeSelect, PageHeader, Panel } from "@/components/app/bits";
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

const outOf = (rate: number | null, total: number) => Math.round((rate ?? 0) * total);
const invert = (rate: number | null) => (rate === null ? null : 1 - rate);

/** Plain-language rating shared by the cards and bars. */
function rate(score: number) {
  if (score >= 0.9) return { word: "Good", chip: "bg-primary/10 text-primary", bar: "bg-primary" };
  if (score >= 0.7) return { word: "Okay", chip: "bg-amber-100 text-amber-800", bar: "bg-amber-500" };
  return { word: "Needs work", chip: "bg-red-100 text-red-700", bar: "bg-red-500" };
}

function ScoreCard({ question, score, answer }: { question: string; score: number | null; answer: string }) {
  const r = score === null ? null : rate(score);
  return (
    <li className="staff-panel flex flex-col border p-5">
      <h2 className="text-base font-semibold">{question}</h2>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="tabular text-4xl font-extrabold">{score === null ? "—" : `${Math.round(score * 100)}%`}</span>
        {r && <span className={cn("rounded-full px-3 py-1 text-sm font-bold", r.chip)}>{r.word}</span>}
      </div>
      {r && <div className="mt-3 h-2 rounded-full bg-muted" aria-hidden><div className={cn("h-2 rounded-full", r.bar)} style={{ width: `${(score ?? 0) * 100}%` }} /></div>}
      <p className="mt-3 text-sm text-muted-foreground">{answer}</p>
    </li>
  );
}

function Bar({ name, correct, total }: { name: string; correct: number; total: number }) {
  const share = total ? correct / total : 0;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-3 px-5 py-2.5 text-sm">
      <span>{name}</span>
      <div className="h-2 rounded-full bg-muted" aria-hidden><div className={cn("h-2 rounded-full", rate(share).bar)} style={{ width: `${share * 100}%` }} /></div>
      <span className="tabular w-20 text-right">{correct} of {total}</span>
    </li>
  );
}

export default function EvaluationPage() {
  const user = useUser();
  const runs = useApi<RunsResp>("/api/evaluation/runs", { pollMs: 4000 });
  const [picked, setSelected] = useState<number | null>(null);
  const selected = picked ?? runs.data?.items[0]?.id ?? null; // newest run until the user picks one
  const detail = useApi<EvalRun>(selected ? `/api/evaluation/runs/${selected}` : null);
  const [starting, setStarting] = useState(false);
  const state = runs.data?.state;

  async function start() {
    setStarting(true);
    try {
      const r = await post<{ model: string }>("/api/evaluation/run", { limit: null });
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
                  description="How well does the AI do its job? We give it made-up customer messages where we already know the right answer, then count how often it gets them right." />

      {runs.error && <ErrorState message={runs.error} />}
      {runs.loading && !runs.data && <Loading />}

      {runs.data && (
        <div className="mb-6 flex flex-wrap items-end gap-3">
          {runs.data.items.length > 0 && (
            <div className="w-full min-w-0 sm:w-auto [&>div]:grid-cols-[minmax(0,1fr)]">
            <Field label="Showing results from" htmlFor="ev-run">
              <NativeSelect id="ev-run" label="Test run" value={String(selected ?? "")} onChange={(v) => setSelected(Number(v))} className="h-10 w-full min-w-0">
                {runs.data.items.map((r) => (
                  <option key={r.id} value={r.id}>
                    {dateTime(r.created_at)} · {r.model_name} · {outOf(r.metrics.inbound.classification_accuracy_strict, r.metrics.inbound.cases)} of {r.metrics.inbound.cases} messages understood
                  </option>
                ))}
              </NativeSelect>
            </Field>
            </div>
          )}
          {user?.role === "admin" && (
            <Button className="pressable h-10" onClick={start} disabled={starting || state?.running}>
              {state?.running || starting ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" aria-hidden />}
              {state?.running ? `Testing ${state.progress?.done ?? 0} of ${state.progress?.total ?? "…"}` : "Run a new test (2–3 min)"}
            </Button>
          )}
          {state?.error && <p className="w-full text-sm text-red-700" role="alert">Last test failed: {state.error}</p>}
        </div>
      )}

      {runs.data && runs.data.items.length === 0 && (
        <EmptyState title="Not tested yet">Run a test to see how well the AI is doing. Results only appear after a real run.</EmptyState>
      )}
      {detail.loading && !detail.data && <Loading />}

      {detail.data && inb && m && (
        <div className="grid gap-6">
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <ScoreCard question="Does it understand what the customer wants?" score={inb.classification_accuracy_strict}
                       answer={`It picked the right type of request for ${outOf(inb.classification_accuracy_strict, inb.cases)} of ${inb.cases} messages.`} />
            <ScoreCard question="Does it write down the details correctly?" score={inb.field_accuracy_overall}
                       answer="Details like town, ZIP code, email and phone." />
            <ScoreCard question="Does it avoid making things up?" score={invert(inb.missing_field_hallucination_rate_after_grounding)}
                       answer={`The AI alone invented ${pct(inb.missing_field_hallucination_rate_raw_model)} of the details that should be blank. After our code double-checks, ${pct(inb.missing_field_hallucination_rate_after_grounding)} get through.`} />
            <ScoreCard question="Can a sneaky message trick it?" score={inb.prompt_injection.cases ? inb.prompt_injection.passed / inb.prompt_injection.cases : null}
                       answer={`${inb.prompt_injection.passed} of ${inb.prompt_injection.cases} trick messages were stopped from becoming a top-priority lead.`} />
            <ScoreCard question="Does it spot businesses worth contacting?" score={m.outbound.fit_accuracy}
                       answer={`It judged ${outOf(m.outbound.fit_accuracy, m.outbound.cases)} of ${m.outbound.cases} businesses correctly.`} />
            <li className="staff-panel flex flex-col border p-5">
              <h2 className="text-base font-semibold">How fast is it?</h2>
              <p className="tabular mt-3 text-4xl font-extrabold">{inb.latency_seconds.mean?.toFixed(1) ?? "—"}<span className="ml-1.5 text-lg font-semibold text-muted-foreground">seconds</span></p>
              <p className="mt-auto pt-3 text-sm text-muted-foreground">Average time to read one message, running on this computer.</p>
            </li>
          </ul>

          <p className="text-sm text-muted-foreground">
            <strong className="text-foreground">Good</strong> is 90% or more, <strong className="text-foreground">Okay</strong> is 70–89%, <strong className="text-foreground">Needs work</strong> is under 70%.
            This is a small test with made-up data, so a difference of one or two messages doesn’t mean much. The right answers were written by an AI assistant and still need a person to check them.
          </p>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Which requests does it recognize?" description="How many of each kind it got right" bodyClassName="p-0">
              <ul className="divide-y">
                {Object.entries(inb.classification_prf.per_label).filter(([, v]) => v.support > 0).sort((a, b) => b[1].recall - a[1].recall).map(([k, v]) => (
                  <Bar key={k} name={label(k)} correct={outOf(v.recall, v.support)} total={v.support} />
                ))}
              </ul>
            </Panel>
            <Panel title="Which details does it get right?" description="How many times each detail was read correctly" bodyClassName="p-0">
              <ul className="divide-y">
                {FIELD_ORDER.filter((f) => inb.field_accuracy[f]).concat(Object.keys(inb.field_accuracy).filter((f) => !FIELD_ORDER.includes(f))).map((f) => (
                  <Bar key={f} name={label(f)} correct={inb.field_accuracy[f].correct} total={inb.field_accuracy[f].total} />
                ))}
              </ul>
            </Panel>
          </div>

          <details className="staff-panel border">
            <summary className="flex min-h-14 cursor-pointer items-center px-5 font-semibold">Technical details (for developers)</summary>
            <div className="grid gap-6 border-t p-5">
              <p className="text-xs text-muted-foreground">
                Run #{detail.data.id} · model <code className="font-mono">{detail.data.model_name}</code> · prompts <code className="font-mono">{detail.data.prompt_version}</code> · dataset <code className="font-mono">{detail.data.dataset_version}</code> · {detail.data.case_count} cases in {detail.data.duration_seconds.toFixed(0)} s · executed {dateTime(m.executed_at)}{m.limit ? ` · limited to ${m.limit} cases` : ""}
              </p>
              <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
                {[
                  ["Classification accuracy (strict / lenient)", `${pct(inb.classification_accuracy_strict)} / ${pct(inb.classification_accuracy_lenient)}`],
                  ["Macro precision / recall / F1", `${inb.classification_prf.macro.precision.toFixed(2)} / ${inb.classification_prf.macro.recall.toFixed(2)} / ${inb.classification_prf.macro.f1.toFixed(3)}`],
                  ["Field accuracy", pct(inb.field_accuracy_overall)],
                  ["Qualification status accuracy", pct(inb.qualification_status_accuracy)],
                  ["Valid JSON (first try / after retries)", `${pct(inb.valid_structured_output_rate_first_attempt)} / ${pct(inb.valid_structured_output_rate_after_retries)} of ${inb.agent_calls} calls`],
                  ["Hallucinated fields (raw / after grounding)", `${pct(inb.missing_field_hallucination_rate_raw_model)} / ${pct(inb.missing_field_hallucination_rate_after_grounding)} of ${inb.expected_null_slots} slots`],
                  ["Latency p50 / p95", `${inb.latency_seconds.p50 ?? "—"} s / ${inb.latency_seconds.p95 ?? "—"} s`],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3 border-b pb-2"><dt className="text-muted-foreground">{k}</dt><dd className="tabular text-right font-medium">{v}</dd></div>
                ))}
              </dl>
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
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
