"use client";

import { useState } from "react";
import Link from "next/link";
import { EmptyState, ErrorState, Loading, PageHeader, Panel } from "@/components/app/bits";
import { useApi } from "@/hooks/use-api";
import { dateTime, label } from "@/lib/format";
import type { Conversation, Paged } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function ConversationsPage() {
  const list = useApi<Paged<Conversation>>("/api/conversations?page_size=100", { pollMs: 10000 });
  const [selected, setSelected] = useState<number | null>(null);
  const detail = useApi<Conversation>(selected ? `/api/conversations/${selected}` : null);

  return (
    <div className="fade-in">
      <PageHeader title="Conversations" description="Public assistant sessions. A lead is created automatically once a customer states a need or a contact detail, and updated as they add more." />
      {list.error && <ErrorState message={list.error} />}
      {list.loading && !list.data && <Loading />}
      {list.data && list.data.items.length === 0 && (
        <EmptyState title="No conversations yet" action={<Link href="/" target="_blank" className="text-sm text-primary hover:underline">Open the assistant</Link>}>
          Conversations appear here when customers use the assistant on the home page.
        </EmptyState>
      )}
      {list.data && list.data.items.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
          <ul className="grid content-start gap-2">
            {list.data.items.map((c) => (
              <li key={c.id}>
                <button onClick={() => setSelected(c.id)} aria-pressed={selected === c.id}
                        className={cn("pressable w-full rounded-lg border bg-card px-4 py-3 text-left hover:border-primary/40", selected === c.id && "border-primary ring-1 ring-primary/30")}>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">Session {c.session_ref}…</span>
                    <span className={cn("rounded px-1.5 text-[11px] font-medium",
                      c.status === "human_requested" ? "bg-amber-100 text-warning-ink" : c.status === "complete" ? "bg-secondary text-primary" : "bg-muted text-muted-foreground")}>
                      {c.status === "human_requested" ? "Wants a person" : label(c.status)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {c.message_count} messages · {Object.keys(c.captured_fields).length} fields · {c.lead_id ? `lead #${c.lead_id}` : "no lead yet"} · {dateTime(c.updated_at)}
                  </p>
                </button>
              </li>
            ))}
          </ul>
          <Panel title={detail.data ? `Session ${detail.data.session_ref}…` : "Select a conversation"}
                 actions={detail.data?.lead_id ? <Link href={`/leads/${detail.data.lead_id}`} className="text-xs font-medium text-primary hover:underline">Open lead #{detail.data.lead_id}</Link> : null}>
            {!selected && <p className="text-sm text-muted-foreground">Choose a session on the left to read the transcript.</p>}
            {selected && detail.loading && <Loading />}
            {detail.data && (
              <div className="grid gap-5 md:grid-cols-[1.4fr_1fr]">
                <div className="space-y-2.5">
                  {detail.data.messages?.map((m, i) => (
                    <div key={i} className={cn("flex", m.role === "customer" ? "justify-end" : "justify-start")}>
                      <div className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm", m.role === "customer" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-muted")}>
                        {m.content}
                        {m.kind === "static_greeting" && <span className="mt-0.5 block text-[10px] text-muted-foreground">fixed greeting (not AI, hidden from the customer)</span>}
                        {m.kind === "handoff_notice" && <span className="mt-0.5 block text-[10px] text-muted-foreground">fixed text: customer asked for a person</span>}
                        {m.kind === "system_error" && <span className="mt-0.5 block text-[10px] text-muted-foreground">fixed text: AI unavailable</span>}
                      </div>
                    </div>
                  ))}
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Captured fields</p>
                  <dl className="mt-2 grid gap-1.5 text-sm">
                    {Object.entries(detail.data.captured_fields).map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[110px_1fr] gap-2"><dt className="text-xs text-muted-foreground">{label(k)}</dt><dd>{label(String(v))}</dd></div>
                    ))}
                  </dl>
                  <p className="mt-4 text-xs font-medium text-muted-foreground">AI runs</p>
                  <ul className="mt-1 grid gap-1 text-xs text-muted-foreground">
                    {detail.data.runs?.map((r) => <li key={r.id}>{r.status} · {r.duration_ms} ms · {r.validation_result}{r.validation_details ? ` · ${r.validation_details.join(", ")}` : ""}</li>)}
                  </ul>
                </div>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
