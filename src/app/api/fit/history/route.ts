import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { fitUser, fitStudent, fitErrorResponse } from '@/lib/fit/access';

export const dynamic = 'force-dynamic';

// Historial de entrenamientos del alumno: cada sesión guardada con sus series, pesos y RPE.
// Los días que se guardaron antes de que existiera el historial solo tienen el peso máximo por
// ejercicio (daily_exercises.actual_weight); se devuelven aparte como "legacy".
export async function GET(request: Request) {
  try {
    const user = await fitUser();
    const url = new URL(request.url);
    const student = await fitStudent(user, url.searchParams.get('student_id'));

    const logsRes = await query(
      `SELECT id, routine_id, day_id, routine_title, day_name, week_number,
              to_char(performed_on, 'YYYY-MM-DD') AS performed_on, exercises, comment, created_at
       FROM workout_logs WHERE student_id = $1
       ORDER BY performed_on DESC, created_at DESC LIMIT 300`,
      [student.id]
    );

    // Días con peso guardado que no tienen un registro detallado
    const legacyRes = await query(
      `SELECT rd.id AS day_id, rd.day_name, rw.week_number, r.id AS routine_id, r.title AS routine_title,
              to_char(r.start_date + (rw.week_number - 1) * 7, 'YYYY-MM-DD') AS approx_date,
              json_agg(json_build_object(
                'exercise_id', e.id, 'name', e.name, 'weight', de.actual_weight, 'sets', de.sets
              ) ORDER BY de.order_index) AS exercises
       FROM daily_exercises de
       JOIN exercises e ON e.id = de.exercise_id
       JOIN routine_days rd ON rd.id = de.day_id
       JOIN routine_weeks rw ON rw.id = rd.week_id
       JOIN routines r ON r.id = rw.routine_id
       WHERE r.student_id = $1 AND de.actual_weight IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM workout_logs wl WHERE wl.day_id = rd.id AND wl.student_id = $1)
       GROUP BY rd.id, rd.day_name, rw.week_number, r.id, r.title, r.start_date
       ORDER BY approx_date DESC`,
      [student.id]
    );

    return NextResponse.json({ logs: logsRes.rows, legacy: legacyRes.rows });
  } catch (err) {
    return fitErrorResponse(err);
  }
}
