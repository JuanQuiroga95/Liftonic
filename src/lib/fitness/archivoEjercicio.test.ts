import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import * as archivos from './archivoEjercicio.ts'
import { miniaturaDe } from './miniatura.ts'

test('acepta GIF y videos, recupera MIME ausente y rechaza tamaños y tipos inválidos', () => {
  for (const [type, ext] of Object.entries(archivos.TIPOS_ARCHIVO_EJERCICIO)) {
    assert.equal(archivos.tipoArchivoEjercicio({ name: `ejercicio.${ext.toUpperCase()}`, type: '' }), type)
    assert.equal(archivos.archivoEjercicioValido(type, 100), true)
  }
  assert.equal(archivos.tipoArchivoEjercicio({ name: 'ejercicio.gif', type: 'application/octet-stream' }), 'image/gif')
  assert.equal(archivos.tipoArchivoEjercicio({ name: 'ejercicio.gif', type: 'text/html' }), '')
  for (const size of [0, -1, 1.5, NaN, archivos.MAX_ARCHIVO_EJERCICIO + 1]) assert.equal(archivos.archivoEjercicioValido('image/gif', size), false)
  for (const type of ['image/svg+xml', 'text/html', 'constructor', '__proto__']) assert.equal(archivos.archivoEjercicioValido(type, 100), false)
})

test('el GIF propio aparece en el constructor y conserva miniatura de imagen', () => {
  const e = { profe_id: 7, oculto: false, video_url: 'https://media.example/wellness_fit/7/uno.gif' }
  assert.equal(archivos.mostrarEjercicioEnConstructor(e), true)
  assert.equal(archivos.mostrarEjercicioEnConstructor({ ...e, oculto: true }), false)
  assert.equal(archivos.mostrarEjercicioEnConstructor({ ...e, profe_id: null }), false)
  assert.deepEqual(miniaturaDe(e.video_url, 'UPLOAD'), { tipo: 'imagen', src: e.video_url })
})

test('la API firma el GIF como imagen con extensión gif y carpeta del profe', async () => {
  const require = createRequire(import.meta.url)
  const { NextRequest, NextResponse } = require('next/server')
  const ts = require('typescript')
  const env = { env: { R2_ENDPOINT: 'https://storage.example', R2_ACCESS_KEY_ID: 'test', R2_SECRET_ACCESS_KEY: 'test', R2_BUCKET_NAME: 'test', R2_PUBLIC_URL: 'https://media.example/' } }
  const cargar = (ruta: string) => {
    const codigo = ts.transpileModule(readFileSync(new URL(ruta, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
    const modulo = { exports: {} as any }
    new Function('require', 'module', 'exports', 'process', codigo)(resolver, modulo, modulo.exports, env)
    return modulo.exports
  }
  let firmado: any
  const resolver = (id: string): any => {
    if (id === '@/lib/fitness/archivoEjercicio') return archivos
    if (id === '@/lib/fitness/r2') return cargar('./r2.ts')
    if (id === '@/lib/fitness/http') return { sesionFit: async (_: unknown, soloProfe: boolean) => { assert.equal(soloProfe, true); return { userId: 7 } }, ErrorFit: Error, errorFit: (e: Error) => NextResponse.json({ error: e.message }, { status: 400 }) }
    if (id === '@/lib/fitness/security') return { rateLimit: () => ({ allowed: true }) }
    if (id === '@aws-sdk/client-s3') return { S3Client: class { constructor(config: any) { assert.equal(config.requestChecksumCalculation, 'WHEN_REQUIRED') } }, PutObjectCommand: class { constructor(input: any) { firmado = input } } }
    if (id === '@aws-sdk/s3-request-presigner') return { getSignedUrl: async () => 'https://upload.example/signed' }
    return require(id)
  }
  const modulo = { exports: cargar('../../app/api/fitness/videos/firmar/route.ts') }
  const req = (contentType: string, size = 100) => new NextRequest('https://app.example/api/fitness/videos/firmar', { method: 'POST', body: JSON.stringify({ contentType, size }) })
  const response = await modulo.exports.POST(req('image/gif'))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.match(body.publicUrl, /^https:\/\/media.example\/wellness_fit\/7\/[\w-]+\.gif$/)
  assert.equal(firmado.ContentType, 'image/gif')
  assert.equal(firmado.ContentLength, 100)
  assert.equal((await modulo.exports.POST(req('image/svg+xml'))).status, 400)
  assert.equal((await modulo.exports.POST(req('image/gif', 0))).status, 400)
})

// Usa el SDK real: firmar sin el cuerpo no debe a?adir el CRC de un archivo vac?o.
test('la firma de subida no exige un checksum calculado sin el archivo', async () => {
  const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3')
  const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner')
  const client = new S3Client({ region: 'auto', endpoint: 'https://storage.example', credentials: { accessKeyId: 'test', secretAccessKey: 'test' }, requestChecksumCalculation: 'WHEN_REQUIRED' })
  for (const ContentType of ['image/gif', 'video/mp4']) {
    const url = new URL(await getSignedUrl(client, new PutObjectCommand({ Bucket: 'test', Key: 'exercise', ContentType, ContentLength: 100 })))
    assert.equal([...url.searchParams.keys()].some(k => k.includes('checksum')), false)
  }
  client.destroy()
})
