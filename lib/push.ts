"use client";
/** Phone / desktop notifications (Web Push). Works in Chrome/Edge/Firefox on Android & desktop;
 *  on iPhone, add CoinLens to the Home Screen first (Safari → Share → Add to Home Screen). */
export const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
export const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const isIOS = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
export const isStandalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true);

function key(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export async function registerSW() {
  if (!pushSupported()) return null;
  return navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

export async function enablePush(): Promise<{ ok: boolean; sub?: PushSubscriptionJSON; error?: string }> {
  if (!pushSupported()) return { ok: false, error: isIOS() && !isStandalone() ? "On iPhone: open CoinLens in Safari → Share → Add to Home Screen, then open it from the Home Screen and try again." : "This browser doesn't support notifications." };
  if (!VAPID) return { ok: false, error: "Notifications aren't configured on the server yet (NEXT_PUBLIC_VAPID_PUBLIC_KEY)." };
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return { ok: false, error: "Notifications are blocked — allow them for this site in your browser settings." };
  const reg = (await registerSW())!;
  await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  const sub = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(VAPID) }));
  return { ok: true, sub: sub.toJSON() };
}

export async function currentPush(): Promise<PushSubscriptionJSON | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const s = await reg?.pushManager.getSubscription();
  return s ? s.toJSON() : null;
}

export async function disablePush(): Promise<string | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  const s = await reg?.pushManager.getSubscription();
  const ep = s?.endpoint ?? null;
  await s?.unsubscribe();
  return ep;
}
