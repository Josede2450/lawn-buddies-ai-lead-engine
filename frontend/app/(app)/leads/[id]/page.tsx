"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, Bot, Calculator, Check, Copy, Loader2, Pencil, RefreshCw, ShieldAlert, Trash2, User as UserIcon, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { ErrorState, Loading, NativeSelect, PriorityBadge, ProvenanceChip, ScoreMeter, StatusBadge, TypeTag } from "@/components/app/bits";
import { useApi } from "@/hooks/use-api";
import { ApiError, del, patch, post } from "@/lib/api";
import { dateTime, label } from "@/lib/format";
import type { LeadDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

const FIELDS: { key: string; label: string; options?: string[] }[] = [
  { key: "customer_name", label: "Name" },
  { key: "business_name", label: "Business" },
  { key: "customer_type", label: "Customer type", options: ["homeowner", "renter", "property_manager", "business_owner", "hoa", "commercial_facility"] },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "requested_service", label: "Requested service" },
  { key: "service_category", label: "Service category", options: ["lawn_mowing", "lawn_maintenance", "landscaping", "yard_cleanup", "leaf_removal", "hedge_trimming", "mulching", "commercial_maintenance", "mosquito_tick_control", "fertilization_weed_control", "aeration_overseeding", "snow_removal", "tree_removal", "pest_control", "pool_service", "irrigation_install", "hardscaping_construction", "indoor_service", "other_unsupported", "unknown"] },
  { key: "address", label: "Address" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "zip_code", label: "ZIP" },
  { key: "property_type", label: "Property type" },
  { key: "property_count", label: "Properties" },
  { key: "budget", label: "Budget" },
  { key: "frequency", label: "Frequency", options: ["one_time", "weekly", "biweekly", "monthly", "seasonal"] },
  { key: "requested_date", label: "Requested timing" },
  { key: "urgency", label: "Urgency", options: ["high", "medium", "low"] },
  { key: "classification", label: "Classification", options: ["active_service_request", "quote_request", "general_inquiry", "future_interest", "existing_customer", "commercial_opportunity", "unsupported_service", "spam", "ambiguous", "human_review_required"] },
  { key: "purchase_intent", label: "Purchase intent", options: ["active_service_request", "quote_request", "future_interest", "information_only", "no_intent", "unknown", "expressed"] },
];
const NOT_CORRECTABLE = new Set(["business_name", "address"]);
const PIPELINE = ["new", "contacted", "estimate_scheduled", "won", "lost", "closed"];

function Layer({ tone, icon: Icon, title, subtitle, children }: {
  tone: "fact" | "ai" | "rule"; icon: typeof Bot; title: string; subtitle: string; children: React.ReactNode;
}) {
  const t = {
    fact: "border-t-sky-500 [--tone:#0369a1]",
    ai: "border-t-violet-500 [--tone:#6d28d9]",
    rule: "border-t-primary [--tone:var(--primary)]",
  }[tone];
  return (
    <section className={cn("rounded-xl border border-t-[3px] bg-card", t)}>
      <header className="flex items-center gap-2 border-b px-5 py-3">
        <Icon className="size-4 text-(--tone)" aria-hidden />
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-[11px] text-muted-foreground">{subtitle}</p>
        </div>
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: lead, error, loading, reload, setData } = useApi<LeadDetail>(`/api/leads/${id}`, {
    pollMs: (d) => (d && (d.processing_status === "queued" || d.processing_status === "processing") ? 1500 : null),
  });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  if (error) return <ErrorState message={error} onRetry={() => reload()} />;
  if (loading || !lead) return <Loading label="Loading lead" />;

  const processing = lead.processing_status === "queued" || lead.processing_status === "processing";
  const get = (k: string) => (lead as unknown as Record<string, unknown>)[k];

  async function act(name: string, fn: () => Promise<void>) {
    setBusy(name);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  function startEdit() {
    setDraft(Object.fromEntries(FIELDS.filter((f) => !NOT_CORRECTABLE.has(f.key)).map((f) => [f.key, String(get(f.key) ?? "")])));
    setEditing(true);
  }

  function saveCorrections() {
    const corrections: Record<string, string | null> = {};
    for (const f of FIELDS) {
      if (NOT_CORRECTABLE.has(f.key)) continue;
      const before = String(get(f.key) ?? "");
      if ((draft[f.key] ?? "") !== before) corrections[f.key] = draft[f.key] === "" ? null : draft[f.key];
    }
    if (!Object.keys(corrections).length) return setEditing(false);
    act("save", async () => {
      setData(await patch<LeadDetail>(`/api/leads/${lead!.id}`, { corrections }));
      setEditing(false);
      toast.success("Corrections saved and score recalculated by rules (no AI call).");
    });
  }

  const visibleFields = FIELDS.filter((f) => editing ? !NOT_CORRECTABLE.has(f.key) : get(f.key) !== null && get(f.key) !== "");
  const isOutbound = lead.lead_type === "outbound";
  const conf = lead.ai_classification?.confidence as string | undefined;
  const disc = lead.ai_discovery as Record<string, unknown> | null;

  return (
    <div className="fade-in">
      <Link href="/leads" className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" aria-hidden /> All leads
      </Link>

      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <TypeTag type={lead.lead_type} />
            {lead.is_synthetic && <span className="rounded-md bg-amber-50 px-1.5 text-[11px] font-medium text-amber-900 ring-1 ring-amber-600/20 ring-inset">Synthetic</span>}
            <span className="text-xs text-muted-foreground">#{lead.id} · {label(lead.source)} · {dateTime(lead.created_at)}</span>
          </div>
          <h1 className="mt-2 truncate font-heading text-[1.75rem] font-semibold tracking-tight">
            {lead.display_name ?? (isOutbound ? "Unnamed prospect" : "Unnamed customer")}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {processing ? (
              <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Local AI is processing…</span>
            ) : (
              <>
                <StatusBadge status={lead.qualification_status} />
                <PriorityBadge priority={lead.priority} />
                <ScoreMeter score={lead.lead_score} />
                {isOutbound && lead.lead_score !== null && <span className="text-xs text-muted-foreground">suitability, not purchase intent</span>}
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect label="Pipeline status" value={lead.pipeline_status}
                        onChange={(v) => act("status", async () => { setData(await patch<LeadDetail>(`/api/leads/${lead.id}`, { pipeline_status: v })); toast.success(`Status set to ${label(v)}`); })}>
            {PIPELINE.map((p) => <option key={p} value={p}>{label(p)}</option>)}
          </NativeSelect>
          <Button variant="outline" className="pressable h-9" disabled={!!busy || processing}
                  onClick={() => act("reprocess", async () => { await post(`/api/leads/${lead.id}/reprocess`); await reload(true); toast("Queued for reprocessing"); })}>
            {busy === "reprocess" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" aria-hidden />} Reprocess
          </Button>
          <Dialog>
            <DialogTrigger render={<Button variant="destructive" className="pressable h-9" />}>
              <Trash2 className="size-4" aria-hidden /> Delete
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete lead #{lead.id}?</DialogTitle>
                <DialogDescription>This permanently removes the lead, its scoring breakdown and AI run metadata. The deletion is recorded in the audit log.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
                <Button variant="destructive" onClick={() => act("delete", async () => { await del(`/api/leads/${lead.id}`); toast.success("Lead deleted"); router.replace("/leads"); })}>
                  Delete permanently
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {lead.processing_status === "failed" && (
        <div role="alert" className="mb-6 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div><strong>AI processing failed.</strong> {lead.processing_error} No AI result was fabricated; the original message is preserved below. Start Ollama and press Reprocess.</div>
        </div>
      )}
      {lead.injection_suspected && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>This text looks like an attempt to instruct the AI. It was treated as data only: the AI has no tools and the score comes from rules. Held for human review.</div>
        </div>
      )}
      {lead.duplicate_of_id && (
        <p className="mb-6 rounded-lg border bg-card px-4 py-2.5 text-sm">
          Possible duplicate of <Link href={`/leads/${lead.duplicate_of_id}`} className="font-medium text-primary hover:underline">lead #{lead.duplicate_of_id}</Link> ({lead.duplicate_reason}).
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.15fr_1fr]">
        <div className="grid content-start gap-6">
          <Layer tone="fact" icon={UserIcon} title={isOutbound ? "Directory record" : "Customer message"} subtitle="Untrusted source text, exactly as received">
            <blockquote className="rounded-lg bg-muted/60 px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap">{lead.original_message}</blockquote>
            {isOutbound && lead.raw_payload?.record && (
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                {Object.entries(lead.raw_payload.record).map(([k, v]) => (
                  <div key={k} className="min-w-0"><dt className="text-muted-foreground">{label(k)}</dt><dd className="truncate">{String(v)}</dd></div>
                ))}
              </dl>
            )}
          </Layer>

          <Layer tone="ai" icon={Bot} title="Extracted information" subtitle="Each value is labeled with where it came from">
            <div className="mb-3 flex justify-end gap-2">
              {editing ? (
                <>
                  <Button variant="ghost" className="h-8" onClick={() => setEditing(false)}><X className="size-4" aria-hidden />Cancel</Button>
                  <Button className="pressable h-8" onClick={saveCorrections} disabled={busy === "save"}>
                    {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" aria-hidden />}Save corrections
                  </Button>
                </>
              ) : (
                <Button variant="outline" className="pressable h-8" onClick={startEdit} disabled={processing}><Pencil className="size-3.5" aria-hidden />Correct fields</Button>
              )}
            </div>
            {visibleFields.length === 0 && !editing ? (
              <p className="text-sm text-muted-foreground">No fields extracted yet.</p>
            ) : (
              <dl className="divide-y text-sm">
                {visibleFields.map((f) => (
                  <div key={f.key} className="grid grid-cols-[130px_1fr] items-center gap-3 py-2">
                    <dt className="text-xs text-muted-foreground">{f.label}</dt>
                    <dd className="flex min-w-0 flex-wrap items-center gap-2">
                      {editing ? (
                        f.options ? (
                          <NativeSelect label={f.label} value={draft[f.key] ?? ""} onChange={(v) => setDraft({ ...draft, [f.key]: v })} className="h-8 w-full">
                            <option value="">— none —</option>
                            {f.options.map((o) => <option key={o} value={o}>{label(o)}</option>)}
                          </NativeSelect>
                        ) : (
                          <Input aria-label={f.label} value={draft[f.key] ?? ""} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} className="h-8" />
                        )
                      ) : (
                        <>
                          <span className="min-w-0 break-words">{f.options ? label(String(get(f.key))) : String(get(f.key))}</span>
                          <ProvenanceChip source={lead.field_sources[f.key]} />
                        </>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {lead.additional_requirements.length > 0 && (
              <p className="mt-3 text-xs"><span className="text-muted-foreground">Additional requirements: </span>{lead.additional_requirements.join("; ")}</p>
            )}
            {lead.grounding_corrections.length > 0 && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                <p className="text-xs font-semibold text-amber-900">Removed by grounding checks (AI output not found in the source text)</p>
                <ul className="mt-1.5 grid gap-1 text-xs text-amber-900">
                  {lead.grounding_corrections.map((c, i) => (
                    <li key={i}><span className="font-medium">{label(c.field)}</span>: <code className="font-mono">{c.removed_value}</code> — {c.reason}</li>
                  ))}
                </ul>
              </div>
            )}
          </Layer>

          <Layer tone="ai" icon={Bot} title="AI interpretation" subtitle="Model output, validated against a schema. Concise evidence, not hidden reasoning.">
            {isOutbound && disc ? (
              <div className="grid gap-3 text-sm">
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  <div><p className="text-xs text-muted-foreground">Prospect type</p><p>{label(String(disc.prospect_type))}</p></div>
                  <div><p className="text-xs text-muted-foreground">Outdoor grounds</p><p>{disc.has_outdoor_grounds === null ? "Unknown" : disc.has_outdoor_grounds ? "Yes" : "No"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Recurring opportunity</p><p>{label(String(disc.recurring_opportunity))}</p></div>
                  <div><p className="text-xs text-muted-foreground">AI fit opinion</p><p>{label(String(disc.fit_assessment))}</p></div>
                  <div><p className="text-xs text-muted-foreground">Purchase intent</p><p>{label(lead.purchase_intent)}</p></div>
                </div>
                <p>{lead.classification_explanation}</p>
              </div>
            ) : lead.classification ? (
              <div className="grid gap-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-violet-50 px-2 py-0.5 text-sm font-medium text-violet-900">{label(lead.classification)}</span>
                  {conf && <span className="text-xs text-muted-foreground">confidence: {conf}</span>}
                  {lead.field_sources.classification === "manual_correction" && <ProvenanceChip source="manual_correction" />}
                </div>
                <p className="text-sm">{lead.classification_explanation}</p>
              </div>
            ) : <p className="text-sm text-muted-foreground">No AI classification.</p>}
            {lead.evidence.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-medium text-muted-foreground">Supporting evidence (quotes verified in the source)</p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {lead.evidence.slice(0, 12).map((e, i) => (
                    <li key={i} className="rounded-md bg-muted px-2 py-1 text-xs"><span className="text-muted-foreground">{label(e.field)}:</span> “{e.quote}”</li>
                  ))}
                </ul>
              </div>
            )}
          </Layer>
        </div>

        <div className="grid content-start gap-6">
          <Layer tone="rule" icon={Calculator} title="Deterministic decision" subtitle={`Scoring profile: ${lead.scoring_profile ?? "—"} · rules, not AI`}>
            {lead.scoring_breakdown.length === 0 ? (
              <p className="text-sm text-muted-foreground">Not scored{lead.processing_status === "failed" ? " because AI processing failed." : " yet."}</p>
            ) : (
              <>
                <table className="w-full text-sm">
                  <caption className="sr-only">Scoring breakdown</caption>
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr><th scope="col" className="pb-2 font-medium">Criterion</th><th scope="col" className="pb-2 text-right font-medium">Points</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {lead.scoring_breakdown.map((b) => (
                      <tr key={b.criterion}>
                        <td className="py-2 pr-3">
                          <p className="font-medium">{label(b.criterion)}</p>
                          <p className="text-xs text-muted-foreground">{b.explanation}</p>
                        </td>
                        <td className="tabular py-2 text-right whitespace-nowrap align-top">
                          <span className={cn("font-semibold", b.points_awarded === 0 && "text-muted-foreground")}>{b.points_awarded}</span>
                          <span className="text-muted-foreground"> / {b.max_points}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2">
                      <td className="pt-2 font-semibold">Total</td>
                      <td className="tabular pt-2 text-right font-semibold">{lead.lead_score} / 100</td>
                    </tr>
                  </tfoot>
                </table>
                <p className="mt-2 text-[11px] text-muted-foreground">Rule version {lead.scoring_breakdown[0].rule_version}. Demonstration rules, not verified Lawn Buddies policy.</p>
              </>
            )}
            {lead.qualification_reasons.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-medium text-muted-foreground">Qualification reasons</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">{lead.qualification_reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
              </div>
            )}
            {lead.missing_info.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-medium text-muted-foreground">Missing information (unknown, not negative)</p>
                <ul className="mt-1 flex flex-wrap gap-1">{lead.missing_info.map((m) => <li key={m} className="rounded bg-muted px-1.5 py-0.5 text-xs">{label(m)}</li>)}</ul>
              </div>
            )}
          </Layer>

          <Layer tone="rule" icon={Calculator} title="Recommended next action" subtitle="Chosen by rules; the draft is written by AI for a person to review">
            <p className="text-base font-semibold">{lead.recommended_action_label ?? "—"}</p>
            {lead.recommended_action_reason && <p className="mt-0.5 text-sm text-muted-foreground">{lead.recommended_action_reason}</p>}
            {lead.followup_draft ? (
              <div className="mt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold tracking-wide text-violet-800 uppercase">AI draft · not sent</p>
                  <Button variant="ghost" className="h-8 text-xs" onClick={() => { navigator.clipboard.writeText(lead.followup_draft!); toast.success("Draft copied"); }}>
                    <Copy className="size-3.5" aria-hidden />Copy
                  </Button>
                </div>
                <pre className="mt-1 rounded-lg border border-dashed border-violet-300 bg-violet-50/40 p-3 font-sans text-sm leading-relaxed whitespace-pre-wrap">{lead.followup_draft}</pre>
                {lead.followup_sources.length > 0 && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Knowledge sources: {lead.followup_sources.map((s) => (
                      <Link key={s.doc_id + s.heading} href={`/knowledge?doc=${s.doc_id}`} className="mr-2 text-primary hover:underline">{s.title}{s.heading ? ` › ${s.heading}` : ""}</Link>
                    ))}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">No draft for this action.</p>
            )}
          </Layer>

          <section className="rounded-xl border bg-card">
            <header className="border-b px-5 py-3"><h2 className="text-sm font-semibold">Processing history</h2></header>
            <ul className="divide-y text-sm">
              {lead.processing_history.length === 0 && <li className="px-5 py-3 text-xs text-muted-foreground">No AI runs yet.</li>}
              {lead.processing_history.slice().reverse().map((r) => (
                <li key={r.id} className="px-5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{label(r.agent_name)}</span>
                    <span className={cn("text-xs font-medium", r.status === "success" ? "text-primary" : "text-red-700")}>{r.status}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {r.model_name} · {r.prompt_version} · {r.duration_ms} ms · {r.attempts} attempt{r.attempts === 1 ? "" : "s"} · {r.validation_result} · {dateTime(r.created_at)}
                  </p>
                  {r.error && <p className="text-xs text-red-700">{r.error}</p>}
                  {r.validation_details && r.validation_details.length > 0 && <p className="text-[11px] text-muted-foreground">{r.validation_details.join(" · ")}</p>}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
