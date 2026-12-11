"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ErrorState, Field, Loading, NativeSelect, PageHeader, Panel } from "@/components/app/bits";
import { useUser } from "@/components/app/shell";
import { useApi } from "@/hooks/use-api";
import { ApiError, post, put } from "@/lib/api";
import { label } from "@/lib/format";
import { cn } from "@/lib/utils";

type Settings = {
  notice: string;
  model: { active: string; primary_default: string; fallback: string; embedding: string; base_url: string; timeout_seconds: number; max_retries: number };
  supported_services: Record<string, string>;
  unsupported_services: Record<string, string>;
  default_supported_services: Record<string, string>;
  service_area: Record<string, string[]>;
  service_state: string;
  inbound_weights: Record<string, number>;
  outbound_weights: Record<string, number>;
  thresholds: { hot: number; warm: number };
  rule_versions: { inbound: string; outbound: string };
  limits: { max_upload_bytes: number; max_import_rows: number; capture_rate_limit_per_minute: number };
};
type AIStatus = { ollama: { reachable: boolean; installed: string[] } };

function errText(e: unknown, fallback: string) {
  return e instanceof ApiError ? e.message : fallback;
}

function WeightEditor({ title, weights, onChange, disabled }: { title: string; weights: Record<string, number>; onChange: (w: Record<string, number>) => void; disabled: boolean }) {
  const sum = Object.values(weights).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
  return (
    <fieldset className="grid content-start gap-2" disabled={disabled}>
      <legend className="mb-1 flex w-full items-center justify-between text-sm font-medium">
        {title}
        <span className={cn("tabular text-xs", sum === 100 ? "text-muted-foreground" : "font-semibold text-red-700")} aria-live="polite">Total {sum}/100</span>
      </legend>
      {Object.entries(weights).map(([k, v]) => (
        <div key={k} className="grid grid-cols-[1fr_84px] items-center gap-3">
          <label htmlFor={`${title}-${k}`} className="text-sm text-muted-foreground">{label(k)}</label>
          <Input id={`${title}-${k}`} type="number" min={0} max={100} value={Number.isFinite(v) ? v : ""} className="tabular h-9 text-right"
                 onChange={(e) => onChange({ ...weights, [k]: e.target.value === "" ? NaN : Number(e.target.value) })} />
        </div>
      ))}
    </fieldset>
  );
}

function areaToText(a: Record<string, string[]>) {
  return Object.entries(a).map(([town, zips]) => `${town}: ${zips.join(", ")}`).join("\n");
}

function textToArea(t: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const line of t.split("\n")) {
    if (!line.trim()) continue;
    const [town, zips = ""] = line.split(":");
    out[town.trim()] = zips.split(",").map((z) => z.trim()).filter(Boolean);
  }
  return out;
}

export default function SettingsPage() {
  const s = useApi<Settings>("/api/settings");
  const ai = useApi<AIStatus>("/api/ai/status");
  // Bumped after every save so the form re-initializes from the server's response.
  const [version, setVersion] = useState(0);

  if (s.error) return <ErrorState message={s.error} onRetry={s.reload} />;
  if (!s.data) return <Loading />;
  return (
    <SettingsForm key={version} d={s.data} installed={ai.data?.ollama.installed.filter((m) => !m.includes("embed")) ?? []}
                  ollamaDown={!!ai.data && !ai.data.ollama.reachable}
                  onSaved={(r) => { s.setData(r); setVersion((v) => v + 1); }} />
  );
}

function SettingsForm({ d, installed, ollamaDown, onSaved }: { d: Settings; installed: string[]; ollamaDown: boolean; onSaved: (r: Settings) => void }) {
  const user = useUser();
  const isAdmin = user?.role === "admin";
  const [inbound, setInbound] = useState<Record<string, number>>(d.inbound_weights);
  const [outbound, setOutbound] = useState<Record<string, number>>(d.outbound_weights);
  const [thr, setThr] = useState(d.thresholds);
  const [services, setServices] = useState<Record<string, string>>(d.supported_services);
  const [area, setArea] = useState(() => areaToText(d.service_area));
  const [model, setModel] = useState(d.model.active);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  async function act<T>(key: string, fn: () => Promise<T>, ok: (r: T) => string) {
    setBusy(key);
    try {
      const r = await fn();
      toast.success(ok(r));
      return r;
    } catch (e) {
      toast.error(errText(e, "Request failed"));
    } finally {
      setBusy(null);
    }
  }

  const saveScoring = () => act("scoring", () => put<Settings>("/api/settings/scoring", { inbound_weights: inbound, outbound_weights: outbound, thresholds: thr }),
    (r) => { onSaved(r); return "Scoring rules saved. Existing scores change only after “Re-score all”."; });
  const resetScoring = () => act("scoring-reset", () => post<Settings>("/api/settings/scoring/reset"), (r) => { onSaved(r); return "Scoring rules reset to defaults"; });
  const saveServices = () => act("services", () => put<Settings>("/api/settings/services", { supported_services: services }), (r) => { onSaved(r); return "Supported services saved"; });
  const saveArea = () => act("area", () => put<Settings>("/api/settings/service-area", { service_area: textToArea(area) }), (r) => { onSaved(r); return "Service area saved"; });
  const saveModel = () => act("model", () => put<Settings>("/api/settings/model", { name: model }), (r) => { onSaved(r); return `Active model: ${r.model.active}`; });
  const rescore = () => act("rescore", () => post<{ rescored: number }>("/api/settings/rescore-all"), (r) => `Re-scored ${r.rescored} inbound leads (no AI calls)`);
  const reset = () => act("reset", () => post<{ deleted: { leads: number; conversations: number } }>("/api/settings/reset-data", { confirm }),
    (r) => { setConfirm(""); return `Deleted ${r.deleted.leads} leads and ${r.deleted.conversations} conversations`; });

  const catalog = { ...d.default_supported_services, ...d.unsupported_services, ...d.supported_services };
  const sumOk = (w: Record<string, number>) => Object.values(w).reduce((a, b) => a + b, 0) === 100;

  return (
    <div className="fade-in">
      <PageHeader title="Settings" description={d.notice} />
      {!isAdmin && <p className="mb-4 rounded-lg border bg-muted px-4 py-2.5 text-sm text-muted-foreground">You are signed in as a reviewer. Settings are read-only; an admin can change them.</p>}

      <div className="grid gap-6">
        <Panel title="AI model" description={`Ollama at ${d.model.base_url} · timeout ${d.model.timeout_seconds}s · up to ${d.model.max_retries} retries on invalid output · embeddings: ${d.model.embedding}`}>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Active chat model" htmlFor="model-select" hint={`Default ${d.model.primary_default}; low-resource fallback ${d.model.fallback}`}>
              <NativeSelect id="model-select" label="Active chat model" value={model} onChange={setModel} className="h-9 w-64">
                {[...new Set([d.model.active, d.model.primary_default, d.model.fallback, ...installed])].map((m) => (
                  <option key={m} value={m}>{m}{installed.length && !installed.some((i) => i === m || i === `${m}:latest`) ? " (not installed)" : ""}</option>
                ))}
              </NativeSelect>
            </Field>
            <Button className="pressable h-9" disabled={!isAdmin || busy === "model" || model === d.model.active} onClick={saveModel}>
              {busy === "model" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" aria-hidden />} Use model
            </Button>
          </div>
          {ollamaDown && <p className="mt-2 text-xs text-red-700">Ollama is not reachable, so installed models cannot be listed.</p>}
        </Panel>

        <Panel title="Scoring rules" description={`Deterministic code, not AI. Rule versions: ${d.rule_versions.inbound} · ${d.rule_versions.outbound}`}
               actions={isAdmin && <Button variant="ghost" size="sm" className="pressable" onClick={resetScoring} disabled={!!busy}><RotateCcw className="size-3.5" aria-hidden />Defaults</Button>}>
          <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3">
            <WeightEditor title="Inbound weights" weights={inbound} onChange={setInbound} disabled={!isAdmin} />
            <WeightEditor title="Outbound weights" weights={outbound} onChange={setOutbound} disabled={!isAdmin} />
            <fieldset className="grid content-start gap-2" disabled={!isAdmin}>
              <legend className="mb-1 text-sm font-medium">Priority thresholds</legend>
              <div className="grid grid-cols-[1fr_84px] items-center gap-3">
                <label htmlFor="thr-hot" className="text-sm text-muted-foreground">Hot at or above</label>
                <Input id="thr-hot" type="number" min={1} max={100} value={thr.hot} onChange={(e) => setThr({ ...thr, hot: Number(e.target.value) })} className="tabular h-9 text-right" />
              </div>
              <div className="grid grid-cols-[1fr_84px] items-center gap-3">
                <label htmlFor="thr-warm" className="text-sm text-muted-foreground">Warm at or above</label>
                <Input id="thr-warm" type="number" min={1} max={99} value={thr.warm} onChange={(e) => setThr({ ...thr, warm: Number(e.target.value) })} className="tabular h-9 text-right" />
              </div>
              <p className="text-xs text-muted-foreground">Below warm is Cold. Spam, injection-flagged and failed leads get no priority.</p>
            </fieldset>
          </div>
          {isAdmin && (
            <div className="mt-5 flex flex-wrap gap-2">
              <Button className="pressable h-9" onClick={saveScoring} disabled={!!busy || !sumOk(inbound) || !sumOk(outbound) || !(thr.warm < thr.hot)}>
                {busy === "scoring" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" aria-hidden />} Save scoring rules
              </Button>
              <Button variant="outline" className="pressable h-9" onClick={rescore} disabled={!!busy}>
                {busy === "rescore" && <Loader2 className="size-4 animate-spin" />} Re-score all inbound leads
              </Button>
            </div>
          )}
        </Panel>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Supported services" description="Requests outside this list are disqualified as unsupported. Assumed for the demo.">
            <fieldset disabled={!isAdmin} className="grid gap-1.5 sm:grid-cols-2">
              <legend className="sr-only">Supported services</legend>
              {Object.entries(catalog).map(([k, v]) => (
                <label key={k} className="flex min-h-9 items-center gap-2.5 rounded-md px-2 text-sm hover:bg-muted">
                  <input type="checkbox" className="size-4 accent-[#166534]" checked={k in services}
                         onChange={(e) => {
                           const next = { ...services };
                           if (e.target.checked) next[k] = v; else delete next[k];
                           setServices(next);
                         }} />
                  {v}
                </label>
              ))}
            </fieldset>
            {isAdmin && (
              <Button className="pressable mt-4 h-9" onClick={saveServices} disabled={!!busy || Object.keys(services).length === 0}>
                {busy === "services" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" aria-hidden />} Save services
              </Button>
            )}
          </Panel>

          <Panel title="Service area" description={`Exact town → ZIP matching in code (state ${d.service_state}). One town per line: “Town: 07701, 07702”.`}>
            <label htmlFor="area" className="sr-only">Service area</label>
            <Textarea id="area" value={area} onChange={(e) => setArea(e.target.value)} readOnly={!isAdmin} rows={12} className="font-mono text-xs" />
            {isAdmin && (
              <Button className="pressable mt-4 h-9" onClick={saveArea} disabled={!!busy}>
                {busy === "area" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" aria-hidden />} Save service area
              </Button>
            )}
          </Panel>
        </div>

        <Panel title="Limits" description="Set via environment variables (.env).">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div><dt className="text-xs text-muted-foreground">Max upload size</dt><dd className="tabular">{Math.round(d.limits.max_upload_bytes / 1024)} KB</dd></div>
            <div><dt className="text-xs text-muted-foreground">Max import rows</dt><dd className="tabular">{d.limits.max_import_rows}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Public capture rate limit</dt><dd className="tabular">{d.limits.capture_rate_limit_per_minute} / minute / client</dd></div>
          </dl>
        </Panel>

        {isAdmin && (
          <Panel title="Reset demonstration data" className="border-red-200" description="Deletes every lead, conversation and AI run record. Users, settings, audit log and the knowledge index are kept. This cannot be undone.">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Type DELETE ALL LEADS to confirm" htmlFor="reset-confirm">
                <Input id="reset-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-9 w-64" autoComplete="off" />
              </Field>
              <Button variant="destructive" className="pressable h-9" onClick={reset} disabled={confirm !== "DELETE ALL LEADS" || !!busy}>
                {busy === "reset" && <Loader2 className="size-4 animate-spin" />} Delete all leads
              </Button>
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
