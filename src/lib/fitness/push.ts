import { sendPushToUser as send } from '@/lib/push';
import { getDb } from './sql';
type Sql = ReturnType<typeof getDb>;
export async function sendPushToUser(sql: Sql, id: number, payload: { title: string; body: string; url?: string; tag?: string; [key: string]: unknown }, options?: { TTL?: number; urgency?: string }) {
  const [account] = await sql`SELECT liftonic_id FROM usuarios WHERE id=${id}`;
  if (account?.liftonic_id) await send(account.liftonic_id, { ...payload, kind: 'info' }, options?.TTL ?? 3600);
}
export async function wasAlreadySent(sql: Sql, id: number, type: string, date: string) { return (await sql`SELECT 1 FROM notification_log WHERE usuario_id=${id} AND tipo=${type} AND fecha=${date}::date`).length > 0; }
export async function markAsSent(sql: Sql, id: number, type: string, date: string) { await sql`INSERT INTO notification_log(usuario_id,tipo,fecha) VALUES(${id},${type},${date}::date) ON CONFLICT DO NOTHING`; }
