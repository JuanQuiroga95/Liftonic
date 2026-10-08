import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query } from '@/lib/db';
import { ensureFitSchema } from '@/lib/fit/schema';

// Acceso común de las APIs /api/fit/*: el alumno solo ve lo suyo y el profe solo a sus alumnos.

export class FitError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export type FitUser = { id: string; role: 'ALUMNO' | 'PROFESSOR'; name: string };
export type FitStudent = { id: string; name: string; professor_id: string | null };

export async function fitUser(): Promise<FitUser> {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user || (user.role !== 'ALUMNO' && user.role !== 'PROFESSOR')) throw new FitError('No autorizado', 403);
  await ensureFitSchema();
  return { id: user.id, role: user.role, name: user.name || '' };
}

/** El alumno sobre el que se trabaja: el propio, o el pedido por el profe si es suyo. */
export async function fitStudent(user: FitUser, studentId?: string | null): Promise<FitStudent> {
  if (user.role === 'ALUMNO') {
    const res = await query('SELECT id, name, professor_id FROM users WHERE id = $1', [user.id]);
    if (!res.rows[0]) throw new FitError('Alumno no encontrado', 404);
    return res.rows[0];
  }
  if (!studentId) throw new FitError('Falta el alumno', 400);
  const res = await query(
    "SELECT id, name, professor_id FROM users WHERE id = $1 AND professor_id = $2 AND role = 'ALUMNO'",
    [studentId, user.id]
  );
  if (!res.rows[0]) throw new FitError('Alumno no encontrado', 404);
  return res.rows[0];
}

export function fitErrorResponse(err: unknown) {
  if (err instanceof FitError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error('[fit]', err);
  return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
}

export const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function requireDate(v: unknown, field = 'fecha'): string {
  if (!isDate(v)) throw new FitError(`La ${field} no es válida`);
  return v;
}

/** Número dentro de un rango; null si viene vacío. */
export function numIn(v: unknown, min: number, max: number, field: string): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  if (!Number.isFinite(n) || n < min || n > max) throw new FitError(`${field} fuera de rango`);
  return n;
}
