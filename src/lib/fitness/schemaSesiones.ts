// Se ejecuta desde SCHEMA_STATEMENTS, después de crear profes, clientes y ejercicios.
export const FIT_SESIONES_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS fit_sesiones (
    id SERIAL PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id), profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id),
    gym_id INTEGER NULL, fecha DATE NOT NULL, hora TIME, titulo VARCHAR(150) NOT NULL, objetivo TEXT,
    duracion_plan_min INTEGER, estado VARCHAR(20) NOT NULL DEFAULT 'planificada' CHECK (estado IN ('planificada','hecha','salteada')),
    duracion_real_min NUMERIC, rpe_sesion NUMERIC, comentario_cliente TEXT, version INTEGER NOT NULL DEFAULT 1,
    inicio_at TIMESTAMPTZ, fin_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS fit_sesion_colores (sesion_id INTEGER PRIMARY KEY REFERENCES fit_sesiones(id) ON DELETE CASCADE, color TEXT CHECK (color ~ '^#[0-9a-fA-F]{6}$'))`,
  `CREATE INDEX IF NOT EXISTS idx_fit_sesiones_cliente_fecha ON fit_sesiones(cliente_id,fecha)`,
  `CREATE INDEX IF NOT EXISTS idx_fit_sesiones_profe_fecha ON fit_sesiones(profe_id,fecha)`,
  // Las sesiones que el profe guardó juntas en varios días forman una rutina: editar una puede
  // arrastrar a las siguientes. Tabla aparte para no tocar fit_sesiones, que la vista expande con s.*.
  `CREATE TABLE IF NOT EXISTS fit_sesion_rutina (
    sesion_id INTEGER PRIMARY KEY REFERENCES fit_sesiones(id) ON DELETE CASCADE, rutina_id UUID NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_fit_sesion_rutina ON fit_sesion_rutina(rutina_id)`,
  // Las rutinas creadas antes con "repetir cada X días": todas las copias de un mismo guardado
  // comparten created_at (NOW() es la hora de la transacción), cliente y título.
  `INSERT INTO fit_sesion_rutina(sesion_id,rutina_id)
    SELECT s.id,g.rutina FROM fit_sesiones s JOIN (
      SELECT cliente_id,created_at,titulo,gen_random_uuid() AS rutina FROM fit_sesiones x
      WHERE NOT EXISTS(SELECT 1 FROM fit_sesion_rutina r WHERE r.sesion_id=x.id) GROUP BY cliente_id,created_at,titulo HAVING COUNT(*)>1
    ) g ON g.cliente_id=s.cliente_id AND g.created_at=s.created_at AND g.titulo=s.titulo
    ON CONFLICT (sesion_id) DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS fit_sesion_bloques (
    id SERIAL PRIMARY KEY, sesion_id INTEGER NOT NULL REFERENCES fit_sesiones(id) ON DELETE CASCADE,
    profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), gym_id INTEGER NULL, orden INTEGER NOT NULL,
    tipo TEXT NOT NULL, nombre TEXT, rondas INTEGER, trabajo_seg NUMERIC, pausa_seg NUMERIC, notas TEXT
  )`,
  // Vueltas al circuito y su descanso, para HIIT, Tabata y circuitos (ver src/lib/fit/bloques.ts).
  `ALTER TABLE fit_sesion_bloques ADD COLUMN IF NOT EXISTS ciclos INTEGER`,
  `ALTER TABLE fit_sesion_bloques ADD COLUMN IF NOT EXISTS descanso_ciclos_seg NUMERIC`,
  `CREATE TABLE IF NOT EXISTS fit_sesion_ejercicios (
    id SERIAL PRIMARY KEY, bloque_id INTEGER NOT NULL REFERENCES fit_sesion_bloques(id) ON DELETE CASCADE,
    ejercicio_id INTEGER NOT NULL REFERENCES fit_ejercicios(id), profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id),
    gym_id INTEGER NULL, orden INTEGER NOT NULL, superserie_grupo TEXT, descanso_seg INTEGER, tempo TEXT, notas_profe TEXT
  )`,
  // descanso_seg es entre series; este es el de al terminar el ejercicio, antes del siguiente.
  `ALTER TABLE fit_sesion_ejercicios ADD COLUMN IF NOT EXISTS descanso_post_seg INTEGER`,
  // El descanso que está corriendo, uno por usuario. El servidor espera hasta el final para mandar
  // el push; si el cliente lo saltea o le suma tiempo, el token cambia y la espera vieja no avisa.
  `CREATE TABLE IF NOT EXISTS fit_descansos (
    usuario_id INTEGER PRIMARY KEY, token UUID NOT NULL, fin_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS fit_series_plan (
    id SERIAL PRIMARY KEY, sesion_ejercicio_id INTEGER NOT NULL REFERENCES fit_sesion_ejercicios(id) ON DELETE CASCADE,
    profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), gym_id INTEGER NULL, n INTEGER NOT NULL,
    tipo TEXT NOT NULL, reps_obj TEXT NOT NULL, kg_obj NUMERIC, rir_obj NUMERIC, rpe_obj NUMERIC, pct_1rm NUMERIC
  )`,
  `CREATE TABLE IF NOT EXISTS fit_series_real (
    id SERIAL PRIMARY KEY, serie_plan_id INTEGER NOT NULL UNIQUE REFERENCES fit_series_plan(id) ON DELETE CASCADE,
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id), profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id),
    gym_id INTEGER NULL, reps INTEGER NOT NULL CHECK(reps>=0), kg NUMERIC NOT NULL CHECK(kg>=0), rir NUMERIC,
    hecha_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS fit_ejercicio_rpe (
    sesion_ejercicio_id INTEGER PRIMARY KEY REFERENCES fit_sesion_ejercicios(id) ON DELETE CASCADE,
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id), profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id),
    gym_id INTEGER NULL, rpe NUMERIC NOT NULL CHECK(rpe>=1 AND rpe<=10)
  )`,
  `CREATE TABLE IF NOT EXISTS fit_plantillas (
    id SERIAL PRIMARY KEY, profe_id INTEGER NOT NULL REFERENCES fit_profes(usuario_id), gym_id INTEGER NULL,
    nombre VARCHAR(150) NOT NULL, sesiones JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  // Qué se busca con el ejercicio: lo ve el cliente al lado de la foto. Va acá y no junto a la
  // tabla porque la vista de abajo lo lee.
  `ALTER TABLE fit_ejercicios ADD COLUMN IF NOT EXISTS objetivo TEXT`,
  `CREATE OR REPLACE VIEW fit_sesiones_detalle AS SELECT s.*,
    COALESCE((SELECT jsonb_agg(to_jsonb(b) || jsonb_build_object('ejercicios',
      COALESCE((SELECT jsonb_agg(to_jsonb(e) || jsonb_build_object(
        'nombre',x.nombre,'video_url',x.video_url,'video_tipo',x.video_tipo,'objetivo',x.objetivo,'descripcion',x.descripcion,
        'grupo_muscular_principal',x.grupo_muscular_principal,'grupos_secundarios',x.grupos_secundarios,
        'series',COALESCE((SELECT jsonb_agg(to_jsonb(p) || jsonb_build_object('real',
          (SELECT to_jsonb(r) FROM fit_series_real r WHERE r.serie_plan_id=p.id)) ORDER BY p.n)
          FROM fit_series_plan p WHERE p.sesion_ejercicio_id=e.id),'[]'::jsonb),
        'rpe_real',(SELECT rpe FROM fit_ejercicio_rpe WHERE sesion_ejercicio_id=e.id)) ORDER BY e.orden)
        FROM fit_sesion_ejercicios e JOIN fit_ejercicios x ON x.id=e.ejercicio_id WHERE e.bloque_id=b.id),'[]'::jsonb)) ORDER BY b.orden)
      FROM fit_sesion_bloques b WHERE b.sesion_id=s.id),'[]'::jsonb) AS bloques, (SELECT color FROM fit_sesion_colores WHERE sesion_id=s.id) AS color
    FROM fit_sesiones s`,
  // Nombre versionado: una migración ejecutada desde un despliegue antiguo no debe
  // reinstalar el bloqueo por inicio_at que ya corregimos.
  `CREATE OR REPLACE FUNCTION fit_guardar_sesion_v2(p_profe INTEGER,p_cliente INTEGER,p_fecha DATE,p_hora TIME,p_plan JSONB,p_id INTEGER DEFAULT NULL,p_version INTEGER DEFAULT NULL)
    RETURNS INTEGER LANGUAGE plpgsql AS $fit$
    DECLARE v_id INTEGER; v_gym INTEGER; v_b INTEGER; v_e INTEGER; b JSONB; e JSONB; r JSONB; nb INTEGER:=0; ne INTEGER; nr INTEGER;
    BEGIN
      SELECT gym_id INTO v_gym FROM fit_clientes WHERE id=p_cliente AND profe_id=p_profe AND activo FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Cliente no autorizado' USING ERRCODE='42501'; END IF;
      IF p_id IS NULL THEN
        INSERT INTO fit_sesiones(cliente_id,profe_id,gym_id,fecha,hora,titulo,objetivo,duracion_plan_min)
          VALUES(p_cliente,p_profe,v_gym,p_fecha,p_hora,p_plan->>'titulo',p_plan->>'objetivo',(p_plan->>'duracion_plan_min')::int) RETURNING id INTO v_id;
      ELSE
        SELECT id INTO v_id FROM fit_sesiones WHERE id=p_id AND profe_id=p_profe AND cliente_id=p_cliente
          AND estado='planificada' AND version=p_version FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'La sesión cambió o ya empezó. Recargá antes de editar.' USING ERRCODE='40001'; END IF;
        -- Abrir el entrenamiento sincroniza inicio_at incluso sin haber hecho una serie.
        -- El bloqueo de la sesión también serializa esta comprobación con fit_registrar_entreno.
        IF EXISTS(SELECT 1 FROM fit_series_real sr JOIN fit_series_plan sp ON sp.id=sr.serie_plan_id
          JOIN fit_sesion_ejercicios se ON se.id=sp.sesion_ejercicio_id JOIN fit_sesion_bloques sb ON sb.id=se.bloque_id WHERE sb.sesion_id=v_id)
          OR EXISTS(SELECT 1 FROM fit_ejercicio_rpe er JOIN fit_sesion_ejercicios se ON se.id=er.sesion_ejercicio_id
          JOIN fit_sesion_bloques sb ON sb.id=se.bloque_id WHERE sb.sesion_id=v_id) THEN
          RAISE EXCEPTION 'La sesión ya tiene resultados registrados. No se pueden reemplazar sus ejercicios.' USING ERRCODE='P0001';
        END IF;
        UPDATE fit_sesiones SET fecha=p_fecha,hora=p_hora,titulo=p_plan->>'titulo',objetivo=p_plan->>'objetivo',
          duracion_plan_min=(p_plan->>'duracion_plan_min')::int,version=version+1,updated_at=NOW() WHERE id=v_id;
        DELETE FROM fit_sesion_bloques WHERE sesion_id=v_id;
      END IF;
      INSERT INTO fit_sesion_colores(sesion_id,color) VALUES(v_id,p_plan->>'color') ON CONFLICT(sesion_id) DO UPDATE SET color=EXCLUDED.color;
      FOR b IN SELECT value FROM jsonb_array_elements(p_plan->'bloques') LOOP
        nb:=nb+1;
        INSERT INTO fit_sesion_bloques(sesion_id,profe_id,gym_id,orden,tipo,nombre,rondas,trabajo_seg,pausa_seg,notas,ciclos,descanso_ciclos_seg)
          VALUES(v_id,p_profe,v_gym,nb,b->>'tipo',b->>'nombre',(b->>'rondas')::int,(b->>'trabajo_seg')::numeric,(b->>'pausa_seg')::numeric,b->>'notas',(b->>'ciclos')::int,(b->>'descanso_ciclos_seg')::numeric) RETURNING id INTO v_b;
        ne:=0;
        FOR e IN SELECT value FROM jsonb_array_elements(b->'ejercicios') LOOP
          IF NOT EXISTS(SELECT 1 FROM fit_ejercicios WHERE id=(e->>'ejercicio_id')::int AND (profe_id IS NULL OR profe_id=p_profe)) THEN
            RAISE EXCEPTION 'Ejercicio no autorizado' USING ERRCODE='42501'; END IF;
          ne:=ne+1;
          INSERT INTO fit_sesion_ejercicios(bloque_id,ejercicio_id,profe_id,gym_id,orden,superserie_grupo,descanso_seg,descanso_post_seg,tempo,notas_profe)
            VALUES(v_b,(e->>'ejercicio_id')::int,p_profe,v_gym,ne,e->>'superserie_grupo',(e->>'descanso_seg')::int,(e->>'descanso_post_seg')::int,e->>'tempo',e->>'notas_profe') RETURNING id INTO v_e;
          nr:=0;
          FOR r IN SELECT value FROM jsonb_array_elements(e->'series') LOOP
            nr:=nr+1;
            INSERT INTO fit_series_plan(sesion_ejercicio_id,profe_id,gym_id,n,tipo,reps_obj,kg_obj,rir_obj,rpe_obj,pct_1rm)
              VALUES(v_e,p_profe,v_gym,nr,r->>'tipo',r->>'reps_obj',(r->>'kg_obj')::numeric,(r->>'rir_obj')::numeric,(r->>'rpe_obj')::numeric,(r->>'pct_1rm')::numeric);
          END LOOP;
        END LOOP;
      END LOOP;
      RETURN v_id;
    END $fit$`,
  // Compatibilidad con los despliegues anteriores mientras se actualiza la aplicación.
  `CREATE OR REPLACE FUNCTION fit_guardar_sesion(p_profe INTEGER,p_cliente INTEGER,p_fecha DATE,p_hora TIME,p_plan JSONB,p_id INTEGER DEFAULT NULL,p_version INTEGER DEFAULT NULL)
    RETURNS INTEGER LANGUAGE sql AS $fit$
      SELECT fit_guardar_sesion_v2(p_profe,p_cliente,p_fecha,p_hora,p_plan,p_id,p_version)
    $fit$`,
  // El cliente manda el estado completo de su entrenamiento: se reemplaza lo registrado de esa
  // sesión. Así un reintento offline no duplica y una serie desmarcada desaparece. Cada fila se
  // cruza con el árbol de la sesión, y si alguna no pertenece, se aborta todo.
  `CREATE OR REPLACE FUNCTION fit_registrar_entreno(p_cliente INTEGER,p_sesion INTEGER,p_inicio TIMESTAMPTZ,p_series JSONB,p_rpes JSONB,p_fin JSONB)
    RETURNS TEXT LANGUAGE plpgsql AS $fit$
    DECLARE v fit_sesiones%ROWTYPE; n INTEGER;
    BEGIN
      SELECT * INTO v FROM fit_sesiones WHERE id=p_sesion AND cliente_id=p_cliente FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Sesión no autorizada' USING ERRCODE='42501'; END IF;
      IF v.estado='hecha' THEN RETURN 'cerrada'; END IF;
      UPDATE fit_sesiones SET inicio_at=COALESCE(inicio_at,p_inicio),updated_at=NOW() WHERE id=p_sesion;
      DELETE FROM fit_series_real r USING fit_series_plan p,fit_sesion_ejercicios e,fit_sesion_bloques b
        WHERE r.serie_plan_id=p.id AND p.sesion_ejercicio_id=e.id AND e.bloque_id=b.id AND b.sesion_id=p_sesion
          AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_series) x WHERE (x->>'serie_plan_id')::int=r.serie_plan_id);
      INSERT INTO fit_series_real(serie_plan_id,cliente_id,profe_id,gym_id,reps,kg,rir,hecha_at)
        SELECT p.id,v.cliente_id,v.profe_id,v.gym_id,x.reps,x.kg,x.rir,x.hecha_at
        FROM jsonb_to_recordset(p_series) AS x(serie_plan_id INTEGER,reps INTEGER,kg NUMERIC,rir NUMERIC,hecha_at TIMESTAMPTZ)
        JOIN fit_series_plan p ON p.id=x.serie_plan_id JOIN fit_sesion_ejercicios e ON e.id=p.sesion_ejercicio_id
        JOIN fit_sesion_bloques b ON b.id=e.bloque_id WHERE b.sesion_id=p_sesion
        ON CONFLICT(serie_plan_id) DO UPDATE SET reps=EXCLUDED.reps,kg=EXCLUDED.kg,rir=EXCLUDED.rir,hecha_at=EXCLUDED.hecha_at;
      GET DIAGNOSTICS n=ROW_COUNT;
      IF n<>jsonb_array_length(p_series) THEN RAISE EXCEPTION 'Serie no autorizada' USING ERRCODE='42501'; END IF;
      DELETE FROM fit_ejercicio_rpe r USING fit_sesion_ejercicios e,fit_sesion_bloques b
        WHERE r.sesion_ejercicio_id=e.id AND e.bloque_id=b.id AND b.sesion_id=p_sesion;
      INSERT INTO fit_ejercicio_rpe(sesion_ejercicio_id,cliente_id,profe_id,gym_id,rpe)
        SELECT e.id,v.cliente_id,v.profe_id,v.gym_id,x.rpe
        FROM jsonb_to_recordset(p_rpes) AS x(sesion_ejercicio_id INTEGER,rpe NUMERIC)
        JOIN fit_sesion_ejercicios e ON e.id=x.sesion_ejercicio_id JOIN fit_sesion_bloques b ON b.id=e.bloque_id WHERE b.sesion_id=p_sesion;
      GET DIAGNOSTICS n=ROW_COUNT;
      IF n<>jsonb_array_length(p_rpes) THEN RAISE EXCEPTION 'Ejercicio no autorizado' USING ERRCODE='42501'; END IF;
      IF p_fin IS NULL OR p_fin='null'::jsonb THEN RETURN 'guardada'; END IF;
      UPDATE fit_sesiones SET estado='hecha',fin_at=NOW(),rpe_sesion=(p_fin->>'rpe_sesion')::numeric,
        duracion_real_min=(p_fin->>'duracion_real_min')::numeric,comentario_cliente=NULLIF(p_fin->>'comentario',''),
        version=version+1,updated_at=NOW() WHERE id=p_sesion;
      RETURN 'hecha';
    END $fit$`,
]
