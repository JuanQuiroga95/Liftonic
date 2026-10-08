import { NextResponse } from 'next/server';
import { ensureFitSchema } from '@/lib/fit/schema';

export async function GET() {
  try {
    // Historial de entrenos, bienestar, chat, hábitos, nutrición y escaneo con IA.
    // Las APIs nuevas lo crean solas la primera vez; esta ruta sirve para forzarlo.
    await ensureFitSchema();
    return NextResponse.json({ message: 'Migracion fitness completada: historial, bienestar, chat, habitos, nutricion y escaneo con IA.' });
  } catch (error: any) {
    console.error('Migration fitness error:', error);
    return NextResponse.json({ error: 'Error ejecutando migracion fitness', details: error.message }, { status: 500 });
  }
}
