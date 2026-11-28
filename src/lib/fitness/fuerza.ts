// 1RM estimado. Si hay RIR, las repeticiones "al fallo" son reps + RIR: 100 kg × 5 @RIR2 equivale
// a haber llegado a 7 repeticiones. Brzycki es más fiel hasta ~10 reps y Epley por encima; más
// allá de 30 ninguna fórmula dice algo útil, así que no se estima.
export function rm1(kg: number, reps: number, rir?: number | null): number | null {
  const alFallo = reps + (rir && rir > 0 ? rir : 0)
  if (!(kg > 0) || !(reps > 0) || alFallo > 30) return null
  if (alFallo === 1) return kg
  const v = alFallo <= 10 ? kg * 36 / (37 - alFallo) : kg * (1 + alFallo / 30)
  return Math.round(v * 10) / 10
}
export const epley = (kg: number, reps: number) => kg * (1 + reps / 30)
export const brzycki = (kg: number, reps: number) => reps >= 37 ? NaN : kg * 36 / (37 - reps)
