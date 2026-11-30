import Link from "next/link";
import { LogoMark } from "@/components/Logo";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-4 text-center">
      <div>
        <LogoMark className="mx-auto h-14 w-14" />
        <h1 className="mt-6 text-5xl font-semibold tracking-tight text-white">404</h1>
        <p className="mt-2 text-mute">The lens found nothing here.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/" className="btn-ghost">Home</Link>
          <Link href="/dashboard" className="btn-primary">Open terminal</Link>
        </div>
      </div>
    </main>
  );
}
