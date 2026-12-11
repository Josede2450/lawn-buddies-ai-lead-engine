"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarCheck2, CalendarDays, CircleCheck, CircleX } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, ErrorState, Loading, PageHeader, Panel, Stat } from "@/components/app/bits";
import { useApi } from "@/hooks/use-api";
import { ApiError, patch } from "@/lib/api";
import { label } from "@/lib/format";
import type { Appointment, AppointmentList } from "@/lib/types";
import { cn } from "@/lib/utils";

const STYLE: Record<Appointment["status"], string> = {
  booked: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  completed: "bg-slate-100 text-slate-700 ring-slate-500/20",
  cancelled: "bg-rose-50 text-rose-700 ring-rose-600/20",
};

/** "2026-12-15T10:00" is business-local time; split it without any timezone conversion. */
function dateParts(startsAt: string) {
  const d = new Date(`${startsAt.slice(0, 10)}T12:00:00`);
  const [h, m] = startsAt.slice(11).split(":").map(Number);
  return {
    month: d.toLocaleDateString("en-US", { month: "short" }),
    day: d.getDate(),
    weekday: d.toLocaleDateString("en-US", { weekday: "short" }),
    time: `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`,
  };
}

function Row({ a, onStatus }: { a: Appointment; onStatus: (a: Appointment, s: Appointment["status"]) => void }) {
  const p = dateParts(a.starts_at);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
      <div className="w-14 shrink-0 overflow-hidden rounded-xl border border-[#d6e8c3] bg-[#f3f9ec] text-center" aria-hidden>
        <p className="bg-[#d9efad] py-0.5 text-xs font-bold tracking-wide text-[#26471b] uppercase">{p.month}</p>
        <p className="tabular py-1 text-lg leading-tight font-semibold">{p.day}</p>
      </div>
      <div className="min-w-0 flex-1 basis-52">
        <p className="text-sm font-semibold break-words">{a.customer_name} · {a.service}</p>
        <p className="tabular text-sm text-foreground">{p.weekday} {p.month} {p.day}, {p.time}</p>
        <p className="text-xs break-words text-muted-foreground">
          {a.location} · {a.contact}{a.frequency ? ` · ${label(a.frequency)}` : ""} · {a.reference}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className={cn("inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-medium ring-1 ring-inset", STYLE[a.status])}>{label(a.status)}</span>
        {a.lead_id && <Link href={`/leads/${a.lead_id}`} className="text-xs font-medium text-primary hover:underline">Lead #{a.lead_id}</Link>}
        <label className="sr-only" htmlFor={`st-${a.id}`}>Status of {a.reference}</label>
        <select id={`st-${a.id}`} value={a.status} onChange={(e) => onStatus(a, e.target.value as Appointment["status"])}
                className="h-9 rounded-md border bg-card px-2 text-sm">
          <option value="booked">Booked</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>
    </li>
  );
}

export default function AppointmentsPage() {
  const { data, error, loading, reload } = useApi<AppointmentList>("/api/appointments", { pollMs: 5000 });
  const [showPast, setShowPast] = useState(false);

  async function setStatus(a: Appointment, status: Appointment["status"]) {
    try {
      await patch(`/api/appointments/${a.id}`, { status });
      toast.success(`${a.reference} marked ${status}`);
      reload(true);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Update failed");
    }
  }

  const upcoming = data?.items.filter((a) => a.status === "booked" && a.starts_at >= data.now) ?? [];
  const others = data?.items.filter((a) => !upcoming.includes(a)).reverse() ?? [];

  return (
    <div className="fade-in">
      <PageHeader title="Appointments" description="Visits the AI assistant booked in customer chats. Demonstration bookings: nothing is sent to a calendar or to the customer." />
      {error && <ErrorState message={error} onRetry={() => reload()} />}
      {loading && !data && <Loading />}
      {data && data.items.length === 0 && (
        <EmptyState title="No appointments yet" action={<Link href="/" target="_blank" className="text-sm text-primary hover:underline">Open the assistant</Link>}>
          A visit is booked when a customer in the chat gives a service, location, name, contact and a day and time.
        </EmptyState>
      )}
      {data && data.items.length > 0 && (
        <div className="grid gap-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat icon={CalendarDays} label="Upcoming" value={upcoming.length} />
            <Stat icon={CircleCheck} label="Completed" tone="muted" value={data.items.filter((a) => a.status === "completed").length} />
            <Stat icon={CircleX} label="Cancelled" tone="alert" value={data.items.filter((a) => a.status === "cancelled").length} />
          </div>
          <Panel icon={CalendarCheck2} title="Upcoming visits" description="Soonest first" bodyClassName="p-0">
            {upcoming.length === 0
              ? <p className="p-5 text-sm text-muted-foreground">Nothing coming up.</p>
              : <ul className="divide-y">{upcoming.map((a) => <Row key={a.id} a={a} onStatus={setStatus} />)}</ul>}
          </Panel>
          {others.length > 0 && (
            <Panel title="Past, completed and cancelled" bodyClassName="p-0"
                   actions={<button type="button" aria-expanded={showPast} onClick={() => setShowPast(!showPast)} className="h-8 text-xs font-medium text-primary hover:underline">{showPast ? "Hide" : `Show ${others.length}`}</button>}>
              {showPast && <ul className="divide-y">{others.map((a) => <Row key={a.id} a={a} onStatus={setStatus} />)}</ul>}
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
