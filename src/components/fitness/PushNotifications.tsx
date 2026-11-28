'use client';
import { useState } from 'react';
import { AvisosOptIn } from '@/components/fit/Seguimiento';
export async function activarPush(): Promise<boolean> {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key || typeof Notification === 'undefined' || !navigator.serviceWorker || await Notification.requestPermission() !== 'granted') return false;
  const registration = await navigator.serviceWorker.ready;
  const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  const sub = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
  const response = await fetch('/api/alumno/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON() }) });
  return response.ok;
}
export function PushToggle() {
  const [message,setMessage] = useState('');
  return <div><button onClick={() => void activarPush().then(ok => setMessage(ok ? 'Avisos activados.' : 'No se pudieron activar los avisos.')).catch(() => setMessage('No se pudieron activar los avisos.'))}>Activar avisos en este dispositivo</button><p role="status">{message}</p></div>;
}
export default function PushNotifications() { return <AvisosOptIn />; }
