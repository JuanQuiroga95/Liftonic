import {NextResponse} from 'next/server';
import {query} from '@/lib/db';
import {fitUser,fitErrorResponse,FitError} from '@/lib/fit/access';
import {ensureFitness} from '@/lib/fitness/setup';
import {attendanceSummary} from '@/lib/fit/progress';
import {getTodayInTZ} from '@/lib/timezones';
export async function GET(){try{
  const user=await fitUser();if(user.role!=='ALUMNO')throw new FitError('No autorizado',403);
  await ensureFitness();
  const [dates,total,planned]=await Promise.all([
    query(`SELECT to_char(performed_on,'YYYY-MM-DD') AS d FROM workout_logs WHERE student_id=$1
      UNION SELECT to_char(r.start_date+(rw.week_number-1)*7,'YYYY-MM-DD') FROM daily_exercises de
      JOIN routine_days rd ON rd.id=de.day_id JOIN routine_weeks rw ON rw.id=rd.week_id JOIN routines r ON r.id=rw.routine_id
      WHERE r.student_id=$1 AND de.actual_weight IS NOT NULL AND NOT EXISTS(SELECT 1 FROM workout_logs w WHERE w.student_id=$1 AND w.day_id=rd.id)`,[user.id]),
    query(`SELECT (SELECT count(*) FROM routine_days d JOIN routine_weeks w ON w.id=d.week_id JOIN routines r ON r.id=w.routine_id WHERE r.student_id=$1)
      +(SELECT count(*) FROM fit_sesiones s JOIN fit_clientes c ON c.id=s.cliente_id JOIN usuarios u ON u.id=c.usuario_id WHERE u.liftonic_id=$1 AND s.estado<>'salteada') AS n`,[user.id]),
    query(`SELECT to_char(date,'YYYY-MM-DD') AS d FROM planned_attendance WHERE student_id=$1 UNION SELECT s.fecha::text FROM fit_sesiones s JOIN fit_clientes c ON c.id=s.cliente_id JOIN usuarios u ON u.id=c.usuario_id WHERE u.liftonic_id=$1 AND s.estado='planificada'`,[user.id])
  ]);
  return NextResponse.json({...attendanceSummary(dates.rows.map(r=>r.d),Number(total.rows[0].n),getTodayInTZ('America/Argentina/Buenos_Aires')),plannedDates:planned.rows.map(r=>r.d)});
}catch(e){return fitErrorResponse(e);}}
