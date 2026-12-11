import { query } from '@/lib/db';

// Tablas de las funciones nuevas (historial de entrenos, bienestar, chat, hábitos y nutrición).
// Todo es idempotente: se crea solo la primera vez que alguien usa una de estas APIs, y también
// se puede forzar abriendo /api/admin/migrate-fitness.
export const FIT_SCHEMA = `
  CREATE TABLE IF NOT EXISTS nutrition_templates (
    id SERIAL PRIMARY KEY,
    professor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    data JSONB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS workout_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    routine_id UUID REFERENCES routines(id) ON DELETE SET NULL,
    day_id UUID REFERENCES routine_days(id) ON DELETE SET NULL,
    routine_title TEXT,
    day_name TEXT,
    week_number INTEGER,
    performed_on DATE NOT NULL,
    exercises JSONB NOT NULL DEFAULT '[]',
    comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS workout_logs_student_idx ON workout_logs(student_id, performed_on DESC);

  CREATE TABLE IF NOT EXISTS wellness_checkins (
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fecha DATE NOT NULL,
    sueno SMALLINT NOT NULL, energia SMALLINT NOT NULL, estres SMALLINT NOT NULL, animo SMALLINT NOT NULL,
    puntaje SMALLINT NOT NULL,
    nota TEXT NOT NULL DEFAULT '',
    dolores JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (student_id, fecha)
  );
  ALTER TABLE exercises ADD COLUMN IF NOT EXISTS assisted BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE wellness_checkins ADD COLUMN IF NOT EXISTS ciclo TEXT;

  CREATE TABLE IF NOT EXISTS chat_messages (
    id SERIAL PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    text VARCHAR(2000) NOT NULL,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS chat_messages_student_idx ON chat_messages(student_id, id);

  CREATE TABLE IF NOT EXISTS daily_habits (
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fecha DATE NOT NULL,
    vasos INTEGER NOT NULL DEFAULT 0,
    sueno NUMERIC,
    pasos INTEGER,
    PRIMARY KEY (student_id, fecha)
  );

  CREATE TABLE IF NOT EXISTS custom_foods (
    id SERIAL PRIMARY KEY,
    professor_id UUID REFERENCES users(id) ON DELETE CASCADE,
    nombre VARCHAR(200) NOT NULL,
    kcal NUMERIC NOT NULL, prot NUMERIC NOT NULL, carb NUMERIC NOT NULL, grasa NUMERIC NOT NULL,
    porciones JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS nutrition_plans (
    id SERIAL PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    professor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    desde DATE NOT NULL,
    kcal_obj NUMERIC, prot_g NUMERIC, carb_g NUMERIC, grasa_g NUMERIC,
    obj_entreno JSONB,
    guia TEXT NOT NULL DEFAULT '',
    comidas JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS nutrition_plans_student_idx ON nutrition_plans(student_id, desde DESC);

  CREATE TABLE IF NOT EXISTS nutrition_logs (
    id SERIAL PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fecha DATE NOT NULL,
    momento VARCHAR(20) NOT NULL,
    items JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS nutrition_logs_student_idx ON nutrition_logs(student_id, fecha);

  CREATE TABLE IF NOT EXISTS nutrition_profiles (
    student_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    respuestas JSONB NOT NULL,
    meta JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  -- Escaneo de comidas con IA: el profe elige qué alumnos lo tienen (arranca apagado) y se
  -- cuenta el uso diario para controlar el costo.
  ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_scan_enabled BOOLEAN NOT NULL DEFAULT false;
  CREATE TABLE IF NOT EXISTS ai_usage (
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fecha DATE NOT NULL,
    fotos INTEGER NOT NULL DEFAULT 0,
    textos INTEGER NOT NULL DEFAULT 0,
    tokens_in INTEGER NOT NULL DEFAULT 0,
    tokens_out INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (student_id, fecha)
  );

  CREATE TABLE IF NOT EXISTS planned_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID REFERENCES users(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    UNIQUE(student_id, date)
  );

  -- Técnica por video (mismo módulo que Wellness Fitness). El video no se guarda:
  -- quedan los números y el esqueleto compactado en telemetria (~40 KB), que el
  -- listado nunca trae.
  CREATE TABLE IF NOT EXISTS analisis_tecnica (
    id SERIAL PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    professor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    creado_por UUID REFERENCES users(id) ON DELETE SET NULL,
    ejercicio VARCHAR(30) NOT NULL,
    grabado_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    duracion_ms INTEGER, fps NUMERIC, total_frames INTEGER,
    calibracion VARCHAR(20), px_por_metro NUMERIC NOT NULL, estatura_cm NUMERIC, carga_kg NUMERIC,
    total_reps SMALLINT NOT NULL DEFAULT 0, puntaje SMALLINT,
    vel_pico_rep1 NUMERIC, vel_pico_ultima NUMERIC, perdida_vel_pct NUMERIC, vel_media NUMERIC, altura_salto_cm NUMERIC,
    indicacion TEXT NOT NULL DEFAULT '',
    video_url TEXT NULL,
    telemetria JSONB NOT NULL
  );
  CREATE INDEX IF NOT EXISTS analisis_tecnica_student_idx ON analisis_tecnica(student_id, grabado_at DESC);
`;

let ready: Promise<void> | null = null;

export function ensureFitSchema() {
  if (!ready) {
    ready = query(FIT_SCHEMA).then(() => undefined).catch(err => {
      ready = null; // se reintenta en la próxima llamada
      throw err;
    });
  }
  return ready;
}
