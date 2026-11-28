import { test } from 'node:test'
import assert from 'node:assert/strict'
import { exigirClienteDelProfe, profeDeCliente, AccesoFitError } from './acceso.ts'

const cliente = { id: 9, usuario_id: 30, profe_id: 20, activo: true }
const buscar = async (id: number) => id === 9 ? cliente : null
test('cada profe accede solamente a sus clientes', async () => {
  assert.equal(await profeDeCliente(9, buscar), 20)
  assert.equal(await exigirClienteDelProfe({ userId: 20, rol: 'profe_fit', producto: 'fitness' }, 9, buscar), cliente)
  await assert.rejects(exigirClienteDelProfe({ userId: 21, rol: 'profe_fit', producto: 'fitness' }, 9, buscar), AccesoFitError)
})
test('un cliente solo accede a sí mismo y no alcanza con conocer el id', async () => {
  assert.equal(await exigirClienteDelProfe({ userId: 30, rol: 'cliente_fit', producto: 'fitness' }, 9, buscar), cliente)
  await assert.rejects(exigirClienteDelProfe({ userId: 31, rol: 'cliente_fit', producto: 'fitness' }, 9, buscar), AccesoFitError)
})
test('no hay acceso por rol de fútbol, master, producto incorrecto ni cuenta inactiva', async () => {
  for (const rol of ['admin', 'jugador', 'fisio', 'master_admin', 'gym_admin']) {
    await assert.rejects(exigirClienteDelProfe({ userId: 20, rol, producto: 'fitness' }, 9, buscar), AccesoFitError)
  }
  await assert.rejects(exigirClienteDelProfe({ userId: 20, rol: 'profe_fit', producto: 'deporte' }, 9, buscar), AccesoFitError)
  await assert.rejects(exigirClienteDelProfe({ userId: 20, rol: 'profe_fit', producto: 'fitness' }, 9, async () => ({ ...cliente, activo: false })), AccesoFitError)
  assert.equal(await profeDeCliente(9, async () => ({ ...cliente, activo: false })), null)
})
test('ids inválidos y clientes inexistentes no revelan datos', async () => {
  for (const id of [0, -1, 1.5, NaN, Infinity, 99]) {
    assert.equal(await profeDeCliente(id, buscar), null)
    await assert.rejects(exigirClienteDelProfe({ userId: 20, rol: 'profe_fit', producto: 'fitness' }, id, buscar), AccesoFitError)
  }
  await assert.rejects(exigirClienteDelProfe(null, 9, buscar), AccesoFitError)
})
