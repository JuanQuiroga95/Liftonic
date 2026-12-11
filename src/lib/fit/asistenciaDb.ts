import {query} from '@/lib/db';
import {ensureFitness} from '@/lib/fitness/setup';
import {lunesDe} from '@/lib/fitness/sesiones';
import {addDays} from '@/lib/localDate';
import {attendanceSummary} from '@/lib/fit/progress';
import {getTodayInTZ} from '@/lib/timezones';
export async function asistenciaAlumno(studentId: string) {
  await ensureFitness();
  const [dates,schedule,planned,pausas]=await Promise.all([
    query(`SELECT to_char(performed_on,'YYYY-MM-DD') AS d FROM workout_logs WHERE student_id=$1
      UNION SELECT to_char(r.start_date+(rw.week_number-1)*7,'YYYY-MM-DD') FROM daily_exercises de
      JOIN routine_days rd ON rd.id=de.day_id JOIN routine_weeks rw ON rw.id=rd.week_id JOIN routines r ON r.id=rw.routine_id
      WHERE r.student_id=$1 AND de.actual_weight IS NOT NULL AND NOT EXISTS(SELECT 1 FROM workout_logs w WHERE w.student_id=$1 AND w.day_id=rd.id)`,[studentId]),
    query(`SELECT (r.start_date+(w.week_number-1)*7+
        ((array_position(ARRAY['lunes','martes','miércoles','jueves','viernes','sábado','domingo'],lower(d.day_name))-extract(isodow from r.start_date)::int+7)%7))::text AS fecha,
        (r.start_date+(w.week_number-1)*7)::text AS inicio_semana,
        EXISTS(SELECT 1 FROM workout_logs log WHERE log.student_id=$1 AND log.day_id=d.id) AS hecha
      FROM routine_days d JOIN routine_weeks w ON w.id=d.week_id JOIN routines r ON r.id=w.routine_id WHERE r.student_id=$1
      UNION ALL SELECT s.fecha::text,s.fecha::text,s.estado='hecha' FROM fit_sesiones s JOIN fit_clientes c ON c.id=s.cliente_id JOIN usuarios u ON u.id=c.usuario_id
      WHERE u.liftonic_id=$1 AND s.estado<>'salteada'`,[studentId]),
    query(`SELECT to_char(date,'YYYY-MM-DD') AS d FROM planned_attendance WHERE student_id=$1 UNION SELECT s.fecha::text FROM fit_sesiones s JOIN fit_clientes c ON c.id=s.cliente_id JOIN usuarios u ON u.id=c.usuario_id WHERE u.liftonic_id=$1 AND s.estado='planificada'`,[studentId]),
    query(`SELECT c.pausas FROM fit_clientes c JOIN usuarios u ON u.id=c.usuario_id WHERE u.liftonic_id=$1`,[studentId])
  ]);
  const hoy = getTodayInTZ('America/Argentina/Buenos_Aires');
  const periodos: {desde:string;hasta:string}[] = pausas.rows[0]?.pausas || [];
  const enPausa = (dia:string) => periodos.some(p=>p.desde<=dia && dia<=p.hasta);
  const exigibles = schedule.rows.filter(s=>s.hecha || (s.fecha ? !enPausa(s.fecha) : !s.inicio_semana || !Array.from({length:7},(_,i)=>addDays(s.inicio_semana,i)).every(enPausa)));
  const semanas = new Set(schedule.rows.filter(s=>s.fecha && enPausa(s.fecha)).map(s=>lunesDe(s.fecha)));
  for (const s of exigibles) if (s.fecha) semanas.delete(lunesDe(s.fecha));
  const fechas = dates.rows.map(r=>r.d).filter(Boolean);
  const primera = fechas.slice().sort()[0];
  if (primera) for (let semana=lunesDe(primera);semana<=hoy;semana=addDays(semana,7)) {
    if (Array.from({length:7},(_,i)=>addDays(semana,i)).every(enPausa)) semanas.add(semana);
  }
  return {...attendanceSummary(fechas,exigibles.length,hoy,semanas),plannedDates:planned.rows.map(r=>r.d)};
}
