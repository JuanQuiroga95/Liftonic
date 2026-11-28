import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { fotosDelMovimiento, resolverImagenAnterior } from './imagenes.ts'
import { miniaturaDe } from './miniatura.ts'
import { MIGRAR_IMAGENES_SQL } from './schemaImagenes.ts'
import { EQUIVALENCIAS } from './imagenes-legacy.ts'
import { urlImagen } from './gifdb.ts'
import { readFileSync } from 'node:fs'

const antigua = (ref: string) => `https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@7455efae41b330c265e7cd4b78dfa848e7ce5ebd/videos/${ref}-ejemplo.gif`
test('los enlaces anteriores nunca solicitan el GIF; los propios se conservan', () => {
  assert.equal(resolverImagenAnterior(antigua('0001')), urlImagen('3_4_Sit-Up/0.jpg'))
  assert.equal(resolverImagenAnterior(antigua('9999')), null)
  assert.equal(resolverImagenAnterior('https://gymvisual.com/ejemplo.gif'), null)
  assert.equal(miniaturaDe(antigua('9999')), null)
  assert.equal(miniaturaDe(antigua('0001'))?.src, urlImagen('3_4_Sit-Up/0.jpg'))
  assert.equal(resolverImagenAnterior('https://mis-videos.com/video.mp4'), 'https://mis-videos.com/video.mp4')
  assert.deepEqual(fotosDelMovimiento(antigua('0001')), [0, 1].map(n => urlImagen(`3_4_Sit-Up/${n}.jpg`)))
  assert.deepEqual(fotosDelMovimiento('https://mis-fotos.com/0.jpg'), ['https://mis-fotos.com/0.jpg'])
})
test('todas las equivalencias apuntan a fotos del catálogo actual', () => {
  const catalogo = JSON.parse(readFileSync(new URL('./gifdb-ejercicios.json', import.meta.url), 'utf8')).ejercicios
  for (const ref of Object.values(EQUIVALENCIAS)) assert.ok(catalogo.some((e: any) => e.ref === ref))
})
test('la migración reemplaza fotos, quita GIFs sin equivalente y preserva ejercicios y videos propios', async () => {
  const db = new PGlite()
  try {
    await db.exec('CREATE TABLE fit_ejercicios(id INT PRIMARY KEY, nombre TEXT, video_url TEXT, video_tipo TEXT, media JSONB, descripcion TEXT)')
    const propia = { type: 'UPLOAD', url: 'https://mis-videos.com/video.mp4' }
    for (const [id, ref, video] of [[1, '0001', antigua('0001')], [2, '9999', antigua('9999')], [3, '0001', propia.url]] as const) {
      await db.query('INSERT INTO fit_ejercicios VALUES ($1,$2,$3,$4,$5,$6)', [id, 'Mi ejercicio', video, id === 3 ? 'UPLOAD' : 'LINK',
        JSON.stringify([{ type: 'LINK', url: antigua(ref), fuente: 'gymvisual', ref }, propia]), 'Mis notas\nGIF: © Gym visual — https://gymvisual.com/'])
    }
    await db.exec(MIGRAR_IMAGENES_SQL)
    const filas = (await db.query<any>('SELECT * FROM fit_ejercicios ORDER BY id')).rows
    assert.equal(filas.length, 3)
    assert.equal(filas[0].nombre, 'Mi ejercicio')
    assert.equal(filas[0].video_url, urlImagen('3_4_Sit-Up/0.jpg'))
    assert.equal(filas[0].media.length, 3)
    assert.equal(filas[0].media[0].fuente, 'free-exercise-db')
    assert.equal(filas[0].media[1].url, urlImagen('3_4_Sit-Up/1.jpg'))
    assert.deepEqual(filas[0].media[2], propia)
    assert.equal(filas[0].descripcion, 'Mis notas\n')
    assert.equal(filas[1].video_url, null)
    assert.equal(filas[1].video_tipo, null)
    assert.deepEqual(filas[1].media, [propia])
    assert.equal(filas[2].video_url, propia.url)
    assert.equal(filas[2].video_tipo, 'UPLOAD')
    await db.exec(MIGRAR_IMAGENES_SQL)
    assert.deepEqual((await db.query('SELECT * FROM fit_ejercicios ORDER BY id')).rows, filas)
  } finally { await db.close() }
})
