export const FIT_SEGUIMIENTO_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS fit_habitos (
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE,
    fecha DATE NOT NULL, vasos INTEGER NOT NULL CHECK(vasos BETWEEN 0 AND 50),
    sueno NUMERIC CHECK(sueno BETWEEN 0 AND 24), PRIMARY KEY(cliente_id,fecha)
  )`,
  `CREATE TABLE IF NOT EXISTS fit_mensajes (
    id SERIAL PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE,
    profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id),
    autor_id INTEGER NOT NULL REFERENCES usuarios(id), texto VARCHAR(2000) NOT NULL,
    creado_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_fit_mensajes_conversacion ON fit_mensajes(cliente_id,profe_id,id)`,
]
// Columnas nuevas sobre tablas que ya existen (fit_profes, fit_evaluaciones). Van aparte y después de
// todo lo anterior en SCHEMA_STATEMENTS. Son repetibles: /api/run_migrations se puede correr de nuevo.
export const FIT_REVISION_CAPACIDAD_SCHEMA = [
  // Capacidad máxima de clientes del profe: un dato de planificación, nunca un límite. NULL = sin configurar.
  `ALTER TABLE fit_profes ADD COLUMN IF NOT EXISTS capacidad_max INTEGER CHECK (capacidad_max BETWEEN 1 AND 10000)`,
  // Revisión de evaluaciones. Sin DEFAULT a propósito: en Postgres un ADD COLUMN con DEFAULT se lo
  // pone a todas las filas existentes, y el historial no se puede dar por "pendiente" de golpe. Las
  // anteriores quedan en NULL ("sin estado"); las nuevas nacen 'pendiente' desde el INSERT de la API,
  // y el profe puede marcar cualquiera a mano.
  `ALTER TABLE fit_evaluaciones ADD COLUMN IF NOT EXISTS revision VARCHAR(20) CHECK (revision IN ('pendiente','revisada'))`,
  `ALTER TABLE fit_evaluaciones ADD COLUMN IF NOT EXISTS revisada_por INTEGER REFERENCES usuarios(id)`,
  `ALTER TABLE fit_evaluaciones ADD COLUMN IF NOT EXISTS revisada_at TIMESTAMPTZ`,
  `CREATE INDEX IF NOT EXISTS idx_fit_evaluaciones_pendientes ON fit_evaluaciones(profe_id,fecha) WHERE revision='pendiente'`,
]
