export type SesionFit = { userId: number; rol: string; producto?: string }
export type ClienteFit = { id: number; usuario_id: number; profe_id: number; activo: boolean }
export type BuscarCliente = (id: number) => Promise<ClienteFit | null>

export class AccesoFitError extends Error {
  status = 403
  constructor() { super('No autorizado') }
}

export async function profeDeCliente(clienteId: number, buscar: BuscarCliente): Promise<number | null> {
  if (!Number.isSafeInteger(clienteId) || clienteId < 1) return null
  const cliente = await buscar(clienteId)
  return cliente?.activo ? cliente.profe_id : null
}

// El lector se inyecta para probar cruces de cuentas sin depender de una base real.
export async function exigirClienteDelProfe(s: SesionFit | null, clienteId: number, buscar: BuscarCliente, incluirInactivos = false): Promise<ClienteFit> {
  if (!s || s.producto !== 'fitness' || !['profe_fit', 'cliente_fit'].includes(s.rol)
    || !Number.isSafeInteger(clienteId) || clienteId < 1) throw new AccesoFitError()
  const cliente = await buscar(clienteId)
  if (!cliente || (!cliente.activo && !(incluirInactivos && s.rol === 'profe_fit')) || (s.rol === 'profe_fit' ? cliente.profe_id !== s.userId : cliente.usuario_id !== s.userId)) {
    throw new AccesoFitError()
  }
  return cliente
}
