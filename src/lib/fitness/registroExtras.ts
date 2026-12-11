// ─── Lo nuevo del registro, del lado del servidor ───────────────────────────
// Lectura y guardado de lo que no entra en fit_registrar_entreno: extras de cada
// serie, notas, ajuste por bienestar, ejercicios cambiados y mejores marcas.
// Todo es defensivo: entre el deploy y /api/run_migrations las tablas no existen,
// y en ese caso se devuelve vacío y el entrenamiento se guarda igual.

import type { getDb } from '@/lib/fitness/sql'
import { faltaMigracionFit } from './db'
import type { Registro, UltimaVez } from './entreno'

type Sql = ReturnType<typeof getDb>

import { EXTRAS_VACIOS, type ExtrasSesion } from './seriesExtra'
export { EXTRAS_VACIOS, type ExtrasSesion }

/** Todo lo nuevo de una sesión en una sola consulta (cuidar Neon: un viaje, no siete). */
export async function leerExtras(sql: Sql, clienteId: number, sesionId: number, ids: number[]): Promise<ExtrasSesion> {
  if (!ids.length) return EXTRAS_VACIOS
  try {
    const [f] = await sql`SELECT
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('id',x.id,'asistido',x.asistido,'unilateral',x.unilateral,'equipamiento',x.equipamiento)),'[]'::jsonb)
        FROM fit_ejercicios x WHERE x.id=ANY(${ids}::int[])) AS ejercicios,
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('ejercicio_id',ejercicio_id,'texto',texto)),'[]'::jsonb)
        FROM fit_notas_ejercicio WHERE cliente_id=${clienteId} AND ejercicio_id=ANY(${ids}::int[])) AS notas_fijas,
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('sesion_ejercicio_id',n.sesion_ejercicio_id,'texto',n.texto)),'[]'::jsonb)
        FROM fit_notas_sesion n JOIN fit_sesion_ejercicios e ON e.id=n.sesion_ejercicio_id JOIN fit_sesion_bloques b ON b.id=e.bloque_id
        WHERE b.sesion_id=${sesionId} AND n.cliente_id=${clienteId}) AS notas_hoy,
      (SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (
        SELECT DISTINCT ON (e.ejercicio_id) e.ejercicio_id,n.texto,s.fecha::text AS fecha
        FROM fit_notas_sesion n JOIN fit_sesion_ejercicios e ON e.id=n.sesion_ejercicio_id JOIN fit_sesion_bloques b ON b.id=e.bloque_id
        JOIN fit_sesiones s ON s.id=b.sesion_id
        WHERE n.cliente_id=${clienteId} AND s.id<>${sesionId} AND e.ejercicio_id=ANY(${ids}::int[])
        ORDER BY e.ejercicio_id,s.fecha DESC,s.id DESC) t) AS notas_previas,
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('sesion_ejercicio_id',r.sesion_ejercicio_id,'original_id',r.original_ejercicio_id,'original',x.nombre)),'[]'::jsonb)
        FROM fit_reemplazos r JOIN fit_ejercicios x ON x.id=r.original_ejercicio_id JOIN fit_sesion_ejercicios e ON e.id=r.sesion_ejercicio_id
        JOIN fit_sesion_bloques b ON b.id=e.bloque_id WHERE b.sesion_id=${sesionId}) AS reemplazos,
      (SELECT motivo FROM fit_sesion_ajustes WHERE sesion_id=${sesionId}) AS ajuste,
      (SELECT peso_kg::float FROM fit_evaluaciones WHERE cliente_id=${clienteId} AND peso_kg IS NOT NULL ORDER BY fecha DESC,id DESC LIMIT 1) AS peso`
    return { ...EXTRAS_VACIOS, ...f }
  } catch (e) {
    if (faltaMigracionFit(e)) return EXTRAS_VACIOS
    throw e
  }
}

/**
 * Mejor marca de cada ejercicio antes de esta sesión: kilos y 1RM estimado (la misma
 * fórmula que src/lib/fit/fuerza.ts → rm1). Para festejar el récord en el momento.
 */
export async function leerMejores(sql: Sql, clienteId: number, sesionId: number, ids: number[]): Promise<{ ejercicio_id: number; kg: number; rm: number }[]> {
  if (!ids.length) return []
  return await sql`SELECT e.ejercicio_id, MAX(r.kg)::float AS kg,
      COALESCE(MAX(CASE WHEN r.reps + GREATEST(COALESCE(r.rir,0),0) <= 30 THEN
        CASE WHEN r.reps + GREATEST(COALESCE(r.rir,0),0) = 1 THEN r.kg
             WHEN r.reps + GREATEST(COALESCE(r.rir,0),0) <= 10 THEN r.kg * 36 / (37 - (r.reps + GREATEST(COALESCE(r.rir,0),0)))
             ELSE r.kg * (1 + (r.reps + GREATEST(COALESCE(r.rir,0),0)) / 30.0) END END),0)::float AS rm
    FROM fit_series_real r JOIN fit_series_plan p ON p.id=r.serie_plan_id JOIN fit_sesion_ejercicios e ON e.id=p.sesion_ejercicio_id
    JOIN fit_sesion_bloques b ON b.id=e.bloque_id JOIN fit_sesiones s ON s.id=b.sesion_id
    WHERE s.cliente_id=${clienteId} AND s.id<>${sesionId} AND e.ejercicio_id=ANY(${ids}::int[]) AND r.kg>0 AND r.reps>0
    GROUP BY e.ejercicio_id` as any[]
}

/**
 * Todas las series hechas en la sesión anterior más reciente de cada ejercicio
 * (con fecha <= fecha de esta sesión, para que al ver semana 3 muestre semana 2).
 */
export async function leerUltimas(sql: Sql, clienteId: number, sesionId: number, fechaSesion: string, ids: number[]): Promise<UltimaVez[]> {
  if (!ids.length) return []
  return await sql`WITH ultima_sesion AS (
      SELECT DISTINCT ON (e.ejercicio_id) e.ejercicio_id, s.id AS sesion_id, s.fecha::text AS fecha
      FROM fit_series_real r JOIN fit_series_plan p ON p.id=r.serie_plan_id
      JOIN fit_sesion_ejercicios e ON e.id=p.sesion_ejercicio_id
      JOIN fit_sesion_bloques b ON b.id=e.bloque_id JOIN fit_sesiones s ON s.id=b.sesion_id
      WHERE s.cliente_id=${clienteId} AND s.id<>${sesionId} AND s.fecha<=${fechaSesion}::date
        AND e.ejercicio_id=ANY(${ids}::int[]) AND (r.kg>0 OR r.reps>0)
      ORDER BY e.ejercicio_id, s.fecha DESC, s.id DESC
    )
    SELECT u.ejercicio_id, u.fecha,
      MAX(r.kg)::float AS kg,
      (ARRAY_AGG(r.reps ORDER BY r.kg DESC, r.reps DESC))[1]::int AS reps,
      jsonb_agg(jsonb_build_object('kg', r.kg::float, 'reps', r.reps) ORDER BY p.n, r.id) AS series
    FROM ultima_sesion u
    JOIN fit_sesion_bloques b ON b.sesion_id=u.sesion_id
    JOIN fit_sesion_ejercicios e ON e.bloque_id=b.id AND e.ejercicio_id=u.ejercicio_id
    JOIN fit_series_plan p ON p.sesion_ejercicio_id=e.id
    JOIN fit_series_real r ON r.serie_plan_id=p.id
    WHERE r.cliente_id=${clienteId} AND (r.kg>0 OR r.reps>0)
    GROUP BY u.ejercicio_id, u.fecha` as any[]
}

/**
 * Después de fit_registrar_entreno: extras de las series, notas y ajuste. Cada
 * escritura valida que todo pertenezca a la sesión del cliente. Si la migración no
 * corrió, no hace nada (el entrenamiento ya quedó guardado).
 */
export async function guardarExtras(sql: Sql, clienteId: number, d: Registro): Promise<void> {
  const conExtra = d.series.filter(s => s.extra)
  const tareas: PromiseLike<unknown>[] = []
  if (conExtra.length) {
    const filas = JSON.stringify(conExtra.map(s => ({ serie_plan_id: s.serie_plan_id, extra: s.extra })))
    tareas.push(sql`UPDATE fit_series_real r SET extra=x.extra
      FROM jsonb_to_recordset(${filas}::jsonb) AS x(serie_plan_id INTEGER, extra JSONB),
        fit_series_plan p, fit_sesion_ejercicios e, fit_sesion_bloques b
      WHERE r.serie_plan_id=x.serie_plan_id AND p.id=r.serie_plan_id AND e.id=p.sesion_ejercicio_id AND b.id=e.bloque_id
        AND b.sesion_id=${d.sesion_id} AND r.cliente_id=${clienteId} AND r.extra IS DISTINCT FROM x.extra`)
  }
  for (const n of d.notas_ejercicio ?? []) {
    const texto = n.texto.trim()
    tareas.push(texto
      ? sql`INSERT INTO fit_notas_ejercicio(cliente_id,ejercicio_id,texto)
          SELECT ${clienteId},e.ejercicio_id,${texto} FROM fit_sesion_ejercicios e JOIN fit_sesion_bloques b ON b.id=e.bloque_id
          WHERE b.sesion_id=${d.sesion_id} AND e.ejercicio_id=${n.ejercicio_id} LIMIT 1
          ON CONFLICT (cliente_id,ejercicio_id) DO UPDATE SET texto=EXCLUDED.texto,updated_at=NOW()
          WHERE fit_notas_ejercicio.texto IS DISTINCT FROM EXCLUDED.texto`
      : sql`DELETE FROM fit_notas_ejercicio WHERE cliente_id=${clienteId} AND ejercicio_id=${n.ejercicio_id}`)
  }
  for (const n of d.notas_sesion ?? []) {
    const texto = n.texto.trim()
    tareas.push(texto
      ? sql`INSERT INTO fit_notas_sesion(sesion_ejercicio_id,cliente_id,texto)
          SELECT e.id,${clienteId},${texto} FROM fit_sesion_ejercicios e JOIN fit_sesion_bloques b ON b.id=e.bloque_id
          JOIN fit_sesiones s ON s.id=b.sesion_id WHERE e.id=${n.sesion_ejercicio_id} AND s.id=${d.sesion_id} AND s.cliente_id=${clienteId}
          ON CONFLICT (sesion_ejercicio_id) DO UPDATE SET texto=EXCLUDED.texto,updated_at=NOW()
          WHERE fit_notas_sesion.texto IS DISTINCT FROM EXCLUDED.texto`
      : sql`DELETE FROM fit_notas_sesion WHERE sesion_ejercicio_id=${n.sesion_ejercicio_id} AND cliente_id=${clienteId}`)
  }
  if (d.ajuste) {
    tareas.push(sql`INSERT INTO fit_sesion_ajustes(sesion_id,cliente_id,motivo)
      SELECT id,cliente_id,${d.ajuste} FROM fit_sesiones WHERE id=${d.sesion_id} AND cliente_id=${clienteId}
      ON CONFLICT (sesion_id) DO NOTHING`)
  }
  const resultados = await Promise.allSettled(tareas)
  for (const r of resultados) if (r.status === 'rejected' && !faltaMigracionFit(r.reason)) console.error('[fit] extras del registro', r.reason)
}
