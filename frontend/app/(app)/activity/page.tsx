"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState, Loading, NativeSelect, PageHeader, Panel } from "@/components/app/bits";
import { useApi } from "@/hooks/use-api";
import { qs } from "@/lib/api";
import { dateTime, label } from "@/lib/format";
import type { AuditEntry } from "@/lib/types";

type Resp = { items: AuditEntry[]; total: number; actions: string[] };
const PAGE = 50;

export default function ActivityPage() {
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const logs = useApi<Resp>(`/api/audit${qs({ action, page, page_size: PAGE })}`, { pollMs: 10000 });
  const pages = logs.data ? Math.max(1, Math.ceil(logs.data.total / PAGE)) : 1;

  return (
    <div className="fade-in">
      <PageHeader title="Activity Logs" description="Audit trail of logins, lead changes, imports, AI processing and settings. Personal data (emails, phones, messages) is never written to this log." />
      {logs.error && <ErrorState message={logs.error} onRetry={logs.reload} />}
      <Panel bodyClassName="p-0" title={logs.data ? `${logs.data.total} events` : "Events"}
             actions={
               <NativeSelect label="Filter by action" value={action} onChange={(v) => { setAction(v); setPage(1); }} className="h-8 text-xs">
                 <option value="">All actions</option>
                 {logs.data?.actions.map((a) => <option key={a} value={a}>{label(a)}</option>)}
               </NativeSelect>
             }>
        {logs.loading && !logs.data && <Loading />}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
              <tr><th className="px-5 py-2.5 font-medium">When</th><th className="px-3 py-2.5 font-medium">Action</th><th className="px-3 py-2.5 font-medium">User</th><th className="px-3 py-2.5 font-medium">Entity</th><th className="px-5 py-2.5 font-medium">Details</th></tr>
            </thead>
            <tbody className="divide-y">
              {logs.data?.items.map((a) => (
                <tr key={a.id} className="align-top">
                  <td className="px-5 py-2 text-xs whitespace-nowrap text-muted-foreground">{dateTime(a.timestamp)}</td>
                  <td className="px-3 py-2 font-medium">{label(a.action)}</td>
                  <td className="px-3 py-2 text-xs">{a.user ?? <span className="text-muted-foreground">system / public</span>}</td>
                  <td className="px-3 py-2 text-xs">{a.entity_type ? `${a.entity_type}${a.entity_id ? ` #${a.entity_id}` : ""}` : "—"}</td>
                  <td className="px-5 py-2 font-mono text-[11px] text-muted-foreground">
                    {Object.entries(a.metadata).map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join("  ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {logs.data && logs.data.items.length === 0 && <p className="p-5 text-sm text-muted-foreground">No events{action ? " for this action" : ""}.</p>}
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between border-t px-5 py-2.5 text-xs text-muted-foreground">
            <span>Page {page} of {pages}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="pressable" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <Button variant="outline" size="sm" className="pressable" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
