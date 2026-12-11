"use client";

import Image from "next/image";
import Link from "next/link";
import {
  BookOpenText, CalendarDays, CheckCircle2, ChevronDown, ChevronRight, FileText, Headset, Leaf,
  MapPin, MessageCircle, ReceiptText, Settings, Sprout, UsersRound,
} from "lucide-react";
import type { RecentChat, UiMessage } from "@/hooks/use-assistant";
import { cn } from "@/lib/utils";
import { AppointmentCard } from "./booking";
import { BrandMark } from "./illustrations";

export type Ask = (prompt: string) => void;

export const SUGGESTIONS = [
  { title: "Get a quote", text: "Receive a price for your lawn.", icon: Sprout,
    prompt: "I'd like to get a quote for lawn care." },
  { title: "Schedule service", text: "Book a visit at your convenience.", icon: CalendarDays,
    prompt: "I'd like to schedule a lawn service visit." },
  { title: "Our services", text: "See all lawn care services we offer.", icon: Leaf,
    prompt: "What services do you offer?" },
  { title: "Service areas", text: "Check if we serve your location.", icon: MapPin,
    prompt: "Which areas do you serve?" },
];

const APP_LINKS = [
  { label: "Conversations", icon: MessageCircle, href: "/conversations" },
  { label: "Knowledge Base", icon: BookOpenText, href: "/knowledge" },
  { label: "Contacts / Leads", icon: UsersRound, href: "/leads" },
  { label: "Automations", icon: Settings, href: "/ai" },
];

const QUICK = [
  { label: "Book a service", icon: CalendarDays, prompt: "I'd like to book a lawn service." },
  { label: "Get a quote", icon: ReceiptText, prompt: "I'd like to get a quote for lawn care." },
  { label: "Our services", icon: FileText, prompt: "What services do you offer?" },
  { label: "Service areas", icon: MapPin, prompt: "Which areas do you serve?" },
];

export function Sidebar({ recent, current, busy, onNew, onOpen }: {
  recent: RecentChat[]; current: string | null; busy: boolean;
  onNew: () => void; onOpen: (id: string) => void; onAsk: Ask;
}) {
  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-[#fcfdfc] px-[18px] py-[18px]">
      <Image src="/lawn-buddies/botanical.png" alt="" width={304} height={192}
             className="pointer-events-none absolute bottom-[104px] left-0 z-0 h-[29%] w-full object-fill opacity-80" />
      <div className="relative z-10 mb-[30px] flex items-center gap-2.5 px-3 pt-2">
        <Image src="/lawn-buddies/logo.png" alt="" width={50} height={52} className="size-12 object-contain" priority />
        <p className="whitespace-nowrap text-[22px] font-[750] tracking-[-0.025em] text-[#101719]">Lawn Buddies</p>
      </div>
      <button type="button" onClick={onNew}
              className="relative z-10 flex min-h-13 w-full items-center gap-4 rounded-xl bg-[#e1f8df] px-5 text-left text-base font-bold text-[#101719] hover:bg-[#d5f2d3] focus-visible:outline-2 focus-visible:outline-[#168d36]">
        <MessageCircle className="size-6 text-[#079c2c]" strokeWidth={1.8} aria-hidden /> New Chat
      </button>
      <nav aria-label="Application" className="relative z-10 mt-1 grid gap-0.5">
        {APP_LINKS.map(({ label, icon: Icon, href }) => (
          <Link key={label} href={href}
                className="flex min-h-13 items-center gap-4 rounded-xl px-5 text-base font-medium text-[#101719] hover:bg-[#e4f6e4] focus-visible:outline-2 focus-visible:outline-[#168d36]">
            <Icon className="size-6 text-slate-700" strokeWidth={1.7} aria-hidden /> {label}
          </Link>
        ))}
      </nav>
      <div className="relative z-10 my-5 border-t border-[#e3e8e6]" />
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        <p className="px-3 pb-2 text-sm font-semibold text-[#435362]">Recent Chats</p>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {recent.length === 0 && <li className="px-3 py-2 text-sm leading-relaxed text-[#687781]">Chats you start on this device appear here.</li>}
          {recent.map((r) => (
            <li key={r.id}>
              <button type="button" disabled={busy} onClick={() => onOpen(r.id)} aria-current={r.id === current ? "true" : undefined}
                      className={cn("flex min-h-11 w-full min-w-0 items-center gap-3 rounded-xl px-5 text-left text-[15px] transition-colors disabled:opacity-60",
                        r.id === current ? "bg-[#e1f8df] font-semibold text-[#101719]" : "text-[#101719] hover:bg-[#e4f6e4]") }>
                <MessageCircle className="size-5 shrink-0 text-[#263746]" strokeWidth={1.7} aria-hidden />
                <span className="truncate">{r.title}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <Link href="/login" className="relative z-10 -mx-[18px] -mb-[18px] mt-auto flex min-h-[104px] items-center gap-3 bg-white/75 px-7 backdrop-blur-[2px] hover:bg-white">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[#149b3c] text-base font-bold text-white">LB</span>
        <span className="min-w-0 flex-1 leading-tight"><span className="block truncate text-[15px] font-bold">Lawn Buddies</span><span className="mt-1 block truncate text-sm text-[#435362]">AI Assistant</span></span>
        <ChevronDown className="size-5 text-[#263746]" aria-hidden />
      </Link>
    </div>
  );
}

export function Welcome({ onAsk, busy }: { onAsk: Ask; busy: boolean }) {
  return (
    <div className="mx-auto flex min-h-full w-full max-w-[900px] flex-col items-center justify-center px-4 py-8 text-center lg:pt-8 lg:pb-[102px]">
      <Image src="/lawn-buddies/leaf.png" alt="" width={81} height={79} className="assistant-rise h-[74px] w-[76px] object-contain" priority />
      <h1 className="assistant-rise mt-4 text-[clamp(1.75rem,2.35vw,2.45rem)] leading-tight font-[750] tracking-[-0.035em] text-black" style={{ animationDelay: "40ms" }}>How can I help you today?</h1>
      <p className="assistant-rise mt-3 max-w-[570px] text-[clamp(1rem,1.25vw,1.3rem)] leading-[1.35] text-[#435362]" style={{ animationDelay: "80ms" }}>
        Ask about our services, get a quote, schedule a visit, or<br className="hidden sm:block" /> learn lawn care tips.
      </p>
      <ul className="mt-10 grid w-full gap-5 text-left sm:grid-cols-2 xl:grid-cols-4">
        {SUGGESTIONS.map(({ title, text, icon: Icon, prompt }, i) => (
          <li key={title} className="assistant-rise" style={{ animationDelay: `${120 + i * 45}ms` }}>
            <button type="button" disabled={busy} onClick={() => onAsk(prompt)}
                    className="suggestion flex min-h-[155px] w-full flex-col items-start rounded-[17px] border border-[#edf1ee] bg-white p-[18px] text-left shadow-[0_7px_18px_rgba(20,39,26,0.035)] disabled:opacity-60">
              <Icon className="mb-3.5 size-9 text-[#168b20]" strokeWidth={1.7} aria-hidden />
              <span className="block text-base font-bold text-[#101719]">{title}</span>
              <span className="mt-1.5 block text-[15px] leading-[1.4] text-[#435362]">{text}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MessageView({ m, onPick }: { m: UiMessage; onPick?: Ask }) {
  if (m.role === "customer") return <div data-role="customer" className="assistant-msg flex justify-end"><p className="max-w-[85%] rounded-3xl rounded-br-lg bg-[#e6f5e7] px-5 py-3 text-[15px] leading-relaxed whitespace-pre-wrap text-[#101719]">{m.content}</p></div>;
  const waiting = m.streaming && !m.content;
  return (
    <div data-role="assistant" className="assistant-msg flex gap-3">
      <BrandMark className="mt-0.5 size-8 shrink-0" />
      <div className="min-w-0 flex-1"><p className="sr-only">Assistant:</p>
        {waiting ? <span className="typing-dots inline-flex h-7 items-center gap-1" role="status" aria-label="Assistant is typing"><i /><i /><i /></span> :
          <div className={cn("text-[15px] leading-relaxed whitespace-pre-wrap", m.kind === "system_error" ? "rounded-xl bg-red-50 px-3.5 py-2.5 text-red-800" : "text-slate-800")}>{m.content}{m.streaming && <span className="stream-caret" aria-hidden />}</div>}
        {m.appointment && <AppointmentCard a={m.appointment} />}
        {onPick && m.slots && m.slots.length > 0 && <ul aria-label="Available times" className="mt-3 flex flex-wrap gap-2">{m.slots.map((s) => <li key={s.label}><button type="button" onClick={() => onPick(s.message)} className="suggestion tabular flex h-11 items-center gap-2 rounded-full border border-primary/25 bg-white px-4 text-sm font-medium text-forest"><CalendarDays className="size-4 text-primary" aria-hidden /> {s.label}</button></li>)}</ul>}
        {m.kind === "handoff_notice" && <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-primary"><Headset className="size-3.5" aria-hidden /> Our team has been notified</p>}
      </div>
    </div>
  );
}

export function SavedNote({ reference }: { reference: string }) {
  return <p className="text-center text-xs text-muted-foreground"><CheckCircle2 className="mr-1.5 inline size-3.5 -translate-y-px text-primary" aria-hidden />Your request is saved (ref. <span className="tabular font-medium whitespace-nowrap text-slate-700">{reference}</span>) — our team will follow up.</p>;
}

export function RightRail({ onAsk, onHuman, busy, humanRequested }: { onAsk: Ask; onHuman: () => void; busy: boolean; humanRequested: boolean; }) {
  return (
    <div className="grid gap-[18px] p-4 pt-8">
      <Image src="/lawn-buddies/banner.png" alt="Professional Lawn Care. Healthy lawns, happy homes." width={355} height={160} className="h-auto w-full rounded-2xl" priority />
      <section aria-labelledby="quick-actions" className="rounded-[17px] bg-white p-[17px] shadow-[0_5px_18px_rgba(21,39,26,0.035)]">
        <h2 id="quick-actions" className="mb-3.5 text-xl font-bold text-[#101719]">Quick Actions</h2>
        <ul className="grid gap-[7px]">{QUICK.map(({ label, icon: Icon, prompt }) => <li key={label}><button type="button" disabled={busy} onClick={() => onAsk(prompt)} className="suggestion flex min-h-12 w-full items-center gap-3 rounded-[22px] border border-[#e9eeeb] bg-white px-4 text-left text-[15px] font-semibold text-[#101719] disabled:opacity-60"><Icon className="size-5 text-[#128d24]" strokeWidth={1.9} aria-hidden /><span className="flex-1">{label}</span><ChevronRight className="size-5 text-[#263746]" aria-hidden /></button></li>)}</ul>
      </section>
      <div className="mt-2.5"><HumanHelp onHuman={onHuman} busy={busy} humanRequested={humanRequested} /></div>
    </div>
  );
}

export function HumanHelp({ onHuman, busy, humanRequested }: { onHuman: () => void; busy: boolean; humanRequested: boolean }) {
  return (
    <section aria-labelledby="human-help" className="rounded-[17px] bg-[#eaf8eb] p-[18px]">
      <h2 id="human-help" className="flex items-center gap-3 text-xl font-bold text-[#101719]"><Headset className="size-6 text-[#079c2c]" strokeWidth={1.8} aria-hidden /> Need human help?</h2>
      <p className="mt-2 pl-9 text-[15px] leading-[1.4] text-[#435362]">Talk to our team for personalized assistance.</p>
      <button type="button" onClick={onHuman} disabled={busy || humanRequested} className="pressable mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-[25px] border border-[#d5e8d8] bg-white text-[15px] font-bold text-[#101719] hover:bg-[#f8fff8] disabled:pointer-events-none disabled:opacity-70">
        {humanRequested ? <><CheckCircle2 className="size-4 text-[#079c2c]" aria-hidden /> Team notified</> : <><MessageCircle className="size-5 text-[#079c2c]" aria-hidden /> Contact a specialist</>}
      </button>
    </section>
  );
}
