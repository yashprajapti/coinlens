"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import { AuthShell, Divider, FormError, GoogleButton } from "@/components/AuthShell";
import { authenticate, cloudEnabled, isEmail, resendConfirmation, sendMagicLink, sendPasswordReset, socialSignIn, type AuthResult } from "@/lib/auth";
import { useApp } from "@/lib/store";

export default function LoginPage() {
  const { signIn, user, ready } = useApp();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState<null | "reset" | "magic" | "confirm">(null);
  const [unconfirmed, setUnconfirmed] = useState(false);

  useEffect(() => { if (ready && user) router.replace("/dashboard"); }, [ready, user, router]);

  async function finish(res: AuthResult) {
    if (res.status !== "signed-in") return;
    const ok = await signIn(res);
    if (!ok) { setErr("Signed in, but your data couldn’t load. Make sure supabase/schema.sql has been run."); setLoading(false); return; }
    router.push("/dashboard");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!isEmail(email)) return setErr("Enter a valid email address.");
    if (forgot) {
      setLoading(true);
      try { await sendPasswordReset(email); setSent("reset"); } catch (e: any) { setErr(e.message); }
      setLoading(false);
      return;
    }
    if (!password) return setErr("Enter your password.");
    setLoading(true);
    try { await finish(await authenticate(email, password)); }
    catch (e: any) {
      if (e.message === "EMAIL_NOT_CONFIRMED") { setUnconfirmed(true); setErr("Please confirm your email first — check your inbox (and spam) for the link."); }
      else setErr(e.message);
      setLoading(false);
    }
  }
  async function magic() {
    setErr("");
    if (!isEmail(email)) return setErr("Enter your email first, then tap “Email me a login link”.");
    setLoading(true);
    try { await sendMagicLink(email); setSent("magic"); } catch (e: any) { setErr(e.message); }
    setLoading(false);
  }
  async function resend() {
    setLoading(true);
    try { await resendConfirmation(email); setSent("confirm"); } catch (e: any) { setErr(e.message); }
    setLoading(false);
  }

  if (sent)
    return (
      <AuthShell>
        <div className="grid h-14 w-14 place-items-center rounded-2xl border border-mint/30 bg-mint/10"><MailCheck className="text-mint" /></div>
        <h1 className="mt-6 text-3xl font-semibold tracking-tight text-white">{sent === "reset" ? "Reset link sent" : sent === "magic" ? "Check your email" : "Confirmation re-sent"}</h1>
        <p className="mt-3 text-sm text-mute">
          {sent === "reset" && <>If an account exists for <span className="text-white">{email}</span>, you’ll get an email with a link to choose a new password.</>}
          {sent === "magic" && <>We emailed a one-click login link to <span className="text-white">{email}</span>. Open it on this device and you’re in — no password needed.</>}
          {sent === "confirm" && <>A fresh confirmation link is on its way to <span className="text-white">{email}</span>. Click it and you’ll land in your terminal.</>}
        </p>
        <p className="mt-2 text-xs text-mute">Nothing yet? Check spam / promotions and wait a minute.</p>
        <button onClick={() => { setSent(null); setForgot(false); }} className="btn-ghost mt-8 h-11 w-full">Back to log in</button>
      </AuthShell>
    );

  return (
    <AuthShell>
      <h1 className="text-3xl font-semibold tracking-tight text-white">{forgot ? "Reset password" : "Welcome back"}</h1>
      <p className="mt-2 text-sm text-mute">{forgot ? "Enter your email and we’ll send you a reset link." : "Log in to your CoinLens terminal."}</p>
      {!forgot && (
        <>
          <div className="mt-8"><GoogleButton onClick={async () => { setErr(""); try { await finish(await socialSignIn("google")); } catch (e: any) { setErr(e.message); } }} /></div>
          <Divider />
        </>
      )}
      <form onSubmit={submit} className={forgot ? "mt-8 space-y-4" : "space-y-4"} noValidate>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-white/70">Email</span>
          <input className="input h-11" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {!forgot && (
          <label className="block">
            <span className="mb-1.5 flex items-center justify-between text-xs font-medium text-white/70">
              Password
              {cloudEnabled && <button type="button" onClick={() => { setForgot(true); setErr(""); }} className="text-mute hover:text-mint">Forgot?</button>}
            </span>
            <div className="relative">
              <input className="input h-11 pr-10" type={show ? "text" : "password"} autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-mute hover:text-white" aria-label="Show password">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            </div>
          </label>
        )}
        <FormError msg={err} />
        {unconfirmed && !forgot && <button type="button" onClick={resend} className="text-xs font-medium text-mint hover:underline">Resend confirmation email</button>}
        <button disabled={loading} className="btn-primary h-11 w-full">{loading ? <Loader2 size={16} className="animate-spin" /> : <>{forgot ? "Send reset link" : "Log in"} <ArrowRight size={15} /></>}</button>
        {!forgot && cloudEnabled && <button type="button" onClick={magic} disabled={loading} className="btn-ghost h-11 w-full text-sm">Email me a login link instead</button>}
      </form>
      {forgot ? (
        <button onClick={() => { setForgot(false); setErr(""); }} className="mt-6 text-center text-sm text-mute hover:text-white">← Back to log in</button>
      ) : (
        <>
        <p className="mt-6 text-center text-[11px] leading-relaxed text-mute/80">By continuing you agree to CoinLens’ Terms and Privacy Policy. CoinLens gives analysis, not financial advice.</p>
        <p className="mt-6 text-center text-sm text-mute">New to CoinLens? <Link href="/signup" className="font-medium text-white hover:text-mint">Create an account</Link></p>
        </>
      )}
    </AuthShell>
  );
}
