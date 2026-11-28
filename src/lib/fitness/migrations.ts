import { FIT_PERFIL_SCHEMA } from './schemaPerfil'
import { FIT_SESIONES_SCHEMA } from './schemaSesiones'
import { FIT_PROGRESO_SCHEMA } from './schemaProgreso'
import { FIT_NUTRICION_SCHEMA } from './schemaNutricion'
import { FIT_SEGUIMIENTO_SCHEMA, FIT_REVISION_CAPACIDAD_SCHEMA } from './schemaSeguimiento'
import { FIT_TESTS_RM_SCHEMA } from './testsRm'
import { FIT_BIENESTAR_SCHEMA } from './schemaBienestar'
import { MIGRAR_IMAGENES_SQL } from './schemaImagenes'
export const FITNESS_MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS usuarios (id SERIAL PRIMARY KEY, nombre VARCHAR(100) NOT NULL, usuario VARCHAR(50) NOT NULL UNIQUE, password_hash TEXT NOT NULL, rol VARCHAR(20) NOT NULL DEFAULT 'jugador', activo BOOLEAN NOT NULL DEFAULT true, email VARCHAR(200), created_at TIMESTAMPTZ DEFAULT NOW())`,
  `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS producto VARCHAR(20) NOT NULL DEFAULT 'deporte'`,
  `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS telefono VARCHAR(40)`,
  `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS foto_url TEXT`,
  `CREATE TABLE IF NOT EXISTS fit_profes (
    usuario_id INTEGER PRIMARY KEY REFERENCES usuarios(id), gym_id INTEGER NULL,
    plan VARCHAR(30) NOT NULL DEFAULT 'fit_unico', vence_el DATE,
    marca_nombre VARCHAR(100), marca_logo_url TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS fit_clientes (
    id SERIAL PRIMARY KEY, usuario_id INTEGER NOT NULL UNIQUE REFERENCES usuarios(id),
    profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), gym_id INTEGER NULL,
    fecha_nac DATE, sexo VARCHAR(30), objetivo TEXT, activo BOOLEAN NOT NULL DEFAULT true,
    notas_privadas TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  ...FIT_PERFIL_SCHEMA,
  `CREATE INDEX IF NOT EXISTS idx_fit_clientes_profe ON fit_clientes(profe_id, activo)`,
  `CREATE TABLE IF NOT EXISTS fit_anamnesis (
    id SERIAL PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id),
    profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), gym_id INTEGER NULL,
    datos JSONB NOT NULL, is_active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_fit_anamnesis_activa ON fit_anamnesis(cliente_id) WHERE is_active`,
  `CREATE TABLE IF NOT EXISTS fit_ejercicios (
    id SERIAL PRIMARY KEY, nombre VARCHAR(200) NOT NULL, nombre_normalizado TEXT NOT NULL,
    grupo_muscular_principal TEXT, grupos_secundarios TEXT[] NOT NULL DEFAULT '{}',
    patron TEXT, equipamiento TEXT, unilateral BOOLEAN NOT NULL DEFAULT false, descripcion TEXT,
    video_url TEXT, video_tipo VARCHAR(10) CHECK (video_tipo IN ('LINK','UPLOAD')),
    media JSONB NOT NULL DEFAULT '[]', origen VARCHAR(20) NOT NULL CHECK (origen IN ('liftonic','profe')),
    profe_id INTEGER REFERENCES fit_profes(usuario_id), gym_id INTEGER NULL,
    mapeo_revisado BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_fit_ejercicio_global ON fit_ejercicios(nombre_normalizado) WHERE profe_id IS NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_fit_ejercicio_profe ON fit_ejercicios(profe_id,nombre_normalizado) WHERE profe_id IS NOT NULL`,
  MIGRAR_IMAGENES_SQL,
  `CREATE TABLE IF NOT EXISTS fit_ejercicios_ocultos (
    profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), ejercicio_id INTEGER NOT NULL REFERENCES fit_ejercicios(id),
    gym_id INTEGER NULL, PRIMARY KEY(profe_id,ejercicio_id)
  )`,
  ...FIT_SESIONES_SCHEMA,
  ...FIT_PROGRESO_SCHEMA,
  ...FIT_NUTRICION_SCHEMA,
  ...FIT_SEGUIMIENTO_SCHEMA,
  ...FIT_REVISION_CAPACIDAD_SCHEMA,
  // Planes de Fitness: la división Básico/Premium arranca apagada (todos tienen todo) y la
  // enciende Master. Los profes del plan anterior pasan a Básico.
  `CREATE TABLE IF NOT EXISTS fit_config (clave VARCHAR(50) PRIMARY KEY, valor JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,

  `ALTER TABLE fit_profes ALTER COLUMN plan SET DEFAULT 'fit_basico'`,
  ...FIT_TESTS_RM_SCHEMA,
  ...FIT_BIENESTAR_SCHEMA,

];
