import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { syncAccounts } from './setup';
export type Session = { userId: number; nombre: string; rol: string; producto: string; liftonicId: string };
export async function getSession(): Promise<Session | null> {
  const session = await getServerSession(authOptions);
  const id = (session?.user as { id?: string } | undefined)?.id;
  if (!id) return null;
  const account = await syncAccounts(id);
  return account ? { userId: account.id, nombre: account.nombre, rol: account.rol, producto: 'fitness', liftonicId: account.liftonic_id } : null;
}
export const getSessionFromRequest = (_request: unknown) => getSession();
