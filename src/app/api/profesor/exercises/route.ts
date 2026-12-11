import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { ensureFitSchema } from '@/lib/fit/schema';
import { query } from '@/lib/db';

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user as any).role !== 'PROFESSOR') {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
    }

    await ensureFitSchema();
    const { name, description, variation, media, assisted } = await request.json(); // media is array of { type: 'LINK' | 'UPLOAD', url: string }

    const exerciseRes = await query(
      'INSERT INTO exercises (name, description, variation, assisted) VALUES ($1, $2, $3, COALESCE($4,false)) ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description, variation = EXCLUDED.variation, assisted = COALESCE($4,exercises.assisted) RETURNING id',
      [name, description || null, variation || null, typeof assisted === 'boolean' ? assisted : null]
    );
    const exerciseId = exerciseRes.rows[0].id;

    if (media && media.length > 0) {
      for (const item of media) {
        await query(
          'INSERT INTO exercise_media (exercise_id, type, url) VALUES ($1, $2, $3)',
          [exerciseId, item.type, item.url]
        );
      }
    }

    return NextResponse.json({ message: 'Ejercicio guardado', id: exerciseId }, { status: 201 });
  } catch (error) {
    console.error('Error in exercises:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function GET() {
  try {
    await ensureFitSchema();
    const result = await query(`
      SELECT e.id, e.name, e.description, e.variation, e.assisted, 
        json_agg(json_build_object('id', em.id, 'type', em.type, 'url', em.url)) as media
      FROM exercises e
      LEFT JOIN exercise_media em ON e.id = em.exercise_id
      GROUP BY e.id, e.name, e.description, e.variation
      ORDER BY e.name ASC
    `);
    
    return NextResponse.json(result.rows);
  } catch (error) {
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}
