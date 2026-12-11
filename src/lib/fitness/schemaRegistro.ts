// Mejoras del registro de entrenamiento: lados, sub-series, asistidos, cambio de
// ejercicio, notas y ajuste por bienestar. Todo agrega (columnas y tablas nuevas):
// no toca fit_registrar_entreno, que sigue guardando lo de siempre. Lo nuevo lo
// escribe /api/fitness/entreno después, y si la migración no corrió, se ignora.
export const FIT_REGISTRO_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS fit_importaciones (
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE,
    clave TEXT NOT NULL, sesion_id INTEGER NOT NULL REFERENCES fit_sesiones(id) ON DELETE CASCADE,
    PRIMARY KEY(cliente_id,clave)
  )`,
  `CREATE OR REPLACE FUNCTION fit_importar_historial(cliente INTEGER, profe INTEGER, sesiones JSONB)
    RETURNS INTEGER LANGUAGE plpgsql AS $$
    DECLARE gym INTEGER; ses JSONB; item JSONB; sid INTEGER; bloque INTEGER; eid INTEGER; se INTEGER;
      sp INTEGER; orden INTEGER; n INTEGER; anterior TEXT; total INTEGER := 0; nombre TEXT;
    BEGIN
      SELECT gym_id INTO STRICT gym FROM fit_clientes WHERE id=cliente AND profe_id=profe AND activo FOR UPDATE;
      FOR ses IN SELECT value FROM jsonb_array_elements(sesiones) LOOP
        IF EXISTS(SELECT 1 FROM fit_importaciones WHERE cliente_id=cliente AND clave=ses->>'clave') THEN CONTINUE; END IF;
        INSERT INTO fit_sesiones(cliente_id,profe_id,gym_id,fecha,titulo,estado)
        VALUES(cliente,profe,gym,(ses->>'fecha')::date,ses->>'titulo','planificada') RETURNING id INTO sid;
        INSERT INTO fit_importaciones(cliente_id,clave,sesion_id) VALUES(cliente,ses->>'clave',sid);
        total := total+1; orden := 0; anterior := NULL;
        INSERT INTO fit_sesion_bloques(sesion_id,profe_id,gym_id,orden,tipo) VALUES(sid,profe,gym,1,'fuerza') RETURNING id INTO bloque;
        FOR item IN SELECT value FROM jsonb_array_elements(ses->'series') LOOP
          nombre := item->>'ejercicio';
          IF nombre IS DISTINCT FROM anterior THEN
            SELECT x.id INTO eid FROM fit_ejercicios x WHERE x.nombre_normalizado=item->>'normalizado' AND (x.profe_id=profe OR x.profe_id IS NULL)
              ORDER BY x.profe_id NULLS LAST LIMIT 1;
            IF eid IS NULL THEN
              INSERT INTO fit_ejercicios(nombre,nombre_normalizado,origen,profe_id,gym_id)
              VALUES(nombre,item->>'normalizado','profe',profe,gym)
              ON CONFLICT(profe_id,nombre_normalizado) WHERE profe_id IS NOT NULL DO UPDATE SET nombre_normalizado=EXCLUDED.nombre_normalizado RETURNING id INTO eid;
            END IF;
            orden := orden+1; n := 0; anterior := nombre;
            INSERT INTO fit_sesion_ejercicios(bloque_id,ejercicio_id,profe_id,gym_id,orden) VALUES(bloque,eid,profe,gym,orden) RETURNING id INTO se;
          END IF;
          n := n+1;
          INSERT INTO fit_series_plan(sesion_ejercicio_id,profe_id,gym_id,n,tipo,reps_obj,kg_obj,rpe_obj)
          VALUES(se,profe,gym,n,item->>'tipo',CASE WHEN (item->>'segundos')::numeric>0 THEN (item->>'segundos')||' seg' ELSE item->>'reps' END,
            (item->>'kg')::numeric,NULLIF(item->>'rpe','')::numeric) RETURNING id INTO sp;
          INSERT INTO fit_series_real(serie_plan_id,cliente_id,profe_id,gym_id,reps,kg,hecha_at)
          VALUES(sp,cliente,profe,gym,(item->>'reps')::int,(item->>'kg')::numeric,(ses->>'fecha')::date);
          IF concat_ws(' ',NULLIF(item->>'nota',''),NULLIF(item->>'distancia','')) <> '' THEN
            INSERT INTO fit_notas_sesion(sesion_ejercicio_id,cliente_id,texto) VALUES(se,cliente,concat_ws(' ',NULLIF(item->>'nota',''),NULLIF(item->>'distancia','')))
              ON CONFLICT(sesion_ejercicio_id) DO UPDATE SET texto=fit_notas_sesion.texto || E'\n' || EXCLUDED.texto;
          END IF;
        END LOOP;
        UPDATE fit_sesiones SET estado='hecha' WHERE id=sid;
      END LOOP;
      RETURN total;
    END $$`,
  `ALTER TABLE fit_clientes ADD COLUMN IF NOT EXISTS pausas JSONB NOT NULL DEFAULT '[]'`,
  // Detalle de una serie que no entra en kg × reps: { lados: {izq, der}, sub: [{kg, reps}], mancuerna: true }.
  `ALTER TABLE fit_series_real ADD COLUMN IF NOT EXISTS extra JSONB`,
  // En los asistidos (dominadas con contrapeso) el número cargado es la ayuda: menos es mejor.
  `ALTER TABLE fit_ejercicios ADD COLUMN IF NOT EXISTS asistido BOOLEAN NOT NULL DEFAULT false`,
  // "Máquina ocupada": el alumno cambió el ejercicio de esa sesión. La fila de la sesión pasa a
  // apuntar al nuevo (así carga, récords y mapa muscular cuentan lo que hizo) y acá queda el original.
  `CREATE TABLE IF NOT EXISTS fit_reemplazos (
    sesion_ejercicio_id INTEGER PRIMARY KEY REFERENCES fit_sesion_ejercicios(id) ON DELETE CASCADE,
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE,
    original_ejercicio_id INTEGER NOT NULL REFERENCES fit_ejercicios(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  // Nota fija del alumno para un ejercicio ("asiento en 4"): aparece cada vez que lo hace.
  `CREATE TABLE IF NOT EXISTS fit_notas_ejercicio (
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE,
    ejercicio_id INTEGER NOT NULL REFERENCES fit_ejercicios(id) ON DELETE CASCADE,
    texto TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (cliente_id, ejercicio_id)
  )`,
  // Nota del día sobre un ejercicio: la próxima vez que lo haga, la ve como "la vez pasada anotaste".
  `CREATE TABLE IF NOT EXISTS fit_notas_sesion (
    sesion_ejercicio_id INTEGER PRIMARY KEY REFERENCES fit_sesion_ejercicios(id) ON DELETE CASCADE,
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE,
    texto TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  // Sesión hecha con el ajuste sugerido por un bienestar bajo (menos series, más reserva).
  `CREATE TABLE IF NOT EXISTS fit_sesion_ajustes (
    sesion_id INTEGER PRIMARY KEY REFERENCES fit_sesiones(id) ON DELETE CASCADE,
    cliente_id INTEGER NOT NULL REFERENCES fit_clientes(id) ON DELETE CASCADE,
    motivo TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
]
