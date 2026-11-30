"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AuthShell, FormError } from "@/components/AuthShell";
import { completeRedirect, updatePassword } from "@/lib/auth";
import { useApp } from "@/lib/store";

export default function ResetPage() {
  const { hydrateCloud } = useApp();
  const router = useRouter();
  const [ok, setOk] = useState<boolean | null>(null);
  const [err, setErr] = useState("");
  const [p, setP] = useState("");
  const [loading, setLoading] = useState(false);
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    completeRedirect().then((r) => { setOk(r.ok); if (!r.ok) setErr(r.error || "This reset link is invalid or has expired."); });
  }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (p.length < 8) return setErr("Password must be at least 8 characters.");
    setLoading(true);
    try { await updatePassword(p); await hydrateCloud(); router.replace("/dashboard"); } catch (e: any) { setErr(e.message); setLoading(false); }
  }
  return (
    <AuthShell>
      <h1 className="text-3xl font-semibold tracking-tight text-white">Choose a new password</h1>
      {ok === null && <p className="mt-4 text-sm text-mute">Checking your link…</p>}
      {ok === false && (<><div className="mt-6"><FormError msg={err} /></div><Link href="/login" className="btn-ghost mt-6 h-11 w-full">Back to log in</Link></>)}
      {ok && (
        <form onSubmit={submit} className="mt-8 space-y-4">
          <input className="input h-11" type="password" autoComplete="new-password" placeholder="New password (8+ characters)" value={p} onChange={(e) => setP(e.target.value)} />
          <FormError msg={err} />
          <button disabled={loading} className="btn-primary h-11 w-full">{loading ? <Loader2 size={16} className="animate-spin" /> : "Save password"}</button>
        </form>
      )}
    </AuthShell>
  );
}
