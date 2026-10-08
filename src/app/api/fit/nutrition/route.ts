import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { fitUser, fitStudent, fitErrorResponse, FitError, requireDate, numIn } from '@/lib/fit/access';
import { parseComidas, parseTest, calcularMeta } from '@/lib/fit/nutrition';

export const dynamic = 'force-dynamic';

const COLS_PLAN = `id, to_char(desde, 'YYYY-MM-DD') AS desde, kcal_obj::float, prot_g::float, carb_g::float, grasa_g::float,
  obj_entreno, guia, comidas, created_at`;

// El plan del profe (la versión vigente y las anteriores) y el test de nutrición del alumno.
export async function GET(request: Request) {
  try {
    const user = await fitUser();
    const student = await fitStudent(user, new URL(request.url).searchParams.get('student_id'));
    const [planes, perfil] = await Promise.all([
      query(`SELECT ${COLS_PLAN} FROM nutrition_plans WHERE student_id = $1 ORDER BY desde DESC, id DESC LIMIT 20`, [student.id]),
      query('SELECT respuestas, meta, updated_at FROM nutrition_profiles WHERE student_id = $1', [student.id]),
    ]);
    return NextResponse.json({ plan: planes.rows[0] || null, historial: planes.rows.slice(1), perfil: perfil.rows[0] || null });
  } catch (err) {
    return fitErrorResponse(err);
  }
}

const objetivos = (o: any) => ({
  kcal_obj: numIn(o?.kcal_obj, 0, 8000, 'Calorías'),
  prot_g: numIn(o?.prot_g, 0, 600, 'Proteínas'),
  carb_g: numIn(o?.carb_g, 0, 1200, 'Carbohidratos'),
  grasa_g: numIn(o?.grasa_g, 0, 400, 'Grasas'),
});

// type 'plan': el profe guarda una nueva versión del plan (las anteriores quedan en el historial).
// type 'test': el alumno guarda su test y se calcula su franja de calorías y macros.
export async function POST(request: Request) {
  try {
    const user = await fitUser();
    const body = await request.json();

    if (body.type === 'plan') {
      if (user.role !== 'PROFESSOR') throw new FitError('Solo el profe arma el plan.', 403);
      const student = await fitStudent(user, body.student_id);
      const desde = requireDate(body.desde, 'fecha de inicio');
      const base = objetivos(body);
      const entreno = body.obj_entreno ? objetivos(body.obj_entreno) : null;
      const comidas = parseComidas(body.comidas ?? []);
      if (!comidas) throw new FitError('Revisá las comidas: cada una necesita momento y título.');
      const res = await query(
        `INSERT INTO nutrition_plans (student_id, professor_id, desde, kcal_obj, prot_g, carb_g, grasa_g, obj_entreno, guia, comidas)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING ${COLS_PLAN}`,
        [student.id, user.id, desde, base.kcal_obj, base.prot_g, base.carb_g, base.grasa_g,
         entreno?.kcal_obj ? JSON.stringify(entreno) : null, String(body.guia || '').slice(0, 5000), JSON.stringify(comidas)]
      );
      return NextResponse.json({ plan: res.rows[0] }, { status: 201 });
    }

    if (body.type === 'test') {
      if (user.role !== 'ALUMNO') throw new FitError('El test lo completa el alumno.', 403);
      const student = await fitStudent(user);
      const t = parseTest(body.respuestas);
      if (!t) throw new FitError('Revisá las respuestas del test.');
      const meta = calcularMeta(t, requireDate(body.hoy));
      await query(
        `INSERT INTO nutrition_profiles (student_id, respuestas, meta) VALUES ($1, $2, $3)
         ON CONFLICT (student_id) DO UPDATE SET respuestas = EXCLUDED.respuestas, meta = EXCLUDED.meta, updated_at = NOW()`,
        [student.id, JSON.stringify(t), JSON.stringify(meta)]
      );
      return NextResponse.json({ perfil: { respuestas: t, meta } });
    }

    throw new FitError('Pedido inválido');
  } catch (err) {
    return fitErrorResponse(err);
  }
}

// El profe borra una versión del plan
export async function DELETE(request: Request) {
  try {
    const user = await fitUser();
    if (user.role !== 'PROFESSOR') throw new FitError('No autorizado', 403);
    const q = new URL(request.url).searchParams;
    const student = await fitStudent(user, q.get('student_id'));
    await query('DELETE FROM nutrition_plans WHERE id = $1 AND student_id = $2', [Number(q.get('id')), student.id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fitErrorResponse(err);
  }
}
