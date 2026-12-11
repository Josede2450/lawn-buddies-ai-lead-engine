"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, LayoutDashboard, LogIn, LogOut } from "lucide-react";
import { toast } from "sonner";
import { post } from "@/lib/api";
import type { User } from "@/lib/types";
import { cn } from "@/lib/utils";

const STRIP = "flex min-h-[104px] w-full items-center gap-3 bg-white/75 px-7 text-left backdrop-blur-[2px] hover:bg-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#168d36]";
const ITEM = "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-[15px] font-medium text-[#101719] hover:bg-[#e4f6e4]";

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
        <div id="account-menu" className="fade-in absolute right-4 bottom-[calc(100%-8px)] left-4 rounded-xl border border-[#e3e8e6] bg-white p-1.5 shadow-lg">
          <Link href="/dashboard" onClick={() => setOpen(false)} className={ITEM}><LayoutDashboard className="size-5" aria-hidden /> Open dashboard</Link>
          <button type="button" onClick={signOut} className={ITEM}><LogOut className="size-5" aria-hidden /> Sign out</button>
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
