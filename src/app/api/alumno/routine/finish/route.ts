import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query } from '@/lib/db';
import { ensureFitSchema } from '@/lib/fit/schema';
import { isDate } from '@/lib/fit/access';

const num = (v: any, max: number) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : null;
};

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user as any).role !== 'ALUMNO') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }
    const studentId = (session.user as any).id;

    const body = await request.json();
    // exercises: [{ id: daily_exercise_id, weight: number, sets?: [{ reps, weight, rpe, done, type }] }]
    const { exercises, day_id, performed_on, comment } = body;

    if (!exercises || !Array.isArray(exercises)) {
      return NextResponse.json({ error: 'Invalid data' }, { status: 400 });
    }

    // Solo se tocan ejercicios de rutinas del propio alumno
    const ids = exercises.map((ex: any) => String(ex.id));
    const owned = await query(
      `SELECT de.id, de.exercise_id, de.day_id, e.name, rd.day_name, rw.week_number, r.id AS routine_id, r.title
       FROM daily_exercises de
       JOIN exercises e ON e.id = de.exercise_id
       JOIN routine_days rd ON rd.id = de.day_id
       JOIN routine_weeks rw ON rw.id = rd.week_id
       JOIN routines r ON r.id = rw.routine_id
       WHERE de.id::text = ANY($1::text[]) AND r.student_id = $2`,
      [ids, studentId]
    );
    const byId = new Map<string, any>(owned.rows.map((r: any) => [r.id, r]));

    for (const ex of exercises) {
      if (!byId.has(String(ex.id))) continue;
      await query('UPDATE daily_exercises SET actual_weight = $1 WHERE id = $2', [num(ex.weight, 2000) ?? 0, ex.id]);
    }

    // Registro detallado de la sesión: cada serie con su peso, reps y RPE
    const first = owned.rows.find((r: any) => !day_id || r.day_id === day_id) || owned.rows[0];
    if (first) {
      await ensureFitSchema();
      const detail = exercises
        .filter((ex: any) => byId.has(String(ex.id)))
        .map((ex: any) => {
          const row = byId.get(String(ex.id));
          const sets = (Array.isArray(ex.sets) ? ex.sets : []).slice(0, 30).map((s: any) => ({
            reps: String(s?.reps ?? '').slice(0, 30),
            weight: num(s?.weight, 2000),
            rpe: num(s?.rpe, 10),
            done: !!s?.done,
            type: String(s?.type ?? '').slice(0, 20),
          }));
          return { daily_exercise_id: row.id, exercise_id: row.exercise_id, name: row.name, sets };
        });

      const date = isDate(performed_on) ? performed_on : new Date().toISOString().slice(0, 10);
      // Volver a guardar el mismo entreno el mismo día reemplaza el registro anterior
      await query('DELETE FROM workout_logs WHERE student_id = $1 AND day_id = $2 AND performed_on = $3', [studentId, first.day_id, date]);
      await query(
        `INSERT INTO workout_logs (student_id, routine_id, day_id, routine_title, day_name, week_number, performed_on, exercises, comment)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [studentId, first.routine_id, first.day_id, first.title, first.day_name, first.week_number, date,
         JSON.stringify(detail), comment ? String(comment).slice(0, 1000) : null]
      );
    }

    return NextResponse.json({ message: 'Entrenamiento guardado exitosamente' }, { status: 200 });
  } catch (error) {
    console.error('Error saving workout:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
