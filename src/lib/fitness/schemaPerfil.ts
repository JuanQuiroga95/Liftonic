export const FIT_PERFIL_SCHEMA = [
  `ALTER TABLE fit_clientes ADD COLUMN IF NOT EXISTS deporte VARCHAR(100) NOT NULL DEFAULT ''`,
  `ALTER TABLE fit_clientes ADD COLUMN IF NOT EXISTS club VARCHAR(150) NOT NULL DEFAULT ''`,
  `ALTER TABLE fit_clientes ADD COLUMN IF NOT EXISTS club_foto_url TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE fit_clientes ADD COLUMN IF NOT EXISTS plan_inicio DATE`,
  `ALTER TABLE fit_clientes ADD COLUMN IF NOT EXISTS plan_vence DATE`,
  `ALTER TABLE fit_clientes ADD COLUMN IF NOT EXISTS plan_meses SMALLINT NOT NULL DEFAULT 0 CHECK (plan_meses IN (0,1,2,3,6))`,
  `CREATE INDEX IF NOT EXISTS idx_fit_clientes_plan_vence ON fit_clientes(profe_id,plan_vence) WHERE activo AND plan_vence IS NOT NULL`,
]
