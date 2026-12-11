// ─── Suavizado de las trayectorias ──────────────────────────────────────────
// MediaPipe tiembla de un cuadro a otro unos píxeles. Derivar eso para sacar
// velocidad multiplica el ruido, así que antes se filtra con un pasabajos
// Butterworth de 2º orden aplicado ida y vuelta (sin desfase): es el filtro
// estándar en biomecánica, con corte en 6 Hz para movimientos con carga.

/** Completa los huecos (NaN) interpolando en línea recta; los bordes repiten el valor más cercano. */
export function rellenarHuecos(valores: number[]): number[] {
  const v = [...valores]
  const conocidos = v.map((x, i) => Number.isFinite(x) ? i : -1).filter(i => i >= 0)
  if (!conocidos.length) return v.map(() => 0)
  let k = 0
  for (let i = 0; i < v.length; i++) {
    if (Number.isFinite(v[i])) continue
    while (k < conocidos.length && conocidos[k] < i) k++
    const prev = k > 0 ? conocidos[k - 1] : undefined
    const sig = k < conocidos.length ? conocidos[k] : undefined
    if (prev === undefined) v[i] = v[sig!]
    else if (sig === undefined) v[i] = v[prev]
    else v[i] = v[prev] + (v[sig] - v[prev]) * (i - prev) / (sig - prev)
  }
  return v
}

function pasada(x: number[], b0: number, b1: number, b2: number, a1: number, a2: number): number[] {
  const y = new Array<number>(x.length)
  let x1 = x[0], x2 = x[0], y1 = x[0], y2 = x[0]
  for (let i = 0; i < x.length; i++) {
    const yi = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    x2 = x1; x1 = x[i]; y2 = y1; y1 = yi
    y[i] = yi
  }
  return y
}

/** Pasabajos Butterworth de 2º orden, ida y vuelta (fase cero). */
export function pasabajos(valores: number[], fps: number, corteHz = 6): number[] {
  const n = valores.length
  if (n < 4) return [...valores]
  const fc = Math.min(corteHz, fps * 0.45)
  const K = Math.tan(Math.PI * fc / fps)
  const norma = 1 / (1 + Math.SQRT2 * K + K * K)
  const b0 = K * K * norma, b1 = 2 * b0, b2 = b0
  const a1 = 2 * (K * K - 1) * norma, a2 = (1 - Math.SQRT2 * K + K * K) * norma
  // Se extiende la señal reflejándola en cada borde para que el filtro no
  // arranque "frío" y deforme los primeros y últimos cuadros.
  const pad = Math.min(n - 1, Math.ceil(fps / fc) * 2)
  const ini = Array.from({ length: pad }, (_, i) => 2 * valores[0] - valores[pad - i])
  const fin = Array.from({ length: pad }, (_, i) => 2 * valores[n - 1] - valores[n - 2 - i])
  const ext = [...ini, ...valores, ...fin]
  const ida = pasada(ext, b0, b1, b2, a1, a2)
  const vuelta = pasada(ida.reverse(), b0, b1, b2, a1, a2).reverse()
  return vuelta.slice(pad, pad + n)
}

/** Derivada por diferencias centrales (unidades por segundo). */
export function derivar(valores: number[], fps: number): number[] {
  const n = valores.length
  if (n < 2) return valores.map(() => 0)
  return valores.map((_, i) => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
    return (valores[b] - valores[a]) * fps / (b - a)
  })
}
