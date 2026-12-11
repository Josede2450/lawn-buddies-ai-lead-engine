"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, Mail, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { forgetCurrentChat } from "@/hooks/use-assistant";
import { ApiError, post } from "@/lib/api";
import "./login.css";
import { BrandLeaf } from "@/components/brand-leaf";

export default function LoginPage() {
  const [email, setEmail] = useState("admin@example.com");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !email.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      await post("/api/auth/login", { email, password });
      window.location.replace("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Login failed");
      setBusy(false);
    }
  }

  return (
    <div className="login-layout">
      <header className="login-header">
        <Link href="/" onClick={forgetCurrentChat} aria-label="Lawn Buddies home" className="login-brand">
          <BrandLeaf className="size-11 shrink-0" />
          <span>
            <strong>Lawn Buddies</strong>
            <small>Lawn Care &amp; Pest Control</small>
          </span>
        </Link>
        <Link href="/" className="login-chat-link">
          <MessageCircle size={18} aria-hidden />
          <span>Customer assistant</span>
        </Link>
      </header>

      <main className="login-main">
        <div className="login-surface">
          <section className="login-story" aria-labelledby="workspace-title">
            <div className="login-intro">
              <h2 id="workspace-title">Staff workspace</h2>
              <p>Review incoming leads, follow up with customers and manage lawn care appointments.</p>
            </div>
          </section>

          <section className="login-panel" aria-labelledby="sign-in-title">
            <form onSubmit={submit} className="login-form">
              <span className="login-key"><LockKeyhole size={23} aria-hidden /></span>
              <h1 id="sign-in-title">Sign in</h1>
              <p className="login-description">Use your staff account to open the dashboard.</p>

              <div className="login-fields">
                <label htmlFor="email">Email</label>
                <div className="login-input">
                  <Mail aria-hidden />
                  <Input id="email" type="email" autoComplete="username" required value={email}
                         onChange={e => setEmail(e.target.value)} />
                </div>

                <label htmlFor="password">Password</label>
                <div className="login-input">
                  <LockKeyhole aria-hidden />
                  <Input id="password" type={showPassword ? "text" : "password"} placeholder="Enter your password"
                         autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
                  <button type="button" className="login-reveal" aria-label={showPassword ? "Hide password" : "Show password"}
                          onClick={() => setShowPassword(!showPassword)}>
                    {showPassword ? <EyeOff size={19} aria-hidden /> : <Eye size={19} aria-hidden />}
                  </button>
                </div>
              </div>

              {error && <p role="alert" className="login-error">{error}</p>}
              <Button type="submit" className="login-submit" disabled={busy || !email.trim() || !password}>
                {busy ? "Signing in?" : "Sign in"}
                {busy ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <ArrowRight aria-hidden />}
              </Button>
              <details className="login-help">
                <summary>Where is the demo password?</summary>
                <p>The setup script saves the demo admin password in your local <code>.env</code> file.</p>
              </details>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
