import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcrypt'
import { pool } from '@/lib/db'
import type { PoolClient } from 'pg'
import { getDb } from '@/lib/fitness/sql'
import { clienteSchema, edadEn, idSchema, fechaSchema } from '@/lib/fitness/validacion'
import { sesionFit, errorFit, ErrorFit, clienteAutorizado } from '@/lib/fitness/http'
import { exigirClienteDelProfe } from '@/lib/fitness/acceso'
import { buscarClienteFit, faltaMigracionFit } from '@/lib/fitness/db'
import { rendimiento } from '@/lib/fitness/rendimiento'
import { alertaDescarga } from '@/lib/fitness/intensidad'
import { clasificarPendientes, type Pendiente } from '@/lib/fitness/evaluaciones'

export const dynamic = 'force-dynamic'
async function guardar(req: NextRequest, editar: boolean) {
  let db: PoolClient | undefined;
  try {
    const s = await sesionFit(req, true);
    const body = await req.json();
    const d = clienteSchema.parse(body);
    if (!editar && !d.password) throw new ErrorFit('Ingresá una contraseña inicial.');
    const c = editar ? await exigirClienteDelProfe(s, idSchema.parse(body.id), buscarClienteFit, true) : null;
    const hash = d.password ? await bcrypt.hash(d.password, 12) : null;
    db = await pool.connect();
    await db.query('BEGIN');
    // Serialize account creation with the identity bridge to avoid competing mappings.
    await db.query('SELECT pg_advisory_xact_lock(71839625)');
    let accountId: number;
    if (c) {
      const res = await db.query(`UPDATE users SET name=$1,username=$2,password_hash=COALESCE($3,password_hash),avatar_url=$4
        WHERE id=(SELECT liftonic_id FROM usuarios WHERE id=$5) AND professor_id=$6 AND role='ALUMNO' RETURNING id`, [d.nombre,d.usuario,hash,d.foto_url,c.usuario_id,s.liftonicId]);
      if (!res.rows.length) throw new ErrorFit('Alumno no encontrado',404);
      accountId=c.usuario_id;
      await db.query('UPDATE usuarios SET nombre=$1,telefono=$2,foto_url=$3,activo=$4 WHERE id=$5',[d.nombre,d.telefono,d.foto_url,d.activo,accountId]);
    } else {
      const {rows:[u]}=await db.query(`INSERT INTO users(name,username,password_hash,avatar_url,professor_id,role) VALUES($1,$2,$3,$4,$5,'ALUMNO') RETURNING id`,[d.nombre,d.usuario,hash,d.foto_url,s.liftonicId]);
      const {rows:[a]}=await db.query(`INSERT INTO usuarios(liftonic_id,nombre,usuario,password_hash,rol,producto,telefono,foto_url) VALUES($1,$2,$1::text,'!external-auth','cliente_fit','fitness',$3,$4) RETURNING id`,[u.id,d.nombre,d.telefono,d.foto_url]);
      accountId=a.id;
    }
    const {rows:[result]}=await db.query(`INSERT INTO fit_clientes(usuario_id,profe_id,fecha_nac,sexo,objetivo,activo,notas_privadas,deporte,club,club_foto_url)
      VALUES($1,$2,$3::date,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(usuario_id) DO UPDATE SET fecha_nac=EXCLUDED.fecha_nac,sexo=EXCLUDED.sexo,
      objetivo=EXCLUDED.objetivo,activo=EXCLUDED.activo,notas_privadas=EXCLUDED.notas_privadas,deporte=EXCLUDED.deporte,club=EXCLUDED.club,club_foto_url=EXCLUDED.club_foto_url RETURNING id`,
      [accountId,s.userId,d.fecha_nac,d.sexo,d.objetivo,d.activo,d.notas_privadas,d.deporte,d.club,d.club_foto_url]);
    await db.query('COMMIT');
    return NextResponse.json({ok:true,id:result.id},{status:editar?200:201});
  } catch(e) { if(db)await db.query('ROLLBACK');return errorFit(e); }
  finally {db?.release();}
}
export const POST=(req:NextRequest)=>guardar(req,false);
export const PATCH=(req:NextRequest)=>guardar(req,true);
export async function GET(req: NextRequest) {
  try {
    const s = await sesionFit(req)
    const sql = getDb()
    const id = req.nextUrl.searchParams.get('id')
    if (s.rol === 'cliente_fit') {
      const c = await clienteAutorizado(s, id)
      const rows = await sql`SELECT c.id, u.nombre, original.username AS usuario, u.foto_url, u.telefono, c.fecha_nac::text,
        c.plan_inicio::text, c.plan_vence::text, c.plan_meses, c.deporte, c.club, c.club_foto_url, c.sexo, c.objetivo FROM fit_clientes c JOIN usuarios u ON u.id = c.usuario_id JOIN users original ON original.id=u.liftonic_id WHERE c.id = ${c.id}`
      return NextResponse.json({ cliente: rows[0] })
    }
    if (id) await exigirClienteDelProfe(s, idSchema.parse(id), buscarClienteFit, true)
    const hoy = fechaSchema.parse(req.nextUrl.searchParams.get('hoy') || new Date().toISOString().slice(0, 10))
    const rows = await sql`SELECT c.id, c.usuario_id, u.nombre, original.username AS usuario, u.foto_url, u.telefono,
      c.fecha_nac::text, c.plan_inicio::text, c.plan_vence::text, c.plan_meses, c.deporte, c.club, c.club_foto_url, c.sexo, c.objetivo, c.activo, c.notas_privadas,
      a.datos->>'injuries_conditions' AS lesiones, a.datos->>'medical_conditions' AS condiciones,
      actividad.ultima_actividad::text, (${hoy}::date - actividad.ultima_actividad)::int AS dias_sin_actividad,
      actividad.previstas, actividad.hechas,
      (SELECT MAX(e.fecha)::text FROM fit_evaluaciones e WHERE e.cliente_id=c.id AND e.profe_id=c.profe_id) AS ultima_evaluacion
      FROM fit_clientes c JOIN usuarios u ON u.id = c.usuario_id JOIN users original ON original.id=u.liftonic_id
      LEFT JOIN fit_anamnesis a ON a.cliente_id=c.id AND a.profe_id=c.profe_id AND a.is_active
      LEFT JOIN LATERAL (
        SELECT MAX(fecha) FILTER (WHERE estado='hecha') AS ultima_actividad,
          COUNT(*) FILTER (WHERE fecha >= ${hoy}::date - 6)::int AS previstas,
          COUNT(*) FILTER (WHERE fecha >= ${hoy}::date - 6 AND estado='hecha')::int AS hechas
        FROM fit_sesiones s WHERE s.cliente_id=c.id AND s.profe_id=c.profe_id AND (s.estado='hecha' OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(to_jsonb(c)->'pausas') p WHERE s.fecha BETWEEN (p->>'desde')::date AND (p->>'hasta')::date)) AND fecha <= ${hoy}::date
      ) actividad ON true
      WHERE c.profe_id = ${s.userId} AND (${id ? Number(id) : null}::int IS NULL OR c.id = ${id ? Number(id) : null})
      ORDER BY c.activo DESC, u.nombre`
    const clienteId = id ? Number(id) : null
    // Rendimiento: series reales de sesiones hechas en los últimos 90 días (alcanza para la ventana
    // reciente de 14 días + 42 de base + margen). Solo de clientes de este profe.
    const series = await sql`SELECT s.cliente_id, s.id AS sesion_id, s.fecha::text AS fecha, e.ejercicio_id, x.nombre AS ejercicio,
        r.kg::float AS kg, r.reps, r.rir::float AS rir, p.tipo, p.kg_obj::float AS kg_obj
      FROM fit_series_real r JOIN fit_series_plan p ON p.id=r.serie_plan_id JOIN fit_sesion_ejercicios e ON e.id=p.sesion_ejercicio_id
      JOIN fit_sesion_bloques b ON b.id=e.bloque_id JOIN fit_sesiones s ON s.id=b.sesion_id JOIN fit_ejercicios x ON x.id=e.ejercicio_id
      WHERE s.profe_id=${s.userId} AND r.cliente_id=s.cliente_id AND s.estado='hecha'
        AND s.fecha BETWEEN ${hoy}::date - 90 AND ${hoy}::date AND (${clienteId}::int IS NULL OR s.cliente_id=${clienteId})`
      .catch(e => { if (faltaMigracionFit(e)) return []; throw e }) as any[]
    // Evaluaciones pendientes de revisión. Sin la migración no hay estado: se informa como no disponible.
    let revisionDisponible = true
    const pendientes = await sql`SELECT e.id, e.cliente_id, e.fecha::text AS fecha, u.nombre FROM fit_evaluaciones e
      JOIN fit_clientes c ON c.id=e.cliente_id AND c.profe_id=e.profe_id JOIN usuarios u ON u.id=c.usuario_id
      WHERE e.profe_id=${s.userId} AND e.revision='pendiente' AND (${clienteId}::int IS NULL OR e.cliente_id=${clienteId})
      ORDER BY e.fecha, e.id`
      .catch(e => { if (!faltaMigracionFit(e)) throw e; revisionDisponible = false; return [] }) as Pendiente[]
    const { semana, anteriores } = clasificarPendientes(pendientes, hoy)
    // RM de los tests hechos: referencia para la alerta de descarga (sin la tabla, se usa el estimado).
    const testsRm = await sql`SELECT cliente_id, ejercicio_id, realizado_el::text AS realizado_el, rm_estimado::float AS rm_estimado FROM fit_tests_rm
      WHERE profe_id=${s.userId} AND realizado_el IS NOT NULL AND rm_estimado IS NOT NULL AND (${clienteId}::int IS NULL OR cliente_id=${clienteId})`
      .catch(e => { if (faltaMigracionFit(e)) return []; throw e }) as any[]
    const clientes = rows.map(c => ({
      ...c,
      rendimiento: rendimiento(series.filter(x => x.cliente_id === c.id), hoy),
      descarga: alertaDescarga(series.filter(x => x.cliente_id === c.id), testsRm.filter(t => t.cliente_id === c.id), hoy),
      evaluaciones_pendientes: revisionDisponible ? pendientes.filter(p => p.cliente_id === c.id).length : null,
    }))
    if (id) return NextResponse.json({ cliente: clientes[0] })
    return NextResponse.json({ clientes, pendientes: { semana, anteriores, disponible: revisionDisponible } })
  } catch (e) { return errorFit(e) }
}
