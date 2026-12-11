import { useEffect, useRef, useState } from "react";
import { BookOpenText, CalendarCheck2, Check, ChevronRight, MessageCircle, Plus, Search, Settings, Sprout, X } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import type { RecentChat } from "@/hooks/use-assistant";
import type { MyAppointment } from "@/hooks/use-my-appointments";
import { dateTime } from "@/lib/format";
import type { Ask } from "./parts";

// Customer-facing summary of the demo knowledge base (knowledge_base/*.md).
const DOCS = [
  { q: "Booking a visit", a: "Tell the assistant the service, your town, your name and a phone or email. Then pick a day and time. Visits can be booked Monday to Saturday." },
  { q: "Office hours", a: "Monday to Friday, 8 AM to 6 PM. Saturday, 9 AM to 1 PM. Closed Sunday." },
  { q: "Estimates and prices", a: "Estimates are free. Prices depend on property size, condition and how often we come, so a team member prepares them." },
  { q: "Where we work", a: "Anywhere in New Jersey. We’re currently only operating in New Jersey." },
  { q: "Before we arrive", a: "You don’t need to be home. Tell us about locked gates, gate codes, pets or hidden sprinkler heads." },
  { q: "Changes and cancellations", a: "You can pause or cancel recurring service before the next visit. Weather delays aren’t charged." },
];


export const menuSections = [
  { id: "new", title: "New Chat", icon: Plus, sidebar: false },
  { id: "history", title: "Conversations", icon: MessageCircle, sidebar: true },
  { id: "knowledge", title: "Knowledge Base", icon: BookOpenText, sidebar: true },
  { id: "appointments", title: "Booked Appointments", icon: CalendarCheck2, sidebar: false },
  { id: "services", title: "Services", icon: Sprout, sidebar: false },
  { id: "settings", title: "Settings", icon: Settings, sidebar: false },
] as const;

export type MenuSection = typeof menuSections[number]["id"];

function Services({busy, onAsk}: {busy: boolean; onAsk: Ask}) {
  const {data, error} = useApi<{services: string[]}>("/api/public/services");
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading services…</p>;
  return <>
    <p>Select a service to request a quote in your current chat.</p>
    {data.services.map(name => <button key={name} className="menu-item" disabled={busy} onClick={() => onAsk(`I'd like a quote for ${name.toLowerCase()}.`)}>
      <Sprout aria-hidden />{name}<ChevronRight aria-hidden />
    </button>)}
  </>;
}

export function MenuDialog({section, onSection, onClose, recent, current, appointments, busy, largeText, onTextChange, onNew, onOpen, onAsk}: {
  section: MenuSection; onSection: (section: MenuSection) => void; onClose: () => void;
  recent: RecentChat[]; current: string | null; appointments: MyAppointment[]; busy: boolean;
  largeText: boolean; onTextChange: (v: boolean) => void; onNew: (draft: string) => void; onOpen: (id: string) => void; onAsk: Ask;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const active = menuSections.find(item => item.id === section)!;
  const filtered = recent.filter(chat => chat.title.toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  function dismiss() {
    dialog.current?.close();
    onClose();
  }
  return <dialog ref={dialog} aria-labelledby="menu-title" className="assistant-menu-dialog"
      onCancel={e => { e.preventDefault(); dismiss(); }}
      onKeyDown={e => { if (e.key === "Escape") e.stopPropagation(); }}
      onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
    <div className="menu-window">
      <header><h2 id="menu-title">Assistant menu</h2><button type="button" aria-label="Close assistant menu" onClick={dismiss}><X aria-hidden /></button></header>
      <div className="menu-layout">
        <nav aria-label="Menu sections">
          {menuSections.map(({id, title, icon: Icon}) => <button key={id} aria-current={id === section ? "true" : undefined} onClick={() => onSection(id)}><Icon aria-hidden />{title}</button>)}
        </nav>
        <select className="menu-select" aria-label="Menu section" value={section} onChange={e => onSection(e.target.value as MenuSection)}>
          {menuSections.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <section key={section} className="menu-content" aria-label={active.title}>
          <h2>{active.title}</h2>
          {section === "new" && <>
            <p>Start a conversation about your lawn. Your previous chats stay in Recent Chats.</p>
            <button className="menu-action" disabled={busy} onClick={() => onNew("")}><Plus aria-hidden /> Start new chat</button>
            <h3>Start with a question</h3>
            {["What services do you offer?", "I'd like a quote for lawn care.", "I'd like to schedule a visit."].map(prompt => <button className="menu-item" key={prompt} disabled={busy} onClick={() => onNew(prompt)}>{prompt}<ChevronRight aria-hidden /></button>)}
          </>}
          {section === "history" && <>
            <label className="menu-search"><Search aria-hidden /><input type="search" aria-label="Search conversations" placeholder="Search conversations" value={query} onChange={e => setQuery(e.target.value)} /></label>
            {filtered.length === 0 && <p>{recent.length ? "No matching conversations." : "Chats you start on this device appear here."}</p>}
            {filtered.map(chat => <button className="menu-item" key={chat.id} disabled={busy} onClick={() => onOpen(chat.id)}>
              <MessageCircle aria-hidden /><span>{chat.title}<small>{dateTime(chat.at)}</small></span>
              {current === chat.id ? <Check aria-label="Current chat" /> : <ChevronRight aria-hidden />}
            </button>)}
          </>}
          {section === "knowledge" && <>{DOCS.map(({q,a}) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}<small>Demo information.</small></>}
          {section === "services" && <Services busy={busy} onAsk={onAsk} />}
          {section === "appointments" && <>
            <p>{appointments.length ? "Select a visit to open its conversation." : "No visits booked yet."}</p>
            {appointments.map(a => <button key={a.reference} className="menu-item" disabled={busy} onClick={() => onOpen(a.session_id)}><CalendarCheck2 aria-hidden /><span>{a.when}<small>{a.service} · {a.location} · {a.reference}</small></span><ChevronRight aria-hidden /></button>)}
          </>}
          {section === "settings" && <><h3>Appearance</h3><label className="menu-item"><span>Larger chat text<small>Increase message text size on this device.</small></span><input type="checkbox" checked={largeText} onChange={e => onTextChange(e.target.checked)} /></label></>}
        </section>
      </div>
    </div>
  </dialog>;
}
