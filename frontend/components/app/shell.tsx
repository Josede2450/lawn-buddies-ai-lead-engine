"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity, BookOpen, Bot, CalendarCheck2, ExternalLink, FlaskConical, LayoutDashboard,
  Menu, MessagesSquare, Radar, Settings, Table2, UserPlus,
} from "lucide-react";
import { AccountCard } from "@/components/assistant/account-card";
import { BrandLeaf } from "@/components/brand-leaf";
import type { User } from "@/lib/types";
import "./staff.css";

const sections = [
  { href: "/dashboard", title: "Dashboard", icon: LayoutDashboard },
  { href: "/finder", title: "Lead Finder", icon: Radar },
  { href: "/capture", title: "Lead Capture", icon: UserPlus },
  { href: "/appointments", title: "Appointments", icon: CalendarCheck2 },
  { href: "/leads", title: "All Leads", icon: Table2 },
  { href: "/conversations", title: "Conversations", icon: MessagesSquare },
  { href: "/ai", title: "AI Processing", icon: Bot },
  { href: "/knowledge", title: "Knowledge Base", icon: BookOpen },
  { href: "/evaluation", title: "AI Evaluation", icon: FlaskConical },
  { href: "/activity", title: "Activity Logs", icon: Activity },
  { href: "/settings", title: "Settings", icon: Settings },
];

export function StaffSidebar({ user, onNavigate, onSignedOut }: {
  user: User; onNavigate: () => void; onSignedOut: () => void;
}) {
  const path = usePathname();
  return (
    <div className="home-sidebar staff-sidebar flex h-full min-h-0 flex-col overflow-hidden px-5 py-6">
      <Link href="/dashboard" onNavigate={onNavigate} aria-label="Lawn Buddies dashboard" className="flex shrink-0 items-center gap-2.5 self-start rounded-xl">
        <BrandLeaf className="size-12 shrink-0" />
        <span>
          <span className="block text-[25px] leading-tight font-bold tracking-tight">Lawn Buddies</span>
          <span className="block text-[11px] tracking-widest uppercase">AI Lead Engine</span>
        </span>
      </Link>
      <nav aria-label="Staff navigation" className="grid min-h-0 flex-1 content-start gap-1 overflow-y-auto overscroll-contain">
        {sections.map(({href, title, icon: Icon}) => (
          <Link key={href} href={href} onNavigate={onNavigate}
                aria-current={path === href || path.startsWith(href + "/") ? "page" : undefined}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium">
            <Icon className="size-5 shrink-0" aria-hidden />{title}
          </Link>
        ))}
      </nav>
      <Link href="/" onNavigate={onNavigate} className="my-2 flex min-h-11 shrink-0 items-center justify-between gap-2 rounded-xl px-3 text-sm font-semibold hover:bg-white/80">
        Open customer assistant <ExternalLink className="size-4" aria-hidden />
      </Link>
      <div className="home-account relative shrink-0 border-t">
        <AccountCard user={user} onSignedOut={onSignedOut} />
      </div>
    </div>
  );
}

const UserCtx = createContext<User | null>(null);
export const useUser = () => useContext(UserCtx);

export function AppShell({ children, user, loading, error, onMenu }: {
  children: ReactNode; user: User | null; loading: boolean; error: string | null; onMenu: () => void;
}) {
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !error && !user) router.replace("/login");
  }, [loading, error, user, router]);

  return <UserCtx.Provider value={user}>
    <div className="staff-workspace">
      <header className="staff-toolbar">
        <button className="staff-menu-trigger lg:hidden" aria-label="Open menu" onClick={onMenu}><Menu aria-hidden /></button>
        <div className="staff-title"><LayoutDashboard aria-hidden /><strong>Staff workspace</strong></div>
      </header>
      <main key={path} className="staff-scroll" aria-busy={loading}>
        <div className="staff-content">
          {error ? <p role="alert">Could not verify your session. <Link className="underline" href="/login">Go to sign in</Link></p>
            : user ? children : <p role="status">Checking staff access…</p>}
        </div>
      </main>
    </div>
  </UserCtx.Provider>;
}
