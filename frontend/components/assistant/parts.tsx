"use client";

import {
  Bug, CalendarDays, CheckCircle2, ChevronRight, LayoutGrid, Headset, Leaf, Sprout,
  MapPin, MessageCircle, ReceiptText, UserRound, Zap,
} from "lucide-react";
import type { UiMessage } from "@/hooks/use-assistant";
import { cn } from "@/lib/utils";
import { AppointmentCard } from "./booking";
import Image from "next/image";

export type Ask = (prompt: string) => void;

const QUICK = [
  { label: "Get an instant quote", icon: ReceiptText, prompt: "I'd like to get a quote for lawn care." },
  { label: "Schedule a service", icon: CalendarDays, prompt: "I'd like to book a lawn service." },
  { label: "Our services", icon: LayoutGrid, prompt: "What services do you offer?" },
  { label: "Service areas", icon: MapPin, prompt: "Which areas do you serve?" },
];

const TOPICS = [
  { label: "Lawn Fertilization & Weed Control", icon: Leaf, prompt: "Do you offer lawn fertilization and weed control?" },
  { label: "Aeration & Overseeding", icon: Sprout, prompt: "Do you offer aeration and overseeding?" },
  { label: "Mosquito & Tick Control", icon: Bug, prompt: "Do you offer mosquito and tick control?" },
  { label: "Get an Instant Quote", icon: CalendarDays, prompt: QUICK[0].prompt },
];

export function Shortcuts({ onAsk, busy }: { onAsk: Ask; busy: boolean }) {
  return (
    <ul aria-label="Chat shortcuts" className="chat-topics">
      {TOPICS.map(({ label, icon: Icon, prompt }) => (
        <li key={label}>
          <button type="button" disabled={busy} onClick={() => onAsk(prompt)} className="suggestion inline-flex min-h-10 items-center gap-2 rounded-full border border-[#e9e8e0] bg-white px-3 text-[13px] font-semibold shadow-xs disabled:opacity-60 sm:px-4">
            <Icon className="size-6 shrink-0 text-[#448d07]" aria-hidden /> {label}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Welcome() {
  return (
    <section aria-label="Example conversation" className="grid gap-4 sm:gap-5">
      <MessageView m={{ role: "customer", content: "What services do you offer?" }} />
      <div className="assistant-msg flex items-start gap-3">
        <AssistantAvatar />
        <div className="home-bubble">
          <p>We offer professional lawn care services, including:</p>
          <ul className="my-2 grid gap-1.5">
            {[
              ["Lawn mowing and edging", "keep your lawn neat and even."],
              ["Hedge trimming", "shape shrubs and maintain clean borders."],
              ["Mulching", "refresh your garden beds."],
            ].map(([service, detail]) => (
              <li key={service} className="flex items-baseline gap-2">
                <span aria-hidden className="font-bold text-[#529c08]">✓</span>
                <span><strong>{service}</strong> — {detail}</span>
              </li>
            ))}
          </ul>
          <p>Would you like a quote or to schedule a service?</p>
        </div>
      </div>
      <MessageView m={{ role: "customer", content: "I’d like to get a quote for lawn care." }} />
      <div className="assistant-msg flex items-start gap-3">
        <AssistantAvatar />
        <div className="home-bubble">
          <h2 className="font-semibold">How can I help you today?</h2>
          <p className="mt-1">To get started, share your town or ZIP code and the service you’re interested in.</p>
        </div>
      </div>
    </section>
  );
}

function AssistantAvatar() {
  return <Image src="/lawn-buddies/chat-gardener.webp" alt="" width={56} height={56} loading="eager" unoptimized className="size-10 shrink-0 rounded-2xl object-cover sm:size-14" />;
}

function MessageTime({ at }: { at?: string }) {
  if (!at) return null;
  const date = new Date(at);
  if (Number.isNaN(date.valueOf())) return null;
  return <time dateTime={at} className="mt-2 block text-xs text-[#5c655e]">{date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>;
}

export function MessageView({ m, onPick }: { m: UiMessage; onPick?: Ask }) {
  if (m.role === "customer") {
    return (
      <div data-role="customer" className="assistant-msg flex items-start justify-end gap-3">
        <div className="home-bubble home-bubble-user">
          <p className="whitespace-pre-wrap wrap-anywhere">{m.content}</p>
          <div className="text-right"><MessageTime at={m.at} /></div>
        </div>
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#e8e8e2] text-[#535b55]"><UserRound className="size-5" aria-hidden /></span>
      </div>
    );
  }
  const waiting = m.streaming && !m.content;
  return (
    <div data-role="assistant" className="assistant-msg flex gap-3">
      <AssistantAvatar />
      <div className="home-bubble"><p className="sr-only">Assistant:</p>
        {waiting ? <span className="typing-dots inline-flex h-7 items-center gap-1" role="status" aria-label="Assistant is typing"><i /><i /><i /></span> :
          <div className={cn("whitespace-pre-wrap wrap-anywhere", m.kind === "system_error" && "text-red-800")}>{m.content}{m.streaming && <span className="stream-caret" aria-hidden />}</div>}
        {m.appointment && <AppointmentCard a={m.appointment} />}
        {onPick && m.slots && m.slots.length > 0 && <ul aria-label="Available times" className="mt-3 flex flex-wrap gap-2">{m.slots.map((s) => <li key={s.label}><button type="button" onClick={() => onPick(s.message)} className="suggestion tabular flex h-11 items-center gap-2 rounded-full border border-primary/25 bg-white px-4 text-sm font-medium text-forest"><CalendarDays className="size-4 text-primary" aria-hidden /> {s.label}</button></li>)}</ul>}
        {m.kind === "handoff_notice" && <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-primary"><Headset className="size-3.5" aria-hidden /> Our team has been notified</p>}
        <MessageTime at={m.at} />
      </div>
    </div>
  );
}

export function SavedNote({ reference }: { reference: string }) {
  return <p className="text-center text-xs text-muted-foreground"><CheckCircle2 className="mr-1.5 inline size-3.5 -translate-y-px text-primary" aria-hidden />Your request is saved (ref. <span className="tabular font-medium whitespace-nowrap text-slate-700">{reference}</span>) — our team will follow up.</p>;
}

export function RightRail({ onAsk, onHuman, busy, humanRequested }: { onAsk: Ask; onHuman: () => void; busy: boolean; humanRequested: boolean; }) {
  return (
    <div className="grid gap-4 p-4 pt-5 2xl:p-5">
      <button type="button" disabled={busy} onClick={() => onAsk(QUICK[0].prompt)} aria-label="Ask for a lawn care quote" className="chat-landscape">
        <Image src="/lawn-buddies/chat-lawn.webp" fill sizes="(min-width: 1120px) 27vw, 0px" priority alt="" className="object-cover" />
        <span className="relative block max-w-[12ch] text-[clamp(1.5rem,1.9vw,2.4rem)] leading-[1.07] font-bold">Professional Lawn Care &amp; Pest Control</span>
        <span className="relative my-3 block h-1 w-32 rounded-full bg-[#a7df21]" />
        <span className="relative block max-w-[18ch] leading-tight">A healthier, greener lawn for your home.</span>
      </button>
      <section aria-labelledby="quick-actions" className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 id="quick-actions" className="mb-3.5 flex items-center gap-2 text-xl font-bold"><Zap className="size-5 text-[#54761e]" aria-hidden /> Quick Actions</h2>
        <ul className="grid gap-[7px]">{QUICK.map(({ label, icon: Icon, prompt }) => <li key={label}><button type="button" disabled={busy} onClick={() => onAsk(prompt)} className="suggestion flex min-h-12 w-full items-center gap-3 rounded-[22px] border border-[#e9eeeb] bg-white px-4 text-left text-[15px] font-semibold text-[#101719] disabled:opacity-60"><Icon className="size-5 text-[#128d24]" strokeWidth={1.9} aria-hidden /><span className="flex-1">{label}</span><ChevronRight className="size-5 text-[#263746]" aria-hidden /></button></li>)}</ul>
      </section>
      <HumanHelp onHuman={onHuman} busy={busy} humanRequested={humanRequested} />
    </div>
  );
}

export function HumanHelp({ onHuman, busy, humanRequested }: { onHuman: () => void; busy: boolean; humanRequested: boolean }) {
  return (
    <section aria-label="Need human help?" className="rounded-3xl bg-[#eff3df] p-5">
      <h2 className="flex items-center gap-3 text-xl font-bold text-[#101719]"><Headset className="size-6 text-[#54761e]" strokeWidth={1.8} aria-hidden /> Need human help?</h2>
      <p className="mt-2 pl-9 text-[15px] leading-[1.4] text-[#435362]">Our local team is here to assist you.</p>
      <button type="button" onClick={onHuman} disabled={busy || humanRequested} className="pressable mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-[25px] border border-[#d5e8d8] bg-white text-[15px] font-bold text-[#101719] hover:bg-[#f8fff8] disabled:pointer-events-none disabled:opacity-70">
        {humanRequested ? <><CheckCircle2 className="size-4 text-[#079c2c]" aria-hidden /> Team notified</> : <><MessageCircle className="size-5 text-[#079c2c]" aria-hidden /> Contact a specialist</>}
      </button>
    </section>
  );
}
