import { asistenciaAlumno } from '@/lib/fit/asistenciaDb';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query } from '@/lib/db';

export async function GET(request: Request, context: any) {
  try {
    const params = await context.params;
    const studentId = params?.id || context.params.id;
    const session = await getServerSession(authOptions);
    if (!session || (session.user as any).role !== 'PROFESSOR') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }

    const professorId = (session.user as any).id;

    // Verificar que el alumno pertenece a este profesor
    const checkRes = await query('SELECT id FROM users WHERE id = $1 AND professor_id = $2', [studentId, professorId]);
    if (checkRes.rows.length === 0) {
      return NextResponse.json({ error: 'Alumno no encontrado o no autorizado' }, { status: 403 });
    }

    return NextResponse.json(await asistenciaAlumno(studentId));
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}
