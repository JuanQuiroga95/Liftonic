import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { syncAccounts } from '@/lib/fitness/setup';
import { query } from '@/lib/db';

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user as any).role !== 'ALUMNO') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }

    const userId = (session.user as any).id;
    
    // Get the most recent routine
    const routineRes = await query(`
      SELECT id, title, start_date, end_date 
      FROM routines 
      WHERE student_id = $1 
      ORDER BY created_at DESC LIMIT 1
    `, [userId]);

    if (routineRes.rows.length === 0) {
      return NextResponse.json(null);
    }

    const routine = routineRes.rows[0];
    const account = await syncAccounts(userId);
    routine.userId = account.id;
    const meta = await query(`SELECT x.liftonic_id AS id,x.nombre AS name,x.grupo_muscular_principal AS grupo,x.patron,x.equipamiento,x.unilateral,e.assisted
      FROM fit_ejercicios x JOIN exercises e ON e.id=x.liftonic_id WHERE x.profe_id IS NULL ORDER BY x.nombre`);
    routine.catalogo = meta.rows;
    const peso = await query(`SELECT COALESCE((SELECT v.peso_kg FROM fit_evaluaciones v JOIN fit_clientes c ON c.id=v.cliente_id WHERE c.usuario_id=$2 AND v.peso_kg IS NOT NULL ORDER BY v.fecha DESC,v.id DESC LIMIT 1),
      (SELECT a.current_weight FROM anamnesis a WHERE user_id=$1 AND COALESCE((to_jsonb(a)->>'is_active')::boolean,true) LIMIT 1)) AS kg`,[userId,account.id]);
    routine.peso = peso.rows[0]?.kg == null ? null : Number(peso.rows[0].kg);

    // Build the full routine object with weeks, days, and exercises
    const weeksRes = await query('SELECT * FROM routine_weeks WHERE routine_id = $1 ORDER BY week_number ASC', [routine.id]);
    
    const weeks = [];
    for (const week of weeksRes.rows) {
      const daysRes = await query('SELECT * FROM routine_days WHERE week_id = $1', [week.id]);
      const days = [];
      for (const day of daysRes.rows) {
        const exercisesRes = await query(`
          SELECT de.*, e.name as exercise_name, e.description,
            (SELECT json_agg(json_build_object('type', em.type, 'url', em.url)) 
             FROM exercise_media em WHERE em.exercise_id = e.id) as media
          FROM daily_exercises de
          JOIN exercises e ON de.exercise_id = e.id
          WHERE de.day_id = $1
          ORDER BY de.order_index ASC
        `, [day.id]);
        days.push({ ...day, exercises: exercisesRes.rows });
      }
      weeks.push({ ...week, days });
    }

    routine.weeks = weeks;

    return NextResponse.json(routine);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}
