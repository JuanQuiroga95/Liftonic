// ─── Ejercicios: qué se mide y cómo se evalúa cada uno ──────────────────────
// Cada ejercicio declara qué punto hace de barra, cómo es una repetición, qué
// se muestra en la tabla "en vivo" y los controles de técnica. Para sumar un
// ejercicio alcanza con agregar una entrada acá: la pantalla no cambia.
//
// Los umbrales salen de la bibliografía y de criterios de entrenadores; no
// están validados con videos propios todavía, así que conviene ajustarlos
// cuando haya clips de referencia.

import type { Articulacion, Check, Cuadro, EjercicioId, EstadoCheck, Repeticion } from './tipos.ts'
import type { MetricasVelocidad } from './velocidad.ts'
import { maxEn, minEn } from './geometria.ts'

export interface MetricasCuadro {
  codo: number
  hombro: number
  cadera: number
  rodilla: number
  tobillo: number
  /** Inclinación del tronco (cadera→hombro) respecto de la vertical, sin signo. */
  torso: number
  /** Igual pero con signo: positiva hacia adelante, negativa si se va hacia atrás. */
  torsoSigno: number
  /** Inclinación del antebrazo (codo→muñeca) respecto de la vertical. */
  antebrazo: number
  /** Distancia horizontal de la barra a la plomada en cm (+ adelante). */
  barraPlomadaCm: number
}

export interface ContextoRep {
  rep: Repeticion
  m: MetricasCuadro[]
  c: Cuadro[]
  /** Alturas en metros (positivas hacia arriba) de cada articulación. */
  alt: Record<Articulacion, number[]>
  ppm: number
  fps: number
  adelante: number
  vel: MetricasVelocidad
}

export interface FilaLive {
  n: number | null
  nombre: string
  articulacion: Articulacion
  unidad: '°' | 'cm'
  valor: (m: MetricasCuadro, c: Cuadro, ppm: number) => number
  /** Fuera de este rango la fila (y el segmento) se pinta como alerta. */
  rango?: [number, number]
}

export interface DefEjercicio {
  id: EjercicioId
  nombre: string
  /** Cómo grabarlo. */
  grabacion: string
  /** Punto que hace de barra (para velocidad y trayectoria). */
  barra: Articulacion
  /** Punto que marca las repeticiones. */
  guia: Articulacion
  /** La repetición se aleja del reposo hacia abajo (sentadilla) o hacia arriba (peso muerto). */
  excursionBaja: boolean
  concentricaPrimero: boolean
  /** 1 si en la concéntrica la barra sube, −1 si baja. */
  dirConcentrica: 1 | -1
  plomada: 'mediopie' | 'hombro'
  /** Hacia dónde mira la persona: por la punta de los pies o por la cabeza (acostado). */
  adelante: 'pies' | 'cabeza'
  /** Punto con el que se alinea la silueta de referencia. */
  anclaFantasma: Articulacion
  tituloGrafico: string
  nombreBarra: string
  minAmplitud: number
  corteHz: number
  usaCarga: boolean
  salto?: boolean
  live: FilaLive[]
  evaluar: (x: ContextoRep) => Check[]
}

// ─── Ayudas ─────────────────────────────────────────────────────────────────

const menorEsMejor = (v: number, ok: number, aviso: number): EstadoCheck => v <= ok ? 'ok' : v <= aviso ? 'aviso' : 'alerta'
const mayorEsMejor = (v: number, ok: number, aviso: number): EstadoCheck => v >= ok ? 'ok' : v >= aviso ? 'aviso' : 'alerta'
const grados = (v: number) => `${Math.round(v)}°`
const cm = (v: number) => `${Math.round(v)} cm`
const seg = (v: number) => `${v.toFixed(1)} s`
const chk = (id: string, nombre: string, peso: number, desde: number, estado: EstadoCheck, valor: string, consejo: string): Check =>
  ({ id, nombre, peso, desde, estado, valor, consejo })
const tramo = <T,>(v: T[], a: number, b: number) => v.slice(a, b + 1)
/** El mejor valor de una métrica alrededor de un cuadro: los bordes de la repetición no son exactos. */
const mejorCerca = (m: MetricasCuadro[], f: number, radio: number, valor: (x: MetricasCuadro) => number) =>
  Math.max(...tramo(m, Math.max(0, f - radio), Math.min(m.length - 1, f + radio)).map(valor))

// Filas en vivo comunes (los números coinciden con los círculos sobre el cuerpo).
const filaCodo: FilaLive = { n: 1, nombre: 'Codo', articulacion: 'codo', unidad: '°', valor: m => m.codo }
const filaHombro: FilaLive = { n: 2, nombre: 'Hombro', articulacion: 'hombro', unidad: '°', valor: m => m.hombro }
const filaTorso = (rango?: [number, number]): FilaLive => ({ n: 3, nombre: 'Torso (vs vertical)', articulacion: 'cadera', unidad: '°', valor: m => m.torso, rango })
const filaRodilla: FilaLive = { n: 4, nombre: 'Rodilla', articulacion: 'rodilla', unidad: '°', valor: m => m.rodilla }
const filaBarra = (nombre: string, articulacion: Articulacion, rango?: [number, number]): FilaLive =>
  ({ n: 5, nombre, articulacion, unidad: 'cm', valor: m => Math.abs(m.barraPlomadaCm), rango })

// ─── Sentadilla ─────────────────────────────────────────────────────────────

const sentadilla: DefEjercicio = {
  id: 'sentadilla', nombre: 'Sentadilla',
  grabacion: 'De perfil a 90°, a la altura de la cadera, con todo el cuerpo y los pies en cuadro.',
  barra: 'hombro', guia: 'cadera', excursionBaja: true, concentricaPrimero: false, dirConcentrica: 1,
  plomada: 'mediopie', adelante: 'pies', anclaFantasma: 'tobillo',
  tituloGrafico: 'Altura de cadera', nombreBarra: 'Barra', minAmplitud: 0.12, corteHz: 6, usaCarga: true,
  live: [filaCodo, filaHombro, filaTorso([0, 50]), filaRodilla, filaBarra('Barra sobre mediopié', 'hombro', [0, 8]),
    { n: null, nombre: 'Cadera vs rodilla', articulacion: 'cadera', unidad: 'cm', valor: (_, c, ppm) => (c.cadera.y - c.rodilla.y) / ppm * 100 }],
  evaluar: ({ rep, m, c, alt, ppm, fps, vel }) => {
    const { inicio, extremo, fin } = rep
    const [ci, cf] = rep.concentrica
    const profundidad = (c[extremo].cadera.y - c[extremo].rodilla.y) / ppm * 100
    const torsoFondo = m[extremo].torso
    const desvio = Math.max(...tramo(m, inicio, fin).map(x => Math.abs(x.barraPlomadaCm)))
    const talon = (maxEn(alt.talon, inicio, fin) - alt.talon[inicio]) * 100
    const k = Math.round(ci + (cf - ci) * 0.4)
    const subida = m[k].torso - m[ci].torso
    const bloqueo = mejorCerca(m, fin, Math.round(fps * 0.3), x => Math.min(x.rodilla, x.cadera))
    return [
      chk('profundidad', 'Profundidad (cadera a la altura de la rodilla)', 3, extremo, mayorEsMejor(profundidad, -2, -10),
        profundidad >= 0 ? `${cm(profundidad)} bajo paralelo` : `${cm(-profundidad)} sobre paralelo`, 'Bajá hasta que la cadera quede a la altura de la rodilla.'),
      chk('torso', 'Torso erguido en el fondo', 2, extremo, menorEsMejor(torsoFondo, 45, 55), grados(torsoFondo), 'El pecho se fue hacia adelante en el fondo: mantenelo más erguido.'),
      chk('barra', 'Barra sobre el mediopié', 2, fin, menorEsMejor(desvio, 8, 12), `${cm(desvio)} máx.`, 'La barra se alejó de la mitad del pie: mantené el peso en el medio del pie.'),
      chk('talones', 'Talones apoyados', 1, fin, menorEsMejor(talon, 2, 4), cm(Math.max(0, talon)), 'Se despegaron los talones: apoyá todo el pie durante la bajada.'),
      chk('subida', 'Cadera y pecho suben juntos', 2, k, menorEsMejor(subida, 8, 15), `${subida > 0 ? '+' : ''}${grados(subida)}`, 'Al subir se levantó primero la cadera: que cadera y pecho suban juntos.'),
      chk('bloqueo', 'Extensión completa arriba', 1, fin, mayorEsMejor(bloqueo, 165, 155), grados(bloqueo), 'Terminá cada repetición extendiendo del todo caderas y rodillas.'),
      chk('descenso', 'Descenso controlado', 1, extremo, mayorEsMejor(vel.tExcentrica, 0.8, 0.5), seg(vel.tExcentrica), 'Bajaste muy rápido: controlá la bajada (1 a 2 segundos).'),
    ]
  },
}

// ─── Peso muerto ────────────────────────────────────────────────────────────

const pesoMuerto: DefEjercicio = {
  id: 'peso_muerto', nombre: 'Peso muerto',
  grabacion: 'De perfil a 90°, a la altura de la cadera, con la barra y los pies en cuadro.',
  barra: 'muneca', guia: 'muneca', excursionBaja: false, concentricaPrimero: true, dirConcentrica: 1,
  plomada: 'mediopie', adelante: 'pies', anclaFantasma: 'tobillo',
  tituloGrafico: 'Altura de barra', nombreBarra: 'Barra', minAmplitud: 0.2, corteHz: 6, usaCarga: true,
  live: [filaCodo, filaHombro, filaTorso(), filaRodilla, filaBarra('Barra sobre mediopié', 'muneca', [0, 8]),
    { n: null, nombre: 'Cadera', articulacion: 'cadera', unidad: '°', valor: m => m.cadera }],
  evaluar: ({ rep, m, c, ppm, fps, adelante, vel }) => {
    const { inicio, extremo } = rep
    const [ci, cf] = rep.concentrica
    const pegada = Math.max(...tramo(m, ci, cf).map(x => Math.abs(x.barraPlomadaCm)))
    const hombros = (c[inicio].hombro.x - c[inicio].muneca.x) * adelante / ppm * 100
    const k = Math.round(ci + (cf - ci) * 0.4)
    const salida = m[k].torso - m[ci].torso
    const bloqueo = mejorCerca(m, extremo, Math.round(fps * 0.3), x => Math.min(x.cadera, x.rodilla))
    const atras = Math.max(0, -m[extremo].torsoSigno)
    return [
      chk('pegada', 'Barra pegada a las piernas', 3, cf, menorEsMejor(pegada, 6, 10), `${cm(pegada)} máx.`, 'La barra se separó del cuerpo: llevala pegada a las piernas todo el recorrido.'),
      chk('salida', 'Cadera y hombros suben juntos', 3, k, menorEsMejor(salida, 5, 12), `${salida > 0 ? '+' : ''}${grados(salida)}`, 'La cadera subió antes que los hombros al despegar: empujá el piso con las piernas y subí todo junto.'),
      chk('hombros', 'Hombros sobre la barra al inicio', 1, inicio, mayorEsMejor(hombros, 0, -4), cm(hombros), 'Arrancá con los hombros apenas por delante de la barra.'),
      chk('bloqueo', 'Bloqueo completo arriba', 2, extremo, mayorEsMejor(bloqueo, 170, 160), grados(bloqueo), 'Terminá parado del todo: cadera y rodillas extendidas.'),
      chk('hiperextension', 'Sin tirarse hacia atrás arriba', 1, extremo, menorEsMejor(atras, 5, 10), grados(atras), 'Arriba no tires los hombros hacia atrás: alcanza con quedar derecho.'),
      chk('descenso', 'Bajada controlada', 1, rep.fin, mayorEsMejor(vel.tExcentrica, 0.6, 0.35), seg(vel.tExcentrica), 'Bajá la barra con control, sin soltarla.'),
    ]
  },
}

// ─── Press de banca (plano e inclinado) ─────────────────────────────────────

const evaluarBanca = ({ rep, m, c, alt, ppm, fps, vel }: ContextoRep): Check[] => {
  const { inicio, extremo, fin } = rep
  const codoFondo = m[extremo].codo
  const bloqueo = mejorCerca(m, fin, Math.round(fps * 0.3), x => x.codo)
  const antebrazo = m[extremo].antebrazo
  const sobreHombro = Math.abs(c[fin].muneca.x - c[fin].hombro.x) / ppm * 100
  const gluteos = (maxEn(alt.cadera, inicio, fin) - alt.cadera[inicio]) * 100
  return [
    chk('recorrido', 'Barra hasta el pecho', 3, extremo, menorEsMejor(codoFondo, 95, 110), grados(codoFondo), 'Bajá la barra hasta tocar el pecho.'),
    chk('antebrazo', 'Antebrazo vertical en el fondo', 2, extremo, menorEsMejor(antebrazo, 15, 25), grados(antebrazo), 'En el fondo, la muñeca justo encima del codo (antebrazo vertical).'),
    chk('gluteos', 'Glúteos apoyados en el banco', 2, fin, menorEsMejor(gluteos, 2, 4), cm(Math.max(0, gluteos)), 'Se levantó la cola del banco al empujar: mantené los glúteos apoyados.'),
    chk('bloqueo', 'Brazos extendidos arriba', 1, fin, mayorEsMejor(bloqueo, 160, 150), grados(bloqueo), 'Extendé del todo los brazos arriba.'),
    chk('sobre_hombro', 'Barra sobre los hombros arriba', 1, fin, menorEsMejor(sobreHombro, 6, 10), cm(sobreHombro), 'Terminá cada repetición con la barra sobre los hombros.'),
    chk('descenso', 'Bajada controlada', 1, extremo, mayorEsMejor(vel.tExcentrica, 0.8, 0.5), seg(vel.tExcentrica), 'Bajá la barra más lento y sin rebotar en el pecho.'),
  ]
}

const banca = (id: 'press_banca' | 'press_inclinado', nombre: string): DefEjercicio => ({
  id, nombre,
  grabacion: 'De perfil a 90°, a la altura del banco, con la barra, los brazos y la cadera en cuadro.',
  barra: 'muneca', guia: 'muneca', excursionBaja: true, concentricaPrimero: false, dirConcentrica: 1,
  plomada: 'hombro', adelante: 'cabeza', anclaFantasma: 'hombro',
  tituloGrafico: 'Altura de barra vs. hombro', nombreBarra: 'Barra', minAmplitud: 0.12, corteHz: 6, usaCarga: true,
  live: [filaCodo, filaHombro, filaTorso(), filaRodilla, filaBarra('Barra vs. hombro', 'muneca'),
    { n: null, nombre: 'Antebrazo (vs vertical)', articulacion: 'codo', unidad: '°', valor: m => m.antebrazo, rango: [0, 25] }],
  evaluar: evaluarBanca,
})

// ─── Jalón al pecho ─────────────────────────────────────────────────────────

const jalon: DefEjercicio = {
  id: 'jalon_pecho', nombre: 'Jalón al pecho',
  grabacion: 'De perfil a 90°, con la barra arriba, los brazos y el tronco en cuadro.',
  barra: 'muneca', guia: 'muneca', excursionBaja: true, concentricaPrimero: true, dirConcentrica: -1,
  plomada: 'hombro', adelante: 'pies', anclaFantasma: 'cadera',
  tituloGrafico: 'Altura de barra vs. hombro', nombreBarra: 'Barra', minAmplitud: 0.15, corteHz: 6, usaCarga: true,
  live: [filaCodo, filaHombro, filaTorso([0, 35]), filaRodilla, filaBarra('Barra vs. hombro', 'muneca'),
    { n: null, nombre: 'Barra sobre el hombro (altura)', articulacion: 'muneca', unidad: 'cm', valor: (_, c, ppm) => (c.hombro.y - c.muneca.y) / ppm * 100 }],
  evaluar: ({ rep, m, alt, fps, vel }) => {
    const { inicio, extremo, fin } = rep
    const extension = mejorCerca(m, inicio, Math.round(fps * 0.3), x => x.codo)
    const alPecho = (alt.muneca[extremo] - alt.hombro[extremo]) * 100
    const signos = tramo(m, inicio, fin).map(x => x.torsoSigno)
    const balanceo = Math.max(...signos) - Math.min(...signos)
    const atras = Math.max(0, -Math.min(...signos))
    const codos = (alt.hombro[extremo] - alt.codo[extremo]) * 100
    return [
      chk('pecho', 'Barra hasta el pecho', 3, extremo, menorEsMejor(alPecho, 10, 20), alPecho <= 0 ? 'a la altura del pecho' : `${cm(alPecho)} sobre el hombro`, 'Llevá la barra hasta la parte alta del pecho.'),
      chk('balanceo', 'Torso estable', 2, fin, menorEsMejor(balanceo, 12, 20), grados(balanceo), 'No balancees el torso: el movimiento lo hacen los brazos y la espalda.'),
      chk('retorno', 'Subida controlada', 2, fin, mayorEsMejor(vel.tExcentrica, 1, 0.6), seg(vel.tExcentrica), 'Dejá subir la barra controlando, sin que te tire de los brazos.'),
      chk('extension', 'Brazos estirados arriba', 1, inicio, mayorEsMejor(extension, 150, 135), grados(extension), 'Estirá los brazos arriba en cada repetición.'),
      chk('inclinacion', 'Inclinación hacia atrás moderada', 1, extremo, menorEsMejor(atras, 30, 40), grados(atras), 'Inclinate apenas hacia atrás (15° a 20°), no te acuestes.'),
      chk('codos', 'Codos abajo, cerca del cuerpo', 1, extremo, mayorEsMejor(codos, 5, 0), cm(codos), 'Llevá los codos hacia abajo y atrás, cerca del cuerpo.'),
    ]
  },
}

// ─── Salto con contramovimiento (CMJ) ───────────────────────────────────────

const cmj: DefEjercicio = {
  id: 'cmj', nombre: 'Salto CMJ',
  grabacion: 'De perfil a 90°, con todo el cuerpo y espacio arriba para el salto. Si el celular graba en cámara lenta (60 fps o más), mejor.',
  barra: 'cadera', guia: 'cadera', excursionBaja: true, concentricaPrimero: false, dirConcentrica: 1,
  plomada: 'mediopie', adelante: 'pies', anclaFantasma: 'tobillo',
  tituloGrafico: 'Altura de cadera', nombreBarra: 'Cadera', minAmplitud: 0.1, corteHz: 12, usaCarga: false, salto: true,
  live: [filaCodo, filaHombro, filaTorso([0, 50]), filaRodilla,
    { n: 5, nombre: 'Tobillo', articulacion: 'tobillo', unidad: '°', valor: m => m.tobillo },
    { n: null, nombre: 'Cadera', articulacion: 'cadera', unidad: '°', valor: m => m.cadera }],
  evaluar: ({ rep, m, alt, fps }) => {
    const { inicio, extremo } = rep
    const [despegue, aterrizaje] = rep.vuelo ?? [rep.fin, rep.fin]
    const d = Math.max(extremo, despegue - 1)
    const profundidad = (alt.cadera[inicio] - alt.cadera[extremo]) * 100
    const torso = m[extremo].torso
    const rodillaDespegue = m[d].rodilla
    const caderaDespegue = m[d].cadera
    const finAmortiguacion = Math.min(m.length - 1, aterrizaje + Math.round(fps * 0.4))
    const amortigua = minEn(m.map(x => x.rodilla), aterrizaje, finAmortiguacion)
    return [
      chk('contramovimiento', 'Contramovimiento suficiente', 2, extremo, profundidad > 50 ? 'aviso' : mayorEsMejor(profundidad, 15, 10), cm(profundidad), 'Hacé un contramovimiento más profundo (bajá unos 20 a 40 cm) antes de saltar.'),
      chk('extension', 'Rodillas extendidas al despegar', 2, despegue, mayorEsMejor(rodillaDespegue, 165, 155), grados(rodillaDespegue), 'Extendé del todo rodillas y tobillos al despegar.'),
      chk('cadera', 'Cadera extendida al despegar', 1, despegue, mayorEsMejor(caderaDespegue, 165, 155), grados(caderaDespegue), 'Empujá la cadera hasta quedar recto en el aire.'),
      chk('aterrizaje', 'Aterrizaje amortiguado', 2, finAmortiguacion, menorEsMejor(amortigua, 150, 165), grados(amortigua), 'Aterrizá flexionando rodillas y cadera para amortiguar.'),
      chk('torso', 'Pecho erguido en el contramovimiento', 1, extremo, menorEsMejor(torso, 45, 55), grados(torso), 'En el contramovimiento el pecho se fue hacia adelante: bajá con el torso más erguido.'),
    ]
  },
}

export const EJERCICIOS: Record<EjercicioId, DefEjercicio> = {
  sentadilla,
  peso_muerto: pesoMuerto,
  press_banca: banca('press_banca', 'Press de banca plano'),
  press_inclinado: banca('press_inclinado', 'Press de banca inclinado'),
  jalon_pecho: jalon,
  cmj,
}

export const LISTA_EJERCICIOS = Object.values(EJERCICIOS)

export const esEjercicio = (id: unknown): id is EjercicioId => typeof id === 'string' && Object.hasOwn(EJERCICIOS, id)
