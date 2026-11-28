

// Logros y avisos de fitness. Los logros se recalculan desde el historial; esta tabla solo
// recuerda cuáles ya se festejaron, para que la push de una medalla llegue una sola vez.
export const FIT_PROGRESO_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS fit_logros (
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE, codigo VARCHAR(60) NOT NULL,
    obtenido_at DATE NOT NULL, valor NUMERIC, gym_id INTEGER NULL, PRIMARY KEY(cliente_id,codigo)
  )`,
  `CREATE TABLE IF NOT EXISTS fit_notif_prefs (
    usuario_id INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
    timezone VARCHAR(100) NOT NULL DEFAULT 'America/Argentina/Buenos_Aires', push BOOLEAN NOT NULL DEFAULT true,
    recordatorio BOOLEAN NOT NULL DEFAULT true, hora_recordatorio VARCHAR(5) NOT NULL DEFAULT '08:00',
    rescate BOOLEAN NOT NULL DEFAULT true, hora_rescate VARCHAR(5) NOT NULL DEFAULT '19:00',
    logros BOOLEAN NOT NULL DEFAULT true, cambios BOOLEAN NOT NULL DEFAULT true,
    resumen BOOLEAN NOT NULL DEFAULT true, hora_resumen VARCHAR(5) NOT NULL DEFAULT '20:00',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  // Evaluaciones corporales y tests del cliente. Perímetros y tests en JSONB: cada profe mide distinto.
  `CREATE TABLE IF NOT EXISTS fit_evaluaciones (
    id SERIAL PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE,
    profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), gym_id INTEGER NULL, fecha DATE NOT NULL,
    peso_kg NUMERIC, grasa_pct NUMERIC, masa_magra_kg NUMERIC, perimetros JSONB NOT NULL DEFAULT '{}',
    tests JSONB NOT NULL DEFAULT '[]', fotos JSONB NOT NULL DEFAULT '[]', notas TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_fit_evaluaciones_cliente ON fit_evaluaciones(cliente_id,fecha)`,

]
