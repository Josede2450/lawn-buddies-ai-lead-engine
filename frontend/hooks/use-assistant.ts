"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, get, post } from "@/lib/api";
import type { ChatMessage, ChatState, ChatTurn, PublicAppointment } from "@/lib/types";

// ------------------------------------------------------------------ recent chats (this device only)
// Only the random session id and the first line the customer typed are kept, in localStorage.
export type RecentChat = { id: string; title: string; at: string };
const RECENT_KEY = "lb.assistant.recent";
const CURRENT_KEY = "lb.assistant.current";
const EMPTY: RecentChat[] = [];
let cachedRaw: string | null = null;
let cachedList: RecentChat[] = EMPTY;
const listeners = new Set<() => void>();

function readRecent(): RecentChat[] {
  const raw = localStorage.getItem(RECENT_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      cachedList = raw ? (JSON.parse(raw) as RecentChat[]) : EMPTY;
    } catch {
      cachedList = EMPTY;
    }
  }
  return cachedList;
}

function writeRecent(list: RecentChat[]) {
  localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 50)));
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

/** Used by the "Lawn Buddies" logo on other pages, so "home" shows the welcome screen. */
export function forgetCurrentChat() {
  localStorage.removeItem(CURRENT_KEY);
}

export function useRecentChats() {
  return useSyncExternalStore(subscribe, readRecent, () => EMPTY);
}

// ------------------------------------------------------------------ SSE over fetch
type StreamEvent = { event: string; data: unknown };

async function* readEvents(res: Response): AsyncGenerator<StreamEvent> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, cut);
      buf = buf.slice(cut + 2);
      let event = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (data) yield { event, data: JSON.parse(data) };
    }
  }
}

export type UiMessage = ChatMessage & { streaming?: boolean };

export function useAssistant() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [reference, setReference] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("active");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(true);
  // Set only when a booking happens live, so reopening an old chat doesn't replay the popup.
  const [justBooked, setJustBooked] = useState<PublicAppointment | null>(null);
  const sidRef = useRef<string | null>(null);
  // Bumped by newChat/load so a reply still in flight for the old chat is cancelled and ignored.
  const genRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const apply = useCallback((s: Pick<ChatState, "session_id" | "messages" | "status" | "reference">) => {
    sidRef.current = s.session_id;
    setSessionId(s.session_id);
    setMessages(s.messages.filter((m) => m.kind !== "static_greeting"));
    setStatus(s.status);
    setReference(s.reference);
  }, []);

  const cancelPending = useCallback(() => {
    genRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
  }, []);

  const load = useCallback(async (id: string) => {
    setError(null);
    if (id !== sidRef.current) cancelPending();
    const gen = genRef.current;
    try {
      const s = await get<ChatState>(`/api/public/chat/${id}`);
      if (gen !== genRef.current) return false;
      apply(s);
      localStorage.setItem(CURRENT_KEY, id);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        writeRecent(readRecent().filter((r) => r.id !== id));
        localStorage.removeItem(CURRENT_KEY);
      } else {
        setError(e instanceof ApiError ? e.message : "Could not open that chat.");
      }
      return false;
    }
  }, [apply, cancelPending]);

  // Restore the last conversation on this device, if any.
  useEffect(() => {
    let cancelled = false;
    const id = localStorage.getItem(CURRENT_KEY);
    const done = () => { if (!cancelled) setRestoring(false); };
    if (!id) {
      Promise.resolve().then(done);
    } else {
      get<ChatState>(`/api/public/chat/${id}`).then(
        (s) => { if (!cancelled) apply(s); },
        () => localStorage.removeItem(CURRENT_KEY),
      ).finally(done);
    }
    return () => { cancelled = true; };
  }, [apply]);

  const newChat = useCallback(() => {
    cancelPending();
    setJustBooked(null);
    sidRef.current = null;
    setSessionId(null);
    setMessages([]);
    setReference(null);
    setStatus("active");
    setError(null);
    localStorage.removeItem(CURRENT_KEY);
  }, [cancelPending]);

  const ensureSession = useCallback(async (firstLine: string, gen: number) => {
    if (sidRef.current) return sidRef.current;
    const s = await post<ChatState>("/api/public/chat/start");
    if (gen !== genRef.current) throw new DOMException("Chat was replaced", "AbortError");
    sidRef.current = s.session_id;
    setSessionId(s.session_id);
    localStorage.setItem(CURRENT_KEY, s.session_id);
    const title = firstLine.length > 60 ? firstLine.slice(0, 57).trimEnd() + "…" : firstLine;
    writeRecent([{ id: s.session_id, title, at: new Date().toISOString() }, ...readRecent().filter((r) => r.id !== s.session_id)]);
    return s.session_id;
  }, []);

  /** Sends a message and streams the reply. Returns false if it failed (so the caller can restore the input). */
  const send = useCallback(async (raw: string): Promise<boolean> => {
    const text = raw.trim();
    if (!text || busy) return false;
    const gen = genRef.current;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const stale = () => gen !== genRef.current;
    setBusy(true);
    setError(null);
    setMessages((m) => [...m, { role: "customer", content: text }, { role: "assistant", content: "", streaming: true }]);
    const replace = (reply: UiMessage | null) => {
      if (stale()) return;
      setMessages((m) => {
        const rest = m.slice(0, -1);
        return reply ? [...rest, reply] : rest.slice(0, -1);
      });
    };
    let finished = false;
    try {
      const sid = await ensureSession(text, gen);
      const res = await fetch(`/api/public/chat/${sid}/stream`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-Requested-With": "lead-engine" },
        body: JSON.stringify({ message: text }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => null) as { detail?: string } | null;
        throw new ApiError(res.status, typeof body?.detail === "string" ? body.detail
          : res.status === 429 ? "You're sending messages quickly — please wait a moment." : "The assistant could not reply.");
      }
      for await (const ev of readEvents(res)) {
        if (stale()) return false;
        if (ev.event === "delta") {
          const t = (ev.data as { text: string }).text;
          setMessages((m) => [...m.slice(0, -1), { role: "assistant", content: t, streaming: true }]);
        } else if (ev.event === "done") {
          const out = ev.data as ChatTurn;
          replace(out.reply);
          setStatus(out.status);
          setReference(out.reference);
          if (out.reply.kind === "booking_confirmation" && out.reply.appointment) setJustBooked(out.reply.appointment);
          finished = true;
        } else if (ev.event === "error") {
          throw new ApiError(422, (ev.data as { detail: string }).detail);
        }
      }
      if (stale()) return false;
      if (!finished) {
        // The stream was cut (proxy or network). The server may still have saved the turn: re-sync.
        const ok = sidRef.current ? await load(sidRef.current) : false;
        if (!ok) throw new ApiError(0, "The connection dropped. Please try again.");
        finished = true;
      }
      return true;
    } catch (e) {
      if (stale()) return false; // the customer started or opened another chat: drop this reply quietly
      if (!finished) replace(null);
      setError(e instanceof ApiError ? e.message : "Cannot reach the assistant. Is the backend running?");
      return false;
    } finally {
      if (!stale()) {
        setBusy(false);
        abortRef.current = null;
      }
    }
  }, [busy, ensureSession, load]);

  const requestHuman = useCallback(async () => {
    if (busy) return;
    const gen = genRef.current;
    setBusy(true);
    setError(null);
    try {
      const sid = await ensureSession("Asked to talk to a person", gen);
      const out = await post<ChatTurn>(`/api/public/chat/${sid}/handoff`);
      if (gen !== genRef.current) return;
      setMessages((m) => [...m, out.reply]);
      setStatus(out.status);
      setReference(out.reference);
    } catch (e) {
      if (gen === genRef.current) setError(e instanceof ApiError ? e.message : "Could not reach the team right now.");
    } finally {
      if (gen === genRef.current) setBusy(false);
    }
  }, [busy, ensureSession]);

  const clearBooked = useCallback(() => setJustBooked(null), []);

  return { sessionId, messages, reference, status, busy, error, restoring, justBooked, clearBooked,
    send, newChat, load, requestHuman, setError };
}
