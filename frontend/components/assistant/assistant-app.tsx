"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { ArrowUp, Bell, Loader2, Menu, Mic, Paperclip, Send, Sparkles, UserRound, X } from "lucide-react";
import { useAssistant, useRecentChats } from "@/hooks/use-assistant";
import { BookingDialog } from "./booking";
import { HumanHelp, MessageView, RightRail, SavedNote, Sidebar, Welcome } from "./parts";

export function AssistantApp() {
  const a = useAssistant();
  const recent = useRecentChats();
  const [input, setInput] = useState("");
  const [drawer, setDrawer] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const humanRequested = a.status === "human_requested";
  const empty = a.messages.length === 0;
  const last = a.messages[a.messages.length - 1];

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [a.messages.length, last?.content, last?.slots, last?.appointment]);

  useEffect(() => {
    if (!drawer) return;
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") setDrawer(false); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", onKey); };
  }, [drawer]);

  function resize() {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  async function ask(text: string) {
    setDrawer(false);
    const ok = await a.send(text);
    if (!ok) setInput(text);
  }

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || a.busy) return;
    setInput("");
    requestAnimationFrame(resize);
    const ok = await a.send(text);
    if (!ok) { setInput(text); requestAnimationFrame(resize); }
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
      setInput((current) => [current, text].filter(Boolean).join("\n"));
      requestAnimationFrame(() => { resize(); field.current?.focus(); });
    } catch {
      a.setError("That file could not be read.");
    }
  }

  function startNew() {
    a.newChat();
    setInput("");
    setDrawer(false);
    requestAnimationFrame(() => field.current?.focus());
  }

  const sidebar = <Sidebar recent={recent} current={a.sessionId} busy={a.busy} onAsk={ask} onNew={startNew}
                           onOpen={(id) => { setDrawer(false); void a.load(id); }} />;

  return (
    <div className="grid h-dvh grid-cols-1 grid-rows-[75px_minmax(0,1fr)] overflow-hidden bg-white text-[#101719] lg:grid-cols-[minmax(250px,18.2vw)_minmax(0,1fr)] lg:grid-rows-[94px_minmax(0,1fr)] xl:grid-cols-[minmax(270px,18.2vw)_minmax(0,1fr)_minmax(330px,23.2vw)]">
      {a.justBooked && <BookingDialog appointment={a.justBooked} onClose={a.clearBooked} />}

      <aside className="hidden border-r border-[#eef1ef] lg:col-start-1 lg:row-start-1 lg:row-span-2 lg:block">{sidebar}</aside>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="drawer-backdrop absolute inset-0 bg-slate-900/30" onClick={() => setDrawer(false)} />
          <div className="drawer-panel absolute inset-y-0 left-0 flex w-[min(320px,88vw)] flex-col overflow-y-auto bg-white shadow-xl">
            <button ref={closeBtn} type="button" onClick={() => setDrawer(false)} aria-label="Close menu" className="absolute top-4 right-3 z-20 grid size-11 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"><X className="size-5" /></button>
            <div className="min-h-[650px] flex-1">{sidebar}</div>
            <div className="relative z-20 bg-white px-4 pb-5 xl:hidden"><HumanHelp busy={a.busy} humanRequested={humanRequested} onHuman={() => { setDrawer(false); void a.requestHuman(); }} /></div>
          </div>
        </div>
      )}

      <header className="col-start-1 row-start-1 flex items-center gap-4 border-b border-[#edf0ee] px-3 sm:px-6 lg:col-start-2 lg:px-8 xl:col-span-2">
        <button type="button" onClick={() => setDrawer(true)} aria-label="Open menu" className="grid size-11 place-items-center rounded-full text-slate-700 hover:bg-slate-100 lg:hidden"><Menu className="size-6" /></button>
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-[#e1f7e1] text-[#099b24]"><Sparkles className="size-7 fill-[#099b24]" strokeWidth={1.3} aria-hidden /></span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-xl font-[750] text-black sm:text-[25px]">AI Assistant</p>
          <p className="mt-1 hidden truncate text-sm text-[#435362] sm:block lg:text-base">Your lawn care expert. Get answers, quotes, and schedule services.</p>
        </div>
        <button type="button" aria-label="Notifications" className="relative grid size-12 place-items-center rounded-full text-black hover:bg-[#e4f6e4]">
          <Bell className="size-7" strokeWidth={1.8} aria-hidden /><span className="absolute top-2 right-2 size-2.5 rounded-full border-2 border-white bg-[#16a34a]" />
        </button>
        <Link href="/login" aria-label="Staff sign in" className="grid size-12 place-items-center rounded-full bg-[#f2f6f3] text-black hover:bg-[#e4f6e4]"><UserRound className="size-7" strokeWidth={1.8} aria-hidden /></Link>
      </header>

      <main className="col-start-1 row-start-2 flex min-h-0 min-w-0 flex-col border-r border-[#f1f3f2] px-3 py-3 sm:px-6 sm:py-5 lg:col-start-2 lg:px-[6.2%] lg:py-6">
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
          {empty && !a.restoring && <Welcome onAsk={ask} busy={a.busy} />}
          {!empty && (
            <div role="log" aria-live="polite" aria-label="Conversation" className="mx-auto grid w-full max-w-[860px] gap-6 py-7">
              {a.messages.map((m, i) => <MessageView key={i} m={m} onPick={i === a.messages.length - 1 && !a.busy ? ask : undefined} />)}
            </div>
          )}
        </div>

        <div className="mx-auto grid w-full max-w-[860px] shrink-0 gap-2 pt-2">
          {a.reference && !empty && <SavedNote reference={a.reference} />}
          {a.error && <div role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-2 text-sm text-red-800"><span className="flex-1">{a.error}</span><button type="button" onClick={() => a.setError(null)} aria-label="Dismiss error" className="-m-1 grid size-8 place-items-center rounded-md hover:bg-red-100"><X className="size-4" /></button></div>}
          <form onSubmit={submit} className="composer flex items-end gap-2 rounded-[40px] border border-[#d8dfdc] bg-white p-2 pl-3 shadow-[0_4px_10px_rgba(0,0,0,0.04)] sm:pl-4">
            <input ref={file} type="file" accept=".txt,.csv,.json,text/plain,text/csv,application/json" onChange={attach} className="hidden" aria-hidden />
            <button type="button" onClick={() => file.current?.click()} aria-label="Attach text file" className="grid size-11 shrink-0 place-items-center rounded-full text-black hover:bg-[#e4f6e4]"><Paperclip className="size-6" strokeWidth={1.9} aria-hidden /></button>
            <label htmlFor="assistant-input" className="sr-only">Message Lawn Buddies</label>
            <textarea id="assistant-input" ref={field} rows={1} value={input} maxLength={1000} onChange={(e) => { setInput(e.target.value); resize(); }} onKeyDown={onKeyDown} placeholder="Message Lawn Buddies..." autoComplete="off" className="max-h-40 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 outline-none placeholder:text-[#6b7890]" />
            <button type="button" onClick={() => field.current?.focus()} aria-label="Voice input" className="hidden size-11 shrink-0 place-items-center rounded-full text-black hover:bg-[#e4f6e4] sm:grid"><Mic className="size-6" strokeWidth={1.9} aria-hidden /></button>
            <button type="submit" disabled={!input.trim() || a.busy} aria-label="Send message" className="pressable grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#19b74a] to-[#008d39] text-white shadow-sm hover:brightness-95 disabled:cursor-not-allowed">
              {a.busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <><Send className="hidden size-5 fill-white sm:block" aria-hidden /><ArrowUp className="size-5 sm:hidden" aria-hidden /></>}
            </button>
          </form>
          <p className="text-center text-[13px] leading-snug text-[#52616a]">Lawn Buddies AI can make mistakes. For final details, please confirm with our team.</p>
        </div>
      </main>

      <aside className="hidden min-h-0 overflow-y-auto bg-[#fafcfb] xl:col-start-3 xl:row-start-2 xl:block">
        <RightRail onAsk={ask} busy={a.busy} humanRequested={humanRequested} onHuman={() => void a.requestHuman()} />
      </aside>
    </div>
  );
}
