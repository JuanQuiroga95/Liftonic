import { pool } from '@/lib/db';
import type { PoolClient } from 'pg';

// Lazy tagged queries preserve the source module's transaction semantics: constructing
// a transaction must never execute its individual statements outside that transaction.
export class SqlQuery implements PromiseLike<any[]> {
  constructor(public text: string, public values: unknown[]) {}
  private result?: Promise<any[]>;
  run(client?: PoolClient): Promise<any[]> {
    if (client) return client.query(this.text, this.values).then(r => r.rows);
    return this.result ??= pool.query(this.text, this.values).then(r => r.rows);
  }
  then<T = any[], E = never>(ok?: ((rows: any[]) => T | PromiseLike<T>) | null, fail?: ((e: any) => E | PromiseLike<E>) | null): Promise<T | E> { return this.run().then(ok, fail); }
  catch<T = never>(fail: (e: any) => T | PromiseLike<T>) { return this.run().catch(fail); }
}
export function getDb() {
  const sql = (parts: TemplateStringsArray | string, ...values: any[]) => typeof parts === 'string'
    ? new SqlQuery(parts, values[0] || [])
    : new SqlQuery(parts.reduce((s, p, i) => s + (i ? `$${i}` : '') + p, ''), values);
  sql.query = (text: string, values: unknown[] = []) => new SqlQuery(text, values);
  sql.transaction = async (queries: SqlQuery[]) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const rows = [];
      for (const q of queries) rows.push(await q.run(client));
      await client.query('COMMIT');
      return rows;
    } catch (e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release(); }
  };
  return sql;
}
