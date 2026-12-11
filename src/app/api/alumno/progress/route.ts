import { NextResponse } from 'next/server';
import { fitUser, fitErrorResponse, FitError } from '@/lib/fit/access';
import { asistenciaAlumno } from '@/lib/fit/asistenciaDb';
export async function GET() {
  try {
    const user = await fitUser();
    if (user.role !== 'ALUMNO') throw new FitError('No autorizado',403);
    return NextResponse.json(await asistenciaAlumno(user.id));
  } catch (e) { return fitErrorResponse(e); }
}
