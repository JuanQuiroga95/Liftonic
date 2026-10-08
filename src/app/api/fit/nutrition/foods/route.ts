import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { fitUser, fitStudent, fitErrorResponse, FitError, numIn, type FitUser } from '@/lib/fit/access';
import { BASE_ALIMENTOS as BASE } from '@/lib/fit/scan';
import type { Alimento } from '@/lib/fit/nutrition';

export const dynamic = 'force-dynamic';

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// La base genérica viaja con el código (valores por 100 g); los alimentos propios los carga el profe
// o el alumno y quedan compartidos entre el profe y sus alumnos.
const BASE_NORM = BASE.map(a => normalizar(a.nombre));

async function profesorDe(user: FitUser) {
  if (user.role === 'PROFESSOR') return user.id;
  return (await fitStudent(user)).professor_id;
}

export async function GET(request: Request) {
  try {
    const user = await fitUser();
    const texto = normalizar((new URL(request.url).searchParams.get('q') || '').trim());
    if (texto.length < 2) return NextResponse.json({ foods: [] });
    const palabras = texto.split(/\s+/);

    const profe = await profesorDe(user);
    const propios = profe
      ? (await query('SELECT id, nombre, kcal::float, prot::float, carb::float, grasa::float, porciones FROM custom_foods WHERE professor_id = $1 ORDER BY nombre', [profe])).rows
          .map((r: any) => ({ ...r, id: `c${r.id}`, propio: true }))
          .filter((a: Alimento) => palabras.every(p => normalizar(a.nombre).includes(p)))
      : [];
    const base = BASE.filter((_, i) => palabras.every(p => BASE_NORM[i].includes(p)))
      .sort((a, b) => Number(!normalizar(a.nombre).startsWith(palabras[0])) - Number(!normalizar(b.nombre).startsWith(palabras[0])));

    return NextResponse.json({ foods: [...propios, ...base].slice(0, 30) });
  } catch (err) {
    return fitErrorResponse(err);
  }
}

// Alimento propio (por 100 g). Sirve para productos de marca o recetas que no están en la base.
export async function POST(request: Request) {
  try {
    const user = await fitUser();
    const profe = await profesorDe(user);
    if (!profe) throw new FitError('Necesitás tener un profe asignado para crear alimentos.', 403);
    const b = await request.json();
    const nombre = String(b.nombre || '').trim().slice(0, 200);
    if (!nombre) throw new FitError('Poné un nombre.');
    const kcal = numIn(b.kcal, 0, 900, 'Calorías'), prot = numIn(b.prot, 0, 100, 'Proteínas');
    const carb = numIn(b.carb, 0, 100, 'Carbohidratos'), grasa = numIn(b.grasa, 0, 100, 'Grasas');
    if (kcal === null || prot === null || carb === null || grasa === null) throw new FitError('Completá los cuatro valores por 100 g.');
    const gramos = numIn(b.porcion_gramos, 1, 5000, 'Porción');
    const porciones = gramos && b.porcion_nombre ? [{ descripcion: String(b.porcion_nombre).slice(0, 80), gramos }] : [];
    const res = await query(
      `INSERT INTO custom_foods (professor_id, nombre, kcal, prot, carb, grasa, porciones) VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, nombre, kcal::float, prot::float, carb::float, grasa::float, porciones`,
      [profe, nombre, kcal, prot, carb, grasa, JSON.stringify(porciones)]
    );
    return NextResponse.json({ food: { ...res.rows[0], id: `c${res.rows[0].id}`, propio: true } }, { status: 201 });
  } catch (err) {
    return fitErrorResponse(err);
  }
}
