import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { fitUser, fitStudent, fitErrorResponse, FitError, requireDate, numIn } from '@/lib/fit/access';

export const dynamic = 'force-dynamic';

// Agua, sueño y pasos del día. El alumno los carga; su profe los consulta.
export async function GET(request: Request) {
  try {
    const user = await fitUser();
    const q = new URL(request.url).searchParams;
    const student = await fitStudent(user, q.get('student_id'));
    const fecha = requireDate(q.get('fecha'));
    const res = await query(
      'SELECT vasos, sueno::float AS sueno, pasos FROM daily_habits WHERE student_id = $1 AND fecha = $2',
      [student.id, fecha]
    );
    return NextResponse.json({ habits: res.rows[0] || null });
  } catch (err) {
    return fitErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await fitUser();
    if (user.role !== 'ALUMNO') throw new FitError('Solo el alumno registra sus hábitos.', 403);
    const student = await fitStudent(user);
    const body = await request.json();
    const fecha = requireDate(body.fecha);
    const vasos = numIn(body.vasos, 0, 50, 'Vasos de agua') ?? 0;
    const sueno = numIn(body.sueno, 0, 24, 'Horas de sueño');
    const pasos = numIn(body.pasos, 0, 100000, 'Pasos');
    await query(
      `INSERT INTO daily_habits (student_id, fecha, vasos, sueno, pasos) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (student_id, fecha) DO UPDATE SET vasos = EXCLUDED.vasos, sueno = EXCLUDED.sueno, pasos = EXCLUDED.pasos`,
      [student.id, fecha, Math.round(vasos), sueno, pasos === null ? null : Math.round(pasos)]
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fitErrorResponse(err);
  }
}
