import { ensureFitSchema } from '@/lib/fit/schema';
import { FIT_REGISTRO_SCHEMA } from './schemaRegistro';
import { TRAINING_HISTORY_SCHEMA, TRAINING_HISTORY_DETALLE } from '@/lib/fit/training-schema';
import { pool } from '@/lib/db';
import { FITNESS_MIGRATIONS } from './migrations';

let ready: Promise<void> | undefined;
export function ensureFitness() {
  return ready ??= migrate().catch(e => { ready = undefined; throw e; });
}
async function migrate() {
  await ensureFitSchema();
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("SELECT pg_advisory_xact_lock(71839624)");
    await db.query('CREATE TABLE IF NOT EXISTS fitness_schema_versions (version INTEGER PRIMARY KEY, applied_at TIMESTAMPTZ DEFAULT now())');
    const { rows } = await db.query('SELECT version FROM fitness_schema_versions WHERE version=1');
    if (!rows.length) {
      for (const statement of FITNESS_MIGRATIONS) await db.query(statement);
      await db.query(`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS liftonic_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL;
        ALTER TABLE usuarios ALTER COLUMN usuario TYPE TEXT;
        ALTER TABLE usuarios ALTER COLUMN nombre TYPE TEXT;
        CREATE TABLE IF NOT EXISTS notification_log (usuario_id INTEGER REFERENCES usuarios(id) ON DELETE CASCADE, tipo TEXT, fecha DATE, PRIMARY KEY(usuario_id,tipo,fecha));
        CREATE TABLE IF NOT EXISTS fitness_legacy_imports (source TEXT NOT NULL, source_id UUID NOT NULL, target_id INTEGER, PRIMARY KEY(source,source_id));
        ALTER TABLE fit_ejercicios ADD COLUMN IF NOT EXISTS liftonic_id UUID UNIQUE;
        INSERT INTO fitness_schema_versions(version) VALUES(1)`);
    }
    const v2 = await db.query('SELECT version FROM fitness_schema_versions WHERE version=2');
    if (!v2.rows.length) {
      await db.query(TRAINING_HISTORY_SCHEMA);
      await db.query('INSERT INTO fitness_schema_versions(version) VALUES(2)');
    }
    const v3 = await db.query('SELECT version FROM fitness_schema_versions WHERE version=3');
    if (!v3.rows.length) {
      for (const statement of FIT_REGISTRO_SCHEMA) await db.query(statement);
      await db.query('ALTER TABLE fit_checkins ADD COLUMN IF NOT EXISTS ciclo TEXT');
      await db.query(TRAINING_HISTORY_DETALLE);
      await db.query('INSERT INTO fitness_schema_versions(version) VALUES(3)');
    }
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  finally { db.release(); }
}

// The existing Liftonic users remain the sole identity and credential authority.
// Numeric identities only adapt the training module; passwords are never copied.
export async function syncAccounts(userId: string) {
  await ensureFitness();
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(71839625)');
    await db.query(`INSERT INTO usuarios(liftonic_id,nombre,usuario,password_hash,rol,producto,foto_url)
      SELECT id,name,id::text,'!external-auth',CASE role WHEN 'PROFESSOR' THEN 'profe_fit' ELSE 'cliente_fit' END,'fitness',avatar_url
      FROM users WHERE role IN ('PROFESSOR','ALUMNO')
      ON CONFLICT(liftonic_id) DO UPDATE SET nombre=EXCLUDED.nombre,foto_url=EXCLUDED.foto_url,rol=EXCLUDED.rol`);
    await db.query(`INSERT INTO fit_profes(usuario_id,ia_fotos) SELECT id,true FROM usuarios WHERE rol='profe_fit' ON CONFLICT DO NOTHING`);
    await db.query(`INSERT INTO fit_clientes(usuario_id,profe_id)
      SELECT c.id,p.id FROM users u JOIN usuarios c ON c.liftonic_id=u.id JOIN usuarios p ON p.liftonic_id=u.professor_id
      WHERE u.role='ALUMNO' AND p.rol='profe_fit'
      ON CONFLICT(usuario_id) DO UPDATE SET profe_id=EXCLUDED.profe_id`);
    await db.query(`UPDATE usuarios a SET activo=false WHERE a.liftonic_id IS NULL`);
    // Share the existing exercise library without changing any source exercise or video.
    await db.query(`UPDATE fit_ejercicios x SET liftonic_id=e.id
      FROM (SELECT DISTINCT ON(lower(trim(name))) id,name FROM exercises ORDER BY lower(trim(name)),id) e
      WHERE x.profe_id IS NULL AND x.liftonic_id IS NULL AND x.nombre_normalizado=lower(trim(e.name))
        AND NOT EXISTS(SELECT 1 FROM fit_ejercicios mapped WHERE mapped.liftonic_id=e.id)`);
    await db.query(`INSERT INTO fit_ejercicios(liftonic_id,nombre,nombre_normalizado,descripcion,origen,media,video_url,video_tipo)
      SELECT e.id,left(e.name,200),lower(trim(e.name)),COALESCE(to_jsonb(e)->>'description',''),'liftonic',
        COALESCE(m.media,'[]'::jsonb),m.media->0->>'url',m.media->0->>'type'
      FROM exercises e LEFT JOIN LATERAL(SELECT jsonb_agg(jsonb_build_object('type',CASE WHEN em.url ~* '\\.(mp4|webm|mov)(\\?|$)' THEN 'UPLOAD' ELSE em.type::text END,'url',em.url) ORDER BY em.id) AS media FROM exercise_media em WHERE em.exercise_id=e.id) m ON true
      WHERE NOT EXISTS(SELECT 1 FROM fit_ejercicios x WHERE x.liftonic_id=e.id) ON CONFLICT DO NOTHING`);
    await db.query(`UPDATE fit_ejercicios x SET nombre=left(e.name,200),descripcion=COALESCE(to_jsonb(e)->>'description',''),
      media=COALESCE(m.media,'[]'::jsonb),video_url=m.media->0->>'url',video_tipo=m.media->0->>'type'
      FROM exercises e LEFT JOIN LATERAL(SELECT jsonb_agg(jsonb_build_object('type',CASE WHEN em.url ~* '\\.(mp4|webm|mov)(\\?|$)' THEN 'UPLOAD' ELSE em.type::text END,'url',em.url) ORDER BY em.id) AS media FROM exercise_media em WHERE em.exercise_id=e.id) m ON true
      WHERE x.liftonic_id=e.id`);
    await db.query(`INSERT INTO fit_anamnesis(cliente_id,profe_id,datos)
      SELECT c.id,c.profe_id,to_jsonb(a) FROM anamnesis a JOIN usuarios u ON u.liftonic_id=a.user_id JOIN fit_clientes c ON c.usuario_id=u.id
      WHERE COALESCE((to_jsonb(a)->>'is_active')::boolean,true) AND NOT EXISTS(SELECT 1 FROM fit_anamnesis f WHERE f.cliente_id=c.id)
      ON CONFLICT DO NOTHING`);
    const { rows } = await db.query(`SELECT a.id,a.nombre,a.rol,a.liftonic_id FROM usuarios a JOIN users u ON u.id=a.liftonic_id
      WHERE u.id=$1 AND u.role IN ('PROFESSOR','ALUMNO')`, [userId]);
    await db.query('COMMIT');
    return rows[0] ?? null;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  finally { db.release(); }
}
