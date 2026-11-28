import { ensureFitness } from '@/lib/fitness/setup';
import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { fitUser, fitStudent, fitErrorResponse, FitError } from '@/lib/fit/access';

export const dynamic = 'force-dynamic';

type Dia = {
  workouts: { id: string; day_name: string; routine_title: string; exercises: any[]; legacy?: boolean }[];
  sessions: {id:number; titulo:string; hora:string|null; estado:string}[];
  planned: boolean;
  checkin: { puntaje: number; dolores: number } | null;
  habits: { vasos: number; sueno: number | null; pasos: number | null } | null;
  kcal: number | null;
};

// Todo lo del mes en una sola respuesta: entrenos hechos (con series y pesos), días planificados,
// check-ins de bienestar, hábitos y calorías registradas.
export async function GET(request: Request) {
  try {
    const user = await fitUser();
    const q = new URL(request.url).searchParams;
    const student = await fitStudent(user, q.get('student_id'));
    const month = q.get('month') || '';
    if (!/^\d{4}-\d{2}$/.test(month)) throw new FitError('Mes inválido');
    await ensureFitness();
    const params = [student.id, `${month}-01`];
    const RANGO = `BETWEEN $2::date AND ($2::date + INTERVAL '1 month' - INTERVAL '1 day')`;

    const [logs, legacy, planned, checkins, habits, nutri, sessions] = await Promise.all([
      query(`SELECT id, to_char(performed_on, 'YYYY-MM-DD') AS fecha, day_name, routine_title, exercises
             FROM workout_logs WHERE student_id = $1 AND performed_on ${RANGO} ORDER BY created_at`, params),
      // Días guardados antes del historial detallado: la fecha es aproximada (inicio de rutina + semana)
      query(`SELECT rd.id, to_char(r.start_date + (rw.week_number - 1) * 7, 'YYYY-MM-DD') AS fecha, rd.day_name, r.title AS routine_title,
                    json_agg(json_build_object('name', e.name, 'weight', de.actual_weight) ORDER BY de.order_index) AS exercises
             FROM daily_exercises de
             JOIN exercises e ON e.id = de.exercise_id
             JOIN routine_days rd ON rd.id = de.day_id
             JOIN routine_weeks rw ON rw.id = rd.week_id
             JOIN routines r ON r.id = rw.routine_id
             WHERE r.student_id = $1 AND de.actual_weight IS NOT NULL
               AND (r.start_date + (rw.week_number - 1) * 7) ${RANGO}
               AND NOT EXISTS (SELECT 1 FROM workout_logs wl WHERE wl.day_id = rd.id AND wl.student_id = $1)
             GROUP BY rd.id, rd.day_name, r.title, r.start_date, rw.week_number`, params),
      query(`SELECT to_char(date, 'YYYY-MM-DD') AS fecha FROM planned_attendance WHERE student_id = $1 AND date ${RANGO}`, params),
      query(`SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, puntaje, jsonb_array_length(dolores) AS dolores
             FROM wellness_checkins WHERE student_id = $1 AND fecha ${RANGO}`, params),
      query(`SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, vasos, sueno::float AS sueno, pasos
             FROM daily_habits WHERE student_id = $1 AND fecha ${RANGO}`, params),
      query(`SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, SUM((i->>'kcal')::numeric)::int AS kcal
             FROM nutrition_logs, jsonb_array_elements(items) i
             WHERE student_id = $1 AND fecha ${RANGO} GROUP BY fecha`, params),
      query(`SELECT s.id,s.titulo,s.hora::text,s.estado,s.fecha::text FROM fit_sesiones s
        JOIN fit_clientes c ON c.id=s.cliente_id JOIN usuarios u ON u.id=c.usuario_id
        WHERE u.liftonic_id=$1 AND s.fecha ${RANGO} AND s.estado<>'salteada' ORDER BY s.hora,s.id`, params),
    ]);

    const days: Record<string, Dia> = {};
    const dia = (f: string) => days[f] || (days[f] = { workouts: [], sessions: [], planned: false, checkin: null, habits: null, kcal: null });
    for (const r of logs.rows) dia(r.fecha).workouts.push({ id: r.id, day_name: r.day_name, routine_title: r.routine_title, exercises: r.exercises });
    for (const r of legacy.rows) dia(r.fecha).workouts.push({ id: r.id, day_name: r.day_name, routine_title: r.routine_title, exercises: r.exercises, legacy: true });
    for (const r of planned.rows) dia(r.fecha).planned = true;
    for (const r of checkins.rows) dia(r.fecha).checkin = { puntaje: r.puntaje, dolores: r.dolores };
    for (const r of habits.rows) dia(r.fecha).habits = { vasos: r.vasos, sueno: r.sueno, pasos: r.pasos };
    for (const r of nutri.rows) dia(r.fecha).kcal = r.kcal;

    for (const r of sessions.rows) { dia(r.fecha).sessions.push(r); if (r.estado !== 'hecha') dia(r.fecha).planned = true; }
    return NextResponse.json({ month, days });
  } catch (err) {
    return fitErrorResponse(err);
  }
}
