// ─── Análisis de técnica por video: tipos compartidos ───────────────────────
// Todo el análisis corre en el navegador: MediaPipe detecta los 33 puntos del
// cuerpo cuadro a cuadro y este módulo (TypeScript puro, sin React) arma las
// repeticiones, la velocidad de la barra y los controles de técnica.
//
// Coordenadas en píxeles de la imagen original, con la y hacia abajo (como el
// video). Las alturas en metros se calculan aparte con la y hacia arriba.

/** Articulaciones del lado del cuerpo que mira a la cámara. */
export const ARTICULACIONES = ['oreja', 'hombro', 'codo', 'muneca', 'cadera', 'rodilla', 'tobillo', 'talon', 'pie'] as const
export type Articulacion = typeof ARTICULACIONES[number]

/** Índices de MediaPipe Pose para cada articulación: [izquierda, derecha]. */
export const INDICES_MEDIAPIPE: Record<Articulacion, [number, number]> = {
  oreja: [7, 8], hombro: [11, 12], codo: [13, 14], muneca: [15, 16], cadera: [23, 24],
  rodilla: [25, 26], tobillo: [27, 28], talon: [29, 30], pie: [31, 32],
}

export type Lado = 'izq' | 'der'

export interface Punto { x: number; y: number }
export type Cuadro = Record<Articulacion, Punto>

/** Un punto de MediaPipe: x/y normalizados 0–1 y visibilidad 0–1. */
export interface PuntoCrudo { x: number; y: number; visibility?: number }

/** Lo que sale del extractor: los 33 puntos de cada cuadro, o null si no vio a nadie. */
export interface PosesCrudas {
  fps: number
  ancho: number
  alto: number
  duracionMs: number
  cuadros: (PuntoCrudo[] | null)[]
}

/** La serie lista para analizar: un lado, en píxeles, suavizada y sin huecos. */
export interface Serie {
  fps: number
  ancho: number
  alto: number
  lado: Lado
  cuadros: Cuadro[]
}

export type EjercicioId = 'sentadilla' | 'peso_muerto' | 'press_banca' | 'press_inclinado' | 'jalon_pecho' | 'cmj'

export type EstadoCheck = 'ok' | 'aviso' | 'alerta'

export interface Check {
  id: string
  nombre: string
  estado: EstadoCheck
  /** Lo medido, ya formateado: "4 cm bajo paralelo", "168°". */
  valor: string
  /** Cuánto pesa en el puntaje de la repetición. */
  peso: number
  /** La indicación concreta si no está ok. */
  consejo: string
  /** Desde qué cuadro se puede evaluar (antes, la pantalla muestra "esperando"). */
  desde: number
}

export interface Repeticion {
  n: number
  inicio: number
  /** Punto más lejos de la posición de reposo (el fondo en sentadilla, arriba en peso muerto). */
  extremo: number
  fin: number
  /** Cuadros de la fase concéntrica y excéntrica: [desde, hasta]. */
  concentrica: [number, number]
  excentrica: [number, number]
  /** Salto: cuadros de despegue y aterrizaje. */
  vuelo?: [number, number]
}

export interface ResultadoRep extends Repeticion {
  /** m/s, en la dirección de la concéntrica (siempre positivas). */
  velPico: number
  velMedia: number
  velPropulsiva: number
  tConcentrica: number
  tExcentrica: number
  /** Recorrido de la barra en la repetición, en metros. */
  recorrido: number
  /** Pérdida contra la repetición de referencia, en % (0 en la referencia). */
  perdidaPct: number
  puntaje: number
  checks: Check[]
  consejo: string
  /** Salto: altura (m), tiempo de vuelo (s) y profundidad del contramovimiento (m). */
  salto?: { altura: number; vuelo: number; profundidad: number }
}
