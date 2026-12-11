"use client";

import Link from "next/link";
import { ArrowRight, Headset, MessageCircle, Plus, Settings } from "lucide-react";
import { BrandLeaf } from "@/components/brand-leaf";
import { menuSections, type MenuSection } from "./menu-dialog";
import type { RecentChat } from "@/hooks/use-assistant";
import type { MyAppointment } from "@/hooks/use-my-appointments";
import type { User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AccountCard } from "./account-card";

const EMPTY_TEXT = "px-3 py-2 text-sm leading-relaxed text-[#d0ddd5]";
const ROW = "flex min-h-11 w-full min-w-0 items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors hover:bg-[#244d3c] disabled:opacity-60";

export function Sidebar({ recent, current, busy, appointments, onNew, onOpen, onMenu, user, onSignedOut, humanRequested, onHuman }: {
  recent: RecentChat[]; current: string | null; busy: boolean; appointments: MyAppointment[];
  humanRequested: boolean; onHuman: () => void;
  user: User | null; onSignedOut: () => void;
  onNew: () => void; onOpen: (id: string) => void; onMenu: (section: MenuSection) => void;
}) {
  return (
    <div className="home-sidebar relative flex h-full flex-col overflow-hidden px-5 py-6">
      <Link href="/" onClick={onNew} aria-label="Lawn Buddies home" className="relative mb-7 flex items-center gap-2.5 self-start rounded-xl">
        <BrandLeaf className="size-12 shrink-0" />
        <span>
          <span className="block whitespace-nowrap text-[25px] leading-tight font-bold tracking-tight">Lawn Buddies</span>
          <span className="block text-[11px] tracking-widest text-[#d9e5db] uppercase">Lawn Care &amp; Pest Control</span>
        </span>
      </Link>
      <button type="button" aria-haspopup="dialog" onClick={() => onMenu("new")} disabled={busy}
              className="relative flex min-h-13 w-full shrink-0 items-center gap-3 rounded-xl bg-[#b9da45] px-4 text-left font-bold text-[#142b17] hover:bg-[#cae971] disabled:opacity-60">
        <MessageCircle className="size-5" aria-hidden /> New Chat <Plus className="ml-auto size-5" aria-hidden />
      </button>

      <nav aria-label="Application" className="relative z-10 -mx-2 mt-2 grid max-h-[38%] shrink-0 grid-cols-1 content-start gap-1 overflow-y-auto px-2 py-2">

        {menuSections.filter(item => item.sidebar).map(({id, title, icon: Icon}) => (
          <button key={id} type="button" aria-haspopup="dialog" className={ROW} onClick={() => onMenu(id)}>
            <Icon className="size-5" aria-hidden />{title}
          </button>
        ))}
        <button type="button" aria-haspopup="dialog" className={ROW} onClick={() => onMenu(appointments.length ? "appointments" : "settings")}>
          <Settings className="size-5" aria-hidden /> More options
          {appointments.length > 0 && <span className="ml-auto rounded-full bg-red-700 px-2 text-xs font-bold text-white">{appointments.length}<span className="sr-only"> upcoming appointments</span></span>}
        </button>
        <button type="button" className={cn(ROW, "lg:hidden")} disabled={busy || humanRequested} onClick={onHuman}>
          <Headset className="size-5" aria-hidden />{humanRequested ? "Team notified" : "Contact a specialist"}
        </button>
      </nav>
      <section aria-label="Recent chats" className="relative mt-3 flex min-h-0 flex-1 flex-col border-t border-[#416052] pt-4">
        <h2 className="mb-2 px-2 text-sm text-[#d0ddd5]">Recent Chats</h2>
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2">
          {recent.length === 0 && <li className={EMPTY_TEXT}>Chats you start on this device appear here.</li>}
          {recent.map(r => (
            <li key={r.id}>
              <button type="button" disabled={busy} onClick={() => onOpen(r.id)} aria-current={r.id === current ? "true" : undefined}
                      className={cn(ROW, r.id === current && "bg-[#244d3c] font-semibold")}>
                <MessageCircle className="size-5 shrink-0" aria-hidden /><span className="truncate">{r.title}</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" aria-haspopup="dialog" onClick={() => onMenu("history")}
                className="history-link group mb-auto flex min-h-10 shrink-0 items-center gap-2 px-3 text-sm font-semibold">
          <span className="decoration-[#39813a] decoration-2 underline-offset-4 group-hover:underline group-focus-visible:underline">View all conversations</span>
          <ArrowRight className="size-4" aria-hidden />
        </button>
      </section>
      <div className="home-account relative z-10 mt-auto shrink-0 border-t border-[#416052] pt-3">
        <AccountCard user={user} onSignedOut={onSignedOut} />
      </div>
    </div>
  );
}
