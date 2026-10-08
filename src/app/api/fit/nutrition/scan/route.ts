import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { fitUser, fitStudent, fitErrorResponse, FitError } from '@/lib/fit/access';
import {
  BASE_ALIMENTOS, PROMPT_PLATO, promptTexto, TOPE_FOTOS_DIA, TOPE_TEXTOS_DIA, MAX_TEXTO_COMIDA,
  parsearDeteccion, proponerItems, diaUso, llamarGemini, IaError,
} from '@/lib/fit/scan';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Escaneo de comidas con IA. El profe elige a qué alumnos se lo habilita (arranca apagado) para
// controlar el costo; además cada alumno tiene un tope diario de fotos y de textos.
//
// GET  alumno → si lo tiene habilitado y cuántos le quedan hoy.
//      profe  ?student_id → si está habilitado y el uso de los últimos 30 días.
// POST alumno { tipo: 'foto', imagen } | { tipo: 'texto', texto } → propuesta (no guarda nada).
// PATCH profe { student_id, enabled } → habilita o deshabilita.
export async function GET(request: Request) {
  try {
    const user = await fitUser();
    const student = await fitStudent(user, new URL(request.url).searchParams.get('student_id'));
    const [u] = (await query('SELECT ai_scan_enabled FROM users WHERE id = $1', [student.id])).rows;
    const configurada = !!process.env.GOOGLE_GENERATIVE_AI_API_KEY;

    if (user.role === 'PROFESSOR') {
      const uso = await query(
        `SELECT COALESCE(SUM(fotos), 0)::int AS fotos, COALESCE(SUM(textos), 0)::int AS textos
         FROM ai_usage WHERE student_id = $1 AND fecha >= CURRENT_DATE - 29`,
        [student.id]
      );
      return NextResponse.json({ enabled: !!u?.ai_scan_enabled, configurada, uso30: uso.rows[0], topes: { fotos: TOPE_FOTOS_DIA, textos: TOPE_TEXTOS_DIA } });
    }

    const hoy = diaUso();
    const [uso] = (await query('SELECT fotos, textos FROM ai_usage WHERE student_id = $1 AND fecha = $2', [student.id, hoy])).rows;
    const motivo = !configurada ? 'El escaneo de comidas todavía no está configurado.' : !u?.ai_scan_enabled ? 'Pedile a tu profe que te habilite el escaneo de comidas.' : null;
    return NextResponse.json({
      habilitada: !motivo, motivo,
      fotos: { restantes: Math.max(0, TOPE_FOTOS_DIA - (uso?.fotos || 0)), tope: TOPE_FOTOS_DIA },
      textos: { restantes: Math.max(0, TOPE_TEXTOS_DIA - (uso?.textos || 0)), tope: TOPE_TEXTOS_DIA },
    });
  } catch (err) {
    return fitErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await fitUser();
    if (user.role !== 'ALUMNO') throw new FitError('Solo el alumno escanea sus comidas.', 403);
    const student = await fitStudent(user);
    const [u] = (await query('SELECT ai_scan_enabled FROM users WHERE id = $1', [student.id])).rows;
    if (!u?.ai_scan_enabled) throw new FitError('Tu profe todavía no te habilitó el escaneo de comidas.', 403);

    const body = await request.json();
    const esFoto = body.tipo === 'foto';
    let prompt: string, imagen: string | undefined;
    if (esFoto) {
      imagen = String(body.imagen || '');
      if (!imagen.startsWith('data:image/') || imagen.length > 4_000_000) throw new FitError('La foto no es válida o es muy pesada.');
      prompt = PROMPT_PLATO;
    } else {
      const texto = String(body.texto || '').trim();
      if (texto.length < 3) throw new FitError('Contá qué comiste.');
      if (texto.length > MAX_TEXTO_COMIDA) throw new FitError(`Máximo ${MAX_TEXTO_COMIDA} caracteres.`);
      prompt = promptTexto(texto);
    }

    // Se reserva el cupo antes de llamar a la IA y en una sola sentencia: dos pedidos simultáneos no pasan el tope.
    const col = esFoto ? 'fotos' : 'textos';
    const tope = esFoto ? TOPE_FOTOS_DIA : TOPE_TEXTOS_DIA;
    const hoy = diaUso();
    const cupo = await query(
      `INSERT INTO ai_usage (student_id, fecha, ${col}) VALUES ($1, $2, 1)
       ON CONFLICT (student_id, fecha) DO UPDATE SET ${col} = ai_usage.${col} + 1 WHERE ai_usage.${col} < $3
       RETURNING ${col} AS usados`,
      [student.id, hoy, tope]
    );
    if (!cupo.rows.length) {
      throw new FitError(`Llegaste al tope de ${tope} ${esFoto ? 'fotos' : 'análisis por texto'} por hoy. Podés cargar la comida a mano.`, 429);
    }

    let resultado;
    try {
      resultado = await llamarGemini(prompt, imagen);
    } catch (e) {
      // Si la IA falla, se devuelve el cupo
      await query(`UPDATE ai_usage SET ${col} = GREATEST(${col} - 1, 0) WHERE student_id = $1 AND fecha = $2`, [student.id, hoy]);
      throw new FitError(e instanceof IaError ? e.message : 'No se pudo analizar la comida.', 502);
    }
    await query(
      'UPDATE ai_usage SET tokens_in = tokens_in + $3, tokens_out = tokens_out + $4 WHERE student_id = $1 AND fecha = $2',
      [student.id, hoy, resultado.tokensIn, resultado.tokensOut]
    );

    const detectados = parsearDeteccion(resultado.texto);
    let candidatos = BASE_ALIMENTOS;
    if (student.professor_id) {
      const propios = await query('SELECT id, nombre, kcal::float, prot::float, carb::float, grasa::float, porciones FROM custom_foods WHERE professor_id = $1', [student.professor_id]);
      candidatos = [...propios.rows.map((r: any) => ({ ...r, id: `c${r.id}` })), ...BASE_ALIMENTOS];
    }
    return NextResponse.json({
      items: proponerItems(detectados, candidatos),
      vacia: !detectados.length,
      restantes: tope - cupo.rows[0].usados,
    });
  } catch (err) {
    return fitErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await fitUser();
    if (user.role !== 'PROFESSOR') throw new FitError('Solo el profe habilita el escaneo.', 403);
    const body = await request.json();
    const student = await fitStudent(user, body.student_id);
    await query('UPDATE users SET ai_scan_enabled = $1 WHERE id = $2', [!!body.enabled, student.id]);
    return NextResponse.json({ ok: true, enabled: !!body.enabled });
  } catch (err) {
    return fitErrorResponse(err);
  }
}
