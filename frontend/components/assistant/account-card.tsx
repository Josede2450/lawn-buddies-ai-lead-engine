"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, LayoutDashboard, LogIn, LogOut } from "lucide-react";
import { toast } from "sonner";
import { post } from "@/lib/api";
import type { User } from "@/lib/types";
import { cn } from "@/lib/utils";

const STRIP = "flex min-h-[104px] w-full items-center gap-3 bg-white/75 px-7 text-left backdrop-blur-[2px] hover:bg-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#168d36]";

/** Small monitor drawing for the dashboard popup. */
function Monitor() {
  return (
    <svg viewBox="0 0 64 56" className="account-monitor" aria-hidden>
      <path d="M26 42h12l2 9H24z" fill="#b9d3c2" />
      <rect x="18" y="50" width="28" height="3" rx="1.5" fill="#e8f3ec" />
      <rect x="3" y="3" width="58" height="40" rx="5" fill="#eef7f0" />
      <rect x="8" y="8" width="48" height="30" rx="2" fill="#0c5a30" />
      <path d="M13 15h16M13 20h9" stroke="#e8f3ec" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M13 33l6-6 4 3 7-7" fill="none" stroke="#b5f23d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M37 34v-6M42 34V24M47 34V20M52 34V15" stroke="#b5f23d" strokeWidth="3" />
    </svg>
  );
}

/** Bottom of the sidebar: who is signed in, or a sign-in button. Customers never need to sign in. */
export function AccountCard({ user, onSignedOut }: { user: User | null; onSignedOut: () => void }) {
  const [open, setOpen] = useState(false);

  async function signOut() {
    setOpen(false);
    try {
      await post("/api/auth/logout");
      onSignedOut();
    } catch {
      toast.error("Could not sign out. Please try again.");
    }
  }

  if (!user) {
    return (
      <Link href="/login" className={STRIP}>
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[#149b3c] text-white">LB</span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-[15px] font-bold">Staff Sign In</span>
          <span className="mt-1 block truncate text-sm text-[#435362]">Team access</span>
        </span>
        <LogIn className="size-5 text-[#263746]" aria-hidden />
      </Link>
    );
  }

  return (
    <div className="relative" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      {open && (
        <div id="account-menu" className="account-pop">
          <div className="account-hero">
            <div className="min-w-0 flex-1">
              <p className="account-hero-title"><LayoutDashboard className="size-5 shrink-0" aria-hidden /> Dashboard</p>
              <p className="account-hero-text">Access your admin workspace, leads, appointments and automations.</p>
            </div>
            <Monitor />
          </div>
          <div className="account-actions">
            <Link href="/dashboard" onClick={() => setOpen(false)} className="account-open">
              <LayoutDashboard className="size-5" aria-hidden /> Open Dashboard <ArrowRight className="ml-auto size-5" aria-hidden />
            </Link>
            <button type="button" onClick={signOut} className="account-signout"><LogOut className="size-5" aria-hidden /> Sign out</button>
          </div>
        </div>
      )}
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="account-menu" className={STRIP}>
        <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-[#149b3c] text-base font-bold text-white">
          {user.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[15px] font-bold">{user.name}</span>
          <span className="mt-1 block truncate text-sm text-[#435362]">{user.email}</span>
        </span>
        <ChevronDown className={cn("size-5 text-[#263746] transition-transform", open && "rotate-180")} aria-hidden />
      </button>
    </div>
  );
}
