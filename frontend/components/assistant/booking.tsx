"use client";

import { useEffect, useRef } from "react";
import { CalendarCheck2, Clock, MapPin, Sprout, UserRound } from "lucide-react";
import type { PublicAppointment } from "@/lib/types";

// Leaf confetti: [x offset px, y offset px, rotation deg, delay ms]
const BURST: [number, number, number, number][] = [
  [-96, -34, -70, 0], [-64, -72, -30, 40], [-22, -86, -8, 90], [28, -84, 24, 20], [70, -66, 52, 70],
  [98, -28, 88, 30], [-86, 18, -110, 80], [88, 22, 120, 10], [-48, 46, -150, 50], [52, 48, 150, 100],
];

function Rows({ a }: { a: PublicAppointment }) {
  const rows = [
    { icon: Clock, label: "When", value: a.when },
    { icon: Sprout, label: "Service", value: a.service },
    { icon: MapPin, label: "Where", value: a.location },
    { icon: UserRound, label: "For", value: `${a.name} · ${a.contact}` },
  ];
  return (
    <dl className="grid gap-2.5 text-left">
      {rows.map(({ icon: Icon, label, value }) => (
        <div key={label} className="flex items-start gap-2.5">
          <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <dt className="sr-only">{label}</dt>
          <dd className="min-w-0 text-sm break-words text-slate-800">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The appointment as it appears inside the conversation. */
export function AppointmentCard({ a }: { a: PublicAppointment }) {
  return (
    <div className="mt-3 max-w-sm overflow-hidden rounded-2xl border border-green-200 bg-white">
      <div className="flex items-center justify-between gap-2 bg-accent px-4 py-2.5">
        <p className="flex items-center gap-2 text-sm font-semibold text-forest">
          <CalendarCheck2 className="size-4" aria-hidden /> Appointment booked
        </p>
        <span className="tabular text-xs text-forest/70">{a.reference}</span>
      </div>
      <div className="p-4"><Rows a={a} /></div>
    </div>
  );
}

/** Pops up each time a visit is booked or moved. Native <dialog>: focus is trapped and Escape closes it. */
export function BookingDialog({ appointment, onClose }: { appointment: PublicAppointment; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="booked-title"
            onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
            className="booking-dialog m-auto w-[min(380px,calc(100vw-32px))] rounded-3xl border-0 bg-white p-0 shadow-2xl">
      <div className="px-6 pt-8 pb-6 text-center">
        <div className="relative mx-auto size-20">
          {BURST.map(([x, y, r, delay], i) => (
            <svg key={i} viewBox="0 0 54 26" aria-hidden className="burst-leaf absolute top-1/2 left-1/2 w-4"
                 style={{ "--x": `${x}px`, "--y": `${y}px`, "--r": `${r}deg`, animationDelay: `${380 + delay}ms` } as React.CSSProperties}>
              <path d="M0 13 C 12 -2, 36 -4, 54 13 C 36 30, 12 28, 0 13 Z" fill={i % 3 === 0 ? "#166534" : i % 3 === 1 ? "#22c55e" : "#86efac"} />
            </svg>
          ))}
          <svg viewBox="0 0 80 80" className="relative size-20" aria-hidden>
            <circle className="check-disc" cx="40" cy="40" r="36" fill="#166534" />
            <circle className="check-ring" cx="40" cy="40" r="38" fill="none" stroke="#22c55e" strokeWidth="2.5" pathLength="1" />
            <path className="check-mark" d="M25 41.5 L35.5 52 L56 30" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" pathLength="1" />
          </svg>
        </div>
        <h2 id="booked-title" className="mt-5 font-heading text-2xl font-semibold tracking-tight text-slate-900">
          You&apos;re booked!
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">Confirmation <span className="tabular font-medium text-slate-700">{appointment.reference}</span></p>
        <div className="mt-5 rounded-2xl bg-accent p-4"><Rows a={appointment} /></div>
        <button type="button" autoFocus onClick={() => ref.current?.close()}
                className="pressable mt-5 h-11 w-full rounded-xl bg-primary text-sm font-semibold text-white hover:bg-[#15803d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf">
          Done
        </button>
        <p className="mt-3 text-[11.5px] text-muted-foreground">Demo booking: no email or text message is sent.</p>
      </div>
    </dialog>
  );
}
