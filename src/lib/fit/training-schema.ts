/** Scheduled sessions write into Liftonic's existing history in the same transaction. */
function historialProgramado(conDetalle: boolean) {
  return `
ALTER TABLE workout_logs ADD COLUMN IF NOT EXISTS source_session_id INTEGER UNIQUE REFERENCES fit_sesiones(id) ON DELETE CASCADE;
CREATE OR REPLACE FUNCTION liftonic_training_history() RETURNS trigger LANGUAGE plpgsql AS $body$
BEGIN
  IF NEW.estado <> 'hecha' THEN RETURN NEW; END IF;
  INSERT INTO workout_logs(student_id,source_session_id,routine_title,day_name,performed_on,comment,exercises)
  SELECT u.liftonic_id,NEW.id,NEW.titulo,NEW.titulo,NEW.fecha,${conDetalle ? "concat_ws(' · ',NULLIF(NEW.comentario_cliente,''),(SELECT motivo FROM fit_sesion_ajustes WHERE sesion_id=NEW.id))" : 'NEW.comentario_cliente'},
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'name',x.nombre,'exercise_id',x.liftonic_id,
      ${conDetalle ? `'original',(SELECT ref.nombre FROM fit_reemplazos repl JOIN fit_ejercicios ref ON ref.id=repl.original_ejercicio_id WHERE repl.sesion_ejercicio_id=e.id),
        'fija',(SELECT texto FROM fit_notas_ejercicio WHERE cliente_id=NEW.cliente_id AND ejercicio_id=x.id),
        'nota',(SELECT texto FROM fit_notas_sesion WHERE sesion_ejercicio_id=e.id),
        'assisted',x.asistido,'pesoCorporal',(SELECT peso_kg FROM fit_evaluaciones WHERE cliente_id=NEW.cliente_id AND peso_kg IS NOT NULL ORDER BY fecha DESC,id DESC LIMIT 1),` : ''}
      'sets',COALESCE((
        SELECT jsonb_agg(jsonb_build_object('reps',r.reps::text,'weight',r.kg,'rir',r.rir,
          'rpe',(SELECT er.rpe FROM fit_ejercicio_rpe er WHERE er.sesion_ejercicio_id=e.id),
          'type',p.tipo,'done',true${conDetalle ? ",'extra',r.extra" : ''}) ORDER BY p.n)
        FROM fit_series_plan p JOIN fit_series_real r ON r.serie_plan_id=p.id
        WHERE p.sesion_ejercicio_id=e.id AND r.cliente_id=NEW.cliente_id
      ),'[]'::jsonb)) ORDER BY b.orden,e.orden)
      FROM fit_sesion_bloques b JOIN fit_sesion_ejercicios e ON e.bloque_id=b.id
      JOIN fit_ejercicios x ON x.id=e.ejercicio_id WHERE b.sesion_id=NEW.id),'[]'::jsonb)
  FROM fit_clientes c JOIN usuarios u ON u.id=c.usuario_id WHERE c.id=NEW.cliente_id AND u.liftonic_id IS NOT NULL
  ON CONFLICT(source_session_id) DO UPDATE SET performed_on=EXCLUDED.performed_on,exercises=EXCLUDED.exercises,
    comment=EXCLUDED.comment,routine_title=EXCLUDED.routine_title,day_name=EXCLUDED.day_name;
  RETURN NEW;
END $body$;
DROP TRIGGER IF EXISTS liftonic_training_history_trigger ON fit_sesiones;
CREATE TRIGGER liftonic_training_history_trigger AFTER INSERT OR UPDATE ON fit_sesiones
FOR EACH ROW EXECUTE FUNCTION liftonic_training_history();
UPDATE fit_sesiones SET updated_at=updated_at WHERE estado='hecha';
`;
}
export const TRAINING_HISTORY_SCHEMA = historialProgramado(false);
export const TRAINING_HISTORY_DETALLE = historialProgramado(true);
