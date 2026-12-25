import { useEffect, useState } from 'react';
import { api } from './api';

/** Whose notifications this device gets: a device never goes on with those of a person who has left. */
const MARK = 'pulsora-push';
const mark = () => { try { return localStorage.getItem(MARK); } catch { return null; } };
const setMark = (id: string | null) => { try { if (id) localStorage.setItem(MARK, id); else localStorage.removeItem(MARK); } catch { /* Private mode */ } };

export const pushAble = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const subscription = async () => (pushAble ? (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null : null);

const write = (device: PushSubscription, hello: boolean) => {
  const { endpoint, keys } = device.toJSON();
  return api('/push', { method: 'PUT', body: { endpoint, p256dh: keys?.p256dh, auth: keys?.auth, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, hello } });
};

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));

/** Asks the person, then signs this device up. Returns the code of an error, or null when they are on. */
async function begin(userId: string): Promise<string | null> {
  // First of all: Safari lets a page ask only right after a press.
  if ((await Notification.requestPermission()) !== 'granted') return Notification.permission === 'denied' ? 'push_denied' : null;
  const { key } = await api<{ key: string | null }>('/push/key');
  if (!key) return 'push_failed';
  await navigator.serviceWorker.register('/sw.js');
  const { pushManager } = await navigator.serviceWorker.ready;
  let device: PushSubscription;
  try {
    // One that was made for another key is of no use.
    await (await pushManager.getSubscription())?.unsubscribe();
    device = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  } catch {
    return 'push_failed';
  }
  await write(device, true);
  setMark(userId);
  return null;
}

/** Off on this device. The browser forgets the address too, so nothing can come even when the server did not hear of it. */
export async function endPush() {
  setMark(null);
  const device = await subscription().catch(() => null);
  await device?.unsubscribe().catch(() => {});
  return device?.endpoint;
}

/** Each time the app opens: the address, the session or the time zone may have changed. */
export async function keepPush(userId: string) {
  const device = await subscription();
  if (!device) return;
  if (mark() === userId) await write(device, false);
  else await endPush();
}

/** Whether notifications come to this device, and the switch for them. */
export function usePush(userId: string) {
  const [on, setOn] = useState(() => pushAble && Notification.permission === 'granted' && mark() === userId);
  const [busy, setBusy] = useState(false);
  // Turned off in the settings of the phone, or taken away by the browser
  useEffect(() => {
    if (on && !busy) void subscription().then((device) => { if (!device) setOn(false); }, () => {});
  }, [on, busy]);
  async function toggle(): Promise<string | null> {
    if (busy) return null;
    setBusy(true);
    try {
      if (on) {
        const endpoint = await endPush();
        setOn(false);
        if (endpoint) await api('/push', { method: 'DELETE', body: { endpoint } }).catch(() => {});
        return null;
      }
      const error = await begin(userId);
      setOn(!error && Notification.permission === 'granted');
      return error;
    } finally {
      setBusy(false);
    }
  }
  return { on, busy, toggle };
}
