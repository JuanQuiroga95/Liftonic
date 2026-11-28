import { NextResponse } from 'next/server';
const windows = new Map<string, { until: number; count: number }>();
export function rateLimit(_request: Request, { limit, windowMs, key }: { limit: number; windowMs: number; key: string }) {
  const now = Date.now();
  for (const [k,v] of windows) if (v.until < now) windows.delete(k);
  const v = windows.get(key) ?? { until: now + windowMs, count: 0 };
  windows.set(key, v); v.count++;
  return v.count <= limit ? { allowed: true } : { allowed: false, response: NextResponse.json({ error: 'Esperá un minuto antes de volver a intentar.' }, { status: 429 }) };
}
