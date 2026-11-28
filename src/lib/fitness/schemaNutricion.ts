import { ALIMENTOS_BASE } from './alimentosBase.ts'

// La base genérica viaja como JSON dentro del SQL (comillas simples duplicadas) y solo inserta
// lo que falta: correr las migraciones dos veces no duplica alimentos.
const baseJson = JSON.stringify(ALIMENTOS_BASE.map(([nombre, kcal, prot, carb, grasa, porciones]) =>
  ({ nombre, kcal, prot, carb, grasa, porciones: porciones.map(([descripcion, gramos]) => ({ descripcion, gramos })) }))).replace(/'/g, "''")

export const FIT_NUTRICION_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS fit_alimentos (
    id SERIAL PRIMARY KEY, fuente VARCHAR(10) NOT NULL CHECK (fuente IN ('base','off','manual')), codigo_barras VARCHAR(14),
    nombre VARCHAR(200) NOT NULL, marca VARCHAR(100), kcal NUMERIC NOT NULL, prot NUMERIC NOT NULL, carb NUMERIC NOT NULL,
    grasa NUMERIC NOT NULL, porciones JSONB NOT NULL DEFAULT '[]', profe_id INTEGER NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_fit_alimentos_barras ON fit_alimentos(codigo_barras) WHERE codigo_barras IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS idx_fit_alimentos_nombre ON fit_alimentos(lower(nombre))`,
  `INSERT INTO fit_alimentos(fuente,nombre,kcal,prot,carb,grasa,porciones)
    SELECT 'base',x->>'nombre',(x->>'kcal')::numeric,(x->>'prot')::numeric,(x->>'carb')::numeric,(x->>'grasa')::numeric,x->'porciones'
    FROM jsonb_array_elements('${baseJson}'::jsonb) x
    WHERE NOT EXISTS (SELECT 1 FROM fit_alimentos a WHERE a.fuente='base' AND a.nombre=x->>'nombre')`,
  `CREATE TABLE IF NOT EXISTS fit_nutri_planes (
    id SERIAL PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE,
    profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), gym_id INTEGER NULL, desde DATE NOT NULL, hasta DATE,
    kcal_obj NUMERIC, prot_g NUMERIC, carb_g NUMERIC, grasa_g NUMERIC, guia TEXT NOT NULL DEFAULT '',
    comidas JSONB NOT NULL DEFAULT '[]', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_fit_nutri_planes_cliente ON fit_nutri_planes(cliente_id,desde)`,
  `CREATE TABLE IF NOT EXISTS fit_nutri_plantillas (
    id SERIAL PRIMARY KEY, profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), gym_id INTEGER NULL,
    nombre VARCHAR(150) NOT NULL, datos JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS fit_nutri_registros (
    id SERIAL PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE,
    profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), gym_id INTEGER NULL, fecha DATE NOT NULL,
    momento VARCHAR(20) NOT NULL, origen VARCHAR(10) NOT NULL DEFAULT 'manual', foto_url TEXT NOT NULL DEFAULT '',
    items JSONB NOT NULL, confirmado BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_fit_nutri_registros_cliente ON fit_nutri_registros(cliente_id,fecha)`,
  // La foto con IA arranca apagada: master la habilita por profe después de medir el costo real.
  `ALTER TABLE fit_profes ADD COLUMN IF NOT EXISTS ia_fotos BOOLEAN NOT NULL DEFAULT false`,
  // Tope diario de fotos analizadas con IA por cliente (Fase 8): una fila por cliente y día.
  `CREATE TABLE IF NOT EXISTS fit_ia_uso (
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE, fecha DATE NOT NULL,
    fotos INTEGER NOT NULL DEFAULT 0, tokens_in INTEGER NOT NULL DEFAULT 0, tokens_out INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(cliente_id,fecha)
  )`,
  // Registro escribiendo o dictando: su propio cupo diario, aparte del de fotos.
  `ALTER TABLE fit_ia_uso ADD COLUMN IF NOT EXISTS textos INTEGER NOT NULL DEFAULT 0`,
  // Objetivos distintos para los días con entrenamiento (kcal_obj, prot_g, carb_g, grasa_g).
  `ALTER TABLE fit_nutri_planes ADD COLUMN IF NOT EXISTS obj_entreno JSONB`,
  // Test de nutrición del cliente (objetivo, cuerpo, actividad, comidas) y la franja calculada.
  `CREATE TABLE IF NOT EXISTS fit_nutri_perfil (
    cliente_id INTEGER PRIMARY KEY REFERENCES fit_clientes(id) ON DELETE CASCADE,
    respuestas JSONB NOT NULL, meta JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  // Pasos del día que carga el cliente a mano (los lee de su celu). Sin fila, se usa su actividad habitual.
  `CREATE TABLE IF NOT EXISTS fit_pasos (
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE, fecha DATE NOT NULL,
    pasos INTEGER NOT NULL CHECK (pasos BETWEEN 0 AND 100000), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY(cliente_id,fecha)
  )`,
  // IA por cliente: el profe elige a quién se la da para controlar el costo. Sin DEFAULT al crearla
  // para que los clientes que ya existían hereden lo que tenía su profe (nadie pierde el escaneo
  // que ya usaba); después el default pasa a false y los clientes nuevos arrancan sin IA.
  // Repetible: la segunda vez el UPDATE no encuentra NULL.
  `ALTER TABLE fit_clientes ADD COLUMN IF NOT EXISTS ia_fotos BOOLEAN`,
  `UPDATE fit_clientes c SET ia_fotos = COALESCE(p.ia_fotos, false) FROM fit_profes p WHERE p.usuario_id = c.profe_id AND c.ia_fotos IS NULL`,
  `ALTER TABLE fit_clientes ALTER COLUMN ia_fotos SET DEFAULT false`,
]
