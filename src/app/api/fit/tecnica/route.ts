import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { query } from '@/lib/db';
import { fitUser, fitStudent, fitErrorResponse, FitError, type FitUser } from '@/lib/fit/access';
import { guardadoSchema } from '@/lib/fit/tecnica/guardado';

export const dynamic = 'force-dynamic';

// Técnica por video (mismo módulo que Wellness Fitness). El alumno guarda los
// suyos y el profe los de sus alumnos; los dos los ven y los pueden borrar.
// El video nunca llega acá: solo los números y el esqueleto compactado.
const MAX_TELEMETRIA = 400_000;

const idValido = (v: string | null) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new FitError('Análisis inválido');
  return n;
};

/** El análisis pedido, si es del alumno o de un alumno del profe. */
async function analisisAutorizado(user: FitUser, id: number, columnas: string) {
  const res = await query(`SELECT a.student_id, ${columnas} FROM analisis_tecnica a WHERE a.id = $1`, [id]);
  const fila = res.rows[0];
  if (!fila) throw new FitError('Análisis no encontrado', 404);
  await fitStudent(user, fila.student_id);
  return fila;
}

const responder = (err: unknown) => err instanceof ZodError
  ? NextResponse.json({ error: err.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('. ') }, { status: 400 })
  : fitErrorResponse(err);

export async function GET(request: Request) {
  try {
    const user = await fitUser();
    const q = new URL(request.url).searchParams;
    if (q.get('id')) {
      const fila = await analisisAutorizado(user, idValido(q.get('id')),
        'a.id, a.ejercicio, a.grabado_at, a.px_por_metro::float AS px_por_metro, a.telemetria');
      return NextResponse.json({ analisis: fila });
    }
    const student = await fitStudent(user, q.get('student_id'));
    // El listado no trae la telemetría (el esqueleto): es lo único pesado.
    const res = await query(
      `SELECT id, ejercicio, grabado_at, carga_kg::float AS carga_kg, estatura_cm::float AS estatura_cm,
              total_reps, puntaje, vel_media::float AS vel_media, perdida_vel_pct::float AS perdida_vel_pct,
              altura_salto_cm::float AS altura_salto_cm, indicacion
       FROM analisis_tecnica WHERE student_id = $1 ORDER BY grabado_at DESC, id DESC LIMIT 200`,
      [student.id]
    );
    return NextResponse.json({ analisis: res.rows });
  } catch (err) { return responder(err); }
}

export async function POST(request: Request) {
  try {
    const user = await fitUser();
    const body = await request.json().catch(() => { throw new FitError('Datos inválidos'); });
    const student = await fitStudent(user, body?.student_id);
    const d = guardadoSchema.parse(body);
    const telemetria = JSON.stringify(d.telemetria);
    if (telemetria.length > MAX_TELEMETRIA) throw new FitError('El análisis es demasiado largo para guardarlo. Probá con un clip más corto.', 413);
    const res = await query(
      `INSERT INTO analisis_tecnica(student_id, professor_id, creado_por, ejercicio, duracion_ms, fps, total_frames, calibracion,
         px_por_metro, estatura_cm, carga_kg, total_reps, puntaje, vel_pico_rep1, vel_pico_ultima, perdida_vel_pct, vel_media,
         altura_salto_cm, indicacion, telemetria)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb) RETURNING id`,
      [student.id, student.professor_id, user.id, d.ejercicio, d.duracion_ms, d.fps, d.total_frames, d.calibracion,
        d.px_por_metro, d.estatura_cm, d.carga_kg, d.total_reps, d.puntaje, d.vel_pico_rep1, d.vel_pico_ultima,
        d.perdida_vel_pct, d.vel_media, d.altura_salto_cm, d.indicacion, telemetria]
    );
    return NextResponse.json({ ok: true, id: res.rows[0].id }, { status: 201 });
  } catch (err) { return responder(err); }
}

export async function DELETE(request: Request) {
  try {
    const user = await fitUser();
    const id = idValido(new URL(request.url).searchParams.get('id'));
    await analisisAutorizado(user, id, 'a.id');
    await query('DELETE FROM analisis_tecnica WHERE id = $1', [id]);
    return NextResponse.json({ ok: true });
  } catch (err) { return responder(err); }
}
