import { ensureFitness } from '@/lib/fitness/setup';
import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { fitUser, fitStudent, fitErrorResponse, FitError, requireDate } from '@/lib/fit/access';
import { MOMENTOS, parseItems, totales, objetivoDelDia, scoreNutricional, sugerenciasFrecuentes, kcalPorPasos, type Objetivos } from '@/lib/fit/nutrition';
import { restarDias } from '@/lib/fit/wellness';

export const dynamic = 'force-dynamic';

// El diario de comidas de un día con todo lo que hace falta para mostrarlo: totales, el objetivo
// que corresponde (plan del profe, o el test si no hay plan), si ese día entrena, el score y las
// sugerencias de lo que más suele comer en cada momento.
export async function GET(request: Request) {
  try {
    const user = await fitUser();
    const q = new URL(request.url).searchParams;
    const student = await fitStudent(user, q.get('student_id'));
    const fecha = requireDate(q.get('fecha'));

    await ensureFitness();
    const [logs, plan, perfil, entreno, habitos, recientes] = await Promise.all([
      query(`SELECT id, momento, items, created_at FROM nutrition_logs WHERE student_id = $1 AND fecha = $2 ORDER BY created_at`, [student.id, fecha]),
      query(`SELECT kcal_obj::float, prot_g::float, carb_g::float, grasa_g::float, obj_entreno FROM nutrition_plans
             WHERE student_id = $1 AND desde <= $2 ORDER BY desde DESC, id DESC LIMIT 1`, [student.id, fecha]),
      query('SELECT respuestas, meta FROM nutrition_profiles WHERE student_id = $1', [student.id]),
      query(`SELECT (EXISTS (SELECT 1 FROM workout_logs WHERE student_id = $1 AND performed_on = $2)
                  OR EXISTS (SELECT 1 FROM planned_attendance WHERE student_id = $1 AND date = $2) OR EXISTS (SELECT 1 FROM fit_sesiones s JOIN fit_clientes c ON c.id=s.cliente_id JOIN usuarios u ON u.id=c.usuario_id WHERE u.liftonic_id=$1 AND s.fecha=$2 AND s.estado<>'salteada')) AS entrena`, [student.id, fecha]),
      query('SELECT pasos FROM daily_habits WHERE student_id = $1 AND fecha = $2', [student.id, fecha]),
      user.role === 'ALUMNO'
        ? query(`SELECT momento, items FROM nutrition_logs WHERE student_id = $1 AND fecha >= $2 ORDER BY created_at DESC LIMIT 200`, [student.id, restarDias(fecha, 30)])
        : Promise.resolve({ rows: [] as any[] }),
    ]);

    const entrena = !!entreno.rows[0]?.entrena;
    const p = plan.rows[0];
    const perfilRow = perfil.rows[0];
    let objetivo: (Objetivos & { tipo: string; kcal_min?: number; kcal_max?: number }) | null = null;
    let extraPasos = 0;
    if (p && p.kcal_obj) objetivo = objetivoDelDia(p, entrena);
    else if (perfilRow?.meta) {
      const m = perfilRow.meta;
      // Del test: las kcal de los pasos que pasan su actividad habitual se suman a carbohidratos
      extraPasos = kcalPorPasos(habitos.rows[0]?.pasos, perfilRow.respuestas);
      objetivo = {
        tipo: 'test', kcal_obj: m.kcal + extraPasos, prot_g: m.prot_g, carb_g: m.carb_g + Math.round(extraPasos / 4), grasa_g: m.grasa_g,
        kcal_min: m.kcal_min + extraPasos, kcal_max: m.kcal_max + extraPasos,
      };
    }

    const t = totales(logs.rows.flatMap((r: any) => r.items));
    return NextResponse.json({
      logs: logs.rows, totales: t, objetivo, entrena, extraPasos,
      tienePlan: !!p, comidasTest: perfilRow?.respuestas ? { comidas: perfilRow.respuestas.comidas, snacks: perfilRow.respuestas.snacks } : null,
      score: objetivo ? scoreNutricional(t, objetivo, logs.rows.length > 0) : null,
      sugerencias: sugerenciasFrecuentes(recientes.rows),
    });
  } catch (err) {
    return fitErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await fitUser();
    if (user.role !== 'ALUMNO') throw new FitError('Solo el alumno registra sus comidas.', 403);
    const student = await fitStudent(user);
    const body = await request.json();
    const fecha = requireDate(body.fecha);
    if (!MOMENTOS.includes(body.momento)) throw new FitError('Elegí la comida del día.');
    const items = parseItems(body.items);
    if (!items) throw new FitError('Revisá los alimentos: cada uno necesita nombre, gramos y sus valores.');
    const res = await query(
      'INSERT INTO nutrition_logs (student_id, fecha, momento, items) VALUES ($1, $2, $3, $4) RETURNING id',
      [student.id, fecha, body.momento, JSON.stringify(items)]
    );
    return NextResponse.json({ id: res.rows[0].id }, { status: 201 });
  } catch (err) {
    return fitErrorResponse(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await fitUser();
    if (user.role !== 'ALUMNO') throw new FitError('Solo el alumno borra sus registros.', 403);
    const id = Number(new URL(request.url).searchParams.get('id'));
    await query('DELETE FROM nutrition_logs WHERE id = $1 AND student_id = $2', [id, user.id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fitErrorResponse(err);
  }
}
