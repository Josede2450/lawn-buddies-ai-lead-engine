"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { ArrowDown, Bell, Headset, Loader2, Menu, Paperclip, Send, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AppShell, StaffSidebar } from "@/components/app/shell";
import { useApi } from "@/hooks/use-api";
import type { User } from "@/lib/types";
import { Dictate } from "./dictate";
import { useAssistant, useRecentChats } from "@/hooks/use-assistant";
import { useMyAppointments } from "@/hooks/use-my-appointments";
import { BookingDialog } from "./booking";
import { MessageView, RightRail, SavedNote, Shortcuts, Welcome } from "./parts";
import { Sidebar } from "./sidebar";
import { MenuDialog, type MenuSection } from "./menu-dialog";
import "./assistant.css";

const MESSAGE_LIMIT = 1000;
const TEXT_SETTING = "lb.chat.largeText";
function watchTextSetting(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(TEXT_SETTING, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(TEXT_SETTING, callback);
  };
}
function changeTextSize(large: boolean) {
  localStorage.setItem(TEXT_SETTING, String(large));
  window.dispatchEvent(new Event(TEXT_SETTING));
}

export function AssistantApp({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const staff = path !== "/";
  const [lastPath, setLastPath] = useState(path);
  const a = useAssistant();
  const recent = useRecentChats();
  const [input, setInput] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState<MenuSection | null>(null);
  const largeText = useSyncExternalStore(watchTextSetting, () => localStorage.getItem(TEXT_SETTING) === "true", () => false);
  const { data: session, loading: checkingSession, error: sessionError, setData: setSession } = useApi<{user: User | null}>("/api/auth/session");
  const [showLatest, setShowLatest] = useState(false);
  const followReplies = useRef(true);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const humanRequested = a.status === "human_requested";
  const empty = a.messages.length === 0;
  const last = a.messages[a.messages.length - 1];

  if (lastPath !== path) {
    setLastPath(path);
    setDrawer(false);
    setMenu(null);
  }

  function showChat() {
    if (staff) router.push("/");
  }

  useEffect(() => {
    const el = scroller.current;
    if (el && followReplies.current) el.scrollTop = el.scrollHeight;
  }, [staff, a.messages.length, last?.content, last?.slots, last?.appointment]);

  useEffect(() => {
    if (!drawer) return;
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus();
    return () => { document.body.style.overflow = ""; };
  }, [drawer]);

  function resize() {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  function jumpToLatest() {
    followReplies.current = true;
    setShowLatest(false);
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }

  async function ask(text: string) {
    showChat();
    setDrawer(false);
    jumpToLatest();
    const ok = await a.send(text);
    if (!ok) setInput((draft) => draft || text);
  }

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || a.busy || a.restoring) return;
    jumpToLatest();
    setInput("");
    requestAnimationFrame(resize);
    const ok = await a.send(text);
    if (!ok) { setInput((draft) => draft || text); requestAnimationFrame(resize); }
    field.current?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); }
  }

  async function attach(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    if (picked.size > 100_000) { a.setError("Please choose a text file smaller than 100 KB."); return; }
    try {
      const text = await picked.text();
      const draft = [field.current?.value, text.trim()].filter(Boolean).join("\n");
      if (draft.length > MESSAGE_LIMIT) {
        a.setError("That file would exceed the 1,000-character message limit.");
        return;
      }
      a.setError(null);
      setInput(draft);
      requestAnimationFrame(() => { resize(); field.current?.focus(); });
    } catch {
      a.setError("That file could not be read.");
    }
  }

  function startNew(draft = "") {
    showChat();
    jumpToLatest();
    a.newChat();
    setInput(draft);
    setMenu(null);
    setDrawer(false);
    requestAnimationFrame(() => { resize(); field.current?.focus(); });
  }

  function openChat(id: string) {
    showChat();
    setMenu(null);
    setDrawer(false);
    jumpToLatest();
    void a.load(id);
  }

  const busy = a.busy || a.restoring;
  const appointments = useMyAppointments(recent, busy);
  function signedOut() {
    setSession({ user: null });
    if (staff) router.replace("/login");
  }

  const sidebar = staff
    ? session?.user && <StaffSidebar user={session.user} onSignedOut={signedOut} onNavigate={() => setDrawer(false)} />
    : <Sidebar recent={recent} current={a.sessionId} busy={busy} appointments={appointments}
                           user={session?.user ?? null} onSignedOut={signedOut}
                           onNew={() => startNew()} onMenu={setMenu} onOpen={openChat}
                           humanRequested={humanRequested} onHuman={() => { showChat(); setDrawer(false); jumpToLatest(); void a.requestHuman(); }} />;

  return (
    <div className="lawn-assistant" data-large-text={largeText}>
      {!staff && menu && <MenuDialog section={menu} onSection={setMenu} onClose={() => setMenu(null)} recent={recent}
                           current={a.sessionId} appointments={appointments} busy={busy} largeText={largeText}
                           onTextChange={changeTextSize} onNew={startNew} onOpen={openChat}
                           onAsk={text => { setMenu(null); void ask(text); }} />}
      {!staff && a.justBooked && <BookingDialog appointment={a.justBooked} onClose={a.clearBooked} />}

      <aside className="hidden border-r border-[#eef1ef] lg:col-start-1 lg:row-start-1 lg:row-span-2 lg:block">{sidebar}</aside>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu"
             onKeyDown={e => { if (e.key === "Escape" && !menu) setDrawer(false); }}>
          <div className="drawer-backdrop absolute inset-0 bg-slate-900/30" onClick={() => setDrawer(false)} />
          <div className="drawer-panel absolute inset-y-0 left-0 flex w-[min(340px,90vw)] flex-col overflow-y-auto bg-[#0d3025] shadow-xl">
            <button ref={closeBtn} type="button" onClick={() => setDrawer(false)} aria-label="Close menu" className="absolute top-2 right-2 z-20 grid size-9 place-items-center rounded-lg text-white hover:bg-[#244d3c]"><X className="size-5" /></button>
            {sidebar}
          </div>
        </div>
      )}

      {staff ? <AppShell user={session?.user ?? null} loading={checkingSession} error={sessionError} onMenu={() => setDrawer(true)}>{children}</AppShell> : <>
      <header className="col-start-1 row-start-1 flex items-center gap-2 border-b border-[#e8e7e2] bg-[#faf9f7] px-3 sm:gap-4 sm:px-6 lg:col-start-2 lg:px-8">
        <button type="button" onClick={() => setDrawer(true)} aria-label="Open menu" aria-describedby={appointments.length ? "menu-alert" : undefined} className="relative grid size-11 place-items-center rounded-full text-slate-700 hover:bg-slate-100 lg:hidden">
          <Menu className="size-6" />
          {appointments.length > 0 && <span className="appointment-dot absolute top-1.5 right-1.5 size-3 rounded-full border-2 border-[#faf9f7] bg-[#c62828]" aria-hidden />}
        </button>
        {appointments.length > 0 && <span id="menu-alert" className="sr-only">You have a booked appointment.</span>}
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e8f3cb] text-[#397817] sm:size-[52px]"><Sparkles className="size-6" aria-hidden /></span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-xl font-bold text-[#17201a] sm:text-[26px]">AI Assistant</h1>
            <span className="rounded-full bg-[#e7f2cc] px-2.5 py-1 text-xs font-semibold text-[#315d15]">● Always On</span>
          </div>
          <p className="mt-1 hidden text-sm text-[#46504a] sm:block lg:text-base">Your lawn care expert. Ask about our services, get an instant quote, or schedule a service.</p>
        </div>
        <button type="button" disabled={busy || humanRequested} onClick={() => { jumpToLatest(); void a.requestHuman(); }}
                className="home-compact-help hidden items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold text-forest hover:bg-accent disabled:opacity-60">
          <Headset className="size-4" aria-hidden /> {humanRequested ? "Team notified" : "Contact a specialist"}
        </button>
        <details className="relative z-20">
          <summary aria-label="Appointment notifications" className="relative grid size-10 cursor-pointer list-none place-items-center rounded-full hover:bg-[#edf3e3] [&::-webkit-details-marker]:hidden">
            <Bell className="size-6" aria-hidden />{appointments.length > 0 && <span className="absolute top-1 right-1 size-2 rounded-full bg-[#63921b]" />}
          </summary>
          <div className="absolute top-full right-0 mt-2 max-h-64 w-56 overflow-auto rounded-xl border bg-white p-3 text-sm shadow-lg">
            {appointments.length ? appointments.map(item => <button key={item.reference} disabled={busy} onClick={e => { e.currentTarget.closest("details")?.removeAttribute("open"); jumpToLatest(); void a.load(item.session_id); }} className="block w-full rounded-lg p-2 text-left hover:bg-accent">{item.when} · {item.service}</button>) : "No upcoming appointments."}
          </div>
        </details>
        <Link href={session?.user ? "/dashboard" : "/login"} aria-label={session?.user ? "Open staff dashboard" : "Staff sign in"} className="grid size-10 shrink-0 place-items-center rounded-full bg-[#104626] font-bold text-white sm:size-12">
          {session?.user?.name.split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "LB"}
        </Link>
      </header>

      <main className="col-start-1 row-start-2 flex min-h-0 min-w-0 flex-col px-3 py-3 sm:px-6 sm:py-5 lg:col-start-2 lg:px-8 lg:py-6">
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]" onScroll={(event) => {
          const el = event.currentTarget;
          const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
          followReplies.current = nearBottom;
          setShowLatest(!nearBottom);
        }}>
          {!a.restoring && <p className="chat-date"><span>{empty ? "Example conversation" : a.messages[0]?.at && new Date(a.messages[0].at).toDateString() !== new Date().toDateString() ? new Date(a.messages[0].at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Today"}</span></p>}
          {empty && !a.restoring && <div className="mx-auto w-full max-w-[1000px] pt-4"><Welcome /></div>}
          {!empty && <div role="log" aria-live="polite" aria-label="Conversation" className="mx-auto grid w-full max-w-[1000px] gap-5 py-4">
            {a.messages.map((m, i) => <MessageView key={i} m={m} onPick={i === a.messages.length - 1 && !a.busy ? ask : undefined} />)}
          </div>}
        </div>

        <div className="relative mx-auto grid w-full max-w-[1000px] shrink-0 gap-2 pt-2">
          {!empty && showLatest && (
            <button type="button" onClick={jumpToLatest} className="absolute bottom-full left-1/2 mb-3 inline-flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border bg-white px-4 py-2 text-sm font-semibold text-forest shadow-sm hover:bg-accent">
              <ArrowDown className="size-4" aria-hidden /> Jump to latest
            </button>
          )}
          {a.reference && !empty && <SavedNote reference={a.reference} />}
          {a.error && <div role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2 text-sm text-red-800"><span className="flex-1">{a.error}</span><button type="button" onClick={() => a.setError(null)} aria-label="Dismiss error" className="-m-1 grid size-8 place-items-center rounded-md hover:bg-red-100"><X className="size-4" /></button></div>}
          <Shortcuts onAsk={ask} busy={busy} />
          <form onSubmit={submit} className="composer flex items-end gap-2 rounded-[32px] border border-[#91aa3e] bg-white p-2 shadow-sm sm:pl-3">
            <input ref={file} type="file" accept=".txt,.csv,.json,text/plain,text/csv,application/json" onChange={attach} className="hidden" aria-hidden />
            <button type="button" onClick={() => file.current?.click()} aria-label="Attach text file" className="grid size-11 shrink-0 place-items-center rounded-full text-black hover:bg-[#e4f6e4]"><Paperclip className="size-6" strokeWidth={1.9} aria-hidden /></button>
            <label htmlFor="assistant-input" className="sr-only">Message Lawn Buddies</label>
            <textarea id="assistant-input" ref={field} rows={1} value={input} maxLength={MESSAGE_LIMIT} onChange={(e) => { setInput(e.target.value); resize(); }} onKeyDown={onKeyDown} placeholder="Message Lawn Buddies..." autoComplete="off" className="max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 outline-none placeholder:text-[#64748b]" />
            {input.length >= 900 && <span className="self-center text-xs text-slate-600">{input.length}/{MESSAGE_LIMIT}</span>}
            <Dictate onText={text => { setInput(draft => [draft, text].filter(Boolean).join(" ").slice(0, MESSAGE_LIMIT)); requestAnimationFrame(resize); }} onError={a.setError} />
            <button type="submit" disabled={!input.trim() || busy} aria-label="Send message" title="Send message (Enter)" className="pressable grid size-11 shrink-0 place-items-center rounded-full bg-[#b9da45] text-[#173e25] hover:bg-[#c8e861] disabled:cursor-not-allowed disabled:opacity-60">
              {a.busy ? <Loader2 className="size-5 motion-safe:animate-spin" aria-hidden /> : <Send className="size-5" aria-hidden />}
            </button>
          </form>
          <p className="text-center text-[13px] leading-snug text-[#52616a]">Lawn Buddies AI can make mistakes. For final details, please confirm with our team.</p>
        </div>
      </main>

      <aside className="home-right min-h-0 overflow-y-auto border-l border-[#efeee9]">
        <RightRail onAsk={ask} busy={busy} humanRequested={humanRequested} onHuman={() => { jumpToLatest(); void a.requestHuman(); }} />
      </aside>
      </>}
    </div>
  );
}
