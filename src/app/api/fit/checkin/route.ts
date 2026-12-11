import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { fitUser, fitStudent, fitErrorResponse, FitError, requireDate } from '@/lib/fit/access';
import { parseCheckin, puntajeReadiness, semaforo, sugerencia, alertasDolor, nombreZona, restarDias, type RegistroDolor } from '@/lib/fit/wellness';
import { sendPushToUser } from '@/lib/push';

export const dynamic = 'force-dynamic';

const COLS = `to_char(fecha, 'YYYY-MM-DD') AS fecha, sueno, energia, estres, animo, puntaje, nota, dolores`;

const doloresDe = (rows: any[]): RegistroDolor[] =>
  rows.flatMap(r => (Array.isArray(r.dolores) ? r.dolores : []).map((d: any) => ({ ...d, fecha: r.fecha })));

// Readiness y bodychart.
// - Alumno: ?fecha → su check-in de ese día y los últimos 30 días.
// - Profe: ?summary=1&hoy → el último check-in de cada alumno y sus alertas (para la lista);
//          ?student_id&hoy → 120 días de check-ins con las molestias y las alertas.
export async function GET(request: Request) {
  try {
    const user = await fitUser();
    const q = new URL(request.url).searchParams;

    if (user.role === 'PROFESSOR' && q.get('summary')) {
      const hoy = requireDate(q.get('hoy'));
      const res = await query(
        `SELECT c.student_id, ${COLS} FROM wellness_checkins c
         JOIN users u ON u.id = c.student_id
         WHERE u.professor_id = $1 AND c.fecha >= $2::date ORDER BY c.fecha`,
        [user.id, restarDias(hoy, 13)]
      );
      const porAlumno = new Map<string, any[]>();
      for (const r of res.rows) porAlumno.set(r.student_id, [...(porAlumno.get(r.student_id) || []), r]);
      const summary: Record<string, { fecha: string; puntaje: number; alertas: number }> = {};
      for (const [id, rows] of Array.from(porAlumno.entries())) {
        const ultimo = rows[rows.length - 1];
        summary[id] = { fecha: ultimo.fecha, puntaje: ultimo.puntaje, alertas: alertasDolor(doloresDe(rows), hoy).length };
      }
      return NextResponse.json({ summary });
    }

    const student = await fitStudent(user, q.get('student_id'));
    const hasta = requireDate(q.get('fecha') || q.get('hoy'));
    const dias = user.role === 'PROFESSOR' ? 120 : 30;
    const res = await query(
      `SELECT ${COLS}${user.role === 'ALUMNO' ? ', ciclo' : ''} FROM wellness_checkins WHERE student_id = $1 AND fecha BETWEEN $2::date AND $3::date ORDER BY fecha`,
      [student.id, restarDias(hasta, dias - 1), hasta]
    );
    const checkins = res.rows;
    return NextResponse.json({
      checkin: checkins.find(k => k.fecha === hasta) || null,
      checkins,
      dolores: doloresDe(checkins),
      alertas: alertasDolor(doloresDe(checkins), hasta),
    });
  } catch (err) {
    return fitErrorResponse(err);
  }
}

// El check-in del día. Rehacerlo reemplaza el anterior.
export async function POST(request: Request) {
  try {
    const user = await fitUser();
    if (user.role !== 'ALUMNO') throw new FitError('Solo el alumno hace su check-in.', 403);
    const student = await fitStudent(user);
    const body = await request.json();
    const fecha = requireDate(body.fecha);
    const ciclo = body.ciclo ?? null;
    if (ciclo !== null && !['menstruación','sin sangrado','manchado'].includes(ciclo)) throw new FitError('Registro de ciclo inválido.');
    const c = parseCheckin(body);
    if (!c) throw new FitError('Revisá las respuestas del check-in.');

    const puntaje = puntajeReadiness(c);
    const previo = await query('SELECT 1 FROM wellness_checkins WHERE student_id = $1 AND fecha = $2', [student.id, fecha]);
    await query(
      `INSERT INTO wellness_checkins (student_id, fecha, sueno, energia, estres, animo, puntaje, nota, dolores, ciclo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (student_id, fecha) DO UPDATE SET sueno = EXCLUDED.sueno, energia = EXCLUDED.energia,
         estres = EXCLUDED.estres, animo = EXCLUDED.animo, puntaje = EXCLUDED.puntaje, nota = EXCLUDED.nota,
         dolores = EXCLUDED.dolores, ciclo = CASE WHEN $11 THEN EXCLUDED.ciclo ELSE wellness_checkins.ciclo END, created_at = NOW()`,
      [student.id, fecha, c.sueno, c.energia, c.estres, c.animo, puntaje, c.nota, JSON.stringify(c.dolores), ciclo, body.ciclo !== undefined]
    );

    // Al profe solo le llega lo que pide que lo mire: semáforo rojo o una molestia fuerte/repetida.
    // Una vez por día (el primer check-in), aunque lo rehaga.
    const sem = semaforo(puntaje);
    if (!previo.rows.length && student.professor_id) {
      try {
        const res = await query(
          `SELECT ${COLS} FROM wellness_checkins WHERE student_id = $1 AND fecha >= $2::date`,
          [student.id, restarDias(fecha, 13)]
        );
        const alertas = alertasDolor(doloresDe(res.rows), fecha);
        if (sem === 'rojo' || alertas.length) {
          await sendPushToUser(student.professor_id, {
            kind: 'info',
            title: sem === 'rojo' ? `🔴 ${student.name} llega con readiness ${puntaje}` : `⚠️ ${student.name}: ${alertas[0].label}`,
            body: [sem === 'rojo' ? 'Conviene bajar la intensidad de hoy.' : '', alertas.length ? `${alertas[0].label} · ${alertas[0].motivo}` : ''].filter(Boolean).join(' '),
            tag: `bienestar-${student.id}`,
            url: `/dashboard/profesor/alumno/${student.id}`,
          }, 3600);
        }
      } catch (e) {
        console.error('[fit/checkin] aviso al profe', e);
      }
    }

    return NextResponse.json({
      ok: true, puntaje, semaforo: sem,
      sugerencia: sugerencia(puntaje, c.dolores),
      zonas: c.dolores.map(d => nombreZona(d.zona, d.lado)),
    });
  } catch (err) {
    return fitErrorResponse(err);
  }
}
