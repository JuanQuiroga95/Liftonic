export async function fitApi<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api/fitness/${path}`, {
    method, cache: 'no-store', headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'No se pudo completar la solicitud.')
  return data
}
export const mensajeError = (e: unknown) => e instanceof Error ? e.message : 'No se pudo completar.'
