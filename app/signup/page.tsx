"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Check, Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import { AuthShell, Divider, FormError, GoogleButton } from "@/components/AuthShell";
import { isEmail, passwordStrength, register, resendConfirmation, socialSignIn, type AuthResult } from "@/lib/auth";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

const LABELS = ["Too weak", "Weak", "Okay", "Strong", "Excellent"];
const COLORS = ["bg-bear", "bg-bear", "bg-hold", "bg-bull", "bg-bull"];

export default function SignupPage() {
  const { signIn } = useApp();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmFor, setConfirmFor] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [agree, setAgree] = useState(true);
  const strength = passwordStrength(password);

  async function finish(res: AuthResult) {
    if (res.status === "redirecting") return;
    if (res.status === "confirm-email") { setConfirmFor(res.email); setLoading(false); return; }
    const ok = await signIn(res);
    if (!ok) { setErr("Account created, but your data couldn’t load. Make sure supabase/schema.sql has been run in your Supabase project."); setLoading(false); return; }
    router.push("/dashboard?welcome=1");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (name.trim().length < 2) return setErr("Tell us your name.");
    if (!isEmail(email)) return setErr("Enter a valid email address.");
    if (password.length < 8) return setErr("Password must be at least 8 characters.");
    if (strength < 2) return setErr("Make the password a bit stronger — mix letters with numbers or symbols.");
    if (!agree) return setErr("Please accept the Terms to continue.");
    setLoading(true);
    try { await finish(await register(name, email, password)); }
    catch (e: any) { setErr(e.message); setLoading(false); }
  }

  if (confirmFor)
    return (
      <AuthShell>
        <div className="grid h-14 w-14 place-items-center rounded-2xl border border-mint/30 bg-mint/10"><MailCheck className="text-mint" /></div>
        <h1 className="mt-6 text-3xl font-semibold tracking-tight text-white">Check your inbox</h1>
        <p className="mt-3 text-sm text-mute">We sent a confirmation link to <span className="text-white">{confirmFor}</span>. Click it and you’ll land straight in your terminal.</p>
        <p className="mt-2 text-xs text-mute">Nothing yet? Check spam or promotions.</p>
        <button disabled={resent} onClick={async () => { try { await resendConfirmation(confirmFor); setResent(true); } catch (e: any) { setErr(e.message); } }} className="btn-primary mt-6 h-11 w-full">{resent ? "Sent again ✓" : "Resend email"}</button>
        <FormError msg={err} />
        <Link href="/login" className="btn-ghost mt-3 h-11 w-full">Back to log in</Link>
      </AuthShell>
    );

  return (
    <AuthShell>
      <h1 className="text-3xl font-semibold tracking-tight text-white">Create your account</h1>
      <p className="mt-2 text-sm text-mute">Free plan, no card needed. Your first AI setup in under a minute.</p>
      <div className="mt-8">
        <GoogleButton label="Sign up with Google" onClick={async () => { setErr(""); try { await finish(await socialSignIn("google")); } catch (e: any) { setErr(e.message); } }} />
      </div>
      <Divider />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-white/70">Full name</span>
          <input className="input h-11" autoComplete="name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-white/70">Email</span>
          <input className="input h-11" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-white/70">Password</span>
          <div className="relative">
            <input className="input h-11 pr-10" type={show ? "text" : "password"} autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-mute hover:text-white" aria-label="Show password">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          </div>
          {password && (
            <div className="mt-2">
              <div className="flex gap-1">{[0, 1, 2, 3].map((i) => <span key={i} className={cn("h-1 flex-1 rounded-full transition", i < strength ? COLORS[strength] : "bg-white/10")} />)}</div>
              <div className="mt-1 text-[11px] text-mute">{LABELS[strength]}</div>
            </div>
          )}
        </label>
        <label className="flex items-start gap-2 text-[12px] leading-snug text-mute">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 accent-[#34F5C5]" />
          <span>I agree to the Terms and Privacy Policy, and understand CoinLens gives analysis, not financial advice.</span>
        </label>
        <FormError msg={err} />
        <button disabled={loading} className="btn-primary h-11 w-full">{loading ? <Loader2 size={16} className="animate-spin" /> : <>Create account <ArrowRight size={15} /></>}</button>
      </form>
      <ul className="mt-6 space-y-1.5 text-xs text-mute">
        {["40 AI analysis credits every day", "10,000 USDT paper-trading balance", "Watchlist, trades & strategies saved to your account"].map((t) => (
          <li key={t} className="flex items-center gap-2"><Check size={13} className="text-mint" /> {t}</li>
        ))}
      </ul>
      <p className="mt-8 text-center text-sm text-mute">Already have an account? <Link href="/login" className="font-medium text-white hover:text-mint">Log in</Link></p>
    </AuthShell>
  );
}
