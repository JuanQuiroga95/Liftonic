import { NextResponse } from 'next/server';
import { fitUser, fitStudent, fitErrorResponse, FitError } from '@/lib/fit/access';
import { syncAccounts } from '@/lib/fitness/setup';
import { query } from '@/lib/db';

export async function GET(request: Request) {
  try {
    const user = await fitUser();
    const account = await syncAccounts(user.id);
    if (!account) throw new FitError('Cuenta no encontrada', 404);
    const requested = new URL(request.url).searchParams.get('student_id');
    let clientId: number | undefined;
    let name = user.name;
    if (user.role === 'ALUMNO' || requested) {
      const student = await fitStudent(user, requested);
      name = student.name;
      const { rows } = await query('SELECT c.id FROM fit_clientes c JOIN usuarios u ON u.id=c.usuario_id WHERE u.liftonic_id=$1', [student.id]);
      if (!rows[0]) throw new FitError('Alumno no encontrado', 404);
      clientId = rows[0].id;
    }
    return NextResponse.json({ userId: account.id, clientId, name, role: user.role });
  } catch (error) { return fitErrorResponse(error); }
}
