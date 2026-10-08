"use client";

import { useEffect, useRef, useState } from 'react';
import { Send, Bell } from 'lucide-react';
import { fitApi, mensajeError, todayLocal } from './api';

// Chat alumno ↔ profe, hábitos diarios y activación de avisos push.

type Mensaje = { id: number; text: string; created_at: string; read_at: string | null; own: boolean; author_name: string };

const horaMensaje = (iso: string) => {
  const d = new Date(iso);
  const mismoDia = d.toDateString() === new Date().toDateString();
  return mismoDia
    ? d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

/** Conversación privada. Sin studentId es el chat del alumno con su profe. */
export function Chat({ studentId, titulo }: { studentId?: string; titulo?: string }) {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [cargando, setCargando] = useState(true);
  const log = useRef<HTMLDivElement>(null);
  const url = `messages${studentId ? `?student_id=${studentId}` : ''}`;

  useEffect(() => {
    let activo = true;
    const cargar = async () => {
      try {
        const d = await fitApi(url);
        if (activo) { setMensajes(d.messages); setError(''); }
      } catch (e) { if (activo) setError(mensajeError(e)); }
      finally { if (activo) setCargando(false); }
    };
    void cargar();
    // Mientras la pantalla está visible se consulta cada 8 segundos
    const timer = setInterval(() => { if (!document.hidden) void cargar(); }, 8000);
    return () => { activo = false; clearInterval(timer); };
  }, [url]);

  // Baja al último mensaje dentro de la conversación (sin mover la página)
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [mensajes.length]);

  async function enviar() {
    if (!texto.trim() || enviando) return;
    setEnviando(true); setError('');
    try {
      await fitApi('messages', 'POST', { student_id: studentId, text: texto });
      setTexto('');
      const d = await fitApi(url);
      setMensajes(d.messages);
    } catch (err) { setError(mensajeError(err)); } finally { setEnviando(false); }
  }

  return (
    <section className="fx-card chat">
      <div className="chat-head">
        <h3>{titulo || (studentId ? 'Chat con el alumno' : 'Chat con tu profe')}</h3>
        <p className="fx-nota">Conversación privada sobre el entrenamiento y la alimentación.</p>
      </div>
      {error && <p role="alert" className="fx-error">{error}</p>}
      <div className="chat-log" role="log" aria-label="Conversación" ref={log}>
        {cargando ? <p className="fx-nota">Cargando conversación…</p>
          : !mensajes.length ? <p className="chat-vacio">Todavía no hay mensajes. ¡Escribí el primero! 👋</p>
          : mensajes.map(m => (
            <div key={m.id} className={`chat-msg${m.own ? ' is-own' : ''}`}>
              <p>{m.text}</p>
              <small>{m.own ? 'Vos' : m.author_name} · {horaMensaje(m.created_at)}{m.own && m.read_at ? ' · ✓✓ leído' : ''}</small>
            </div>
          ))}
      </div>
      <form className="chat-form" onSubmit={e => { e.preventDefault(); void enviar(); }}>
        <textarea
          placeholder="Escribí tu mensaje…" maxLength={2000} value={texto} disabled={enviando} rows={1}
          onChange={e => setTexto(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(); } }}
          aria-label="Mensaje"
        />
        <button className="chat-send" disabled={enviando || !texto.trim()} aria-label="Enviar mensaje"><Send size={18} /></button>
      </form>
    </section>
  );
}

/** Mensajes sin leer (para el globito del menú). Se actualiza cada 30 segundos. */
export function useUnread(enabled = true) {
  const [data, setData] = useState<{ total: number; byStudent?: Record<string, number> }>({ total: 0 });
  useEffect(() => {
    if (!enabled) return;
    let activo = true;
    const cargar = () => fitApi('messages?unread=1').then(d => { if (activo) setData(d); }).catch(() => {});
    cargar();
    const t = setInterval(() => { if (!document.hidden) cargar(); }, 30000);
    return () => { activo = false; clearInterval(t); };
  }, [enabled]);
  return data;
}

/** Agua, sueño y pasos del día. Con studentId es la vista de solo lectura del profe. */
export function Habitos({ studentId }: { studentId?: string }) {
  const [fecha, setFecha] = useState(todayLocal());
  const [vasos, setVasos] = useState(0);
  const [sueno, setSueno] = useState('');
  const [pasos, setPasos] = useState('');
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');
  const soloLectura = !!studentId;

  useEffect(() => {
    let activo = true;
    setCargando(true); setAviso(''); setError('');
    fitApi(`habits?fecha=${fecha}${studentId ? `&student_id=${studentId}` : ''}`).then(d => {
      if (!activo) return;
      setVasos(d.habits?.vasos ?? 0);
      setSueno(d.habits?.sueno == null ? '' : String(d.habits.sueno));
      setPasos(d.habits?.pasos == null ? '' : String(d.habits.pasos));
      if (!d.habits && soloLectura) setAviso('Sin registro para este día.');
    }).catch(e => { if (activo) setError(mensajeError(e)); }).finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, [fecha, studentId, soloLectura]);

  async function guardar(nuevosVasos = vasos) {
    setGuardando(true); setError(''); setAviso('');
    try {
      await fitApi('habits', 'POST', { fecha, vasos: nuevosVasos, sueno: sueno === '' ? null : Number(sueno), pasos: pasos === '' ? null : Number(pasos) });
      setAviso('Guardado ✓');
    } catch (e) { setError(mensajeError(e)); } finally { setGuardando(false); }
  }

  const cambiarVasos = (n: number) => {
    const v = Math.max(0, Math.min(50, n));
    setVasos(v);
    void guardar(v);
  };

  return (
    <section className="fx-card habitos">
      <div className="fx-fila-titulo">
        <h3>Hidratación, descanso y pasos</h3>
        <input type="date" className="fx-input-fecha" max={todayLocal()} value={fecha} onChange={e => { if (e.target.value) setFecha(e.target.value); }} aria-label="Día" />
      </div>
      {error && <p role="alert" className="fx-error">{error}</p>}
      {cargando ? <p className="fx-nota">Cargando…</p> : (
        <>
          <div className="habitos-agua">
            <span className="fx-label">Agua · {vasos} {vasos === 1 ? 'vaso' : 'vasos'} ({(vasos * 0.25).toLocaleString('es-AR')} L)</span>
            <div className="habitos-vasos" aria-label={`${vasos} vasos de agua`}>
              {Array.from({ length: Math.max(8, vasos + (soloLectura ? 0 : 1)) }, (_, i) => (
                <button key={i} type="button" disabled={soloLectura || guardando}
                  className={i < vasos ? 'is-full' : ''}
                  onClick={() => cambiarVasos(i < vasos ? i : i + 1)}
                  aria-label={`${i + 1} vasos`}>💧</button>
              ))}
            </div>
          </div>
          <div className="fx-grid-2">
            <label className="fx-campo">Horas de sueño
              <input type="number" inputMode="decimal" min={0} max={24} step={0.5} value={sueno} disabled={soloLectura} placeholder="Ej.: 7.5" onChange={e => setSueno(e.target.value)} />
            </label>
            <label className="fx-campo">Pasos del día
              <input type="number" inputMode="numeric" min={0} max={100000} step={100} value={pasos} disabled={soloLectura} placeholder="Ej.: 8000" onChange={e => setPasos(e.target.value)} />
            </label>
          </div>
          {!soloLectura && <button className="btn-primary" disabled={guardando} onClick={() => guardar()}>{guardando ? 'Guardando…' : 'Guardar'}</button>}
          {aviso && <p role="status" className="fx-nota">{aviso}</p>}
        </>
      )}
    </section>
  );
}

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

const urlBase64ToUint8Array = (base64: string) => {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
};

/** Registra el dispositivo para recibir avisos con la app cerrada. Devuelve si quedó activo. */
export async function activarAvisos(pedirPermiso = true): Promise<boolean> {
  try {
    if (!VAPID_PUBLIC_KEY || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return false;
    if (Notification.permission === 'denied') return false;
    if (Notification.permission === 'default') {
      if (!pedirPermiso || await Notification.requestPermission() !== 'granted') return false;
    }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription()
      || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
    await fetch('/api/alumno/push', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON() }),
    });
    return true;
  } catch (e) {
    console.error('Push subscription error', e);
    return false;
  }
}

/** Botón para activar los avisos de chat (y de bienestar, en el profe) en este dispositivo. */
export function AvisosOptIn({ texto = 'Activar avisos de mensajes y bienestar' }: { texto?: string }) {
  const [estado, setEstado] = useState<'oculto' | 'pedir' | 'activo'>('oculto');
  useEffect(() => {
    if (typeof Notification === 'undefined' || !VAPID_PUBLIC_KEY) return;
    if (Notification.permission === 'granted') { void activarAvisos(false); setEstado('activo'); }
    else if (Notification.permission === 'default') setEstado('pedir');
  }, []);
  if (estado !== 'pedir') return null;
  return (
    <button type="button" className="fx-avisos" onClick={async () => setEstado(await activarAvisos() ? 'activo' : 'oculto')}>
      <Bell size={16} /> {texto}
    </button>
  );
}
