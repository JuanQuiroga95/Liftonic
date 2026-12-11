// Tablas de readiness, bodychart, cuestionarios del profe y programas por fases.
// Todas idempotentes: correr las migraciones dos veces no rompe ni duplica.
export const FIT_BIENESTAR_SCHEMA = [
  // Un check-in por cliente y día: si lo vuelve a hacer, se reemplaza.
  `CREATE TABLE IF NOT EXISTS fit_checkins (
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE, fecha DATE NOT NULL,
    sueno SMALLINT NOT NULL, energia SMALLINT NOT NULL, estres SMALLINT NOT NULL, animo SMALLINT NOT NULL,
    puntaje SMALLINT NOT NULL, nota TEXT NOT NULL DEFAULT '', profe_id INTEGER, gym_id INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (cliente_id, fecha)
  )`,
  // Cada zona marcada en el cuerpo. Se reescriben con el check-in del día.
  `CREATE TABLE IF NOT EXISTS fit_dolores (
    id SERIAL PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE, fecha DATE NOT NULL,
    vista VARCHAR(8) NOT NULL CHECK (vista IN ('frente','espalda')), zona VARCHAR(30) NOT NULL, lado VARCHAR(3) CHECK (lado IN ('izq','der')),
    intensidad SMALLINT NOT NULL CHECK (intensidad BETWEEN 1 AND 10), tipo VARCHAR(10) NOT NULL DEFAULT 'molestia',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE fit_checkins ADD COLUMN IF NOT EXISTS ciclo TEXT`,
  `CREATE INDEX IF NOT EXISTS idx_fit_dolores_cliente ON fit_dolores(cliente_id, fecha)`,

  // Cuestionarios que arma el profe y cada envío a un cliente con sus respuestas.
  `CREATE TABLE IF NOT EXISTS fit_cuestionarios (
    id SERIAL PRIMARY KEY, profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), gym_id INTEGER,
    titulo VARCHAR(150) NOT NULL, descripcion TEXT NOT NULL DEFAULT '', preguntas JSONB NOT NULL,
    archivado BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS fit_cuestionario_envios (
    id SERIAL PRIMARY KEY, cuestionario_id INTEGER NOT NULL REFERENCES fit_cuestionarios(id) ON DELETE CASCADE,
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE,
    enviado_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), respondido_at TIMESTAMPTZ, respuestas JSONB
  )`,
  `CREATE INDEX IF NOT EXISTS idx_fit_envios_cliente ON fit_cuestionario_envios(cliente_id, respondido_at)`,
  `CREATE INDEX IF NOT EXISTS idx_fit_envios_cuestionario ON fit_cuestionario_envios(cuestionario_id)`,

  // Programas por fases (mesociclos) y su asignación a un cliente. La asignación
  // guarda una foto del programa: editarlo después no cambia lo ya asignado.
  `CREATE TABLE IF NOT EXISTS fit_programas (
    id SERIAL PRIMARY KEY, profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), gym_id INTEGER,
    nombre VARCHAR(150) NOT NULL, objetivo TEXT NOT NULL DEFAULT '',
    tipo VARCHAR(15) NOT NULL DEFAULT 'entrenamiento' CHECK (tipo IN ('entrenamiento','readaptacion')),
    fases JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS fit_programa_asignaciones (
    id SERIAL PRIMARY KEY, programa_id INTEGER REFERENCES fit_programas(id) ON DELETE SET NULL,
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE, profe_id INTEGER NOT NULL,
    nombre VARCHAR(150) NOT NULL, tipo VARCHAR(15) NOT NULL, inicio DATE NOT NULL, dias_semana SMALLINT[] NOT NULL,
    fases JSONB NOT NULL, fase_actual SMALLINT NOT NULL DEFAULT 0, criterios JSONB NOT NULL DEFAULT '{}',
    sesion_ids INTEGER[] NOT NULL DEFAULT '{}', estado VARCHAR(12) NOT NULL DEFAULT 'activa',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_fit_prog_asig_cliente ON fit_programa_asignaciones(cliente_id, estado)`,
]
