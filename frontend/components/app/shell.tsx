"use client";

import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Activity, Bell, BookOpen, Bot, CalendarCheck2, ChevronDown, CircleHelp, ExternalLink, FlaskConical, LayoutDashboard,
  LogOut, Menu, MessagesSquare, Radar, Search, Settings, ShieldCheck, UserPlus, UsersRound,
} from "lucide-react";
import { BrandLeaf } from "@/components/brand-leaf";
import { post } from "@/lib/api";
import type { User } from "@/lib/types";
import "./staff.css";

const groups = [
  { title: "Operations", links: [
    { href: "/dashboard", title: "Overview", icon: LayoutDashboard },
    { href: "/leads", title: "Leads & Contacts", icon: UsersRound },
    { href: "/appointments", title: "Appointments", icon: CalendarCheck2 },
    { href: "/conversations", title: "Conversations", icon: MessagesSquare },
    { href: "/capture", title: "Lead Capture", icon: UserPlus },
    { href: "/finder", title: "Lead Finder", icon: Radar },
  ] },
  { title: "AI & Automation", links: [
    { href: "/ai", title: "AI Processing", icon: Bot },
    { href: "/knowledge", title: "Knowledge Base", icon: BookOpen },
    { href: "/evaluation", title: "AI Evaluation", icon: FlaskConical },
  ] },
  { title: "Admin", links: [
    { href: "/activity", title: "Activity Logs", icon: Activity },
    { href: "/settings", title: "Settings", icon: Settings },
  ] },
];

export function StaffSidebar({ onNavigate }: { onNavigate: () => void }) {
  const path = usePathname();
  return (
    <div className="home-sidebar staff-sidebar flex h-full min-h-0 flex-col overflow-hidden px-4 py-5">
      <Link href="/dashboard" onNavigate={onNavigate} aria-label="Lawn Buddies dashboard" className="flex shrink-0 items-center gap-2.5 self-start rounded-xl px-2">
        <BrandLeaf className="size-11 shrink-0" />
        <span>
          <span className="block text-[23px] leading-tight font-bold tracking-tight">Lawn Buddies</span>
          <span className="block text-[11px] font-semibold tracking-widest uppercase">AI Lead Engine</span>
        </span>
      </Link>
      <nav aria-label="Staff navigation" className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {groups.map((group) => (
          <div key={group.title} className="staff-group">
            <p>{group.title}</p>
            {group.links.map(({ href, title, icon: Icon }) => (
              <Link key={href} href={href} onNavigate={onNavigate}
                    aria-current={path === href || path.startsWith(href + "/") ? "page" : undefined}
                    className="side-row flex min-h-11 shrink-0 items-center gap-3 rounded-xl px-3 text-[15px] font-medium lg:min-h-10">
                <Icon className="size-5 shrink-0" aria-hidden />{title}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <Link href="/" onNavigate={onNavigate} className="staff-assistant-link">
        <MessagesSquare className="size-5" aria-hidden />Open customer assistant <ExternalLink className="ml-auto size-4" aria-hidden />
      </Link>
    </div>
  );
}

function AccountMenu({ user, onSignedOut }: { user: User; onSignedOut: () => void }) {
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
  return (
    <div className="relative" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
         onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button type="button" className="staff-account" aria-expanded={open} aria-label={`Account menu for ${user.name}`} onClick={() => setOpen(!open)}>
        <span className="staff-avatar" aria-hidden>{user.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</span>
        <ChevronDown className="size-4" aria-hidden />
      </button>
      {open && (
        <div className="staff-account-menu fade-in">
          <p><strong>{user.name}</strong><span>{user.email}</span></p>
          <Link href="/settings" onClick={() => setOpen(false)}><Settings className="size-4" aria-hidden /> Settings</Link>
          <button type="button" onClick={signOut}><LogOut className="size-4" aria-hidden /> Sign out</button>
        </div>
      )}
    </div>
  );
}

const UserCtx = createContext<User | null>(null);
export const useUser = () => useContext(UserCtx);

export function AppShell({ children, user, loading, error, onMenu, onSignedOut }: {
  children: ReactNode; user: User | null; loading: boolean; error: string | null; onMenu: () => void; onSignedOut: () => void;
}) {
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !error && !user) router.replace("/login");
  }, [loading, error, user, router]);

  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    router.push(q ? `/leads?q=${encodeURIComponent(q)}` : "/leads");
  }

  return <UserCtx.Provider value={user}>
    <div className="staff-workspace">
      <header className="staff-toolbar">
        <button className="staff-menu-trigger lg:hidden" aria-label="Open menu" onClick={onMenu}><Menu aria-hidden /></button>
        <div className="staff-title">
          <ShieldCheck aria-hidden />
          <div><strong>Admin Control Panel</strong><span>Manage your leads, appointments and AI from one place.</span></div>
        </div>
        {user && <div className="ml-auto flex items-center gap-1 sm:gap-3">
          <form role="search" onSubmit={search} className="staff-search">
            <Search className="size-4" aria-hidden />
            <input type="search" name="q" aria-label="Search all leads" placeholder="Search leads by name, town or message…" />
          </form>
          <Link href="/activity" aria-label="Activity logs" className="staff-icon-link"><Bell className="size-5" aria-hidden /></Link>
          <Link href="/knowledge" aria-label="Help and knowledge base" className="staff-icon-link max-sm:hidden"><CircleHelp className="size-5" aria-hidden /></Link>
          <AccountMenu user={user} onSignedOut={onSignedOut} />
        </div>}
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
