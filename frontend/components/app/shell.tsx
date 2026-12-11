"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity, BookOpen, Bot, CalendarCheck2, ExternalLink, FlaskConical, LayoutDashboard, LogOut, Menu, MessagesSquare, Radar,
  Settings, Sprout, Table2, UserPlus, X,
} from "lucide-react";
import { ApiError, get, post } from "@/lib/api";
import type { User } from "@/lib/types";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/finder", label: "Lead Finder", icon: Radar },
  { href: "/capture", label: "Lead Capture", icon: UserPlus },
  { href: "/appointments", label: "Appointments", icon: CalendarCheck2 },
  { href: "/leads", label: "All Leads", icon: Table2 },
  { href: "/conversations", label: "Conversations", icon: MessagesSquare },
  { href: "/ai", label: "AI Processing", icon: Bot },
  { href: "/knowledge", label: "Knowledge Base", icon: BookOpen },
  { href: "/evaluation", label: "AI Evaluation", icon: FlaskConical },
  { href: "/activity", label: "Activity Logs", icon: Activity },
  { href: "/settings", label: "Settings", icon: Settings },
];

const UserCtx = createContext<User | null>(null);
export const useUser = () => useContext(UserCtx);

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = path === href || path.startsWith(href + "/");
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-10 items-center gap-3 rounded-lg px-3 text-[13.5px] font-medium transition-colors",
              active ? "bg-sidebar-accent text-white" : "text-sidebar-foreground/80 hover:bg-white/5 hover:text-white",
            )}
          >
            <Icon className={cn("size-4", active ? "text-leaf" : "text-sidebar-foreground/60")} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 px-3">
      <span className="grid size-8 place-items-center rounded-lg bg-leaf text-forest">
        <Sprout className="size-[18px]" aria-hidden />
      </span>
      <span className="leading-tight">
        <span className="block font-heading text-[15px] font-semibold text-white">Lawn Buddies</span>
        <span className="block text-[11px] text-sidebar-foreground/70">AI Lead Engine</span>
      </span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checked, setChecked] = useState(false);
  const [open, setOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    get<User>("/api/auth/me")
      .then(setUser)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
      })
      .finally(() => setChecked(true));
  }, [router]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
  }, [open]);

  async function logout() {
    try {
      await post("/api/auth/logout");
    } finally {
      router.replace("/login");
    }
  }

  if (!checked) return <div className="min-h-screen bg-background" aria-busy="true" />;
  if (!user) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-sm text-muted-foreground">
        Cannot verify your session. Is the backend running? <Link className="ml-1 underline" href="/login">Go to login</Link>
      </div>
    );
  }

  const footer = (
    <div className="mt-auto border-t border-sidebar-border px-3 pt-4">
      <Link href="/" target="_blank"
            className="mb-3 flex h-9 items-center gap-2 rounded-lg px-2 text-[13px] text-sidebar-foreground/80 hover:bg-white/5 hover:text-white">
        <ExternalLink className="size-4" aria-hidden /> Open customer assistant
      </Link>
      <p className="truncate text-xs font-medium text-white">{user.name}</p>
      <p className="truncate text-[11px] text-sidebar-foreground/70">{user.email} · {user.role}</p>
      <button
        onClick={logout}
        className="pressable mt-3 flex h-9 w-full items-center gap-2 rounded-lg px-2 text-[13px] text-sidebar-foreground/80 hover:bg-white/5 hover:text-white"
      >
        <LogOut className="size-4" aria-hidden /> Sign out
      </button>
    </div>
  );

  return (
    <UserCtx.Provider value={user}>
      <div className="min-h-screen lg:pl-60">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col gap-6 bg-sidebar py-5 lg:flex">
          <Brand />
          <div className="px-3"><NavList /></div>
          <div className="px-0 pb-1">{footer}</div>
        </aside>

        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-sidebar px-4 lg:hidden">
          <Brand />
          <button
            onClick={() => setOpen(true)}
            aria-label="Open navigation"
            className="pressable grid size-11 place-items-center rounded-lg text-white hover:bg-white/10"
          >
            <Menu className="size-5" />
          </button>
        </header>

        {open && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
            <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
            <div className="fade-in absolute inset-y-0 left-0 flex w-72 flex-col gap-6 bg-sidebar py-4">
              <div className="flex items-center justify-between pr-3">
                <Brand />
                <button onClick={() => setOpen(false)} aria-label="Close navigation" className="grid size-11 place-items-center rounded-lg text-white hover:bg-white/10">
                  <X className="size-5" />
                </button>
              </div>
              <div className="px-3"><NavList onNavigate={() => setOpen(false)} /></div>
              {footer}
            </div>
          </div>
        )}

        <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">{children}</main>
      </div>
    </UserCtx.Provider>
  );
}
