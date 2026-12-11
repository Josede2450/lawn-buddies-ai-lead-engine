"use client";

import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { PriorityBadge, ScoreMeter, StatusBadge, TypeTag } from "@/components/app/bits";
import { useApi } from "@/hooks/use-api";
import { label, location } from "@/lib/format";
import type { LeadDetail } from "@/lib/types";

const DONE = new Set(["processed", "failed"]);

/** Polls a lead until the local AI has finished, then shows the outcome. */
export function LeadResult({ leadId }: { leadId: number }) {
  const { data, error } = useApi<LeadDetail>(`/api/leads/${leadId}`, {
    pollMs: (d) => (d && DONE.has(d.processing_status) ? null : 1500),
  });
  if (error) return <p className="text-sm text-red-700">{error}</p>;
  const busy = !data || !DONE.has(data.processing_status);

  return (
    <div className="rounded-lg border bg-card p-4" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          {busy ? (
            <>
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
              {data?.processing_status === "processing" ? "Local AI is reading the message…" : "Queued for the local AI…"}
            </>
          ) : (
            <>Lead #{leadId} {data.processing_status === "failed" ? "could not be processed" : "processed"}</>
          )}
        </div>
        {data && <TypeTag type={data.lead_type} />}
      </div>

      {data && !busy && (
        <div className="fade-in mt-3 grid gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge status={data.qualification_status} />
            <PriorityBadge priority={data.priority} />
            <ScoreMeter score={data.lead_score} />
          </div>
          {data.processing_status === "failed" ? (
            <p className="text-sm text-red-700">{data.processing_error} The original message was saved; you can reprocess it later.</p>
          ) : (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
              <div><dt className="text-xs text-muted-foreground">Classification</dt><dd>{label(data.classification)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Service</dt><dd>{label(data.service_category)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Location</dt><dd>{location(data)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Next action</dt><dd>{data.recommended_action_label ?? "—"}</dd></div>
            </dl>
          )}
          <Link href={`/leads/${leadId}`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            Open lead details <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      )}
    </div>
  );
}
