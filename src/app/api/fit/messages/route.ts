import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { fitUser, fitStudent, fitErrorResponse, FitError } from '@/lib/fit/access';
import { sendPushToUser } from '@/lib/push';

export const dynamic = 'force-dynamic';

// Chat privado entre el alumno y su profe. Una conversación por alumno.
// - ?unread=1 → mensajes sin leer (alumno: total; profe: por alumno).
// - si no → los últimos 100 mensajes; al abrirlos se marcan como leídos.
export async function GET(request: Request) {
  try {
    const user = await fitUser();
    const q = new URL(request.url).searchParams;

    if (q.get('unread')) {
      if (user.role === 'PROFESSOR') {
        const res = await query(
          `SELECT m.student_id, COUNT(*)::int AS n FROM chat_messages m
           JOIN users u ON u.id = m.student_id
           WHERE u.professor_id = $1 AND m.author_id <> $1 AND m.read_at IS NULL
           GROUP BY m.student_id`,
          [user.id]
        );
        const byStudent = Object.fromEntries(res.rows.map((r: any) => [r.student_id, r.n]));
        return NextResponse.json({ total: res.rows.reduce((s: number, r: any) => s + r.n, 0), byStudent });
      }
      const res = await query(
        'SELECT COUNT(*)::int AS n FROM chat_messages WHERE student_id = $1 AND author_id <> $1 AND read_at IS NULL',
        [user.id]
      );
      return NextResponse.json({ total: res.rows[0]?.n || 0 });
    }

    const student = await fitStudent(user, q.get('student_id'));
    const res = await query(
      `SELECT m.id, m.text, m.created_at, m.read_at, m.author_id = $2 AS own, u.name AS author_name
       FROM chat_messages m JOIN users u ON u.id = m.author_id
       WHERE m.student_id = $1 ORDER BY m.id DESC LIMIT 100`,
      [student.id, user.id]
    );
    await query(
      'UPDATE chat_messages SET read_at = NOW() WHERE student_id = $1 AND author_id <> $2 AND read_at IS NULL',
      [student.id, user.id]
    );
    return NextResponse.json({ messages: res.rows.reverse() });
  } catch (err) {
    return fitErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await fitUser();
    const body = await request.json();
    const student = await fitStudent(user, body.student_id);
    const text = String(body.text || '').trim().slice(0, 2000);
    if (!text) throw new FitError('El mensaje está vacío.');

    await query('INSERT INTO chat_messages (student_id, author_id, text) VALUES ($1, $2, $3)', [student.id, user.id, text]);

    // Aviso al otro lado de la conversación
    const recipient = user.role === 'ALUMNO' ? student.professor_id : student.id;
    if (recipient) {
      await sendPushToUser(recipient, {
        kind: 'info',
        title: `💬 ${user.name || 'Nuevo mensaje'}`,
        body: text.length > 120 ? `${text.slice(0, 117)}…` : text,
        tag: `chat-${student.id}`,
        url: user.role === 'ALUMNO' ? `/dashboard/profesor/alumno/${student.id}?tab=chat` : '/dashboard/alumno?tab=chat',
      }, 86400).catch(e => console.error('[fit/messages] push', e));
    }

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return fitErrorResponse(err);
  }
}
