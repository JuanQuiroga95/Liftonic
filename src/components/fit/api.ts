// Helpers del lado del cliente para las pantallas nuevas (historial, bienestar, chat, nutrición).

export async function fitApi<T = any>(path: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api/fit/${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Error de conexión');
  return data as T;
}

export const mensajeError = (e: unknown) => (e instanceof Error ? e.message : 'Error de conexión');

/** Fecha local (no UTC) en formato YYYY-MM-DD: a la noche en Argentina UTC ya es el día siguiente. */
export function todayLocal(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDays(fecha: string, dias: number): string {
  const [y, m, d] = fecha.split('-').map(Number);
  return todayLocal(new Date(y, m - 1, d + dias));
}

export function parseLocalDate(fecha: string): Date {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const fechaCorta = (f: string) => parseLocalDate(f).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
export const fechaLarga = (f: string) => parseLocalDate(f).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

export const formatKg = (kg: number) => (Number.isInteger(kg) ? String(kg) : kg.toFixed(1));

export const vibrar = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch {} };

/** Achica una foto antes de subirla (lado máximo y JPEG): pesa menos y la IA cobra menos tokens. */
export function achicarImagen(file: File, max = 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * k);
      canvas.height = Math.round(img.height * k);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la foto')); };
    img.src = url;
  });
}
