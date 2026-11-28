// Un catálogo separado permite agregar planes sin cambiar los planes de los clubes.
// Cada plan dice qué funciones incluye: las pantallas y las APIs se limitan solas.
// El plan es del profe; sus clientes ven lo que incluye el plan de su profe.
//
// La división en planes arranca APAGADA: mientras tanto todos los profes tienen todo, sin
// importar el plan asignado. Master la enciende desde su panel (fit_config.planes_divididos)
// cuando se defina cómo cobrarla; recién ahí Básico deja de ver lo de Premium.
export type FuncionFit =
  | 'nutricion'      // plan alimentario del profe, plantillas y lista de compras
  | 'contador'       // el cliente registra lo que come y ve calorías y macros contra el plan
  | 'ia_fotos'       // escanear el plato con IA
  | 'ia_texto'       // registrar escribiendo o dictando, y la IA lo arma
  | 'objetivos_dia'  // objetivos distintos para días de entrenamiento y de descanso
  | 'score'          // score nutricional diario y tips contra el plan
  | 'grasa'          // % graso calculado desde los perímetros

type Plan = { nombre: string; maxClientes: number | null; funciones: readonly FuncionFit[]; legado?: boolean }
const PREMIUM: readonly FuncionFit[] = ['nutricion', 'contador', 'ia_fotos', 'ia_texto', 'objetivos_dia', 'score', 'grasa']
export const PLANES_FIT: Record<string, Plan> = {
  fit_basico: { nombre: 'Básico', maxClientes: null, funciones: ['nutricion'] },
  fit_premium: { nombre: 'Premium', maxClientes: null, funciones: PREMIUM },
  // Plan de antes de tener catálogo: la migración pasa a esos profes a Básico.
  fit_unico: { nombre: 'Básico (plan anterior)', maxClientes: null, funciones: ['nutricion'], legado: true },
}
export const PLAN_FIT_INICIAL = 'fit_basico'
export function esPlanFit(plan: unknown): plan is string {
  return typeof plan === 'string' && Object.hasOwn(PLANES_FIT, plan)
}
export const TODAS_FUNCIONES_FIT = PREMIUM
export function planIncluye(plan: unknown, funcion: FuncionFit, divididos = true): boolean {
  if (!divididos) return true
  return esPlanFit(plan) && PLANES_FIT[plan].funciones.includes(funcion)
}
export function funcionesDe(plan: unknown, divididos = true): FuncionFit[] {
  if (!divididos) return [...PREMIUM]
  return esPlanFit(plan) ? [...PLANES_FIT[plan].funciones] : []
}

// Lo que se muestra en el aviso de Premium, en el orden en que más pesa.
export const BENEFICIOS_PREMIUM: { icono: string; titulo: string; texto: string }[] = [
  { icono: '📸', titulo: 'Escaneo del plato con IA', texto: 'Una foto y la IA estima alimentos, porciones y macros.' },
  { icono: '🎙️', titulo: 'Registro escribiendo o hablando', texto: '“Dos huevos y una tostada con palta”: la IA lo arma sola.' },
  { icono: '🔥', titulo: 'Contador de calorías y macros', texto: 'Lo que come el cliente contra el plan del profe, día por día.' },
  { icono: '🏋️', titulo: 'Objetivos por día de entrenamiento', texto: 'Más carbohidratos los días que entrena, menos los de descanso.' },
  { icono: '⭐', titulo: 'Score nutricional y tips', texto: 'Un puntaje diario y qué le falta para cumplir el plan.' },
  { icono: '📏', titulo: '% graso desde las medidas', texto: 'Calculado con los perímetros, sin plicómetro.' },
]
